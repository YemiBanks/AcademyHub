import { ShieldAlert } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { Button, ToastStack } from './components/ui';
import { AppProvider, useApp } from './context/AppContext';
import { AcademicSessionsPage } from './pages/AcademicSessionsPage';
import { ClassesPage } from './pages/ClassesPage';
import { DashboardPage } from './pages/DashboardPage';
import { FeeStructuresPage } from './pages/FeeStructuresPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { PlatformAdminPage } from './pages/PlatformAdminPage';
import { ReceiptsPage } from './pages/ReceiptsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportsPage } from './pages/ReportsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudentsPage } from './pages/StudentsPage';
import { RoutePath, canAccessRoute, getDefaultRouteForRole, getRoleLabel } from './types';

function ProtectedRoute({
  route,
  children,
}: {
  route: RoutePath;
  children: React.ReactNode;
}) {
  const { role, navigate, needsSchoolOnboarding, authLoading, dataLoading, supabaseConfigured } =
    useApp();

  // When Supabase isn't configured, or still loading / awaiting onboarding, let AppShell render its banner/gate
  if (!supabaseConfigured || authLoading || dataLoading || needsSchoolOnboarding || !role) {
    return <AppShell>{children}</AppShell>;
  }

  if (!canAccessRoute(role, route)) {
    const home = getDefaultRouteForRole(role);
    return (
      <AppShell>
        <div className="max-w-md mx-auto my-12 bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="h-12 w-12 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Access restricted</h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Your current role (<span className="font-semibold">{getRoleLabel(role)}</span>) does not
            have permission to open this page. Access is enforced in both the interface and the
            database.
          </p>
          <Button className="mt-6" onClick={() => navigate(home)}>
            Go to my dashboard
          </Button>
        </div>
      </AppShell>
    );
  }

  return <AppShell>{children}</AppShell>;
}

function AppRoutes() {
  const { route } = useApp();

  let content;
  switch (route) {
    case '/':
      content = <LandingPage />;
      break;
    case '/login':
      content = <LoginPage />;
      break;
    case '/register':
      content = <RegisterPage />;
      break;
    case '/reset-password':
      content = <ResetPasswordPage />;
      break;
    case '/platform':
      content = (
        <ProtectedRoute route="/platform">
          <PlatformAdminPage />
        </ProtectedRoute>
      );
      break;
    case '/dashboard':
      content = (
        <ProtectedRoute route="/dashboard">
          <DashboardPage />
        </ProtectedRoute>
      );
      break;
    case '/students':
      content = (
        <ProtectedRoute route="/students">
          <StudentsPage />
        </ProtectedRoute>
      );
      break;
    case '/classes':
      content = (
        <ProtectedRoute route="/classes">
          <ClassesPage />
        </ProtectedRoute>
      );
      break;
    case '/sessions':
      content = (
        <ProtectedRoute route="/sessions">
          <AcademicSessionsPage />
        </ProtectedRoute>
      );
      break;
    case '/fee-structures':
      content = (
        <ProtectedRoute route="/fee-structures">
          <FeeStructuresPage />
        </ProtectedRoute>
      );
      break;
    case '/payments':
      content = (
        <ProtectedRoute route="/payments">
          <PaymentsPage />
        </ProtectedRoute>
      );
      break;
    case '/receipts':
      content = (
        <ProtectedRoute route="/receipts">
          <ReceiptsPage />
        </ProtectedRoute>
      );
      break;
    case '/reports':
      content = (
        <ProtectedRoute route="/reports">
          <ReportsPage />
        </ProtectedRoute>
      );
      break;
    case '/settings':
      content = (
        <ProtectedRoute route="/settings">
          <SettingsPage />
        </ProtectedRoute>
      );
      break;
    default:
      content = <LandingPage />;
  }

  return (
    <>
      {content}
      <ToastStack />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppRoutes />
    </AppProvider>
  );
}
