import React, { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  FileText,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  Siren,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { canAccessRoute, type MedoraRole } from '../lib/auth';
import { useData } from '../context/DataContext';
import { GlassPanel } from './GlassEffects';

const NAV_ITEMS: Array<{ to: string; label: string; icon: React.FC<{ className?: string }>; roles?: MedoraRole[] }> = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/command-centre', label: 'Home Desk', icon: LayoutDashboard },
  { to: '/command-centre#requests', label: 'Emergency Requests', icon: Siren },
  { to: '/hospitals', label: 'Hospitals', icon: Building2 },
  { to: '/allocation', label: 'Patient Allocation', icon: Activity },
  { to: '/ambulances', label: 'Live Map', icon: Truck },
  { to: '/allocation#intake', label: 'Emergency Intake', icon: Siren },
  { to: '/analytics', label: 'Forecasts', icon: BarChart3 },
  { to: '/agents', label: 'Agent Activity', icon: Bot },
  { to: '/replanning', label: 'Find Another Hospital', icon: RefreshCw },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/admin/users', label: 'User Management', icon: Users, roles: ['ADMIN'] },
];

const DOCK_ITEMS: Array<{ to: string; label: string; icon: React.FC<{ className?: string }>; roles?: MedoraRole[] }> = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/command-centre', label: 'Home Desk', icon: LayoutDashboard },
  { to: '/hospitals', label: 'Hospitals', icon: Building2 },
  { to: '/ambulances', label: 'Map', icon: Truck },
  { to: '/allocation', label: 'Intake', icon: Siren },
  { to: '/analytics', label: 'Forecasts', icon: BarChart3 },
  { to: '/agents', label: 'Activity', icon: Bot },
];

