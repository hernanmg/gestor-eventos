import type { Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { withTenant } from '../lib/tenant';
import { nombreArchivoUtf8 } from '../lib/nombreArchivo';
import { registrarAuditoria } from '../lib/auditoria';
import { FASES, faseDeFecha, limitesEvento, rangosFases } from '../lib/fasesEvento';

// ── Bitácora del armado (pilar 10, DOS57) ─────────────────────────────────────
// Ver el comentario de BitacoraArmado en schema.prisma. La pestaña muestra el
// evento día por día (montaje → evento → desmontaje): las tareas del
// cronograma de ese día, la cuadrilla (jornadas y Parte diario) y los partes
// de lo que se armó, con fotos.

const MAX_FOTOS = 20;
const DIA = 86_400_000;

export const uploadFotosBitacora = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 10 * 1024 * 1024, files: MAX_FOTOS },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Sólo se aceptan fotos o PDF (los planos en PDF también)'));
  },
});

const vacioANull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const texto = (max: number) => z.preprocess(vacioANull, z.string().trim().max(max).nullable().optional());
const fechaCal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').transform(s => new Date(`${s}T00:00:00Z`));

const parteSchema = z.object({
  fecha:         fechaCal,
  avance:        z.string().trim().min(3, 'Contá qué se armó ese día').max(4000),
  pendiente:     texto(4000),
  observaciones: texto(4000),
  reportado_por: texto(200),
});

function badRequest(res: Response, err: z.ZodError) {
  const f = err.flatten();
  const primero = Object.values(f.fieldErrors).flat()[0] ?? f.formErrors[0] ?? 'Datos inválidos';
  res.status(400).json({ error: primero, detail: f.fieldErrors });
}

const EVENTO_SELECT = {
  id: true, nombre: true, fecha_inicio: true, fecha_fin: true, dias_montaje: true, dias_desmontaje: true,
} as const;

async function buscarEvento(req: Request, res: Response) {
  const evento = await prisma.evento.findFirst({
    where:  { id: Number(req.params.id), deleted_at: null, ...withTenant(req.empresaId!) },
    select: EVENTO_SELECT,
  });
  if (!evento) res.status(404).json({ error: 'Evento no encontrado' });
  return evento;
}

async function buscarParte(req: Request, res: Response) {
  const parte = await prisma.bitacoraArmado.findFirst({
    where: { id: Number(req.params.parteId), evento_id: Number(req.params.id), deleted_at: null, ...withTenant(req.empresaId!) },
  });
  if (!parte) res.status(404).json({ error: 'Parte de bitácora no encontrado' });
  return parte;
}

const clave = (d: Date) => d.toISOString().slice(0, 10);
const LABEL_FASE = Object.fromEntries(FASES.map(f => [f.fase, f.label]));

const FOTO_SELECT = { id: true, nombre: true, mime: true, tamanio: true, created_at: true } as const;

