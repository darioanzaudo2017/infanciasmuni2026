import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './components/shared/MainLayout';
import Dashboard from './features/Dashboard';
import ExpedientesList from './features/expedientes/ExpedientesList';
import LoginPage from './features/auth/LoginPage';
import RecoveryPage from './features/auth/RecoveryPage';
import UserManagementPage from './features/admin/users/UserManagementPage';
import IngresosPage from './features/expedientes/ingresos/IngresosPage';
import IngresoDetail from './features/expedientes/ingresos/IngresoDetail';
import NuevaRecepcion from './features/expedientes/NuevaRecepcion';
import FormularioRecepcion from './features/expedientes/recepcion/FormularioRecepcion';
import AmpliacionContainer from './features/expedientes/ampliacion/AmpliacionContainer';
import InformeSintesis from './features/expedientes/sintesis/InformeSintesis';
import DefinicionMedidas from './features/expedientes/definicion/DefinicionMedidas';
import PlanAccionMedida from './features/expedientes/definicion/PlanAccionMedida';
import ActaCompromiso from './features/expedientes/definicion/ActaCompromiso';
import CierreIngreso from './features/expedientes/cese/CierreIngreso';
import SolicitudSenafForm from './features/expedientes/senaf/SolicitudSenafForm';
import SolicitudSenafSummary from './features/expedientes/senaf/SolicitudSenafSummary';
import SenafManagementPage from './features/expedientes/senaf/SenafManagementPage';
import ProtectedRoute from './components/auth/ProtectedRoute';
import DerechosManagementPage from './features/admin/derechos/DerechosManagementPage';
import SetPasswordPage from './features/auth/SetPasswordPage';
import AlcanceSistemaPage from './features/help/AlcanceSistemaPage';
import SpdManagementPage from './features/admin/spd/SpdManagementPage';
import { AlertProvider } from './components/ui/AlertModal';

function App() {
  return (
    <AlertProvider>
    <BrowserRouter>
      <Routes>
        {/* Auth Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/recuperar-password" element={<RecoveryPage />} />
        <Route path="/set-password" element={<SetPasswordPage />} />

        {/* App Routes */}
        <Route path="/" element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="expedientes" element={<ExpedientesList />} />
          <Route path="expedientes/nuevo" element={<NuevaRecepcion />} />
          <Route path="expedientes/recepcion/nuevo" element={<FormularioRecepcion key="new" />} />
          <Route path="expedientes/:expedienteId/recepcion/:ingresoId" element={<FormularioRecepcion key="edit" />} />
          <Route path="expedientes/:expedienteId/ampliacion/:ingresoId" element={<AmpliacionContainer />} />
          <Route path="expedientes/:expedienteId/sintesis/:ingresoId" element={<InformeSintesis />} />
          <Route path="expedientes/:id/ingresos" element={<IngresosPage />} />
          <Route path="expedientes/:expedienteId/ingresos/:ingresoId" element={<IngresoDetail />} />
          <Route path="usuarios" element={<UserManagementPage />} />
          <Route path="derechos" element={<DerechosManagementPage />} />
          <Route path="expedientes/:expedienteId/definicion/:ingresoId" element={<DefinicionMedidas />} />
          <Route path="expedientes/:expedienteId/definicion/:ingresoId/medida/:medidaId" element={<PlanAccionMedida />} />
          <Route path="medidas" element={<div>Medidas</div>} />
          <Route path="senaf" element={<SenafManagementPage />} />
          <Route path="expedientes/:expedienteId/senaf/:ingresoId" element={<SolicitudSenafForm />} />
          <Route path="expedientes/:expedienteId/senaf/:ingresoId/resumen" element={<SolicitudSenafSummary />} />
          <Route path="reportes" element={<div>Reportes</div>} />
          <Route path="alcance" element={<AlcanceSistemaPage />} />
          <Route path="configuracion" element={<SpdManagementPage />} />
        </Route>

        {/* Protected Standalone Routes */}
        <Route path="expedientes/:expedienteId/acta/:ingresoId" element={<ProtectedRoute><ActaCompromiso /></ProtectedRoute>} />
        <Route path="expedientes/:expedienteId/cierre/:ingresoId" element={<ProtectedRoute><CierreIngreso /></ProtectedRoute>} />

        {/* Redirect unknown routes to dashboard */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
    </AlertProvider>
  );
}

export default App;
