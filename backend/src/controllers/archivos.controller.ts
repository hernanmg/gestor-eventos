import type { Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AmbitoArchivo, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { withTenant } from '../lib/tenant';
import { nombreArchivoUtf8 } from '../lib/nombreArchivo';
import { registrarAuditoria } from '../lib/auditoria';
import { almacenActual, guardarContenido, leerContenido, sha256 } from '../lib/almacenArchivos';

// ── Repositorio de archivos (pilar 11) ────────────────────────────────────────
// Ver el comentario de Archivo en schema.prisma. Una "carpeta" es el ámbito más
// la entidad (el evento, el proveedor, la factura, el empleado) o la
// documentación general de la empresa; la categoría hace de subcarpeta.

const AMBITOS: AmbitoArchivo[] = ['EMPRESA', 'EVENTO', 'PROVEEDOR', 'FACTURA', 'EMPLEADO'];
const MAX_MB = 25;
const MAX_POR_VEZ = 10;

// Categorías sugeridas por carpeta (se puede escribir otra)
export const CATEGORIAS_BASE: Record<AmbitoArchivo, string[]> = {
  EMPRESA:   ['Societario', 'Socios', 'Impositivo', 'Bancos', 'FIMA', 'Organización', 'Seguros', 'Otros'],
  EVENTO:    ['Planos', 'Contratos', 'Fotos', 'Videos', 'Seguros', 'Gráfica', 'Remitos', 'Permisos', 'Otros'],
  PROVEEDOR: ['Contratos', 'Constancias', 'Seguros', 'Presupuestos', 'Otros'],
  FACTURA:   ['Comprobantes', 'Remitos', 'Órdenes', 'Otros'],
  EMPLEADO:  ['Contrato', 'DNI', 'Certificados médicos', 'Capacitaciones', 'Otros'],
};

// Nada que se pueda ejecutar o que el navegador interprete como página
const EXT_BLOQUEADAS = /\.(exe|bat|cmd|com|msi|scr|ps1|vbs|js|mjs|jar|sh|html?|xhtml|svg|php|hta|lnk)$/i;

export const uploadArchivos = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: MAX_MB * 1024 * 1024, files: MAX_POR_VEZ },
  fileFilter: (_req, file, cb) => {
    if (EXT_BLOQUEADAS.test(nombreUtf8(file.originalname))) cb(new Error('Ese tipo de archivo no se puede subir (programas, páginas web o scripts)'));
    else cb(null, true);
  },
});

const nombreUtf8 = nombreArchivoUtf8;

