import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProtectedLayout      from '@/components/layout/ProtectedLayout';
import LoginPage            from '@/pages/Login';
import SeleccionarEmpresaPage from '@/pages/SeleccionarEmpresa';
import CambiarPasswordPage  from '@/pages/CambiarPassword';
import MacroPage            from '@/pages/Macro';
import CajaGlobalPage       from '@/pages/Caja';
import CuentaDetallePage    from '@/pages/Caja/CuentaDetalle';
import CalendarioPage       from '@/pages/Calendario';
import EventosPage          from '@/pages/Eventos';
import PreMacroPage         from '@/pages/PreMacro';
import EventoPage                  from '@/pages/Evento';
import VincularProveedoresPage     from '@/pages/Evento/VincularProveedores';
import ConfiguracionPage    from '@/pages/Configuracion';
import ConfiguracionEmpresaPage from '@/pages/ConfiguracionEmpresa';
import RRHHPage             from '@/pages/RRHH';
import RRHHImportarPage     from '@/pages/RRHH/Importar';
import ImporterPage         from '@/pages/Importer';
import ProveedoresPage      from '@/pages/Proveedores';
import ProveedorDetallePage from '@/pages/Proveedores/ProveedorDetalle';
import AuditoriaPage        from '@/pages/Auditoria';
import StockPage            from '@/pages/Stock';
import ProductoDetallePage  from '@/pages/Stock/ProductoDetalle';
import FirmarMovimientoPage from '@/pages/Stock/FirmarMovimiento';
import FacturasPage         from '@/pages/Facturas';
import FacturaDetalle       from '@/pages/Facturas/FacturaDetalle';
import CuentasCorrientesPage from '@/pages/CuentasCorrientes';
import CuentaCorrienteDetalle from '@/pages/CuentasCorrientes/Detalle';
import ParteDiarioPage      from '@/pages/ParteDiario';
import ParteDiarioHistorialPage from '@/pages/ParteDiario/Historial';
import FlotaPage            from '@/pages/Flota';
import AFIPPrestamosPage    from '@/pages/AFIPPrestamos';
import ChequesPage          from '@/pages/Cheques';
import FacturasEmitidasPage from '@/pages/FacturasEmitidas';
import EspaciosCompartidosPage from '@/pages/EspaciosCompartidos';
import EspacioCompartidoDetallePage from '@/pages/EspaciosCompartidos/Detalle';
import CierreContablePage from '@/pages/CierreContable';
import CierreContableDetallePage from '@/pages/CierreContable/Detalle';
import PresentismoPage      from '@/pages/Presentismo';
import CombustiblePage      from '@/pages/Combustible';
import BitacoraViajesPage   from '@/pages/BitacoraViajes';
import MovimientoDiarioPage from '@/pages/MovimientoDiario';
import CostoRealPage from '@/pages/CostoReal';
import MaterialesRentalPage from '@/pages/MaterialesRental';
import PresupuestosPage     from '@/pages/Presupuestos';
import PresupuestoEditorPage from '@/pages/Presupuestos/Editor';
import GastosOperativosPage from '@/pages/GastosOperativos';
import NovedadesPage from '@/pages/Novedades';
import ArchivosPage from '@/pages/Archivos';
import GuiaCargaPage from '@/pages/GuiaCarga';
import SiniestrosPage       from '@/pages/Siniestros';
import SegurosPersonalPage  from '@/pages/SegurosPersonal';
import OrdenesCompraPage    from '@/pages/OrdenesCompra';
import OrdenesPagoPage      from '@/pages/OrdenesPago';
import ComparativosPage     from '@/pages/Comparativos';
import PagosFijosPage       from '@/pages/PagosFijos';
import UniformesPage        from '@/pages/Uniformes';
import TarjetaCorporativaPage from '@/pages/TarjetaCorporativa';
import { useAuth }          from '@/hooks/useAuth';
import { resolveHomeRoute } from '@/lib/homeRoute';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry:                false,
      refetchOnWindowFocus: false,
    },
  },
});

