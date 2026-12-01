// Prueba que un backup se puede restaurar: lo carga en una base NUEVA y
// descartable del Postgres local (nunca en la base de trabajo ni en la de
// Render), compara tabla por tabla con la base de origen y borra la copia.
//
// Uso (desde la raíz del repo):
//   node tools/backup/probar-restauracion.js backend/backups/backup_….dump
//   node tools/backup/probar-restauracion.js <archivo> --comparar-con "postgres://…"   # origen = Render
//   node tools/backup/probar-restauracion.js <archivo> --sin-comparar                  # sólo restaurar y contar
//   node tools/backup/probar-restauracion.js <archivo> --rapido                        # compara filas, sin huella md5
//   node tools/backup/probar-restauracion.js <archivo> --conservar                     # no borra la copia al final
//
// Qué controla:
//   1. pg_restore termina sin errores.
//   2. La copia tiene las mismas tablas y la misma cantidad de filas que el origen,
//      y (salvo --rapido) el mismo contenido: huella md5 por tabla.
//   3. La tabla de migraciones de Prisma está y su última migración coincide.
// Si el origen cambió desde que se hizo el backup, las diferencias son
// esperables: para una comparación exacta, hacer el backup y la prueba seguidos.

const fs = require('fs');
const path = require('path');
const { RAIZ, urlLocal, sinClave, pg, conBase, consulta, fotoDeLaBase } = require('./pg');

const args = process.argv.slice(2);
const flag = f => args.includes(`--${f}`);
function arg(nombre) {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 ? args[i + 1] : undefined;
}

const archivo = args.find(a => !a.startsWith('--') && a !== arg('comparar-con'));
if (!archivo || !fs.existsSync(path.resolve(RAIZ, archivo))) {
  console.error('Uso: node tools/backup/probar-restauracion.js <archivo.dump> [--comparar-con URL] [--sin-comparar] [--rapido] [--conservar]');
  process.exit(2);
}
const rutaArchivo = path.resolve(RAIZ, archivo);
const local = urlLocal();
const origen = flag('sin-comparar') ? null : (arg('comparar-con') || local);
const huella = !flag('rapido');

const nombreBase = `restore_test_${Date.now()}`;
const urlCopia = conBase(local, nombreBase);
const urlAdmin = conBase(local, 'postgres');

if (new URL(urlCopia).pathname === new URL(local).pathname) throw new Error('La copia no puede ser la base de trabajo');

const errores = [];
const paso = (n, t) => console.log(`\n${n}. ${t}`);

console.log(`Backup:  ${path.relative(RAIZ, rutaArchivo)} (${(fs.statSync(rutaArchivo).size / 1024 / 1024).toFixed(2)} MB)`);
console.log(`Copia:   ${nombreBase} (en el Postgres local, se borra al final${flag('conservar') ? ': NO, --conservar' : ''})`);
console.log(`Origen:  ${origen ? sinClave(origen) : '— (sin comparar)'}`);

let creada = false;
try {
  paso(1, 'Creando la base descartable');
  consulta(urlAdmin, `create database "${nombreBase}"`);
  creada = true;

  paso(2, 'Restaurando');
  const t0 = Date.now();
  const esSql = /\.sql$/i.test(rutaArchivo);
  // Los .sql viejos de backup-before-migrate.sh se cargan con psql; los .dump con pg_restore
  const r = esSql
    ? pg('psql', [urlCopia, '-X', '-q', '-v', 'ON_ERROR_STOP=1'], { entrada: rutaArchivo, permitirError: true })
    : pg('pg_restore', ['--no-owner', '--no-acl', '--exit-on-error', '-d', urlCopia], { entrada: rutaArchivo, permitirError: true });
  if (r.status !== 0) {
    errores.push(`La restauración falló: ${r.stderr.trim().slice(0, 1500)}`);
    throw new Error('restauración');
  }
  console.log(`   OK en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  paso(3, `Contando filas${huella ? ' y calculando la huella de cada tabla' : ''} en la copia`);
  const copia = fotoDeLaBase(urlCopia, { huella });
  const filasCopia = [...copia.values()].reduce((a, t) => a + t.filas, 0);
  console.log(`   ${copia.size} tablas, ${filasCopia.toLocaleString('es-AR')} filas`);
  if (copia.size === 0) errores.push('La copia no tiene tablas');

  paso(4, 'Migraciones de Prisma');
  if (!copia.has('_prisma_migrations')) {
    errores.push('La copia no tiene la tabla _prisma_migrations');
  } else {
    const [[ultima, cant]] = consulta(urlCopia, `select max(migration_name), count(*) from _prisma_migrations where finished_at is not null and rolled_back_at is null`);
    console.log(`   ${cant} migraciones aplicadas, la última: ${ultima}`);
    const enRepo = fs.readdirSync(path.join(RAIZ, 'backend', 'prisma', 'migrations')).filter(n => /^\d{14}_/.test(n)).sort();
    const ultimaRepo = enRepo[enRepo.length - 1];
    if (ultima !== ultimaRepo) console.log(`   Aviso: la última migración del repo es ${ultimaRepo}. Si se restaura esta copia, el próximo deploy aplica las que faltan.`);
  }

  if (origen) {
    paso(5, 'Comparando con el origen');
    const orig = fotoDeLaBase(origen, { huella });
    const nombres = [...new Set([...orig.keys(), ...copia.keys()])].sort();
    const difs = [];
    for (const t of nombres) {
      const a = orig.get(t), b = copia.get(t);
      if (!a) difs.push(`${t}: está en la copia pero no en el origen`);
      else if (!b) difs.push(`${t}: falta en la copia`);
      else if (a.filas !== b.filas) difs.push(`${t}: ${a.filas} filas en el origen, ${b.filas} en la copia`);
      else if (huella && a.md5 !== b.md5) difs.push(`${t}: misma cantidad de filas (${a.filas}) pero distinto contenido`);
    }
    if (difs.length) {
      console.log(`   ${difs.length} diferencia(s):`);
      for (const d of difs.slice(0, 40)) console.log(`   - ${d}`);
      if (difs.length > 40) console.log(`   … y ${difs.length - 40} más`);
      errores.push(`${difs.length} tabla(s) distintas entre el origen y la copia (si el origen cambió después del backup, es esperable)`);
    } else {
      console.log(`   Las ${nombres.length} tablas coinciden${huella ? ' en filas y contenido' : ' en cantidad de filas'}`);
    }
  }
} catch (e) {
  if (e.message !== 'restauración') errores.push(e.message);
} finally {
  if (creada && !flag('conservar')) {
    try {
      consulta(urlAdmin, `drop database "${nombreBase}" with (force)`);
      console.log(`\nCopia ${nombreBase} borrada.`);
    } catch (e) {
      console.log(`\nNo pude borrar la copia ${nombreBase}: borrala a mano (drop database "${nombreBase}").`);
    }
  } else if (creada) {
    console.log(`\nLa copia quedó en ${sinClave(urlCopia)}. Borrala cuando termines: drop database "${nombreBase}" with (force);`);
  }
}

if (errores.length) {
  console.log('\nRESULTADO: FALLÓ');
  for (const e of errores) console.log(` - ${e}`);
  process.exit(1);
}
console.log('\nRESULTADO: OK, el backup se restaura completo.');