const vacioANull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const boolForm = z.preprocess(v => v === true || v === 'true' || v === '1', z.boolean());
const carpetaSchema = z.object({
  ambito:     z.enum(AMBITOS as [AmbitoArchivo, ...AmbitoArchivo[]]),
  entidad_id: z.preprocess(v => (v === '' || v == null ? null : Number(v)), z.number().int().positive().nullable()),
});
const datosSchema = z.object({
  categoria:    z.string().trim().min(1, 'Elegí la categoría').max(60),
  descripcion:  z.preprocess(vacioANull, z.string().trim().max(1000).nullable().optional()),
  confidencial: boolForm.optional(),
});
const enlaceSchema = carpetaSchema.merge(datosSchema).extend({
  nombre: z.string().trim().min(2, 'Poné un nombre').max(200),
  url:    z.string().trim().url('El enlace no es válido').refine(u => /^https?:\/\//i.test(u), 'El enlace tiene que empezar con http:// o https://'),
});
const updateSchema = z.object({
  nombre:       z.string().trim().min(1).max(200).optional(),
  categoria:    z.string().trim().min(1).max(60).optional(),
  descripcion:  z.preprocess(vacioANull, z.string().trim().max(1000).nullable().optional()),
  confidencial: z.boolean().optional(),
});

function badRequest(res: Response, err: z.ZodError) {
  const f = err.flatten();
  res.status(400).json({ error: Object.values(f.fieldErrors).flat()[0] ?? f.formErrors[0] ?? 'Datos inválidos' });
}

const CAMPO_ENTIDAD: Record<Exclude<AmbitoArchivo, 'EMPRESA'>, 'evento_id' | 'proveedor_id' | 'factura_id' | 'empleado_id'> = {
  EVENTO: 'evento_id', PROVEEDOR: 'proveedor_id', FACTURA: 'factura_id', EMPLEADO: 'empleado_id',
};

// Verifica que la entidad de la carpeta exista y sea de la empresa activa
async function validarCarpeta(empresaId: number, ambito: AmbitoArchivo, entidadId: number | null): Promise<string | null> {
  if (ambito === 'EMPRESA') return entidadId ? 'La documentación de la empresa no va ligada a otra cosa' : null;
  if (!entidadId) return 'Falta indicar a qué pertenece el archivo';
  const where = { id: entidadId, deleted_at: null, ...withTenant(empresaId) };
  const existe = ambito === 'EVENTO' ? await prisma.evento.count({ where })
    : ambito === 'PROVEEDOR' ? await prisma.proveedor.count({ where })
    : ambito === 'FACTURA' ? await prisma.factura.count({ where })
    : await prisma.empleado.count({ where });
  return existe ? null : 'No se encontró a qué pertenece el archivo (o es de otra empresa)';
}

const whereCarpeta = (ambito: AmbitoArchivo, entidadId: number | null): Prisma.ArchivoWhereInput =>
  ambito === 'EMPRESA' ? { ambito } : { ambito, [CAMPO_ENTIDAD[ambito]]: entidadId };

// Confidencial: sólo ADMIN y quien lo subió
function whereVisible(req: Request): Prisma.ArchivoWhereInput {
  if (req.user!.rol === 'ADMIN') return {};
  return { OR: [{ confidencial: false }, { created_by: req.user!.id }] };
}

const INCLUDE_LISTA = {
  evento:    { select: { id: true, nombre: true } },
  proveedor: { select: { id: true, nombre: true } },
  factura:   { select: { id: true, tipo_factura: true, numero_factura: true, proveedor: { select: { nombre: true } } } },
  empleado:  { select: { id: true, nombre: true, apellido: true } },
} satisfies Prisma.ArchivoInclude;

type ArchivoLista = Prisma.ArchivoGetPayload<{ include: typeof INCLUDE_LISTA }>;

function mapArchivo(a: ArchivoLista, nombres: Map<number, string>, req: Request) {
  const duenio =
    a.ambito === 'EVENTO' && a.evento ? { id: a.evento.id, nombre: a.evento.nombre, ruta: `/eventos/${a.evento.id}?tab=archivos` }
    : a.ambito === 'PROVEEDOR' && a.proveedor ? { id: a.proveedor.id, nombre: a.proveedor.nombre, ruta: `/proveedores/${a.proveedor.id}` }
    : a.ambito === 'FACTURA' && a.factura ? { id: a.factura.id, nombre: `Factura ${a.factura.tipo_factura} ${a.factura.numero_factura}${a.factura.proveedor ? ` · ${a.factura.proveedor.nombre}` : ''}`.replace(/\s+/g, ' '), ruta: `/facturas/${a.factura.id}` }
    : a.ambito === 'EMPLEADO' && a.empleado ? { id: a.empleado.id, nombre: `${a.empleado.apellido}, ${a.empleado.nombre}`, ruta: `/rrhh?empleado=${a.empleado.id}` }
    : a.ambito === 'EMPRESA' ? { id: null, nombre: 'Documentación de la empresa', ruta: '/archivos' }
    : null;
  return {
    id: a.id, ambito: a.ambito, nombre: a.nombre, categoria: a.categoria, descripcion: a.descripcion,
    confidencial: a.confidencial, es_enlace: a.almacen === 'enlace', url: a.almacen === 'enlace' ? a.url : null,
    mime: a.mime, tamanio: a.tamanio, created_at: a.created_at,
    subido_por: a.created_by ? nombres.get(a.created_by) ?? null : null,
    puede_editar: req.user!.rol === 'ADMIN' || a.created_by === req.user!.id || req.user!.rol === 'OPERADOR',
    duenio,
  };
}

async function nombresUsuarios(ids: (number | null)[]) {
  const us = await prisma.usuario.findMany({ where: { id: { in: ids.filter((x): x is number => !!x) } }, select: { id: true, nombre: true } });
  return new Map(us.map(u => [u.id, u.nombre]));
}

// GET /api/archivos?ambito=&entidad_id=  → una carpeta
// GET /api/archivos?q=&ambito=&categoria= → búsqueda en todo el repositorio
export async function listArchivos(req: Request, res: Response) {
  const { ambito, entidad_id, q, categoria } = req.query as Record<string, string | undefined>;
  const where: Prisma.ArchivoWhereInput = { deleted_at: null, ...withTenant(req.empresaId!), ...whereVisible(req) };
  const and: Prisma.ArchivoWhereInput[] = [];
  if (ambito) {
    if (!AMBITOS.includes(ambito as AmbitoArchivo)) { res.status(400).json({ error: 'Ámbito inválido' }); return; }
    if (entidad_id !== undefined || ambito === 'EMPRESA') and.push(whereCarpeta(ambito as AmbitoArchivo, entidad_id ? Number(entidad_id) : null));
    else and.push({ ambito: ambito as AmbitoArchivo });
  }
  if (categoria) and.push({ categoria });
  if (q?.trim()) {
    const t = q.trim();
    and.push({ OR: [
      { nombre: { contains: t, mode: 'insensitive' } }, { descripcion: { contains: t, mode: 'insensitive' } },
      { categoria: { contains: t, mode: 'insensitive' } },
      { evento: { nombre: { contains: t, mode: 'insensitive' } } }, { proveedor: { nombre: { contains: t, mode: 'insensitive' } } },
      { empleado: { OR: [{ nombre: { contains: t, mode: 'insensitive' } }, { apellido: { contains: t, mode: 'insensitive' } }] } },
      { factura: { numero_factura: { contains: t, mode: 'insensitive' } } },
    ] });
  }
  if (and.length) where.AND = and;
  const archivos = await prisma.archivo.findMany({
    where, include: INCLUDE_LISTA, orderBy: [{ categoria: 'asc' }, { created_at: 'desc' }], take: 500,
  });
  const nombres = await nombresUsuarios(archivos.map(a => a.created_by));
  res.json(archivos.map(a => mapArchivo(a, nombres, req)));
}

// GET /api/archivos/resumen → cuánto hay por carpeta y cuánto ocupa
export async function resumenArchivos(req: Request, res: Response) {
  const base = { deleted_at: null, ...withTenant(req.empresaId!), ...whereVisible(req) };
  const grupos = await prisma.archivo.groupBy({ by: ['ambito'], where: base, _count: { _all: true }, _sum: { tamanio: true } });
  const categorias = await prisma.archivo.groupBy({ by: ['ambito', 'categoria'], where: base, _count: { _all: true } });
  res.json({
    almacen:    almacenActual(),
    max_mb:     MAX_MB,
    por_ambito: AMBITOS.map(a => {
      const g = grupos.find(x => x.ambito === a);
      return { ambito: a, cantidad: g?._count._all ?? 0, bytes: g?._sum.tamanio ?? 0 };
    }),
    total_bytes: grupos.reduce((s, g) => s + (g._sum.tamanio ?? 0), 0),
    categorias: Object.fromEntries(AMBITOS.map(a => [a, [...new Set([
      ...CATEGORIAS_BASE[a], ...categorias.filter(c => c.ambito === a).map(c => c.categoria),
    ])]])),
  });
}

// POST /api/archivos  (multipart: archivos[], ambito, entidad_id, categoria, descripcion, confidencial)
export async function subirArchivos(req: Request, res: Response) {
  const archivos = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!archivos.length) { res.status(400).json({ error: 'No llegó ningún archivo' }); return; }
  const parsed = carpetaSchema.merge(datosSchema).safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const d = parsed.data;
  const err = await validarCarpeta(req.empresaId!, d.ambito, d.entidad_id);
  if (err) { res.status(400).json({ error: err }); return; }

  // Avisar (y no volver a guardar) lo que ya está en la misma carpeta
  const conHash = archivos.map(a => ({ a, nombre: nombreUtf8(a.originalname), hash: sha256(a.buffer) }));
  const yaEstan = await prisma.archivo.findMany({
    where: { deleted_at: null, ...withTenant(req.empresaId!), ...whereCarpeta(d.ambito, d.entidad_id), sha256: { in: conHash.map(x => x.hash) } },
    select: { sha256: true, nombre: true },
  });
  const repetidos = conHash.filter(x => yaEstan.some(y => y.sha256 === x.hash));
  const nuevos = conHash.filter((x, i) => !repetidos.includes(x) && conHash.findIndex(y => y.hash === x.hash) === i);

  const almacen = almacenActual();
  const uid = req.user!.id;
  const creados = await prisma.$transaction(async tx => {
    const ids: number[] = [];
    for (const { a, nombre, hash } of nuevos) {
      const nuevo = await tx.archivo.create({
        data: {
          empresa_id: req.empresaId!, ambito: d.ambito, ...(d.ambito !== 'EMPRESA' && { [CAMPO_ENTIDAD[d.ambito]]: d.entidad_id }),
          nombre, categoria: d.categoria, descripcion: d.descripcion ?? null, confidencial: d.confidencial ?? false,
          almacen, mime: a.mimetype || 'application/octet-stream', tamanio: a.size, sha256: hash, created_by: uid, updated_by: uid,
        },
      });
      const clave = await guardarContenido(tx, nuevo, a.buffer, almacen);
      if (clave) await tx.archivo.update({ where: { id: nuevo.id }, data: { clave } });
      ids.push(nuevo.id);
    }
    if (ids.length) {
      await registrarAuditoria({
        usuarioId: uid, empresaId: req.empresaId, eventoId: d.ambito === 'EVENTO' ? d.entidad_id ?? undefined : undefined,
        accion: 'CREATE', entidad: 'Archivo', entidadId: ids[0],
        descripcion: `Subió ${ids.length} archivo(s) a ${d.ambito.toLowerCase()} (${d.categoria}): ${nuevos.map(x => x.nombre).join(', ').slice(0, 300)}`,
        ip: req.ip, tx,
      });
    }
    return ids;
  }, { timeout: 60_000 });

  res.status(201).json({ subidos: creados.length, ids: creados, repetidos: repetidos.map(r => r.nombre) });
}