// GET /api/eventos/:id/bitacora
export async function getBitacora(req: Request, res: Response) {
  const evento = await buscarEvento(req, res);
  if (!evento) return;
  const empresaId = req.empresaId!;
  const empleadoSel = { select: { id: true, nombre: true, apellido: true } } as const;

  const [partes, tareas, jornadas, asignaciones, usuarios] = await Promise.all([
    prisma.bitacoraArmado.findMany({
      where:   { evento_id: evento.id, deleted_at: null, ...withTenant(empresaId) },
      include: { fotos: { where: { deleted_at: null }, select: FOTO_SELECT, orderBy: { id: 'asc' } } },
      orderBy: [{ fecha: 'asc' }, { created_at: 'asc' }],
    }),
    prisma.cronogramaEvento.findMany({
      where:   { evento_id: evento.id, deleted_at: null },
      select:  { id: true, fecha: true, hora: true, actividad: true, responsable: true, fase: true, estado: true, rubro_evento: { select: { rubro: { select: { nombre: true } } } } },
      orderBy: [{ fecha: 'asc' }, { hora: 'asc' }, { orden: 'asc' }, { id: 'asc' }],
    }),
    prisma.jornada.findMany({
      where:  { evento_id: evento.id, deleted_at: null, estado: { not: 'RECHAZADA' }, ...withTenant(empresaId) },
      select: { fecha: true, empleado: empleadoSel },
    }),
    prisma.asignacionDiaria.findMany({
      where:  { evento_id: evento.id, deleted_at: null, estado: 'ASIGNADO', jornada_id: null, ...withTenant(empresaId) },
      select: { empleado: empleadoSel, parte_diario: { select: { fecha: true } } },
    }),
    prisma.usuario.findMany({ select: { id: true, nombre: true } }),
  ]);
  const nombreUsuario = new Map(usuarios.map(u => [u.id, u.nombre]));

  // Días: del primer día de montaje al último de desmontaje, más cualquier
  // otro día que tenga partes o tareas (viajes, o fechas fuera del rango).
  const dias = new Set<string>();
  const l = limitesEvento(evento);
  if (l) for (let d = l.montaje; d <= l.desmontaje; d++) dias.add(clave(new Date(d * DIA)));
  for (const p of partes) dias.add(clave(p.fecha));
  for (const t of tareas) dias.add(clave(t.fecha));

  const cuadrilla = new Map<string, Map<number, string>>();
  const sumar = (f: Date, e: { id: number; nombre: string; apellido: string }) => {
    const m = cuadrilla.get(clave(f)) ?? new Map<number, string>();
    m.set(e.id, `${e.apellido}, ${e.nombre}`.replace(/^, /, ''));
    cuadrilla.set(clave(f), m);
  };
  for (const j of jornadas) sumar(j.fecha, j.empleado);
  for (const a of asignaciones) sumar(a.parte_diario.fecha, a.empleado);

  // Número de día dentro de la fase ("Montaje 2/3"), como en el Calendario
  const rangos = rangosFases(evento);
  const numeroEnFase = (f: Date, fase: string | null) => {
    const r = rangos.find(x => x.fase === fase);
    if (!r || !r.desde || !r.dias) return null;
    return { n: Math.round((f.getTime() - r.desde.getTime()) / DIA) + 1, de: r.dias };
  };

  const hoy = clave(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())));
  const lista = [...dias].sort().map(k => {
    const f = new Date(`${k}T00:00:00Z`);
    const fase = faseDeFecha(evento, f);
    const delDia = cuadrilla.get(k);
    return {
      fecha:      k,
      fase,
      fase_label: fase ? LABEL_FASE[fase] : null,
      numero:     numeroEnFase(f, fase),
      es_hoy:     k === hoy,
      pasado:     k < hoy,
      tareas:     tareas.filter(t => clave(t.fecha) === k).map(t => ({
        id: t.id, hora: t.hora, actividad: t.actividad, responsable: t.responsable, estado: t.estado,
        rubro: t.rubro_evento?.rubro.nombre ?? null,
      })),
      cuadrilla:  delDia ? [...delDia.values()].sort((a, b) => a.localeCompare(b)) : [],
      partes:     partes.filter(p => clave(p.fecha) === k).map(p => ({
        id: p.id, fecha: k, avance: p.avance, pendiente: p.pendiente, observaciones: p.observaciones,
        reportado_por: p.reportado_por, fotos: p.fotos,
        cargado_por: p.created_by ? nombreUsuario.get(p.created_by) ?? null : null, created_at: p.created_at,
      })),
    };
  });

  // Días ya pasados del armado (montaje a desmontaje) que no tienen parte
  const sinParte = lista.filter(d => d.pasado && d.partes.length === 0 && (d.fase === 'MONTAJE' || d.fase === 'EVENTO' || d.fase === 'DESMONTAJE')).length;

  res.json({
    evento,
    fases: rangos,
    dias: lista,
    resumen: {
      partes:    partes.length,
      fotos:     partes.reduce((a, p) => a + p.fotos.length, 0),
      sin_parte: sinParte,
    },
  });
}

// POST /api/eventos/:id/bitacora
export async function createParte(req: Request, res: Response) {
  const evento = await buscarEvento(req, res);
  if (!evento) return;
  const parsed = parteSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const d = parsed.data;
  const uid = req.user!.id;
  const parte = await prisma.$transaction(async tx => {
    const p = await tx.bitacoraArmado.create({
      data: {
        empresa_id: req.empresaId!, evento_id: evento.id, fecha: d.fecha, avance: d.avance,
        pendiente: d.pendiente ?? null, observaciones: d.observaciones ?? null, reportado_por: d.reportado_por ?? null,
        created_by: uid, updated_by: uid,
      },
    });
    await registrarAuditoria({
      usuarioId: uid, empresaId: req.empresaId, eventoId: evento.id, accion: 'CREATE', entidad: 'BitacoraArmado', entidadId: p.id,
      descripcion: `Cargó la bitácora del armado del ${clave(d.fecha)}`, datosDespues: p, ip: req.ip, tx,
    });
    return p;
  });
  res.status(201).json(parte);
}

