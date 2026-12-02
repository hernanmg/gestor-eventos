import { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, ChevronDown, Loader2, ChevronRight, AlertTriangle, CheckCircle2, XCircle, MessageCircleQuestion } from 'lucide-react';
import { useEvento, useExportarExcel, useExportarPDF, useMarcarFacturar } from '@/hooks/useEvento';
import { useExportarFicha } from '@/hooks/useFichaEvento';
import { useCortesias } from '@/hooks/useCortesias';
import { useRubros } from '@/hooks/useRubros';
import { useAuth } from '@/hooks/useAuth';
import { useEcheqs, useAlertasEcheqs } from '@/hooks/useEcheqs';
import { useSinProveedor } from '@/hooks/useVincularProveedores';
import { useAuditoriaEvento } from '@/hooks/useAuditoria';
import type { AuditoriaLog } from '@/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { EstadoBadge, InformalBadge, FacturarBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import MovimientoTable from '@/components/domain/MovimientoTable';
import EcheqFormDialog from '@/components/domain/EcheqFormDialog';
import CajaPage from './Caja';
import FichaEventoPage from './Ficha';
import ConciliatoriaPage from './Conciliatoria';
import EcheqsPage from './Echeqs';
import EventoStockPage from './Stock';
import EventoFacturas from './Facturas';
import FacturasACobrarTab from './FacturasACobrar';
import ComidasPage from './Comidas';
import CortesiasPage from './Cortesias';
import EventoLogisticaTab from './EventoLogisticaTab';
import ProduccionEventoPage from './Produccion';
import ResumenRubros from './Rubros/ResumenRubros';
import CentroCostosTab from './CentroCostos';
import CostoRealTab, { ResumenCostoReal } from './CostoReal';
import OperacionTab from './Operacion';
import BitacoraTab from './Bitacora';
import ArchivosPanel from '@/components/archivos/ArchivosPanel';
import { tienePermiso } from '@/lib/permisos';
import { FEATURES } from '@/lib/features';
import { EMPRESAS } from '@/lib/empresasConstants';
import { cn } from '@/lib/utils';
import type { Rubro } from '@/types';
import BaseTable from '@/components/ui/BaseTable';
import TabStrip, { TabCount } from '@/components/ui/TabStrip';
import NovedadesLista from '@/components/novedades/NovedadesLista';
import { useNovedades } from '@/hooks/useNovedades';

// ── Export Dropdown ───────────────────────────────────────────────────────────

function ExportDropdown({ eventoId, rubros }: { eventoId: number; rubros: Rubro[] }) {
  const { exportar: exportExcel } = useExportarExcel();
  const { exportar: exportPDF }   = useExportarPDF();
  const { exportar: exportFicha } = useExportarFicha();
  const [open,        setOpen]        = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleExcel = async (tab?: string) => {
    setOpen(false);
    setIsExporting(true);
    try { await exportExcel(eventoId, tab); } finally { setIsExporting(false); }
  };

  // Ficha de proveedores: hoja "PROVEEDORES CONFIRMADOS" + un pedido de material por rubro confirmado
  const handleFicha = async () => {
    setOpen(false);
    setIsExporting(true);
    try { await exportFicha(eventoId); } finally { setIsExporting(false); }
  };

  const handlePDF = async (seccion?: string) => {
    setOpen(false);
    setIsExporting(true);
    try { await exportPDF(eventoId, seccion); } finally { setIsExporting(false); }
  };

  const egresoRubros  = rubros.filter(r => r.tipo === 'EGRESO');
  const ingresoRubros = rubros.filter(r => r.tipo === 'INGRESO');

  const itemClass = 'w-full px-3 py-1.5 text-sm text-left hover:bg-accent transition-colors disabled:opacity-50';
  const sectionLabel = 'px-3 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide bg-gray-50';

  return (
    <div ref={ref} className="relative">
      <Button
        variant="outline"
        size="sm"
        disabled={isExporting}
        onClick={() => !isExporting && setOpen(v => !v)}
        className="flex items-center gap-1.5"
      >
        {isExporting
          ? <Loader2 size={13} className="animate-spin" />
          : <FileSpreadsheet size={13} />
        }
        Exportar
        <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />
      </Button>
      {open && !isExporting && (
        <div className="absolute right-0 top-full mt-1 z-50 w-56 rounded-lg border border-border bg-white shadow-lg py-1 max-h-96 overflow-y-auto">
          {/* Excel section */}
          <div className={sectionLabel}>Excel</div>
          <button onClick={handleFicha} className={itemClass}>
            Ficha de proveedores (pedidos)
          </button>
          <button onClick={() => handleExcel()} className={itemClass}>
            Evento completo
          </button>
          <hr className="my-0.5 border-border" />
          {egresoRubros.map(r => (
            <button key={r.id} onClick={() => handleExcel(String(r.id))} className={itemClass}>
              {r.nombre}
            </button>
          ))}
          <hr className="my-0.5 border-border" />
          {ingresoRubros.map(r => (
            <button key={r.id} onClick={() => handleExcel(String(r.id))} className={itemClass}>
              {r.nombre}
            </button>
          ))}
          <hr className="my-0.5 border-border" />
          <button onClick={() => handleExcel('CONCILIATORIA')} className={itemClass}>
            Solo Conciliatoria
          </button>

          {/* PDF section */}
          <hr className="my-1 border-border" />
          <div className={sectionLabel}>PDF</div>
          <button onClick={() => handlePDF()} className={itemClass}>
            Reporte completo (PDF)
          </button>
          <button onClick={() => handlePDF('conciliatoria')} className={itemClass}>
            Conciliatoria (PDF)
          </button>
          <button onClick={() => handlePDF('caja')} className={itemClass}>
            Resumen de Caja (PDF)
          </button>
        </div>
      )}
    </div>
  );
}

