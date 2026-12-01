import { Router } from 'express';
import { auth } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenant';
import { requireAnyRole, ROLES } from '../middleware/requireRole';
import { asyncHandler } from '../lib/asyncHandler';
import {
  uploadFotosBitacora, getBitacora, createParte, updateParte, deleteParte, subirFotos, descargarFoto, borrarFoto,
} from '../controllers/bitacoraArmado.controller';

function fotosMiddleware(req: any, res: any, next: any) {
  uploadFotosBitacora.array('archivos')(req, res, (err: any) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Cada foto puede pesar hasta 10 MB' : err.message ?? 'Error al subir la foto';
      res.status(400).json({ error: msg }); return;
    }
    next();
  });
}

// Bitácora del armado, anidada bajo /api/eventos/:id/bitacora. Como la pestaña
// Operación: ADMIN y OPERADOR cargan, VIEWER mira.
const router = Router({ mergeParams: true });
router.use(auth, tenantMiddleware);

const lectura = requireAnyRole(ROLES.TODOS_MENOS_RESTRINGIDOS);
const carga   = requireAnyRole(ROLES.ADMIN_OPERADOR);

router.get('/',                   lectura, asyncHandler(getBitacora));
router.post('/',                  carga,   asyncHandler(createParte));
router.get('/fotos/:fotoId',      lectura, asyncHandler(descargarFoto));
router.delete('/fotos/:fotoId',   carga,   asyncHandler(borrarFoto));
router.patch('/:parteId',         carga,   asyncHandler(updateParte));
router.delete('/:parteId',        carga,   asyncHandler(deleteParte));
router.post('/:parteId/fotos',    carga,   fotosMiddleware, asyncHandler(subirFotos));

export default router;
