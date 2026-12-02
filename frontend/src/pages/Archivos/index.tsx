import { useEffect, useState } from 'react';
import { Building2, Calendar, FolderOpen, Receipt, Search, Truck, Users } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import TabStrip from '@/components/ui/TabStrip';
import ArchivosPanel, { EditarDialog, FilaArchivo, VisorArchivo } from '@/components/archivos/ArchivosPanel';
import { formatBytes, useArchivos, useResumenArchivos } from '@/hooks/useArchivos';
import { cn } from '@/lib/utils';
import type { AmbitoArchivo, ArchivoRepo } from '@/types';

// Repositorio de archivos (pilar 11): la documentación general de la empresa
// (contrato constitutivo, constancias, resúmenes bancarios, organigrama…) y un
// buscador sobre todo lo subido en eventos, proveedores, facturas y empleados.

const AMBITO: Record<AmbitoArchivo, { label: string; icon: typeof FolderOpen }> = {
  EMPRESA:   { label: 'Empresa',     icon: Building2 },
  EVENTO:    { label: 'Eventos',     icon: Calendar },
  PROVEEDOR: { label: 'Proveedores', icon: Truck },
  FACTURA:   { label: 'Facturas',    icon: Receipt },
  EMPLEADO:  { label: 'Empleados',   icon: Users },
};

type Tab = 'empresa' | 'buscar';

export default function ArchivosPage() {
  const [tab, setTab] = useState<Tab>('empresa');
  const { data: resumen } = useResumenArchivos();

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <PageHeader title="Archivos" />
      <p className="-mt-2 text-sm text-muted-foreground">
        Los papeles de siempre en un solo lugar. Lo de cada evento, proveedor, factura o empleado se sube desde su pantalla; acá está la documentación de la empresa y se busca en todo.
      </p>

      {resumen && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {resumen.por_ambito.map(a => {
            const I = AMBITO[a.ambito].icon;
            return (
              <div key={a.ambito} className="rounded-lg border border-border bg-white px-3 py-2">
                <p className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground"><I size={12} /> {AMBITO[a.ambito].label}</p>
                <p className="font-semibold tabular-nums">{a.cantidad}</p>
                <p className="text-[11px] text-muted-foreground">{formatBytes(a.bytes)}</p>
              </div>
            );
          })}
        </div>
      )}

      <TabStrip<Tab>
        value={tab}
        onChange={setTab}
        items={[{ key: 'empresa', label: 'Documentación de la empresa' }, { key: 'buscar', label: 'Buscar en todo' }]}
      />

      {tab === 'empresa' ? <ArchivosPanel ambito="EMPRESA" /> : <Buscador categorias={resumen?.categorias} />}
    </div>
  );
}

function Buscador({ categorias }: { categorias?: Record<AmbitoArchivo, string[]> }) {
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [ambito, setAmbito] = useState<AmbitoArchivo | null>(null);
  const [ver, setVer] = useState<ArchivoRepo | null>(null);
  const [editar, setEditar] = useState<ArchivoRepo | null>(null);
  useEffect(() => { const t = setTimeout(() => setQ(texto.trim()), 300); return () => clearTimeout(t); }, [texto]);
  const { data = [], isLoading } = useArchivos({ q: q || undefined, ambito: ambito ?? undefined });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={texto} onChange={e => setTexto(e.target.value)} autoFocus
            placeholder="Nombre del archivo, evento, proveedor, empleado, categoría…"
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(AMBITO) as AmbitoArchivo[]).map(a => (
            <button
              key={a} type="button" onClick={() => setAmbito(ambito === a ? null : a)}
              className={cn('rounded-full border px-2.5 py-0.5 text-xs', ambito === a ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-white hover:bg-[var(--bg-secondary)]')}
            >
              {AMBITO[a].label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Buscando…</p>
      ) : data.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {q || ambito ? 'No se encontró nada con ese filtro.' : 'Todavía no hay archivos.'}
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{data.length === 500 ? 'Se muestran los primeros 500: afiná la búsqueda.' : `${data.length} archivo${data.length === 1 ? '' : 's'}`}</p>
          <ul className="divide-y divide-border rounded-lg border border-border bg-white">
            {data.map(a => <FilaArchivo key={a.id} a={a} conDuenio onVer={() => setVer(a)} onEditar={() => setEditar(a)} />)}
          </ul>
        </>
      )}
      {ver && <VisorArchivo a={ver} onClose={() => setVer(null)} />}
      {editar && <EditarDialog a={editar} sugeridas={categorias?.[editar.ambito] ?? []} onClose={() => setEditar(null)} />}
    </div>
  );
}