// ── Auditoria tab (inline) ───────────────────────────────────────────────────

function AuditoriaTab({ eventoId }: { eventoId: number }) {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useAuditoriaEvento(eventoId, { page, limit: 50 });

  const [expandedId, setExpandedId] = useState<number | null>(null);

  const accionColor: Record<string, string> = {
    CREATE: 'bg-green-100 text-green-800',
    UPDATE: 'bg-blue-100 text-blue-800',
    DELETE: 'bg-red-100 text-red-800',
    LOGIN:  'bg-purple-100 text-purple-800',
    LOGOUT: 'bg-gray-100 text-gray-800',
    EXPORT: 'bg-yellow-100 text-yellow-800',
  };

  if (isLoading) return <p className="text-sm text-muted-foreground py-4">Cargando...</p>;
  if (!data?.data.length) return <p className="text-sm text-muted-foreground py-4">Sin registros de auditoría para este evento.</p>;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <BaseTable className="w-full text-sm">
          <thead className="border-b bg-muted/30">
            <tr>
              <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Fecha</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Acción</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Entidad</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Usuario</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Descripción</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {data.data.map((log: AuditoriaLog) => {
              const hasExtra  = log.datos_antes || log.datos_despues;
              const isExpanded = expandedId === log.id;
              return (
                <>
                  <tr
                    key={log.id}
                    className={cn('border-b hover:bg-muted/20', hasExtra && 'cursor-pointer')}
                    onClick={() => hasExtra && setExpandedId(p => p === log.id ? null : log.id)}
                  >
                    <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                      {format(new Date(log.created_at), 'dd/MM/yy HH:mm', { locale: es })}
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn('text-xs font-medium px-2 py-0.5 rounded-full', accionColor[log.accion] ?? 'bg-gray-100 text-gray-800')}>
                        {log.accion}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs">{log.entidad}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {log.usuario?.nombre ?? 'Sistema'}
                    </td>
                    <td className="px-3 py-2 text-xs max-w-xs truncate">{log.descripcion}</td>
                    <td className="px-3 py-2 text-center">
                      {hasExtra && (isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
                    </td>
                  </tr>
                  {isExpanded && hasExtra && (
                    <tr key={`${log.id}-detail`} className="border-b bg-muted/10">
                      <td colSpan={6} className="px-6 py-2 space-y-1 text-xs">
                        {log.datos_antes && (
                          <div><span className="font-medium text-muted-foreground">Antes: </span>
                            <code className="bg-muted px-1 rounded">{JSON.stringify(log.datos_antes)}</code>
                          </div>
                        )}
                        {log.datos_despues && (
                          <div><span className="font-medium text-muted-foreground">Después: </span>
                            <code className="bg-muted px-1 rounded">{JSON.stringify(log.datos_despues)}</code>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </BaseTable>
      </div>
      {data.pages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{data.total} registros — pág. {data.page}/{data.pages}</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-muted">Anterior</button>
            <button disabled={page >= data.pages} onClick={() => setPage(p => p + 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-muted">Siguiente</button>
          </div>
        </div>
      )}
    </div>
  );
}

type MainTab = 'RESUMEN' | 'NOVEDADES' | 'OPERACION' | 'BITACORA' | 'ARCHIVOS' | 'FICHA' | 'PRODUCCION' | 'CENTRO_COSTOS' | 'COSTO_REAL' | 'EGRESO' | 'INGRESO' | 'CAJA' | 'CONCILIATORIA' | 'ECHEQS' | 'STOCK' | 'FACTURAS' | 'A_COBRAR' | 'COMIDAS' | 'CORTESIAS' | 'LOGISTICA' | 'AUDITORIA';

// adminOnly: Facturas, Auditoría, Conciliatoria y Echeqs son exclusivas de
// ADMIN — OPERADOR/VIEWER sólo ven Resumen/Ficha/Egresos/Ingresos/Caja/Stock/
// Comidas (matriz de permisos). Esto se evalúa siempre a partir de
// useAuth() — no depende de la ruta de navegación (sidebar, calendario, etc.),
// así que da lo mismo cómo se llegó a la página.
const MAIN_TABS_ALL: { key: MainTab; label: string; adminOnly?: boolean }[] = [
  { key: 'RESUMEN',       label: 'Resumen'       },
  // Libro de novedades del evento (choques, roturas, faltantes…) — todos los ven
  { key: 'NOVEDADES',     label: 'Novedades'     },
  // DOS57 (modalidad OPERATIVA): rubros con material y tareas, cuadrilla por fase
  { key: 'OPERACION',     label: 'Operación'     },
  // DOS57: qué se armó cada día (montaje → desmontaje), con fotos
  { key: 'BITACORA',      label: 'Bitácora'      },
  { key: 'FICHA',         label: 'Ficha'         },
  // Cronograma, espacios, internet, branding y compras (planilla de producción de Dani)
  { key: 'PRODUCCION',    label: 'Producción'    },
  // Sólo eventos en modalidad CENTRO_COSTOS (Enjoy, eventos chicos) — ver CENTRO_COSTOS_OCULTAS
  { key: 'CENTRO_COSTOS', label: 'Centro de costos' },
  // Matriz de costo real de Flor (DOS57) — ADMIN o permiso COSTO_REAL
  { key: 'COSTO_REAL',    label: 'Costo real'    },
  { key: 'EGRESO',        label: 'Egresos'       },
  { key: 'INGRESO',       label: 'Ingresos'      },
  { key: 'CAJA',          label: 'Caja'          },
  { key: 'CONCILIATORIA', label: 'Conciliatoria', adminOnly: true },
  { key: 'ECHEQS',        label: 'Echeqs',        adminOnly: true },
  ...(FEATURES.STOCK ? [{ key: 'STOCK' as MainTab, label: 'Stock' }] : []),
  { key: 'COMIDAS',       label: 'Comidas'       },
  { key: 'CORTESIAS',     label: 'Cortesías'     },
  // Bitácora de viajes + cargas de combustible del evento (ADMIN/OPERADOR,
  // igual que /flota y /combustible). Reemplaza al viejo tab "Combustible".
  { key: 'LOGISTICA',     label: 'Logística'     },
  // Repositorio: planos, contratos, fotos, videos, seguros y gráfica del evento
  { key: 'ARCHIVOS',      label: 'Archivos'      },
  { key: 'FACTURAS',      label: 'Facturas',      adminOnly: true },
  { key: 'A_COBRAR',      label: 'A Cobrar',      adminOnly: true },
  { key: 'AUDITORIA',     label: 'Auditoría',     adminOnly: true },
];

const MAIN_TAB_KEYS: MainTab[] = MAIN_TABS_ALL.map(t => t.key);

// Evento informal (carga rápida, sin presupuesto) — no tiene ficha, socios ni
// rubros configurados, así que Ficha/Conciliatoria/Echeqs/Egresos/Ingresos/
// Facturas/A-Cobrar/Auditoría no aplican. Ver banner "¿Se factura?" abajo.
const INFORMAL_TABS: MainTab[] = ['RESUMEN', 'NOVEDADES', 'CAJA', 'STOCK', 'COMIDAS', 'LOGISTICA', 'ARCHIVOS'];

// Modalidad centro de costos (Evento.modalidad): sólo los eventos grandes (TC,
// Lecap, Monster) llevan el flujo de caja completo; el resto se maneja con la
// planilla de centro de costos — sin caja ni ingresos. Por debajo son los mismos
// movimientos de egreso, así que cambiar de modalidad no pierde nada.
const CENTRO_COSTOS_OCULTAS: MainTab[] = ['EGRESO', 'INGRESO', 'CAJA', 'CONCILIATORIA', 'ECHEQS'];

// Modalidad operativa (DOS57): el costo se lleva en la matriz de Flor (pestaña
// Costo real). Caja, Facturas y A cobrar se siguen usando; no llevan ingresos
// por rubro, conciliación de socios ni echeqs del evento.
const OPERATIVA_OCULTAS: MainTab[] = ['INGRESO', 'CONCILIATORIA', 'ECHEQS'];

function visiblePorModalidad(key: MainTab, modalidad: string | undefined): boolean {
  if (key === 'OPERACION' || key === 'BITACORA') return modalidad === 'OPERATIVA';
  if (modalidad === 'CENTRO_COSTOS') return !CENTRO_COSTOS_OCULTAS.includes(key) && key !== 'COSTO_REAL';
  if (key === 'CENTRO_COSTOS') return false;
  if (modalidad === 'OPERATIVA') return !OPERATIVA_OCULTAS.includes(key);
  return true;
}

export default function EventoPage() {
  const { id }     = useParams<{ id: string }>();
  const navigate   = useNavigate();
  const location   = useLocation();
  const eventoId   = Number(id);
  const { user }   = useAuth();
  const [searchParams] = useSearchParams();
  const successMessage = (location.state as { successMessage?: string } | null)?.successMessage;

  const { data: evento,    isLoading: loadingEvento } = useEvento(eventoId);
  const { data: rubros = [], isLoading: loadingRubros } = useRubros();

  const { data: echeqs = [] }    = useEcheqs(eventoId);
  const { data: alertas }        = useAlertasEcheqs(eventoId);
  const alertasCount = (alertas?.vencidos.length ?? 0) + (alertas?.vencen_pronto.length ?? 0);

  const { data: sinProveedor } = useSinProveedor(eventoId);
  const { data: novedadesEvento } = useNovedades({ evento_id: eventoId, estado: 'ABIERTAS' });
  const novedadesAbiertas = novedadesEvento?.items.length ?? 0;
  const novedadesGraves = (novedadesEvento?.por_gravedad.CRITICA ?? 0) + (novedadesEvento?.por_gravedad.ALTA ?? 0);
  const countSinProveedor = sinProveedor?.total_sin_proveedor ?? 0;

  const canEdit  = user?.rol === 'ADMIN' || user?.rol === 'OPERADOR';
  const isAdmin  = user?.rol === 'ADMIN';

  // Cortesías: visible si el evento ya tiene o si el usuario es ADMIN/OPERADOR de Enjoy
  // (donde se cargan). En el resto de las empresas la tab no aparece salvo que haya datos.
  const { data: cortesiasData } = useCortesias(eventoId);
  const mostrarCortesias = (cortesiasData?.cortesias.length ?? 0) > 0
    || (canEdit && user?.empresaId === EMPRESAS.ENJOY);

  const MAIN_TABS = MAIN_TABS_ALL.filter(t =>
    (!t.adminOnly || isAdmin)
    && (!evento?.es_informal || INFORMAL_TABS.includes(t.key))
    && visiblePorModalidad(t.key, evento?.modalidad)
    // Costo real: eventos de DOS57 (operativos o con flujo de caja), con permiso
    && (t.key !== 'COSTO_REAL' || (user?.empresaId === EMPRESAS.DOS57 && tienePermiso(user, 'COSTO_REAL')))
    && (t.key !== 'CORTESIAS' || mostrarCortesias)
    && (t.key !== 'LOGISTICA' || canEdit),
  );
  const MAIN_TABS_KEYS_VISIBLES = MAIN_TABS.map(t => t.key);

  const tabParam = searchParams.get('tab')?.toUpperCase() as MainTab | null;
  const [mainTab, setMainTab] = useState<MainTab>(
    tabParam && MAIN_TAB_KEYS.includes(tabParam) && MAIN_TABS_KEYS_VISIBLES.includes(tabParam) ? tabParam : 'RESUMEN',
  );
  const [subTab,  setSubTab]  = useState<number | null>(null);
  const [echeqMovimientoId, setEcheqMovimientoId] = useState<number | null>(null);
  const marcarFacturar = useMarcarFacturar();

  // Si el evento carga como informal después del mount (o llega un ?tab=
  // que no aplica para informales), corrige a Resumen.
  // Al cargar el evento: un ?tab= que dependía de la modalidad (Centro de costos)
  // recién ahora es visible; y una pestaña que no aplica vuelve a Resumen.
  useEffect(() => {
    if (!evento) return;
    if (tabParam && MAIN_TABS_KEYS_VISIBLES.includes(tabParam)) setMainTab(tabParam);
    else if (!MAIN_TABS_KEYS_VISIBLES.includes(mainTab)) setMainTab('RESUMEN');
  }, [evento?.es_informal, evento?.modalidad]); // eslint-disable-line react-hooks/exhaustive-deps
  // Deep-link "Rubro: X" desde la tab Stock → tab Ficha filtrada por ese rubro
  const [fichaBusqueda, setFichaBusqueda] = useState<string | undefined>(undefined);
  const handleVerRubroEnFicha = (rubroNombre: string) => {
    setFichaBusqueda(rubroNombre);
    setMainTab('FICHA');
  };

  const egresoRubros  = rubros.filter(r => r.tipo === 'EGRESO');
  const ingresoRubros = rubros.filter(r => r.tipo === 'INGRESO');
  const subRubros     = mainTab === 'EGRESO' ? egresoRubros : ingresoRubros;

  // Rubros técnicos (codigo != null: RRHH, Impuestos, Gastos Extraordinarios)
  // van al final del combobox, separados de los operativos por un divider.
  const subRubroOptions: ComboboxOption[] = [
    ...subRubros.filter(r => !r.codigo).map(r => ({ value: String(r.id), label: r.nombre, group: 'operativo' })),
    ...subRubros.filter(r =>  r.codigo).map(r => ({ value: String(r.id), label: r.nombre, group: 'tecnico' })),
  ];

  const handleMainTab = (key: MainTab) => {
    setMainTab(key);
    setSubTab(null);
  };

  useEffect(() => {
    if (subRubros.length > 0 && !subRubros.some(r => r.id === subTab)) {
      setSubTab(subRubros[0].id);
    }
  }, [subRubros, subTab]);

  if (loadingEvento || loadingRubros) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Cargando...
      </div>
    );
  }

  if (!evento) {
    return (
      <div className="p-6">
        <p className="text-sm text-destructive">Evento no encontrado.</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate('/eventos')}>
          Volver
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-border bg-white shrink-0">
        <button
          onClick={() => navigate('/eventos')}
          className="text-muted-foreground hover:text-foreground transition-colors"
          title="Volver a Eventos"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="page-title truncate">{evento.nombre}</h1>
        </div>
        <EstadoBadge estado={evento.estado} />
        {evento.es_informal && <InformalBadge />}
        {evento.es_informal && <FacturarBadge facturar={evento.facturar} />}
        <ExportDropdown eventoId={eventoId} rubros={rubros} />
      </div>

      {/* Banner de decisión de facturación — null/true/false, ver [[facturacion_emitida_clientes]] */}
      {evento.facturar === null && (
        <div className="flex flex-wrap items-center gap-3 px-6 py-3 bg-blue-50 border-b border-blue-200 shrink-0">
          <MessageCircleQuestion size={18} className="text-blue-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-blue-900">¿Este evento se factura?</p>
            <p className="text-xs text-blue-700">Decidí ahora para no perder el seguimiento</p>
          </div>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              disabled={marcarFacturar.isPending}
              onClick={() => marcarFacturar.mutate({ id: eventoId, data: { facturar: true } })}
            >
              <CheckCircle2 size={14} className="mr-1.5" />
              Sí, se factura
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={marcarFacturar.isPending}
              onClick={() => marcarFacturar.mutate({ id: eventoId, data: { facturar: false } })}
            >
              <XCircle size={14} className="mr-1.5" />
              No se factura
            </Button>
          </div>
        </div>
      )}

      {evento.facturar === true && (
        <div className="flex flex-wrap items-center gap-3 px-6 py-2.5 bg-green-50 border-b border-green-200 shrink-0">
          <CheckCircle2 size={16} className="text-green-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-green-900">Este evento se factura</p>
            <p className="text-xs text-green-700">Podés crear la factura desde "Facturas a Cobrar"</p>
          </div>
          <div className="ml-auto flex items-center gap-3 shrink-0">
            <Link to={`/facturas-emitidas?evento_id=${eventoId}`} className="text-xs font-semibold text-green-900 hover:underline whitespace-nowrap">
              Crear factura →
            </Link>
            <Button
              size="sm"
              variant="outline"
              disabled={marcarFacturar.isPending}
              onClick={() => marcarFacturar.mutate({ id: eventoId, data: { facturar: null } })}
            >
              Cambiar decisión
            </Button>
          </div>
        </div>
      )}

      {evento.facturar === false && (
        <div className="flex flex-wrap items-center gap-3 px-6 py-2.5 bg-gray-50 border-b border-border shrink-0">
          <XCircle size={16} className="text-muted-foreground shrink-0" />
          <p className="text-sm text-muted-foreground">Este evento no se factura</p>
          <div className="ml-auto shrink-0">
            <Button
              size="sm"
              variant="outline"
              disabled={marcarFacturar.isPending}
              onClick={() => marcarFacturar.mutate({ id: eventoId, data: { facturar: null } })}
            >
              Cambiar decisión
            </Button>
          </div>
        </div>
      )}

      {/* Banner de éxito (ej: evento recién creado desde la pre-macro) */}
      {successMessage && (
        <div className="flex items-center gap-2 px-6 py-2.5 bg-green-50 border-b border-green-200 shrink-0">
          <CheckCircle2 size={14} className="text-green-600 shrink-0" />
          <span className="text-sm text-green-800">{successMessage}</span>
        </div>
      )}

      {/* Banner sin proveedor */}
      {countSinProveedor > 0 && (
        <div className="flex items-center gap-2 px-6 py-2.5 bg-amber-50 border-b border-amber-200 shrink-0">
          <AlertTriangle size={14} className="text-amber-600 shrink-0" />
          <span className="text-sm text-amber-800">
            {countSinProveedor} movimiento{countSinProveedor !== 1 ? 's' : ''} sin proveedor vinculado
          </span>
          <Link
            to={`/eventos/${eventoId}/vincular-proveedores`}
            className="ml-auto text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap"
          >
            Vincular ahora →
          </Link>
        </div>
      )}

      {/* Main tab navigation */}
      <TabStrip<MainTab>
        className="bg-white shrink-0 px-4 md:px-6"
        value={mainTab}
        onChange={handleMainTab}
        items={MAIN_TABS.map(({ key, label }) => ({
          key,
          label,
          badge: key === 'ECHEQS' ? <TabCount count={alertasCount} /> : key === 'NOVEDADES' ? <TabCount count={novedadesAbiertas} tone={novedadesGraves > 0 ? 'red' : 'neutral'} /> : undefined,
        }))}
      />

      {/* Sub-selector de rubro (Egresos / Ingresos) */}
      {(mainTab === 'EGRESO' || mainTab === 'INGRESO') && subRubros.length > 0 && (
        <div className="flex items-center gap-2 border-b border-border bg-gray-50 shrink-0 px-6 py-2">
          <Combobox
            className="w-full sm:w-64"
            options={subRubroOptions}
            value={subTab !== null ? String(subTab) : null}
            onChange={v => setSubTab(Number(v))}
            placeholder="Seleccionar rubro..."
            searchPlaceholder="Buscar rubro..."
            emptyMessage="Ningún rubro coincide."
          />
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        {mainTab === 'RESUMEN' && (
          <div className="space-y-3">
            {novedadesAbiertas > 0 && (
              <button
                type="button" onClick={() => handleMainTab('NOVEDADES')}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-[var(--bg-card)] px-4 py-3 text-left shadow-sm transition-shadow hover:shadow-md"
                style={{ borderLeftWidth: 4, borderLeftColor: novedadesGraves > 0 ? '#B91C1C' : '#CA8A04' }}
              >
                <AlertTriangle size={16} className={novedadesGraves > 0 ? 'text-red-600' : 'text-yellow-600'} />
                <span className="text-sm">
                  <strong>{novedadesAbiertas} novedad{novedadesAbiertas !== 1 ? 'es' : ''} sin resolver</strong>
                  {novedadesGraves > 0 && <> · {novedadesGraves} grave{novedadesGraves !== 1 ? 's' : ''}</>}
                  {' · '}{novedadesEvento!.items.slice(0, 2).map(n => n.titulo).join(' · ')}{novedadesAbiertas > 2 ? '…' : ''}
                </span>
                <span className="ml-auto whitespace-nowrap text-xs font-semibold text-link">Ver →</span>
              </button>
            )}
            {MAIN_TABS_KEYS_VISIBLES.includes('COSTO_REAL') && (
              <ResumenCostoReal eventoId={eventoId} onVer={() => setMainTab('COSTO_REAL')} />
            )}
            <ResumenRubros eventoId={eventoId} moneda={evento.moneda_base} soloEgresos={evento.modalidad !== 'FLUJO_CAJA'} />
          </div>
        )}

        {mainTab === 'NOVEDADES' && (
          <NovedadesLista eventoId={eventoId} />
        )}

        {mainTab === 'FICHA' && (
          <FichaEventoPage eventoId={eventoId} evento={evento} canEdit={canEdit} monedaBase={evento.moneda_base} initialBusqueda={fichaBusqueda} />
        )}

        {mainTab === 'CENTRO_COSTOS' && (
          <CentroCostosTab eventoId={eventoId} canEdit={canEdit} />
        )}

        {mainTab === 'OPERACION' && (
          <OperacionTab eventoId={eventoId} canEdit={canEdit} onIrA={setMainTab} />
        )}

        {mainTab === 'ARCHIVOS' && (
          <ArchivosPanel ambito="EVENTO" entidadId={eventoId} titulo="Archivos del evento" />
        )}

        {mainTab === 'BITACORA' && (
          <BitacoraTab eventoId={eventoId} canEdit={canEdit} />
        )}

        {mainTab === 'COSTO_REAL' && (
          <CostoRealTab eventoId={eventoId} canEdit={tienePermiso(user, 'COSTO_REAL')} />
        )}

        {(mainTab === 'EGRESO' || mainTab === 'INGRESO') && (
          subRubros.length === 0 ? (
            <p className="text-sm text-muted-foreground py-10 text-center">
              No hay rubros de {mainTab === 'EGRESO' ? 'egresos' : 'ingresos'} configurados. Creá uno desde Configuración.
            </p>
          ) : subTab !== null && (
            <MovimientoTable
              eventoId={eventoId}
              rubro={subRubros.find(r => r.id === subTab)!}
              monedaBase={evento.moneda_base}
              onCreateEcheq={canEdit && mainTab === 'EGRESO' ? setEcheqMovimientoId : undefined}
              echeqs={mainTab === 'EGRESO' ? echeqs : undefined}
              onNavigateToEcheqs={() => handleMainTab('ECHEQS')}
            />
          )
        )}

        {mainTab === 'CAJA' && (
          <CajaPage
            eventoId={eventoId}
            monedaBase={evento.moneda_base}
            canEdit={canEdit}
          />
        )}

        {mainTab === 'CONCILIATORIA' && (
          <ConciliatoriaPage eventoId={eventoId} />
        )}

        {mainTab === 'ECHEQS' && (
          <EcheqsPage eventoId={eventoId} canEdit={canEdit} />
        )}

        {FEATURES.STOCK && mainTab === 'STOCK' && (
          <EventoStockPage evento={evento} canEdit={canEdit} onVerRubro={handleVerRubroEnFicha} />
        )}

        {mainTab === 'FACTURAS' && (
          <EventoFacturas eventoId={eventoId} />
        )}

        {mainTab === 'A_COBRAR' && (
          <FacturasACobrarTab eventoId={eventoId} eventoNombre={evento.nombre} />
        )}

        {mainTab === 'PRODUCCION' && (
          <ProduccionEventoPage eventoId={eventoId} canEdit={canEdit} />
        )}

        {mainTab === 'COMIDAS' && (
          <ComidasPage eventoId={eventoId} canEdit={canEdit} />
        )}

        {mainTab === 'CORTESIAS' && (
          <CortesiasPage eventoId={eventoId} canEdit={canEdit} />
        )}

        {mainTab === 'LOGISTICA' && canEdit && (
          <EventoLogisticaTab eventoId={eventoId} eventoNombre={evento.nombre} conRemitos={user?.empresaId === EMPRESAS.DOS57} />
        )}

        {mainTab === 'AUDITORIA' && isAdmin && (
          <AuditoriaTab eventoId={eventoId} />
        )}
      </div>

      {echeqMovimientoId !== null && (
        <EcheqFormDialog
          eventoId={eventoId}
          movimientoId={echeqMovimientoId}
          open
          onClose={() => setEcheqMovimientoId(null)}
        />
      )}
    </div>
  );
}
