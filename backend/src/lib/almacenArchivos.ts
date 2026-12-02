import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';

// Dónde se guarda el contenido de los archivos del repositorio (modelo Archivo).
// Se elige con ARCHIVOS_ALMACENAMIENTO:
//   - "db" (por defecto): en la tabla ContenidoArchivo, como las fotos de
//     novedades y los PDF de facturas. No necesita nada más en Render.
//   - "disco": en ARCHIVOS_DIR (en Render, un disco persistente montado).
// Cada archivo recuerda su almacén, así que se puede cambiar de uno a otro sin
// migrar lo ya subido: lo viejo se sigue leyendo de donde quedó.

export type Almacen = 'db' | 'disco';

export function almacenActual(): Almacen {
  return process.env.ARCHIVOS_ALMACENAMIENTO === 'disco' ? 'disco' : 'db';
}

function dirBase(): string {
  const dir = process.env.ARCHIVOS_DIR;
  if (!dir) throw new Error('ARCHIVOS_ALMACENAMIENTO=disco necesita ARCHIVOS_DIR');
  return path.resolve(dir);
}

export const sha256 = (buf: Buffer) => crypto.createHash('sha256').update(buf).digest('hex');

// Guarda el contenido de un Archivo ya creado. Devuelve la clave (ruta) si es en disco.
export async function guardarContenido(tx: Prisma.TransactionClient, archivo: { id: number; empresa_id: number }, data: Buffer, almacen: Almacen): Promise<string | null> {
  if (almacen === 'db') {
    await tx.contenidoArchivo.create({ data: { archivo_id: archivo.id, data } });
    return null;
  }
  const clave = path.posix.join(String(archivo.empresa_id), `${archivo.id}-${crypto.randomBytes(6).toString('hex')}`);
  const destino = path.join(dirBase(), clave);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, data);
  return clave;
}

export async function leerContenido(archivo: { id: number; almacen: string; clave: string | null }): Promise<Buffer | null> {
  if (archivo.almacen === 'db') {
    const c = await prisma.contenidoArchivo.findUnique({ where: { archivo_id: archivo.id } });
    return c ? Buffer.from(c.data) : null;
  }
  if (archivo.almacen === 'disco' && archivo.clave) {
    const ruta = path.join(dirBase(), archivo.clave);
    // La clave la arma el sistema, pero igual no se sale de la carpeta base
    if (!ruta.startsWith(dirBase() + path.sep)) return null;
    try { return await fs.readFile(ruta); } catch { return null; }
  }
  return null;
}
