import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Camera, CheckCircle2, Circle, Clock, Copy, Download, Loader2, NotebookPen, Pencil, Plus, Trash2, Users, X,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Miniatura, useBlobAdjunto, hoyISO } from '@/components/novedades/novedadesUi';
import { prepararArchivo } from '@/hooks/useNovedades';
import {
  bitacoraKey, rutaFotoBitacora, useBitacoraArmado, useBorrarFotoParte, useDeleteParte, useGuardarParte, useSubirFotosParte,
  type PartePayload,
} from '@/hooks/useBitacoraArmado';
import { useUpdateTarea } from '@/hooks/useOperacion';
import { cn, getApiErrorMessage } from '@/lib/utils';
import type { DiaBitacora, EstadoTarea, FotoBitacora, ParteBitacora } from '@/types';
import { SIGUIENTE_ESTADO } from '../Operacion/constantes';

// Pestaña "Bitácora" (DOS57): qué se armó cada día del evento, con fotos — lo
// que hoy llega por el grupo de WhatsApp de cada evento (relevamiento de Flor).
// Un día por tarjeta, del montaje al desmontaje: las tareas del cronograma de
// ese día, la cuadrilla y los partes cargados.

const ESTADO_ICONO: Record<EstadoTarea, typeof Circle> = { PENDIENTE: Circle, EN_CURSO: Clock, HECHA: CheckCircle2 };
const ESTADO_COLOR: Record<EstadoTarea, string> = { PENDIENTE: 'text-gray-400', EN_CURSO: 'text-amber-600', HECHA: 'text-green-600' };
const FASE_COLOR: Record<string, string> = {
  VIAJE_IDA: 'bg-sky-100 text-sky-800', MONTAJE: 'bg-amber-100 text-amber-800', EVENTO: 'bg-violet-100 text-violet-800',
  DESMONTAJE: 'bg-orange-100 text-orange-800', VIAJE_VUELTA: 'bg-sky-100 text-sky-800',
};
const ARMADO = ['MONTAJE', 'EVENTO', 'DESMONTAJE'];

const inputCls = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring';
const labelCls = 'mb-1 block text-xs font-medium text-muted-foreground';