// POST /api/archivos/enlace  → un video en Drive/YouTube, una carpeta compartida
export async function crearEnlace(req: Request, res: Response) {
  const parsed = enlaceSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const d = parsed.data;
  const err = await validarCarpeta(req.empresaId!, d.ambito, d.entidad_id);
  if (err) { res.status(400).json({ error: err }); return; }
  const uid = req.user!.id;
  const a = await prisma.$transaction(async tx => {
    const nuevo = await tx.archivo.create({
      data: {
        empresa_id: req.empresaId!, ambito: d.ambito, ...(d.ambito !== 'EMPRESA' && { [CAMPO_ENTIDAD[d.ambito]]: d.entidad_id }),
        nombre: d.nombre, categoria: d.categoria, descripcion: d.descripcion ?? null, confidencial: d.confidencial ?? false,
        almacen: 'enlace', url: d.url, created_by: uid, updated_by: uid,
      },
    });
    await registrarAuditoria({
      usuarioId: uid, empresaId: req.empresaId, eventoId: d.ambito === 'EVENTO' ? d.entidad_id ?? undefined : undefined,
      accion: 'CREATE', entidad: 'Archivo', entidadId: nuevo.id, descripcion: `Agregó el enlace "${d.nombre}" (${d.categoria})`, ip: req.ip, tx,
    });
    return nuevo;
  });
  res.status(201).json({ id: a.id });
}

