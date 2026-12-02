import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import type { AmbitoArchivo, ArchivoRepo, ResumenArchivos } from '@/types';

// Repositorio de archivos. Ver backend controllers/archivos.controller.ts.

const KEY = ['archivos'] as const;

export interface FiltrosArchivos {
  ambito?:     AmbitoArchivo;
  entidad_id?: number | null;   // con ámbito: una carpeta puntual
  q?:          string;
  categoria?:  string;
}

export function useArchivos(f: FiltrosArchivos, enabled = true) {
  return useQuery<ArchivoRepo[]>({
    queryKey: [...KEY, 'lista', f],
    queryFn:  () => api.get('/archivos', { params: { ...f, entidad_id: f.entidad_id ?? undefined } }).then(r => r.data),
    enabled,
  });
}

export function useResumenArchivos() {
  return useQuery<ResumenArchivos>({
    queryKey:  [...KEY, 'resumen'],
    queryFn:   () => api.get('/archivos/resumen').then(r => r.data),
    staleTime: 60_000,
  });
}

function useInvalidar() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
}

export interface DatosArchivo {
  ambito:       AmbitoArchivo;
  entidad_id:   number | null;
  categoria:    string;
  descripcion?: string | null;
  confidencial: boolean;
}

export function useSubirArchivos() {
  const inv = useInvalidar();
  return useMutation({
    mutationFn: ({ archivos, onProgreso, ...d }: DatosArchivo & { archivos: File[]; onProgreso?: (pct: number) => void }) => {
      const f = new FormData();
      f.append('ambito', d.ambito);
      if (d.entidad_id) f.append('entidad_id', String(d.entidad_id));
      f.append('categoria', d.categoria);
      if (d.descripcion) f.append('descripcion', d.descripcion);
      f.append('confidencial', String(d.confidencial));
      archivos.forEach(a => f.append('archivos', a));
      return api.post<{ subidos: number; repetidos: string[] }>('/archivos', f, {
        onUploadProgress: e => { if (onProgreso && e.total) onProgreso(Math.round((e.loaded / e.total) * 100)); },
      }).then(r => r.data);
    },
    onSuccess: () => inv(),
  });
}

export function useCrearEnlace() {
  const inv = useInvalidar();
  return useMutation({
    mutationFn: (d: DatosArchivo & { nombre: string; url: string }) => api.post('/archivos/enlace', d).then(r => r.data),
    onSuccess:  () => inv(),
  });
}

export function useUpdateArchivo() {
  const inv = useInvalidar();
  return useMutation({
    mutationFn: ({ id, ...d }: { id: number; nombre?: string; categoria?: string; descripcion?: string | null; confidencial?: boolean }) =>
      api.patch(`/archivos/${id}`, d).then(r => r.data),
    onSuccess: () => inv(),
  });
}

export function useDeleteArchivo() {
  const inv = useInvalidar();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/archivos/${id}`),
    onSuccess:  () => inv(),
  });
}

export const rutaContenidoArchivo = (id: number) => `/archivos/${id}/contenido`;

// Descarga con la cookie de sesión (axios + blob), con el nombre original
export async function descargarArchivo(a: Pick<ArchivoRepo, 'id' | 'nombre'>) {
  const r = await api.get(`${rutaContenidoArchivo(a.id)}?descargar=1`, { responseType: 'blob' });
  const url = URL.createObjectURL(r.data as Blob);
  const link = document.createElement('a');
  link.href = url; link.download = a.nombre;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