const fechaLarga = (iso: string) => {
  const s = new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-AR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const etiquetaFase = (d: DiaBitacora) =>
  d.fase_label ? `${d.fase_label}${d.numero && d.numero.de > 1 ? ` ${d.numero.n}/${d.numero.de}` : ''}` : null;

// Texto listo para pegar en el grupo del evento o mandarle al cliente
function resumenTexto(nombre: string, d: DiaBitacora) {
  const l = [`*${nombre}* — ${fechaLarga(d.fecha)}${etiquetaFase(d) ? ` (${etiquetaFase(d)})` : ''}`];
  for (const p of d.partes) {
    l.push('', `Se armó: ${p.avance}`);
    if (p.pendiente) l.push(`Queda pendiente: ${p.pendiente}`);
    if (p.observaciones) l.push(`Observaciones: ${p.observaciones}`);
  }
  const hechas = d.tareas.filter(t => t.estado === 'HECHA').length;
  if (d.tareas.length) l.push('', `Tareas del día: ${hechas}/${d.tareas.length} hechas`);
  if (d.cuadrilla.length) l.push(`Cuadrilla: ${d.cuadrilla.length} persona${d.cuadrilla.length === 1 ? '' : 's'}`);
  return l.join('\n');
}

export default function BitacoraTab({ eventoId, canEdit }: { eventoId: number; canEdit: boolean }) {
  const { data, isLoading } = useBitacoraArmado(eventoId);
  const [dialog, setDialog] = useState<{ parte?: ParteBitacora; fecha?: string } | null>(null);
  const [soloConParte, setSoloConParte] = useState(false);
  const hoyRef = useRef<HTMLDivElement>(null);

  // Al abrir, centrar el día de hoy si el evento está en curso
  const hayHoy = !!data?.dias.some(d => d.es_hoy);
  useEffect(() => {
    if (hayHoy) hoyRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [hayHoy]);

  if (isLoading || !data) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Cargando bitácora…</p>;
  }

  const { evento, dias, resumen } = data;
  const visibles = soloConParte ? dias.filter(d => d.partes.length > 0) : dias;
  // Fecha sugerida para un parte nuevo: hoy si es un día del evento; si no, el último día ya pasado
  const fechaSugerida = dias.find(d => d.es_hoy)?.fecha ?? [...dias].reverse().find(d => d.pasado)?.fecha ?? hoyISO();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-1.5 text-base font-semibold"><NotebookPen size={18} /> Bitácora del armado</h3>
        <span className="text-xs text-muted-foreground">
          {resumen.partes} parte{resumen.partes === 1 ? '' : 's'} · {resumen.fotos} foto{resumen.fotos === 1 ? '' : 's'}
        </span>
        {resumen.sin_parte > 0 && (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
            {resumen.sin_parte} día{resumen.sin_parte === 1 ? '' : 's'} de armado sin parte
          </span>
        )}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={soloConParte} onChange={e => setSoloConParte(e.target.checked)} /> Sólo días con parte
        </label>
        {canEdit && (
          <Button size="sm" onClick={() => setDialog({ fecha: fechaSugerida })}>
            <Plus size={14} className="mr-1" /> Cargar parte
          </Button>
        )}
      </div>

      {!evento.fecha_inicio && (
        <p className="flex items-start gap-1.5 rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          El evento no tiene fecha de inicio: cargala (y los días de montaje y desmontaje) en Editar evento para ver los días del armado.
        </p>
      )}

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {soloConParte ? 'Todavía no hay partes cargados.' : 'No hay días para mostrar.'}
        </p>
      ) : (
        <div className="space-y-3">
          {visibles.map(d => (
            <div key={d.fecha} ref={d.es_hoy ? hoyRef : undefined} className="scroll-mt-20">
              <DiaCard
                eventoId={eventoId} eventoNombre={evento.nombre} dia={d} canEdit={canEdit}
                onNuevo={() => setDialog({ fecha: d.fecha })}
                onEditar={p => setDialog({ parte: p })}
              />
            </div>
          ))}
        </div>
      )}

      {dialog && (
        <ParteDialog eventoId={eventoId} parte={dialog.parte} fecha={dialog.fecha} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function DiaCard({ eventoId, eventoNombre, dia, canEdit, onNuevo, onEditar }: {
  eventoId: number; eventoNombre: string; dia: DiaBitacora; canEdit: boolean;
  onNuevo: () => void; onEditar: (p: ParteBitacora) => void;
}) {
  const qc = useQueryClient();
  const updTarea = useUpdateTarea(eventoId);
  const [copiado, setCopiado] = useState(false);
  const faltaParte = dia.pasado && dia.partes.length === 0 && !!dia.fase && ARMADO.includes(dia.fase);
  const futuro = !dia.pasado && !dia.es_hoy;
  const hechas = dia.tareas.filter(t => t.estado === 'HECHA').length;

  const avanzar = (id: number, estado: EstadoTarea) =>
    updTarea.mutate({ id, data: { estado: SIGUIENTE_ESTADO[estado] } }, { onSuccess: () => qc.invalidateQueries({ queryKey: bitacoraKey(eventoId) }) });

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(resumenTexto(eventoNombre, dia));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* sin permiso de portapapeles: no hace nada */ }
  };

  return (
    <div className={cn('rounded-lg border bg-white', dia.es_hoy ? 'border-primary ring-1 ring-primary/30' : 'border-border', futuro && 'opacity-80')}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <span className="font-semibold">{fechaLarga(dia.fecha)}</span>
        {etiquetaFase(dia) && (
          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', FASE_COLOR[dia.fase ?? ''] ?? 'bg-gray-100 text-gray-700')}>{etiquetaFase(dia)}</span>
        )}
        {dia.es_hoy && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">Hoy</span>}
        {faltaParte && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">Sin parte</span>}
        <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground" title={dia.cuadrilla.join('\n') || 'Sin cuadrilla cargada en el Parte diario ni en jornadas'}>
          <Users size={13} /> {dia.cuadrilla.length}
        </span>
        {dia.partes.length > 0 && (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={copiar} title="Copiar el resumen del día para mandarlo por WhatsApp">
            <Copy size={13} className="mr-1" /> {copiado ? 'Copiado' : 'Copiar'}
          </Button>
        )}
        {canEdit && !futuro && (
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onNuevo}>
            <Plus size={13} className="mr-1" /> Parte
          </Button>
        )}
      </div>

      <div className="grid gap-3 p-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Tareas del cronograma */}
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Tareas del día {dia.tareas.length > 0 && <span className="normal-case">· {hechas}/{dia.tareas.length} hechas</span>}
          </p>
          {dia.tareas.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sin tareas en el cronograma.</p>
          ) : (
            <ul className="space-y-1">
              {dia.tareas.map(t => {
                const Icono = ESTADO_ICONO[t.estado];
                return (
                  <li key={t.id} className="flex items-start gap-1.5 text-sm">
                    <button
                      type="button" disabled={!canEdit || updTarea.isPending}
                      onClick={() => avanzar(t.id, t.estado)}
                      className={cn('mt-0.5 shrink-0', ESTADO_COLOR[t.estado], canEdit && 'hover:opacity-70')}
                      title={canEdit ? 'Cambiar estado' : undefined}
                    >
                      <Icono size={15} />
                    </button>
                    <span className={cn('min-w-0', t.estado === 'HECHA' && 'text-muted-foreground line-through')}>
                      {t.hora && <span className="mr-1 tabular-nums text-muted-foreground">{t.hora}</span>}
                      {t.actividad}
                      {t.rubro && <span className="ml-1 text-xs text-muted-foreground">· {t.rubro}</span>}
                      {t.responsable && <span className="ml-1 text-xs text-muted-foreground">· {t.responsable}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Partes */}
        <div className="min-w-0 space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Qué se armó</p>
          {dia.partes.length === 0 ? (
            <p className={cn('text-xs', faltaParte ? 'text-red-700' : 'text-muted-foreground')}>
              {futuro ? 'Todavía no llegó.' : faltaParte ? 'Nadie cargó lo que se armó este día.' : 'Sin parte.'}
            </p>
          ) : (
            dia.partes.map(p => <ParteItem key={p.id} eventoId={eventoId} parte={p} canEdit={canEdit} onEditar={() => onEditar(p)} />)
          )}
        </div>
      </div>
    </div>
  );
}

function ParteItem({ eventoId, parte, canEdit, onEditar }: { eventoId: number; parte: ParteBitacora; canEdit: boolean; onEditar: () => void }) {
  const borrar = useDeleteParte(eventoId);
  const subir = useSubirFotosParte(eventoId);
  const quitarFoto = useBorrarFotoParte(eventoId);
  const [foto, setFoto] = useState<FotoBitacora | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const agregar = async (lista: FileList | null) => {
    if (!lista?.length) return;
    setError(null);
    try {
      const archivos = await Promise.all(Array.from(lista).map(prepararArchivo));
      await subir.mutateAsync({ id: parte.id, archivos });
    } catch (e) { setError(getApiErrorMessage(e)); }
  };

  return (
    <div className="rounded-md border border-border bg-[var(--bg-secondary)] p-2.5 text-sm">
      <p className="whitespace-pre-wrap">{parte.avance}</p>
      {parte.pendiente && (
        <p className="mt-1.5 whitespace-pre-wrap rounded bg-amber-50 px-2 py-1 text-xs text-amber-900"><b>Queda pendiente:</b> {parte.pendiente}</p>
      )}
      {parte.observaciones && (
        <p className="mt-1.5 whitespace-pre-wrap text-xs text-muted-foreground"><b>Observaciones:</b> {parte.observaciones}</p>
      )}

      {(parte.fotos.length > 0 || canEdit) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {parte.fotos.map(f => (
            <Miniatura key={f.id} id={f.id} mime={f.mime} nombre={f.nombre} ruta={rutaFotoBitacora(eventoId, f.id)} className="h-16 w-16" onClick={() => setFoto(f)} />
          ))}
          {canEdit && (
            <>
              <button
                type="button" onClick={() => fileRef.current?.click()} disabled={subir.isPending}
                className="flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border text-[10px] text-muted-foreground hover:bg-white"
              >
                {subir.isPending ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />} Fotos
              </button>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { agregar(e.target.files); e.target.value = ''; }} />
            </>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
        {parte.reportado_por && <span>Reportó {parte.reportado_por}</span>}
        {parte.cargado_por && <span>· Cargó {parte.cargado_por}</span>}
        {canEdit && (
          <span className="ml-auto flex gap-1">
            <button type="button" className="rounded p-1 hover:bg-white" onClick={onEditar} title="Editar"><Pencil size={13} /></button>
            <button
              type="button" className="rounded p-1 text-red-600 hover:bg-white" title="Eliminar"
              onClick={() => { if (window.confirm('¿Eliminar este parte de la bitácora?')) borrar.mutate(parte.id); }}
            ><Trash2 size={13} /></button>
          </span>
        )}
      </div>

      {foto && (
        <VisorFoto
          eventoId={eventoId} foto={foto} onClose={() => setFoto(null)}
          onQuitar={canEdit ? async () => { await quitarFoto.mutateAsync(foto.id); setFoto(null); } : undefined}
        />
      )}
    </div>
  );
}

function VisorFoto({ eventoId, foto, onClose, onQuitar }: { eventoId: number; foto: FotoBitacora; onClose: () => void; onQuitar?: () => void }) {
  const { url } = useBlobAdjunto(foto.id, true, rutaFotoBitacora(eventoId, foto.id));
  const esImagen = foto.mime.startsWith('image/');
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle className="truncate pr-6 text-sm">{foto.nombre}</DialogTitle></DialogHeader>
        {!url
          ? <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>
          : esImagen
            ? <img src={url} alt={foto.nombre} className="max-h-[70dvh] w-full rounded-lg object-contain" />
            : <iframe src={url} title={foto.nombre} className="h-[70dvh] w-full rounded-lg border" />}
        <div className="flex justify-between gap-2">
          {onQuitar
            ? <Button variant="ghost" className="text-red-600" onClick={() => { if (window.confirm('¿Quitar esta foto?')) onQuitar(); }}><Trash2 size={15} className="mr-1.5" /> Quitar</Button>
            : <span />}
          {url && <a href={url} download={foto.nombre}><Button variant="outline"><Download size={15} className="mr-1.5" /> Descargar</Button></a>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ParteDialog({ eventoId, parte, fecha, onClose }: { eventoId: number; parte?: ParteBitacora; fecha?: string; onClose: () => void }) {
  const guardar = useGuardarParte(eventoId);
  const subir = useSubirFotosParte(eventoId);
  const [f, setF] = useState<PartePayload>(() => ({
    fecha:         parte?.fecha ?? fecha ?? hoyISO(),
    avance:        parte?.avance ?? '',
    pendiente:     parte?.pendiente ?? '',
    observaciones: parte?.observaciones ?? '',
    reportado_por: parte?.reportado_por ?? '',
  }));
  const [fotos, setFotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof PartePayload>(k: K, v: PartePayload[K]) => setF(p => ({ ...p, [k]: v }));

  const agregarFotos = async (lista: FileList | null) => {
    if (!lista?.length) return;
    setPreparando(true);
    const preparadas = await Promise.all(Array.from(lista).map(prepararArchivo));
    setFotos(p => [...p, ...preparadas].slice(0, 20));
    setPreparando(false);
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const p = await guardar.mutateAsync({ ...f, id: parte?.id });
      if (fotos.length) await subir.mutateAsync({ id: p.id, archivos: fotos });
      onClose();
    } catch (err) { setError(getApiErrorMessage(err)); }
  };

  const ocupado = guardar.isPending || subir.isPending || preparando;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{parte ? 'Editar parte de la bitácora' : 'Parte del día'}</DialogTitle></DialogHeader>
        <form onSubmit={enviar} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelCls}>Día</span>
              <input type="date" className={inputCls} value={f.fecha} onChange={e => set('fecha', e.target.value)} required />
            </label>
            <label className="block">
              <span className={labelCls}>Lo reportó (opcional)</span>
              <input className={inputCls} value={f.reportado_por ?? ''} onChange={e => set('reportado_por', e.target.value)} placeholder="Ej. el coordinador en el predio" />
            </label>
          </div>
          <label className="block">
            <span className={labelCls}>Qué se armó</span>
            <textarea className={cn(inputCls, 'min-h-24')} value={f.avance} onChange={e => set('avance', e.target.value)} placeholder="Ej. Piso del escenario completo y la mitad del techo" required autoFocus />
          </label>
          <label className="block">
            <span className={labelCls}>Qué quedó pendiente (opcional)</span>
            <textarea className={cn(inputCls, 'min-h-16')} value={f.pendiente ?? ''} onChange={e => set('pendiente', e.target.value)} placeholder="Lo que pasa para mañana" />
          </label>
          <label className="block">
            <span className={labelCls}>Observaciones (opcional)</span>
            <textarea className={cn(inputCls, 'min-h-16')} value={f.observaciones ?? ''} onChange={e => set('observaciones', e.target.value)} placeholder="Clima, demoras, cambios en el plano, faltantes" />
          </label>

          {!parte && (
            <div>
              <span className={labelCls}>Fotos (opcional)</span>
              <div className="flex flex-wrap gap-1.5">
                {fotos.map((a, i) => (
                  <span key={i} className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                    <span className="max-w-40 truncate">{a.name}</span>
                    <button type="button" onClick={() => setFotos(p => p.filter((_, j) => j !== i))} aria-label="Quitar"><X size={12} /></button>
                  </span>
                ))}
                <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={preparando}>
                  {preparando ? <Loader2 size={14} className="mr-1 animate-spin" /> : <Camera size={14} className="mr-1" />} Agregar fotos
                </Button>
                <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { agregarFotos(e.target.files); e.target.value = ''; }} />
              </div>
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">
            Si algo salió mal (rotura, faltante, accidente), cargalo además como novedad: así le llega el aviso a quien corresponde.
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={ocupado}>{ocupado && <Loader2 size={14} className="mr-1 animate-spin" />} Guardar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
