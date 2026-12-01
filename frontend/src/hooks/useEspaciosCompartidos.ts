import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import type {
  EspacioCompartido, ParteEspacio, GastoTipoEspacio,
  GastoMesEspacioResumen, GastoMesEspacio, LineaGastoEspacio, MensajeMesEspacio,
} from '@/types';

const KEY = ['espacios-compartidos'] as const;

// Suma de porcentajes de las partes de un espacio — < 100 es una
// configuración incompleta (se permite guardar, se completa después); > 100
// se bloquea porque no tiene sentido de negocio. Compartido entre la lista
// (badge "Configuración incompleta"), el alta de espacio y el alta/edición de
// parte (ver FIX 7).
export function sumaPartesLabel(suma: number): { texto: string; clase: string; bloquea: boolean } {
  if (suma > 100.01) return { texto: `Suma actual: ${suma}% — excede el 100%`, clase: 'text-destructive', bloquea: true };
  if (suma < 99.99)  return { texto: `Suma actual: ${suma}% — faltan ${Math.round((100 - suma) * 100) / 100}% para completar`, clase: 'text-amber-600', bloquea: false };
  return { texto: '✓ Suma correcta: 100%', clase: 'text-green-700', bloquea: false };
}

// El Calendario y la campanita de notificaciones agregan los vencimientos de
// líneas de gasto (ver calendario.controller.ts GASTO_ESPACIO_VENCE y
// notificaciones.controller.ts) — cualquier mutación que cambie una línea debe
// invalidar esas queries para reflejarse sin recargar.
function invalidateGlobales(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['calendario'] });
  qc.invalidateQueries({ queryKey: ['notificaciones'] });
}

// ── Espacios ──────────────────────────────────────────────────────────────────

export function useEspaciosCompartidos() {
  return useQuery({
    queryKey: KEY,
    queryFn:  () => api.get<EspacioCompartido[]>('/espacios-compartidos').then(r => r.data),
  });
}

export function useEspacioCompartido(id: number | null) {
  return useQuery({
    queryKey: [...KEY, id],
    queryFn:  () => api.get<EspacioCompartido>(`/espacios-compartidos/${id}`).then(r => r.data),
    enabled:  id != null,
  });
}

export interface ParteInput {
  nombre:              string;
  porcentaje:          number;
  empresa_id?:         number | null;
  cuenta_corriente_id?: number | null;
}

export interface EspacioPayload {
  nombre:         string;
  descripcion?:   string | null;
  direccion?:     string | null;
  dia_generacion: number;
  partes:         ParteInput[];
}

export function useCreateEspacio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: EspacioPayload) => api.post<EspacioCompartido>('/espacios-compartidos', data).then(r => r.data),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateEspacio(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Omit<EspacioPayload, 'partes'>> & { activo?: boolean }) =>
      api.put<EspacioCompartido>(`/espacios-compartidos/${id}`, data).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useCerrarEspacio(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { transferir_a?: number | null }) =>
      api.patch<EspacioCompartido>(`/espacios-compartidos/${id}/cerrar`, data).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useGenerarMesActual() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ generados: string[]; mes: number; anio: number }>('/espacios-compartidos/generar-mes-actual').then(r => r.data),
    onSuccess:  () => { qc.invalidateQueries({ queryKey: KEY }); invalidateGlobales(qc); },
  });
}

export function useGenerarMes(espacioId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { mes: number; anio: number }) => api.post<GastoMesEspacio>(`/espacios-compartidos/${espacioId}/generar-mes`, data).then(r => r.data),
    onSuccess:  () => { qc.invalidateQueries({ queryKey: KEY }); invalidateGlobales(qc); },
  });
}

// ── Partes ────────────────────────────────────────────────────────────────────

