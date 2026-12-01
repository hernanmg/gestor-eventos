import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, MessageCircle, Phone, RotateCcw, Send, Undo2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useMarcarAvisado } from '@/hooks/useParteDiario';
import { cn, getApiErrorMessage } from '@/lib/utils';
import type { AsignacionDiaria, ParteDiario } from '@/types';

// "Avisar tareas" del Parte diario: reemplaza la captura de pantalla que Jazmín
// manda al grupo (relevamiento: muchos no pueden abrir el PDF, y los
// extranjeros no están en el grupo de todos). A cada persona le arma su
// mensaje y lo abre en WhatsApp con el teléfono del legajo; queda marcado a
// quién se le avisó y con qué texto, así se ve si la tarea cambió después.
// No manda nada solo: el envío lo hace quien toca el botón, desde su WhatsApp.

const fechaLarga = (iso: string) => {
  const s = new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-AR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  return s;
};

const nombreCorto = (a: AsignacionDiaria) => a.empleado.apodo?.trim() || a.empleado.nombre.split(' ')[0] || a.empleado.apellido;
const nombreCompleto = (a: AsignacionDiaria) => `${a.empleado.apellido}, ${a.empleado.nombre}`.replace(/^, /, '');
const vehiculo = (a: AsignacionDiaria) => a.camion ? (a.camion.descripcion ? `${a.camion.codigo} (${a.camion.descripcion})` : a.camion.codigo) : a.vehiculo_texto;

// Número para wa.me (Argentina): 549 + código de área + número, sin 0 ni 15.
// Devuelve null si no se puede armar un número de 10 dígitos.
export function telefonoWhatsApp(tel: string | null | undefined): string | null {
  if (!tel) return null;
  let d = tel.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('549')) d = d.slice(3);
  else if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  // "11 15 1234-5678": el 15 va después del código de área (2 a 4 dígitos)
  if (d.length === 12) {
    for (const area of [2, 3, 4]) {
      if (d.slice(area, area + 2) === '15') { d = d.slice(0, area) + d.slice(area + 2); break; }
    }
  }
  return d.length === 10 ? `549${d}` : null;
}

// Con quién va: los que comparten vehículo o, si no hay vehículo, el mismo evento y lugar
function companeros(a: AsignacionDiaria, todos: AsignacionDiaria[]) {
  const v = a.camion_id ?? a.vehiculo_texto?.trim().toLowerCase();
  return todos.filter(o => o.id !== a.id && (
    v ? (o.camion_id ?? o.vehiculo_texto?.trim().toLowerCase()) === v
      : (!!a.evento_id && o.evento_id === a.evento_id && (o.lugar ?? '') === (a.lugar ?? ''))
  ));
}

export function mensajePersona(a: AsignacionDiaria, todos: AsignacionDiaria[], fecha: string) {
  const l = [`Hola ${nombreCorto(a)}! Tu tarea del ${fechaLarga(fecha)}:`];
  if (a.hora_ingreso) l.push(`• Ingreso: ${a.hora_ingreso}`);
  if (a.lugar) l.push(`• Lugar: ${a.lugar}`);
  if (a.tarea) l.push(`• Tarea: ${a.tarea}`);
  if (a.evento) l.push(`• Evento: ${a.evento.nombre}`);
  if (vehiculo(a)) l.push(`• Vehículo: ${vehiculo(a)}`);
  const con = companeros(a, todos);
  if (con.length) l.push(`• Vas con: ${con.map(nombreCorto).join(', ')}`);
  if (l.length === 1) l.push('• Presentate en el depósito, ahí te dan la tarea.');
  l.push('', 'Si hay cambios te avisamos por acá.');
  return l.join('\n');
}

function textoGrupo(parte: ParteDiario, asignados: AsignacionDiaria[], fecha: string, seccion?: string) {
  const fechaTxt = fechaLarga(fecha);
  const l = [`*PARTE DIARIO — ${fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1)}*`];
  if (parte.titulo) l.push(parte.titulo);
  const secciones = [...new Set(asignados.map(a => a.seccion ?? 'Sin sección'))].filter(s => !seccion || s === seccion);
  for (const s of secciones) {
    l.push('', `*${s}*`);
    for (const a of asignados.filter(x => (x.seccion ?? 'Sin sección') === s)) {
      const partes = [a.hora_ingreso, nombreCompleto(a), a.lugar, a.tarea, a.evento?.nombre, vehiculo(a)].filter(Boolean);
      l.push(`• ${partes.join(' — ')}`);
    }
  }
  if (parte.notas) l.push('', parte.notas);
  return l.join('\n');
}

type Estado = 'SIN_AVISAR' | 'AVISADO' | 'CAMBIO';

