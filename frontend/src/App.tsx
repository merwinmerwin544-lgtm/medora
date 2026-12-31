import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { DataProvider, useData } from './context/DataContext';
import { canAccessRoute, type MedoraRole } from './lib/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CursorSpotlight } from './components/GlassEffects';
import { SpatialShell } from './components/SpatialShell';
import { CommandCentrePage } from './pages/CommandCentrePage';

// Lazy-load secondary & heavy routes (Three.js Landing, Leaflet Map, Recharts Analytics,
// Agent Activity, etc.) so initial Home Desk load is fast and light.
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage })));
const HospitalNetworkPage = lazy(() => import('./pages/HospitalNetworkPage').then((m) => ({ default: m.HospitalNetworkPage })));
const AmbulanceMapPage = lazy(() => import('./pages/AmbulanceMapPage').then((m) => ({ default: m.AmbulanceMapPage })));
const PatientAllocationPage = lazy(() => import('./pages/PatientAllocationPage').then((m) => ({ default: m.PatientAllocationPage })));
const ResourceAnalyticsPage = lazy(() => import('./pages/ResourceAnalyticsPage').then((m) => ({ default: m.ResourceAnalyticsPage })));
const AgentActivityPage = lazy(() => import('./pages/AgentActivityPage').then((m) => ({ default: m.AgentActivityPage })));
const DynamicReplanningPage = lazy(() => import('./pages/DynamicReplanningPage').then((m) => ({ default: m.DynamicReplanningPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const UserManagementPage = lazy(() => import('./pages/UserManagementPage').then((m) => ({ default: m.UserManagementPage })));

const RouteFallback: React.FC = () => (
  <div className="min-h-[38vh] flex items-center justify-center">
    <div className="glass-panel glass-panel-strong rounded-full px-5 py-2.5 text-xs font-semibold text-[#5b3cc4] inline-flex items-center gap-2.5">
      <span className="w-2 h-2 rounded-full bg-[#a78bfa] animate-pulse" />
      Loading view…
    </div>
  </div>
);

/* Snappy Framer Motion entrance across routes (no blocking exit wait) */
const PageFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <motion.div
    initial={{ opacity: 0.01, y: 6 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
  >
    <ErrorBoundary scope="route">
      <Suspense fallback={<RouteFallback />}>{children}</Suspense>
    </ErrorBoundary>
  </motion.div>
);

const ProtectedRoute: React.FC<{
  allowedRoles?: MedoraRole[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { authSession, authConfig, authReady } = useData();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center text-sm text-[#5b3cc4]">
        Checking your session…
      </div>
    );
  }

  // Enforce login gate whenever the backend has authentication enabled.
  if (authConfig?.auth_required && !authSession) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  // When signed in, enforce role-based route visibility (backend still enforces strictly).
  if (authSession && allowedRoles && !canAccessRoute(authSession.user.role, allowedRoles)) {
    return (
      <div className="max-w-lg mx-auto mt-16 glass-panel glass-panel-strong rounded-3xl p-8 text-center space-y-4 border border-white/85">
        <h2 className="text-xl font-bold text-[#241931]">Access Restricted</h2>
        <p className="text-sm text-[#564666]">
          Your account ({authSession.user.role.replace(/_/g, ' ')}) does not have permission to open this page. Please contact an administrator if you need access.
        </p>
        <Link
          to="/command-centre"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs font-semibold bg-[#a78bfa] text-white hover:bg-[#9370f7] transition"
        >
          Back to Home Desk
        </Link>
      </div>
    );
  }

  return <>{children}</>;
};

const AnimatedRoutes: React.FC = () => {
  const location = useLocation();
  return (
    <Routes location={location} key={location.pathname}>
        <Route path="/" element={<PageFrame><LandingPage /></PageFrame>} />
        <Route path="/login" element={<PageFrame><LoginPage /></PageFrame>} />
        <Route path="/register" element={<PageFrame><RegisterPage /></PageFrame>} />
        <Route path="/command-centre" element={<ProtectedRoute><PageFrame><CommandCentrePage /></PageFrame></ProtectedRoute>} />
        <Route path="/hospitals" element={<ProtectedRoute><PageFrame><HospitalNetworkPage /></PageFrame></ProtectedRoute>} />
        <Route path="/ambulances" element={<ProtectedRoute><PageFrame><AmbulanceMapPage /></PageFrame></ProtectedRoute>} />
        <Route path="/allocation" element={<ProtectedRoute><PageFrame><PatientAllocationPage /></PageFrame></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute><PageFrame><ResourceAnalyticsPage /></PageFrame></ProtectedRoute>} />
        <Route path="/agents" element={<ProtectedRoute><PageFrame><AgentActivityPage /></PageFrame></ProtectedRoute>} />
        <Route path="/replanning" element={<ProtectedRoute><PageFrame><DynamicReplanningPage /></PageFrame></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute><PageFrame><ReportsPage /></PageFrame></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><PageFrame><SettingsPage /></PageFrame></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute allowedRoles={['ADMIN']}><PageFrame><UserManagementPage /></PageFrame></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
  );
};

export function App() {
  return (
    <ErrorBoundary scope="root">
      <DataProvider>
        <div className="spatial-ambient-bg" aria-hidden="true">
          <div className="spatial-orb spatial-orb-1" />
          <div className="spatial-orb spatial-orb-2" />
          <div className="spatial-orb spatial-orb-3" />
        </div>
        <CursorSpotlight />
        <BrowserRouter>
          <SpatialShell>
            <AnimatedRoutes />
          </SpatialShell>
        </BrowserRouter>
      </DataProvider>
    </ErrorBoundary>
  );
}

export default App;
