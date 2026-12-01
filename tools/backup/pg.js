// Utilidades compartidas por backup.js y probar-restauracion.js.
// Usa los binarios de PostgreSQL instalados si los hay (pg_dump, pg_restore,
// psql); si no, los del contenedor "postgres" de docker-compose.yml. Desde el
// contenedor se llega a cualquier base por URL (también a la de Render).

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');

function leerEnvBackend() {
  const p = path.join(RAIZ, 'backend', '.env');
  if (!fs.existsSync(p)) return {};
  const env = {};
  for (const linea of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

function urlLocal() {
  const url = process.env.DATABASE_URL || leerEnvBackend().DATABASE_URL;
  if (!url) throw new Error('No encontré DATABASE_URL (ni en el entorno ni en backend/.env)');
  return url;
}

// Oculta la contraseña para mostrar la URL en pantalla
const sinClave = url => url.replace(/\/\/([^:/@]+):[^@]*@/, '//$1:***@');

function tieneLocal(bin) {
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', shell: false });
  return r.status === 0;
}

let modo = null;
function modoBinarios() {
  if (modo) return modo;
  if (tieneLocal('pg_dump') && tieneLocal('pg_restore') && tieneLocal('psql')) modo = 'local';
  else {
    const r = spawnSync('docker', ['compose', 'ps', '--status', 'running', '-q', 'postgres'], { cwd: RAIZ, encoding: 'utf8' });
    if (r.status !== 0 || !r.stdout.trim()) {
      throw new Error('No hay pg_dump instalado ni el contenedor "postgres" corriendo (docker compose up -d postgres)');
    }
    modo = 'docker';
  }
  return modo;
}

// Corre un binario de PostgreSQL. `entrada` / `salida` son rutas de archivo
// opcionales (stdin / stdout), así el archivo nunca pasa por la memoria de Node
// en modo local; en modo docker se pasa por stdin/stdout del contenedor.
function pg(bin, args, { entrada, salida, permitirError = false } = {}) {
  const m = modoBinarios();
  const cmd = m === 'local' ? bin : 'docker';
  const argv = m === 'local' ? args : ['compose', 'exec', '-T', 'postgres', bin, ...args];
  const stdio = [
    entrada ? fs.openSync(entrada, 'r') : 'pipe',
    salida ? fs.openSync(salida, 'w') : 'pipe',
    'pipe',
  ];
  const r = spawnSync(cmd, argv, { cwd: RAIZ, stdio, encoding: salida ? undefined : 'utf8', maxBuffer: 1024 * 1024 * 512 });
  for (const fd of stdio) if (typeof fd === 'number') fs.closeSync(fd);
  if (r.status !== 0 && !permitirError) {
    const err = (r.stderr || '').toString().trim();
    throw new Error(`${bin} falló (código ${r.status}): ${err.slice(0, 2000)}`);
  }
  return { status: r.status, stdout: (r.stdout || '').toString(), stderr: (r.stderr || '').toString() };
}

// La URL de otra base en el mismo servidor (cambia sólo el nombre de la base)
function conBase(url, base) {
  const u = new URL(url);
  u.pathname = '/' + base;
  return u.toString();
}

// psql que devuelve filas separadas por tabulador
function consulta(url, sql) {
  const r = pg('psql', [url, '-v', 'ON_ERROR_STOP=1', '-X', '-A', '-t', '-F', '\t', '-c', sql]);
  return r.stdout.split(/\r?\n/).filter(Boolean).map(l => l.split('\t'));
}

// Conteo (y opcionalmente huella md5 del contenido) de cada tabla del esquema public
function fotoDeLaBase(url, { huella = true } = {}) {
  const sqlConteo = `
    select table_name,
           (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by 1`;
  const tablas = new Map(consulta(url, sqlConteo).map(([t, c]) => [t, { filas: Number(c), md5: null }]));
  if (huella) {
    // Huella del contenido: md5 de todas las filas ordenadas como texto. No
    // depende del orden físico, así que sirve para comparar origen y copia.
    const sqlMd5 = `
      select table_name,
             (xpath('/row/h/text()', query_to_xml(format('select coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))), ''vacia'') as h from public.%I t', table_name), false, true, '')))[1]::text
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by 1`;
    for (const [t, h] of consulta(url, sqlMd5)) if (tablas.has(t)) tablas.get(t).md5 = h;
  }
  return tablas;
}

module.exports = { RAIZ, urlLocal, sinClave, pg, conBase, consulta, fotoDeLaBase, modoBinarios };
