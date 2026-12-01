import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { operacionKey } from './useOperacion';
import type { BitacoraArmado, ParteBitacora } from '@/types';

// Bitácora del armado (pestaña del evento). Ver backend controllers/bitacoraArmado.controller.ts.

export const bitacoraKey = (eventoId: number) => ['bitacora-armado', eventoId] as const;

export function useBitacoraArmado(eventoId: number) {
  return useQuery<BitacoraArmado>({
    queryKey: bitacoraKey(eventoId),
    queryFn:  () => api.get(`/eventos/${eventoId}/bitacora`).then(r => r.data),
  });
}

export interface PartePayload {
  fecha:          string;
  avance:         string;
  pendiente?:     string | null;
  observaciones?: string | null;
  reportado_por?: string | null;
}

function useInvalidar(eventoId: number) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: bitacoraKey(eventoId) });
    qc.invalidateQueries({ queryKey: operacionKey(eventoId) });
  };
}

export function useGuardarParte(eventoId: number) {
  const inv = useInvalidar(eventoId);
  return useMutation<ParteBitacora, Error, PartePayload & { id?: number }>({
    mutationFn: ({ id, ...data }) =>
      (id ? api.patch(`/eventos/${eventoId}/bitacora/${id}`, data) : api.post(`/eventos/${eventoId}/bitacora`, data)).then(r => r.data),
    onSuccess: () => inv(),
  });
}

export function useDeleteParte(eventoId: number) {
  const inv = useInvalidar(eventoId);
  return useMutation({
    mutationFn: (id: number) => api.delete(`/eventos/${eventoId}/bitacora/${id}`),
    onSuccess:  () => inv(),
  });
}

export function useSubirFotosParte(eventoId: number) {
  const inv = useInvalidar(eventoId);
  return useMutation({
    mutationFn: ({ id, archivos }: { id: number; archivos: File[] }) => {
      const f = new FormData();
      archivos.forEach(a => f.append('archivos', a));
      return api.post(`/eventos/${eventoId}/bitacora/${id}/fotos`, f);
    },
    onSuccess: () => inv(),
  });
}

export function useBorrarFotoParte(eventoId: number) {
  const inv = useInvalidar(eventoId);
  return useMutation({
    mutationFn: (fotoId: number) => api.delete(`/eventos/${eventoId}/bitacora/fotos/${fotoId}`),
    onSuccess:  () => inv(),
  });
}

export const rutaFotoBitacora = (eventoId: number, fotoId: number) => `/eventos/${eventoId}/bitacora/fotos/${fotoId}`;
