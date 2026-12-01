import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, RotateCcw } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useMensajeMes } from '@/hooks/useEspaciosCompartidos';
import { formatCurrency } from '@/lib/formatters';
import type { MensajeMesEspacio } from '@/types';

// El mensaje que Mayra arma a mano para el grupo del coworking: los gastos del
// mes, cómo se reparten por el porcentaje de cada uno, los gastos comunes en
// partes iguales y lo que cada uno ya puso. Sale de los gastos cargados en el
// mes; se puede retocar antes de copiarlo.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')}%`;

export function armarMensaje(m: MensajeMesEspacio): string {
  const mesTxt = MESES[m.periodo_mes - 1];
  const l = [`*${m.espacio.nombre} — ${mesTxt.charAt(0).toUpperCase() + mesTxt.slice(1)} ${m.periodo_anio}*`];

  if (m.fijos.length) {
    l.push('', `*Gastos del mes:* ${formatCurrency(m.total_fijos)}`);
    for (const g of m.fijos) l.push(`• ${g.nombre}: ${formatCurrency(g.monto)}${g.pagado_por ? ` (pagó ${g.pagado_por})` : ''}`);
  }
  if (m.comunes.length) {
    l.push('', `*Gastos comunes* (en partes iguales): ${formatCurrency(m.total_comunes)}`);
    for (const g of m.comunes) l.push(`• ${g.nombre}: ${formatCurrency(g.monto)}${g.pagado_por ? ` (pagó ${g.pagado_por})` : ''}`);
  }

  l.push('', '*Le toca a cada uno:*');
  for (const p of m.partes) {
    const partes = [`${formatCurrency(p.por_porcentaje)}`];
    if (p.comunes) partes.push(`${formatCurrency(p.comunes)} de comunes`);
    let linea = partes.join(' + ');
    if (p.aportado) linea += ` − ${formatCurrency(p.aportado)} que ya pagó`;
    const total = p.total >= 0 ? `*${formatCurrency(p.total)}*` : `*${formatCurrency(-p.total)} a favor*`;
    const desglose = p.comunes || p.aportado ? `${linea} = ${total}` : total;
    l.push(`• ${p.nombre} (${pct(p.porcentaje)}): ${desglose}`);
  }
  const totalPagar = m.partes.reduce((a, p) => a + p.total, 0);
  l.push('', `Total: ${formatCurrency(totalPagar)}`);
  return l.join('\n');
}

export default function MensajeMesDialog({ espacioId, mes, anio, onClose }: { espacioId: number; mes: number; anio: number; onClose: () => void }) {
  const { data, isLoading } = useMensajeMes(espacioId, mes, anio, true);
  const [texto, setTexto] = useState('');
  const [copiado, setCopiado] = useState(false);

  useEffect(() => { if (data) setTexto(armarMensaje(data)); }, [data]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* sin permiso de portapapeles */ }
  };

  const sumaIncompleta = data && Math.abs(data.suma_porcentajes - 100) > 0.01;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Mensaje para el grupo</DialogTitle></DialogHeader>
        {isLoading ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 size={14} className="animate-spin" /> Armando el mensaje…</p>
        ) : !data ? (
          <p className="py-8 text-sm text-muted-foreground">El mes no tiene gastos cargados.</p>
        ) : (
          <div className="space-y-3">
            {sumaIncompleta && (
              <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Los porcentajes de las partes suman {pct(data.suma_porcentajes)}, no 100%: revisalos en Configuración antes de mandarlo.
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-3">
              {data.partes.map(p => (
                <div key={p.id} className="rounded-lg border border-border bg-white px-3 py-2">
                  <p className="text-xs text-muted-foreground">{p.nombre} · {pct(p.porcentaje)}</p>
                  <p className="font-semibold tabular-nums">{formatCurrency(p.total)}</p>
                  {(p.comunes > 0 || p.aportado > 0) && (
                    <p className="text-[11px] text-muted-foreground">
                      {p.comunes > 0 && `+${formatCurrency(p.comunes)} comunes`}{p.aportado > 0 && ` −${formatCurrency(p.aportado)} aportado`}
                    </p>
                  )}
                </div>
              ))}
            </div>
            <textarea
              value={texto} onChange={e => setTexto(e.target.value)}
              className="h-72 w-full rounded-lg border border-input bg-background p-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={() => setTexto(armarMensaje(data))} title="Volver al texto armado por el sistema">
                <RotateCcw size={13} className="mr-1.5" /> Rehacer
              </Button>
              <Button size="sm" onClick={copiar}>
                {copiado ? <Check size={13} className="mr-1.5" /> : <Copy size={13} className="mr-1.5" />} {copiado ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