// Pantalla principal por usuario — ver resolveHomeRoute() en lib/homeRoute.ts
// (compartida con Login/SeleccionarEmpresa, que antes navegaban a /eventos a
// mano sin pasar por acá).
function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return null;
  return <Navigate to={resolveHomeRoute(user)} replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/seleccionar-empresa" element={<SeleccionarEmpresaPage />} />
          <Route path="/cambiar-password" element={<CambiarPasswordPage />} />

          <Route element={<ProtectedLayout />}>
            <Route path="/"               element={<HomeRedirect />} />
            <Route path="/macro"         element={<MacroPage />} />
            <Route path="/caja"          element={<CajaGlobalPage />} />
            <Route path="/caja/:cuentaId" element={<CuentaDetallePage />} />
            <Route path="/dashboard"     element={<HomeRedirect />} />
            <Route path="/calendario"    element={<CalendarioPage />} />
            <Route path="/eventos"                              element={<EventosPage />} />
            <Route path="/pre-macro/:id"                        element={<PreMacroPage />} />
            <Route path="/eventos/:id"                         element={<EventoPage />} />
            <Route path="/eventos/:id/vincular-proveedores"    element={<VincularProveedoresPage />} />
            <Route path="/configuracion"    element={<ConfiguracionPage />} />
            <Route path="/configuracion/empresa" element={<ConfiguracionEmpresaPage />} />
            <Route path="/rrhh"             element={<RRHHPage />} />
            <Route path="/rrhh/importar"    element={<RRHHImportarPage />} />
            <Route path="/parte-diario"            element={<ParteDiarioPage />} />
            <Route path="/parte-diario/historial"  element={<ParteDiarioHistorialPage />} />
            <Route path="/presentismo"             element={<PresentismoPage />} />
            <Route path="/importer"         element={<ImporterPage />} />
            <Route path="/proveedores"      element={<ProveedoresPage />} />
            <Route path="/proveedores/:id"  element={<ProveedorDetallePage />} />
            <Route path="/auditoria"               element={<AuditoriaPage />} />
            <Route path="/stock"                   element={<StockPage />} />
            <Route path="/stock/productos/:id"     element={<ProductoDetallePage />} />
            <Route path="/stock/firmar"            element={<FirmarMovimientoPage />} />
            <Route path="/facturas"                element={<FacturasPage />} />
            <Route path="/facturas/:id"            element={<FacturaDetalle />} />
            <Route path="/cuentas-corrientes"      element={<CuentasCorrientesPage />} />
            <Route path="/cuentas-corrientes/:id"  element={<CuentaCorrienteDetalle />} />
            <Route path="/flota"                   element={<FlotaPage />} />
            <Route path="/combustible"             element={<CombustiblePage />} />
            <Route path="/bitacora-viajes"         element={<BitacoraViajesPage />} />
            <Route path="/movimiento-diario"       element={<MovimientoDiarioPage />} />
            <Route path="/costo-real"              element={<CostoRealPage />} />
            <Route path="/materiales-rental"       element={<MaterialesRentalPage />} />
            <Route path="/presupuestos"            element={<PresupuestosPage />} />
            <Route path="/presupuestos/nuevo"      element={<PresupuestoEditorPage />} />
            <Route path="/presupuestos/:id"        element={<PresupuestoEditorPage />} />
            <Route path="/gastos-operativos"       element={<GastosOperativosPage />} />
            <Route path="/novedades"               element={<NovedadesPage />} />
            <Route path="/archivos"                element={<ArchivosPage />} />
            <Route path="/guia-carga"              element={<GuiaCargaPage />} />
            <Route path="/siniestros"              element={<SiniestrosPage />} />
            <Route path="/siniestros/:id"          element={<SiniestrosPage />} />
            <Route path="/seguros-personal"        element={<SegurosPersonalPage />} />
            <Route path="/ordenes-compra"          element={<OrdenesCompraPage />} />
            <Route path="/ordenes-pago"            element={<OrdenesPagoPage />} />
            <Route path="/comparativos"            element={<ComparativosPage />} />
            <Route path="/pagos-fijos"             element={<PagosFijosPage />} />
            <Route path="/uniformes"               element={<UniformesPage />} />
            <Route path="/afip-prestamos"          element={<AFIPPrestamosPage />} />
            <Route path="/cheques"                 element={<ChequesPage />} />
            <Route path="/tarjeta-corporativa"     element={<TarjetaCorporativaPage />} />
            <Route path="/facturas-emitidas"       element={<FacturasEmitidasPage />} />
            <Route path="/espacios-compartidos"     element={<EspaciosCompartidosPage />} />
            <Route path="/espacios-compartidos/:id" element={<EspacioCompartidoDetallePage />} />
            <Route path="/cierre-contable"     element={<CierreContablePage />} />
            <Route path="/cierre-contable/:id" element={<CierreContableDetallePage />} />
            <Route path="*" element={<HomeRedirect />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