export const SpatialShell: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { backendHealth, activeRequests, loading, refreshAll, sessionUser, authSession, authNotice, clearAuthNotice, logout, report, isAdminView, setViewMode } = useData();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const activeRole = authSession?.user.role ?? null;
  const visibleNavItems = activeRole ? NAV_ITEMS.filter((item) => canAccessRoute(activeRole, item.roles)) : NAV_ITEMS;
  const visibleDockItems = activeRole ? DOCK_ITEMS.filter((item) => canAccessRoute(activeRole, item.roles)) : DOCK_ITEMS;

  const isLanding = location.pathname === '/';
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  // Landing and Auth pages provide their own dedicated full-screen chrome.
  if (isLanding || isAuthPage) {
    return <main className="w-full min-h-screen">{children}</main>;
  }

  return (
    <div className="relative z-10 min-h-screen flex flex-col gap-4 p-3 sm:p-4 lg:p-6 pb-28 sm:pb-28 max-w-[1680px] mx-auto">
      {/* Collapsible glass sidebar drawer — opens when Menu bar button is clicked */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-purple-950/20 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <GlassPanel
            variant="strong"
            reflect={true}
            className="relative w-72 max-w-[84vw] h-[calc(100vh-1.5rem)] m-3 rounded-3xl p-5 flex flex-col z-10 shadow-[0_30px_80px_-20px_rgba(126,72,148,0.32)]"
          >
            <div className="flex items-center justify-between mb-6 px-1">
              <NavLink
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-3"
              >
                <div className="w-10 h-10 rounded-2xl bg-[#a78bfa] text-white flex items-center justify-center shadow-[0_10px_22px_-8px_rgba(167,139,250,0.65)]">
                  <Activity className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <div className="font-bold text-[#241931] text-base">MEDORA AI</div>
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-[#7a688d]">
                    Hospital Coordination
                  </div>
                </div>
              </NavLink>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl bg-white/65 hover:bg-white cursor-pointer transition"
                aria-label="Close menu"
              >
                <X className="w-4 h-4 text-[#4a3a5c]" />
              </button>
            </div>

            <nav className="space-y-1 flex-1 min-h-0 overflow-y-auto medora-scroll pr-1">
              {visibleNavItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={`${to}-${label}`}
                  to={to}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium transition-all ${
                      isActive && !to.includes('#')
                        ? 'bg-[#a78bfa] text-white shadow-[0_10px_24px_-10px_rgba(167,139,250,0.72)]'
                        : 'text-[#4a3a5c] hover:text-[#241931] hover:bg-white/65'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="mt-4 pt-4 border-t border-purple-900/8 px-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 mb-1">
                <ShieldCheck className="w-4 h-4" />
                Approval Required
              </div>
              <p className="text-[11px] leading-relaxed text-[#7a688d]">
                Prototype hospital data. Staff must approve every hospital assignment.
              </p>
            </div>
          </GlassPanel>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col gap-4">
        {/* Top Floating Glass Bar */}
        <GlassPanel variant="strong" reflect={false} className="rounded-2xl px-4 sm:px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/70 hover:bg-white text-[#3c2c4f] border border-white/90 transition cursor-pointer"
              aria-label="Open menu"
              title="Open menu"
            >
              <Menu className="w-5 h-5" />
              <span className="hidden sm:inline text-xs font-semibold">Menu</span>
            </button>
            <div>
              <div className="text-xs font-semibold uppercase tracking-widest text-[#7c5cd6]">
                {isAdminView
                  ? backendHealth?.liveBackendConnected ? 'Admin View · Live Service' : 'Admin View · Offline Snapshot'
                  : 'MEDORA AI Hospital Desk'}
              </div>
              <div className="text-xs text-[#6d5b80]">
                {report
                  ? `${report.summary.total_hospitals} hospitals · Updated ${report.as_of_timestamp_utc.slice(0, 16).replace('T', ' ')} UTC`
                  : 'Loading hospital information…'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {activeRequests > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/12 text-purple-700 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-ping" />
                {activeRequests} in progress
              </span>
            )}
            {(!activeRole || activeRole === 'ADMIN') && (
              <button
                type="button"
                onClick={() => setViewMode(isAdminView ? 'staff' : 'admin')}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                  isAdminView
                    ? 'bg-[#a78bfa] text-white border-[#a78bfa]'
                    : 'bg-white/70 text-[#564666] border-white/90 hover:bg-white'
                }`}
                title={isAdminView ? 'Switch to simplified Hospital Staff View' : 'Show technical details for admins'}
              >
                {isAdminView ? 'Admin View' : 'Staff View'}
              </button>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                backendHealth?.liveBackendConnected
                  ? 'bg-emerald-500/12 text-emerald-700'
                  : 'bg-amber-500/12 text-amber-800'
              }`}
              title={isAdminView ? backendHealth?.detail : backendHealth?.liveBackendConnected ? 'System Status: Connected' : 'System Status: Unable to Load Information'}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  backendHealth?.liveBackendConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {backendHealth?.liveBackendConnected ? 'Connected' : 'Offline Data'}
            </span>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loading}
              className="p-2 rounded-xl bg-white/65 hover:bg-white/90 text-slate-700 border border-white/80 transition cursor-pointer disabled:opacity-50"
              title="Refresh hospital information"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {sessionUser ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-white/70 text-xs font-semibold text-slate-800 border border-white/80">
                  {sessionUser.avatarUrl && (
                    <img
                      src={sessionUser.avatarUrl}
                      alt={sessionUser.name}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover border border-white"
                    />
                  )}
                  <span>{sessionUser.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void logout().then(() => navigate('/login'));
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/70 hover:bg-rose-50 text-xs font-semibold text-rose-700 border border-white/80 cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/70 hover:bg-white text-xs font-semibold text-slate-800 border border-white/80 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}
          </div>
        </GlassPanel>

        {authNotice && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-400/35 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-amber-900">
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={clearAuthNotice}
              className="text-amber-900/70 hover:text-amber-950 font-bold cursor-pointer"
              aria-label="Dismiss notice"
            >
              ×
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0">{children}</main>
      </div>

      {/* VisionOS-style floating bottom glass dock pill */}
      <div className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-[96vw]">
        <GlassPanel
          variant="strong"
          reflect={false}
          className="rounded-full px-2 sm:px-2.5 py-1.5 sm:py-2 flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar shadow-[0_20px_50px_-14px_rgba(15,28,46,0.28)]"
        >
          {visibleDockItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={label}
              aria-label={label}
              className={({ isActive }) =>
                `shrink-0 p-2 sm:px-3.5 sm:py-2 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-[#a78bfa] text-white shadow-[0_8px_18px_-6px_rgba(167,139,250,0.72)]'
                    : 'text-[#564666] hover:text-[#241931] hover:bg-white/75'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">{label}</span>
            </NavLink>
          ))}
        </GlassPanel>
      </div>
    </div>
  );
};