export default function AvisarTareasDialog({ open, onClose, parte, fecha }: {
  open: boolean; onClose: () => void; parte: ParteDiario; fecha: string;
}) {
  const marcar = useMarcarAvisado(fecha);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const asignados = useMemo(() => parte.asignaciones.filter(a => a.estado === 'ASIGNADO'), [parte.asignaciones]);
  const filas = useMemo(() => asignados.map(a => {
    const texto = mensajePersona(a, asignados, fecha);
    const estado: Estado = !a.avisado_at ? 'SIN_AVISAR' : a.avisado_texto === texto ? 'AVISADO' : 'CAMBIO';
    return { a, texto, tel: telefonoWhatsApp(a.empleado.telefono), estado };
  }), [asignados, fecha]);

  const pendientes = filas.filter(f => f.estado !== 'AVISADO');
  const siguiente = pendientes.find(f => f.tel);
  const secciones = [...new Set(asignados.map(a => a.seccion ?? 'Sin sección'))];

  const copiarTexto = async (clave: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(clave);
      setTimeout(() => setCopiado(c => (c === clave ? null : c)), 2000);
      return true;
    } catch {
      setError('El navegador no dejó copiar. Probá de nuevo.');
      return false;
    }
  };

  const marcarFila = (id: number, texto: string | null) =>
    marcar.mutate({ parteId: parte.id, id, texto }, { onError: e => setError(getApiErrorMessage(e)) });

  // Abre WhatsApp con el mensaje y lo marca como avisado (el envío lo confirma la persona en WhatsApp)
  const enviar = (f: (typeof filas)[number]) => {
    if (!f.tel) return;
    window.open(`https://wa.me/${f.tel}?text=${encodeURIComponent(f.texto)}`, '_blank', 'noopener');
    marcarFila(f.a.id, f.texto);
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle>Avisar tareas del {fechaLarga(fecha)}</DialogTitle></DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--bg-secondary)] px-3 py-2 text-sm">
            <span><b>{filas.length - pendientes.length}</b> de {filas.length} avisados</span>
            {filas.some(f => f.estado === 'CAMBIO') && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                {filas.filter(f => f.estado === 'CAMBIO').length} con cambios después del aviso
              </span>
            )}
            {siguiente && (
              <Button size="sm" className="ml-auto" onClick={() => enviar(siguiente)}>
                <Send size={13} className="mr-1.5" /> Avisar a {nombreCorto(siguiente.a)}
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Para el grupo, en texto:</span>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => copiarTexto('grupo', textoGrupo(parte, asignados, fecha))}>
              {copiado === 'grupo' ? <Check size={12} className="mr-1" /> : <Copy size={12} className="mr-1" />} Todo el parte
            </Button>
            {secciones.length > 1 && secciones.map(s => (
              <Button key={s} size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => copiarTexto(`s-${s}`, textoGrupo(parte, asignados, fecha, s))}>
                {copiado === `s-${s}` ? <Check size={12} className="mr-1" /> : <Copy size={12} className="mr-1" />} {s}
              </Button>
            ))}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          {filas.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No hay personas asignadas en este parte.</p>
          ) : (
            <ul className="max-h-[55dvh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {filas.map(f => (
                <li key={f.a.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{nombreCompleto(f.a)}</span>
                      <EstadoChip estado={f.estado} at={f.a.avisado_at} />
                    </div>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Phone size={11} />
                      {f.a.empleado.telefono
                        ? (f.tel ? f.a.empleado.telefono : <span className="text-amber-700">{f.a.empleado.telefono} (no parece un celular válido)</span>)
                        : <span>Sin teléfono en el legajo · <Link to="/rrhh" className="underline">cargarlo en RRHH → Empleados</Link></span>}
                    </p>
                    <pre className="mt-1 whitespace-pre-wrap font-sans text-xs text-muted-foreground">{f.texto}</pre>
                  </div>
                  <div className="flex shrink-0 gap-1.5 sm:flex-col">
                    <Button size="sm" className={cn('h-8', f.estado === 'AVISADO' && 'opacity-70')} variant={f.estado === 'AVISADO' ? 'outline' : 'default'} disabled={!f.tel} onClick={() => enviar(f)} title={f.tel ? 'Abre WhatsApp con el mensaje' : 'Falta un celular válido en el legajo'}>
                      <MessageCircle size={13} className="mr-1.5" /> {f.estado === 'AVISADO' ? 'Reenviar' : 'WhatsApp'}
                    </Button>
                    <Button
                      size="sm" variant="outline" className="h-8"
                      onClick={async () => { if (await copiarTexto(`p-${f.a.id}`, f.texto)) marcarFila(f.a.id, f.texto); }}
                    >
                      {copiado === `p-${f.a.id}` ? <Check size={13} className="mr-1.5" /> : <Copy size={13} className="mr-1.5" />} Copiar
                    </Button>
                    {f.a.avisado_at && (
                      <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => marcarFila(f.a.id, null)} title="Marcar como no avisado">
                        <Undo2 size={13} className="mr-1" /> Desmarcar
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[11px] text-muted-foreground">
            WhatsApp se abre con el mensaje escrito: hay que tocar enviar. Al abrirlo (o al copiar) la persona queda como avisada.
            Si después cambiás su tarea, aparece "Cambió después del aviso" para volver a mandarlo.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EstadoChip({ estado, at }: { estado: Estado; at: string | null }) {
  const hora = at ? new Date(at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
  if (estado === 'AVISADO') return <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800">Avisado {hora}</span>;
  if (estado === 'CAMBIO') return <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800"><RotateCcw size={10} /> Cambió después del aviso</span>;
  return <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700">Sin avisar</span>;
}