// PATCH /api/eventos/:id/bitacora/:parteId
export async function updateParte(req: Request, res: Response) {
  const parte = await buscarParte(req, res);
  if (!parte) return;
  const parsed = parteSchema.partial().safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const d = parsed.data;
  const uid = req.user!.id;
  const nuevo = await prisma.$transaction(async tx => {
    const p = await tx.bitacoraArmado.update({
      where: { id: parte.id },
      data:  {
        ...(d.fecha !== undefined && { fecha: d.fecha }),
        ...(d.avance !== undefined && { avance: d.avance }),
        ...(d.pendiente !== undefined && { pendiente: d.pendiente }),
        ...(d.observaciones !== undefined && { observaciones: d.observaciones }),
        ...(d.reportado_por !== undefined && { reportado_por: d.reportado_por }),
        updated_by: uid,
      },
    });
    await registrarAuditoria({
      usuarioId: uid, empresaId: req.empresaId, eventoId: parte.evento_id, accion: 'UPDATE', entidad: 'BitacoraArmado', entidadId: p.id,
      descripcion: `Modificó la bitácora del armado del ${clave(p.fecha)}`, datosAntes: parte, datosDespues: p, ip: req.ip, tx,
    });
    return p;
  });
  res.json(nuevo);
}

// DELETE /api/eventos/:id/bitacora/:parteId
export async function deleteParte(req: Request, res: Response) {
  const parte = await buscarParte(req, res);
  if (!parte) return;
  await prisma.$transaction(async tx => {
    await tx.bitacoraArmado.update({ where: { id: parte.id }, data: { deleted_at: new Date(), updated_by: req.user!.id } });
    await registrarAuditoria({
      usuarioId: req.user!.id, empresaId: req.empresaId, eventoId: parte.evento_id, accion: 'DELETE', entidad: 'BitacoraArmado', entidadId: parte.id,
      descripcion: `Eliminó la bitácora del armado del ${clave(parte.fecha)}`, datosAntes: parte, ip: req.ip, tx,
    });
  });
  res.status(204).end();
}

// POST /api/eventos/:id/bitacora/:parteId/fotos
export async function subirFotos(req: Request, res: Response) {
  const parte = await buscarParte(req, res);
  if (!parte) return;
  const archivos = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!archivos.length) { res.status(400).json({ error: 'No llegó ningún archivo' }); return; }
  const actuales = await prisma.fotoBitacoraArmado.count({ where: { bitacora_id: parte.id, deleted_at: null } });
  if (actuales + archivos.length > MAX_FOTOS) {
    res.status(400).json({ error: `Cada parte admite hasta ${MAX_FOTOS} fotos (ya tiene ${actuales})` }); return;
  }
  await prisma.$transaction(async tx => {
    for (const a of archivos) {
      await tx.fotoBitacoraArmado.create({
        data: { bitacora_id: parte.id, nombre: nombreArchivoUtf8(a.originalname), mime: a.mimetype, tamanio: a.size, data: a.buffer, created_by: req.user!.id },
      });
    }
    await registrarAuditoria({
      usuarioId: req.user!.id, empresaId: req.empresaId, eventoId: parte.evento_id, accion: 'UPDATE', entidad: 'BitacoraArmado', entidadId: parte.id,
      descripcion: `Agregó ${archivos.length} foto(s) a la bitácora del ${clave(parte.fecha)}`, ip: req.ip, tx,
    });
  });
  res.status(201).json({ ok: true });
}

async function buscarFoto(req: Request) {
  return prisma.fotoBitacoraArmado.findFirst({
    where: {
      id: Number(req.params.fotoId), deleted_at: null,
      bitacora: { evento_id: Number(req.params.id), deleted_at: null, ...withTenant(req.empresaId!) },
    },
    include: { bitacora: { select: { id: true, fecha: true, evento_id: true } } },
  });
}

// GET /api/eventos/:id/bitacora/fotos/:fotoId
export async function descargarFoto(req: Request, res: Response) {
  const f = await buscarFoto(req);
  if (!f) { res.status(404).json({ error: 'Foto no encontrada' }); return; }
  const buffer = Buffer.from(f.data);
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `${req.query.descargar ? 'attachment' : 'inline'}; filename="${encodeURIComponent(f.nombre)}"`);
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.end(buffer);
}

// DELETE /api/eventos/:id/bitacora/fotos/:fotoId
export async function borrarFoto(req: Request, res: Response) {
  const f = await buscarFoto(req);
  if (!f) { res.status(404).json({ error: 'Foto no encontrada' }); return; }
  await prisma.$transaction(async tx => {
    await tx.fotoBitacoraArmado.update({ where: { id: f.id }, data: { deleted_at: new Date() } });
    await registrarAuditoria({
      usuarioId: req.user!.id, empresaId: req.empresaId, eventoId: f.bitacora.evento_id, accion: 'UPDATE', entidad: 'BitacoraArmado', entidadId: f.bitacora.id,
      descripcion: `Quitó la foto "${f.nombre}" de la bitácora del ${clave(f.bitacora.fecha)}`, ip: req.ip, tx,
    });
  });
  res.status(204).end();
}
