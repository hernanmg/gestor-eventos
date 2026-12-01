# Backups y restauración

Cómo se guarda la base y cómo se comprueba que un backup se puede restaurar. Va con la sección 2.5 de `Preparacion_Prueba_Produccion.docx` ("Cuidado de los datos").

## Qué hay

| Qué | Dónde | Quién lo hace |
|---|---|---|
| Backup diario automático | Render, plan pago de PostgreSQL (el gratis no tiene) | Render |
| Backup manual antes de cada deploy con migración | `backend/backups/` (no se commitea) | Quien hace el deploy |
| Prueba de restauración | Una base descartable en el Postgres local | Quien hace el backup |

Los scripts están en `tools/backup/` y se corren desde la raíz del repo. Usan `pg_dump`, `pg_restore` y `psql` si están instalados; si no, los del contenedor `postgres` de `docker-compose.yml` (`docker compose up -d postgres`). Desde el contenedor se llega también a la base de Render por su URL.

> El `pg_dump` tiene que ser de la misma versión que el servidor o más nuevo. El contenedor local es PostgreSQL 16: si la base de Render es más nueva, actualizar la imagen de `docker-compose.yml` antes de hacer el backup.

## Backup

```bash
node tools/backup/backup.js                                   # base local
node tools/backup/backup.js --url "<External Database URL>"   # Render
node tools/backup/backup.js --url "<…>" --nombre pre_deploy   # con etiqueta
```

Genera `backend/backups/backup_AAAAMMDD_HHMMSS[_etiqueta].dump` en formato custom de `pg_dump` (comprimido; se pueden restaurar tablas sueltas). La URL externa de Render está en el panel de la base → Connections → External Database URL. No se pega en ningún archivo del repo.

## Probar que se restaura

```bash
node tools/backup/probar-restauracion.js backend/backups/backup_….dump
node tools/backup/probar-restauracion.js <archivo> --comparar-con "<External Database URL>"
```

1. Crea una base nueva `restore_test_<n>` en el Postgres local. Nunca toca la base de trabajo ni la de Render.
2. Restaura el backup ahí (`pg_restore`; los `.sql` viejos de `npm run backup` se cargan con `psql`).
3. Cuenta las filas y calcula una huella (md5) del contenido de cada tabla.
4. Revisa que estén las migraciones de Prisma y avisa si faltan algunas del repo.
5. Compara tabla por tabla con el origen: la base local o la URL que se pase.
6. Borra la base descartable (con `--conservar` la deja para mirarla).

Termina con `RESULTADO: OK` o `RESULTADO: FALLÓ` y la lista de diferencias. Si el origen se modificó entre el backup y la prueba, las diferencias en esas tablas son esperables: para una comparación exacta, hacer los dos pasos seguidos. `--rapido` compara sólo la cantidad de filas, sin la huella.

## Antes de cada deploy que trae una migración

El build de Render corre `prisma migrate deploy` solo. Antes de subir:

1. `node tools/backup/backup.js --url "<Render>" --nombre pre_deploy`
2. `node tools/backup/probar-restauracion.js <ese archivo> --comparar-con "<Render>"`
3. Si da OK, deploy.

## Si hay que restaurar en producción

1. Avisar que el sistema no se use mientras tanto.
2. Hacer un backup del estado actual (aunque esté mal): sirve para recuperar lo cargado después del backup bueno.
3. Opción A, desde el panel de Render: restaurar el backup diario (o, en los planes que lo tienen, a un momento puntual) en una base **nueva** y cambiar `DATABASE_URL` del backend a esa base.
   Opción B, con el archivo manual: crear una base nueva en Render y correr
   `pg_restore --no-owner --no-acl -d "<URL de la base nueva>" backend/backups/<archivo>.dump`, y cambiar `DATABASE_URL`.
4. Reiniciar el backend. Al arrancar, `prisma migrate deploy` aplica las migraciones que falten.
5. Probar el login y una pantalla de cada empresa (la prueba de humo de la sección 2.6).

Nunca restaurar encima de la base en uso y nunca usar `--shadow-database-url` apuntando a una base real (ver `CLAUDE.md`).