async function buscarVisible(req: Request) {
  return prisma.archivo.findFirst({ where: { id: Number(req.params.id), deleted_at: null, ...withTenant(req.empresaId!), ...whereVisible(req) } });
}

// PATCH /api/archivos/:id
export async function updateArchivo(req: Request, res: Response) {
  const a = await buscarVisible(req);
  if (!a) { res.status(404).json({ error: 'Archivo no encontrado' }); return; }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const d = parsed.data;
  const nuevo = await prisma.$transaction(async tx => {
    const n = await tx.archivo.update({
      where: { id: a.id },
      data: {
        ...(d.nombre !== undefined && { nombre: d.nombre }), ...(d.categoria !== undefined && { categoria: d.categoria }),
        ...(d.descripcion !== undefined && { descripcion: d.descripcion }), ...(d.confidencial !== undefined && { confidencial: d.confidencial }),
        updated_by: req.user!.id,
      },
    });
    await registrarAuditoria({
      usuarioId: req.user!.id, empresaId: req.empresaId, eventoId: a.evento_id ?? undefined, accion: 'UPDATE', entidad: 'Archivo', entidadId: a.id,
      descripcion: `Modificó el archivo "${a.nombre}"`, datosAntes: { nombre: a.nombre, categoria: a.categoria, confidencial: a.confidencial }, datosDespues: d, ip: req.ip, tx,
    });
    return n;
  });
  res.json({ id: nuevo.id });
}

// DELETE /api/archivos/:id  (soft delete: el contenido se conserva)
export async function deleteArchivo(req: Request, res: Response) {
  const a = await buscarVisible(req);
  if (!a) { res.status(404).json({ error: 'Archivo no encontrado' }); return; }
  await prisma.$transaction(async tx => {
    await tx.archivo.update({ where: { id: a.id }, data: { deleted_at: new Date(), updated_by: req.user!.id } });
    await registrarAuditoria({
      usuarioId: req.user!.id, empresaId: req.empresaId, eventoId: a.evento_id ?? undefined, accion: 'DELETE', entidad: 'Archivo', entidadId: a.id,
      descripcion: `Eliminó el archivo "${a.nombre}" (${a.categoria})`, ip: req.ip, tx,
    });
  });
  res.status(204).end();
}

// Se muestran en el navegador sólo los tipos que no pueden ejecutar nada
const INLINE = /^(image\/(png|jpe?g|gif|webp|heic|heif)|application\/pdf|video\/|audio\/|text\/plain)/i;

// GET /api/archivos/:id/contenido (?descargar=1)
export async function descargarArchivo(req: Request, res: Response) {
  const a = await buscarVisible(req);
  if (!a) { res.status(404).json({ error: 'Archivo no encontrado' }); return; }
  if (a.almacen === 'enlace') { res.status(400).json({ error: 'Es un enlace: se abre desde su dirección' }); return; }
  const data = await leerContenido(a);
  if (!data) { res.status(404).json({ error: 'No se encontró el contenido del archivo' }); return; }
  const mime = a.mime ?? 'application/octet-stream';
  const inline = !req.query.descargar && INLINE.test(mime);
  res.setHeader('Content-Type', mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`);
  res.setHeader('Content-Length', data.length);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.end(data);
}
