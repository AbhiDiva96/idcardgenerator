import { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../context/AuthProvider';
import { ToastProvider } from '../context/ToastProvider';
import { AppShell } from '../components/layout/AppShell';
import { RequireAuth, RequireRole } from '../components/layout/RouteGuards';

const LoginPage = lazy(() => import('../features/auth/LoginPage'));
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'));
const SchoolsPage = lazy(() => import('../features/schools/SchoolsPage'));
const VendorsPage = lazy(() => import('../features/users/VendorsPage'));
const SchoolAdminsPage = lazy(() => import('../features/users/SchoolAdminsPage'));
const StudentsPage = lazy(() => import('../features/students/StudentsPage'));
const TemplatesPage = lazy(() => import('../features/templates/TemplatesPage'));
const TemplateEditorPage = lazy(() => import('../features/templates/TemplateEditorPage'));
const CardsPage = lazy(() => import('../features/cards/CardsPage'));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'));

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route index element={<DashboardPage />} />
                <Route path="students" element={<StudentsPage />} />
                <Route path="imports" element={<Navigate to="/students" replace state={{ openImport: true }} />} />
                <Route element={<RequireRole roles={['MAIN_ADMIN', 'VENDOR']} />}>
                  <Route path="schools" element={<SchoolsPage />} />
                  <Route path="templates" element={<TemplatesPage />} />
                  <Route path="templates/:templateId" element={<TemplateEditorPage />} />
                  <Route path="admins" element={<SchoolAdminsPage />} />
                </Route>
                <Route element={<RequireRole roles={['MAIN_ADMIN']} />}>
                  <Route path="cards" element={<CardsPage />} />
                  <Route path="vendors" element={<VendorsPage />} />
                  <Route path="vendors/:vendorId" element={<VendorsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
