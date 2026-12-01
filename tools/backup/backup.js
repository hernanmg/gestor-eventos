// Backup de la base en formato custom de pg_dump (comprimido, se restaura con
// pg_restore y permite restaurar tablas sueltas).
//
// Uso (desde la raíz del repo):
//   node tools/backup/backup.js                       # base local (backend/.env)
//   node tools/backup/backup.js --url "postgres://…"  # otra base, ej. la de Render (External Database URL)
//   node tools/backup/backup.js --nombre pre_deploy   # agrega una etiqueta al nombre del archivo
//
// Deja el archivo en backend/backups/ (no se commitea). Antes de cada deploy que
// traiga una migración: correrlo contra Render y después probar el archivo con
// probar-restauracion.js. Ver docs/BACKUPS.md.

const fs = require('fs');
const path = require('path');
const { RAIZ, urlLocal, sinClave, pg, modoBinarios } = require('./pg');

function arg(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const url = arg('url') || urlLocal();
const etiqueta = (arg('nombre') || '').replace(/[^\w-]/g, '_');
const dir = path.join(RAIZ, 'backend', 'backups');
fs.mkdirSync(dir, { recursive: true });

const d = new Date();
const p2 = n => String(n).padStart(2, '0');
const sello = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
const archivo = path.join(dir, `backup_${sello}${etiqueta ? '_' + etiqueta : ''}.dump`);

console.log(`Base:     ${sinClave(url)}`);
console.log(`Binarios: ${modoBinarios() === 'local' ? 'pg_dump instalado' : 'contenedor postgres (docker compose)'}`);

const inicio = Date.now();
// --no-owner / --no-acl: el dueño y los permisos de Render no existen en otra base
pg('pg_dump', ['--format=custom', '--no-owner', '--no-acl', url], { salida: archivo });

const tam = fs.statSync(archivo).size;
if (tam < 1024) {
  fs.unlinkSync(archivo);
  console.error('El backup salió vacío: revisá la URL y que la base tenga datos.');
  process.exit(1);
}
console.log(`Listo en ${((Date.now() - inicio) / 1000).toFixed(1)} s: ${path.relative(RAIZ, archivo)} (${(tam / 1024 / 1024).toFixed(2)} MB)`);
console.log(`Para probarlo: node tools/backup/probar-restauracion.js "${path.relative(RAIZ, archivo)}"${arg('url') ? ' --comparar-con "<la misma URL>"' : ''}`);
