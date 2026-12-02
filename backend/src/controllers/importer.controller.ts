import type { Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { EstadoEvento, Tipo, Moneda } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { parseExcelFile } from '../lib/excelParser';
import { recalcularSaldos, recalcularSaldosRubro } from '../lib/recalcularSaldos';
import { withTenant } from '../lib/tenant';
import { nombreArchivoUtf8 } from '../lib/nombreArchivo';

// Mapeo de códigos de hoja del Excel histórico del cliente (10 hojas fijas) a
// nombres de rubro en el nuevo modelo configurable. Configurable: si el admin
// renombra u organiza distinto sus rubros, ajustar este mapa para que el
// importer siga encontrando el rubro correcto por nombre.
export const SHEET_CODE_TO_RUBRO_NOMBRE: Record<string, string> = {
  'EG-TC':           'Producción General',
  'EG-RET-SOC':      'Producción General',
  'EG-EXTRA':        'Gastos Extraordinarios',
  'EG-IMP':          'Impuestos',
  'EG-PREST':        'Préstamos',
  'ING-TICKETS':     'Tickets',
  'ING-SPON':        'Sponsors',
  'ING-CORP':        'Corporativo',
  'ING-GASTRO':      'Gastronomía',
  'ING-SERV-CHARGE': 'Service Charge',
};

// ── Multer ────────────────────────────────────────────────────────────────────

export const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isXlsx =
      file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.originalname.toLowerCase().endsWith('.xlsx');
    if (isXlsx) cb(null, true);
    else cb(new Error('Solo se aceptan archivos .xlsx'));
  },
});

// ── Preview ───────────────────────────────────────────────────────────────────

export async function preview(req: Request, res: Response) {
  if (!req.file) {
    res.status(400).json({ error: 'Se requiere un archivo .xlsx' }); return;
  }
  try {
    const tabs = await prisma.tabConfig.findMany({
      where:   { activo: true, ...withTenant(req.empresaId!) },
      orderBy: [{ tipo: 'asc' }, { orden: 'asc' }],
      select:  { codigo: true, tipo: true, numero: true },
    });
    const result = parseExcelFile(req.file.buffer, nombreArchivoUtf8(req.file.originalname), tabs);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: 'Error al procesar el archivo', detail: err.message });
  }
}

// ── Confirmar schema ──────────────────────────────────────────────────────────

const movimientoSchema = z.object({
  fila_excel:            z.number(),
  fecha:                 z.string().nullable(),
  concepto:              z.string().nullable(),
  descripcion:           z.string().nullable(),
  debe:                  z.number(),
  haber:                 z.number(),
  impuesto_subcategoria: z.string().nullable().optional(),
  errores:               z.array(z.string()),
});

const echeqPreviewSchema = z.object({
  fila_excel:           z.number(),
  numero:               z.string(),
  razon_social:         z.string(),
  detalle:              z.string().nullable(),
  importe:              z.number(),
  fecha_emision:        z.string().nullable(),
  fecha_cobro_estimada: z.string().nullable(),
});

const hojaSchema = z.object({
  codigo:      z.string(),
  tipo:        z.enum(['EGRESO', 'INGRESO']),
  tab_numero:  z.number(),
  movimientos: z.array(movimientoSchema),
  echeqs:      z.array(echeqPreviewSchema).optional(),
});

const confirmarSchema = z.object({
  evento: z.object({
    nombre:       z.string().min(1),
    fecha_inicio: z.string().nullable().optional(),
    fecha_fin:    z.string().nullable().optional(),
    moneda_base:  z.enum(['ARS', 'USD']).default('ARS'),
    socios:       z.array(z.object({
      nombre:     z.string(),
      porcentaje: z.number(),
    })).default([]),
  }),
  hojas: z.array(hojaSchema),
});

// ── Confirmar ─────────────────────────────────────────────────────────────────

export async function confirmar(req: Request, res: Response) {
  const parsed = confirmarSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos inválidos', detail: parsed.error.flatten() }); return;
  }

  const { evento: eventoData, hojas } = parsed.data;

  let movimientosCreados = 0;
  let echeqsCreados      = 0;
  let filasOmitidas      = 0;

  const eventoId = await prisma.$transaction(async tx => {
    const evento = await tx.evento.create({
      data: {
        ...withTenant(req.empresaId!),
        nombre:       eventoData.nombre,
        estado:       EstadoEvento.IMPORTADO,
        moneda_base:  eventoData.moneda_base as Moneda,
        socios:       eventoData.socios,
        fecha_inicio: eventoData.fecha_inicio ? new Date(eventoData.fecha_inicio) : null,
        fecha_fin:    eventoData.fecha_fin    ? new Date(eventoData.fecha_fin)    : null,
        created_by:   req.user!.id,
        updated_by:   req.user!.id,
      },
    });

    for (const hoja of hojas) {
      const importables = hoja.movimientos.filter(m => m.errores.length === 0);
      filasOmitidas += hoja.movimientos.filter(m => m.errores.length > 0).length;

      const rubroNombre = SHEET_CODE_TO_RUBRO_NOMBRE[hoja.codigo];
      const rubro = rubroNombre
        ? await tx.rubro.findFirst({
            where: { ...withTenant(req.empresaId!), tipo: hoja.tipo as Tipo, nombre: rubroNombre, deleted_at: null },
          })
        : null;

      for (let idx = 0; idx < importables.length; idx++) {
        const m = importables[idx];
        await tx.movimiento.create({
          data: {
            evento_id:             evento.id,
            tipo:                  hoja.tipo as Tipo,
            tab_numero:            hoja.tab_numero,
            rubro_id:              rubro?.id ?? null,
            fecha:                 m.fecha       ? new Date(m.fecha)       : null,
            concepto:              m.concepto,
            descripcion:           m.descripcion,
            debe:                  m.debe,
            haber:                 m.haber,
            moneda:                eventoData.moneda_base as Moneda,
            orden:                 idx + 1,
            saldo:                 0,
            impuesto_subcategoria: m.impuesto_subcategoria ?? null,
            created_by:            req.user!.id,
            updated_by:            req.user!.id,
          },
        });
        movimientosCreados++;
      }

      if (importables.length > 0) {
        if (rubro) {
          await recalcularSaldosRubro(evento.id, hoja.tipo as Tipo, rubro.id, tx);
        } else {
          await recalcularSaldos(evento.id, hoja.tipo as Tipo, hoja.tab_numero, tx);
        }
      }
    }

    const egExtra = hojas.find(h => h.codigo === 'EG-EXTRA');
    if (egExtra?.echeqs) {
      for (const echeq of egExtra.echeqs) {
        await tx.echeq.create({
          data: {
            evento_id:            evento.id,
            empresa_id:           evento.empresa_id,
            numero:               echeq.numero,
            razon_social:         echeq.razon_social,
            detalle:              echeq.detalle,
            importe:              echeq.importe,
            moneda:               eventoData.moneda_base as Moneda,
            fecha_emision:        echeq.fecha_emision        ? new Date(echeq.fecha_emision)        : null,
            fecha_cobro_estimada: echeq.fecha_cobro_estimada ? new Date(echeq.fecha_cobro_estimada) : null,
            created_by:           req.user!.id,
            updated_by:           req.user!.id,
          },
        });
        echeqsCreados++;
      }
    }

    return evento.id;
  });

  res.status(201).json({
    evento_id: eventoId,
    stats: {
      movimientos_creados: movimientosCreados,
      echeqs_creados:      echeqsCreados,
      filas_omitidas:      filasOmitidas,
    },
    movimientos_sin_proveedor: movimientosCreados,
  });
}
