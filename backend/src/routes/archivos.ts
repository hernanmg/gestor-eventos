import { Router } from 'express';
import { auth } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenant';
import { requireAnyRole, ROLES } from '../middleware/requireRole';
import { asyncHandler } from '../lib/asyncHandler';
import {
  uploadArchivos, listArchivos, resumenArchivos, subirArchivos, crearEnlace, updateArchivo, deleteArchivo, descargarArchivo,
} from '../controllers/archivos.controller';

function archivosMiddleware(req: any, res: any, next: any) {
  uploadArchivos.array('archivos')(req, res, (err: any) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Cada archivo puede pesar hasta 25 MB: para videos más grandes, cargá el enlace'
        : err.code === 'LIMIT_FILE_COUNT' ? 'Se pueden subir hasta 10 archivos por vez'
        : err.message ?? 'Error al subir el archivo';
      res.status(400).json({ error: msg }); return;
    }
    next();
  });
}

// Repositorio de archivos: ADMIN y OPERADOR suben, VIEWER mira. Lo
// confidencial lo filtra el controller (sólo ADMIN y quien lo subió).
const router = Router();
router.use(auth, tenantMiddleware);

const lectura = requireAnyRole(ROLES.TODOS_MENOS_RESTRINGIDOS);
const carga   = requireAnyRole(ROLES.ADMIN_OPERADOR);

router.get('/',               lectura, asyncHandler(listArchivos));
router.get('/resumen',        lectura, asyncHandler(resumenArchivos));
router.post('/',              carga,   archivosMiddleware, asyncHandler(subirArchivos));
router.post('/enlace',        carga,   asyncHandler(crearEnlace));
router.get('/:id/contenido',  lectura, asyncHandler(descargarArchivo));
router.patch('/:id',          carga,   asyncHandler(updateArchivo));
router.delete('/:id',         carga,   asyncHandler(deleteArchivo));

export default router;