export function useCreateParte(espacioId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: ParteInput) => api.post<ParteEspacio>(`/espacios-compartidos/${espacioId}/partes`, data).then(r => r.data),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateParte() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<ParteInput> }) => api.put<ParteEspacio>(`/espacios-compartidos/partes/${id}`, data).then(r => r.data),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useRemoveParte() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/espacios-compartidos/partes/${id}`),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

// ── Tipos de gasto fijo ───────────────────────────────────────────────────────

export interface GastoTipoInput {
  nombre:          string;
  monto_estimado:  number;
  dia_vencimiento?: number | null;
  es_fijo?:        boolean;
  partes_iguales?:      boolean;
  pagado_por_parte_id?: number | null;
}

export function useCreateGastoTipo(espacioId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: GastoTipoInput) => api.post<GastoTipoEspacio>(`/espacios-compartidos/${espacioId}/gastos-tipo`, data).then(r => r.data),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateGastoTipo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<GastoTipoInput> & { activo?: boolean } }) =>
      api.put<GastoTipoEspacio>(`/espacios-compartidos/gastos-tipo/${id}`, data).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useRemoveGastoTipo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/espacios-compartidos/gastos-tipo/${id}`),
    onSuccess:  () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

// ── Meses ─────────────────────────────────────────────────────────────────────

export function useMesesEspacio(espacioId: number | null, anio?: number) {
  return useQuery({
    queryKey: [...KEY, espacioId, 'meses', anio],
    queryFn:  () => api.get<GastoMesEspacioResumen[]>(`/espacios-compartidos/${espacioId}/meses`, { params: anio ? { anio } : {} }).then(r => r.data),
    enabled:  espacioId != null,
  });
}

export function useMesDetalle(espacioId: number | null, mes: number, anio: number) {
  return useQuery({
    queryKey: [...KEY, espacioId, 'mes', mes, anio],
    queryFn:  () => api.get<GastoMesEspacio | null>(`/espacios-compartidos/${espacioId}/meses/${mes}/${anio}`).then(r => r.data),
    enabled:  espacioId != null,
  });
}

export function useCerrarMes(espacioId: number, mes: number, anio: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<GastoMesEspacio>(`/espacios-compartidos/${espacioId}/meses/${mes}/${anio}/cerrar`).then(r => r.data),
    onSuccess:  () => qc.invalidateQueries({ queryKey: [...KEY, espacioId] }),
  });
}

// ── Líneas ────────────────────────────────────────────────────────────────────

export interface LineaManualInput {
  nombre:            string;
  monto_real:        number;
  fecha_vencimiento?: string | null;
  partes_iguales?:      boolean;
  pagado_por_parte_id?: number | null;
}

export function useMensajeMes(espacioId: number, mes: number, anio: number, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, espacioId, 'mensaje', mes, anio],
    queryFn:  () => api.get<MensajeMesEspacio | null>(`/espacios-compartidos/${espacioId}/meses/${mes}/${anio}/mensaje`).then(r => r.data),
    enabled,
  });
}

export function useAgregarLineaManual(espacioId: number, mes: number, anio: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: LineaManualInput) => api.post<LineaGastoEspacio>(`/espacios-compartidos/${espacioId}/meses/${mes}/${anio}/lineas`, data).then(r => r.data),
    onSuccess:  () => { qc.invalidateQueries({ queryKey: [...KEY, espacioId] }); invalidateGlobales(qc); },
  });
}

export function useUpdateLinea(espacioId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<LineaManualInput> & { notas?: string | null } }) =>
      api.put<LineaGastoEspacio>(`/espacios-compartidos/lineas/${id}`, data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [...KEY, espacioId] }); invalidateGlobales(qc); },
  });
}

export function usePagarLinea(espacioId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fecha_pago, comprobante }: { id: number; fecha_pago: string; comprobante?: File }) => {
      const fd = new FormData();
      fd.append('fecha_pago', fecha_pago);
      if (comprobante) fd.append('comprobante', comprobante);
      return api.patch<LineaGastoEspacio>(`/espacios-compartidos/lineas/${id}/pagar`, fd).then(r => r.data);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: [...KEY, espacioId] }); qc.invalidateQueries({ queryKey: KEY }); invalidateGlobales(qc); },
  });
}

export function useRemoveLinea(espacioId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/espacios-compartidos/lineas/${id}`),
    onSuccess:  () => { qc.invalidateQueries({ queryKey: [...KEY, espacioId] }); invalidateGlobales(qc); },
  });
}

export function comprobanteLineaUrl(lineaId: number): string {
  const base = (api.defaults.baseURL ?? '').replace(/\/$/, '');
  return `${base}/espacios-compartidos/lineas/${lineaId}/comprobante`;
}
