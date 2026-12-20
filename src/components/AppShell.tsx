import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BarChart3,
  Bell,
  BookOpen,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Database,
  ExternalLink,
  Globe,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  Printer,
  RefreshCw,
  Settings,
  User,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  InstitutionType,
  RoutePath,
  canAccessRoute,
  getDefaultRouteForRole,
  getRoleLabel,
} from '../types';
import { getInitials } from '../utils/format';
import { BrandMark, SchoolCrest } from './BrandMark';
import { Button, InputField, SelectField } from './ui';

interface NavItem {
  label: string;
  route: RoutePath;
  icon: React.ComponentType<{ className?: string }>;
  group: 'platform' | 'main' | 'finance' | 'system';
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Platform Console', route: '/platform', icon: Globe, group: 'platform' },
  { label: 'Dashboard', route: '/dashboard', icon: LayoutDashboard, group: 'main' },
  { label: 'Students', route: '/students', icon: Users, group: 'main' },
  { label: 'Classes', route: '/classes', icon: BookOpen, group: 'main' },
  { label: 'Academic Sessions', route: '/sessions', icon: CalendarRange, group: 'main' },
  { label: 'Fee Structures', route: '/fee-structures', icon: Layers, group: 'finance' },
  { label: 'Payments', route: '/payments', icon: CreditCard, group: 'finance' },
  { label: 'Receipts', route: '/receipts', icon: Printer, group: 'finance' },
  { label: 'Reports', route: '/reports', icon: BarChart3, group: 'finance' },
  { label: 'Settings', route: '/settings', icon: Settings, group: 'system' },
];

const ROUTE_META: Record<RoutePath, { title: string; breadcrumb: string[] }> = {
  '/': { title: 'Home', breadcrumb: ['Home'] },
  '/login': { title: 'Sign In', breadcrumb: ['Sign In'] },
  '/register': { title: 'Create Account', breadcrumb: ['Register'] },
  '/reset-password': { title: 'Reset Password', breadcrumb: ['Reset Password'] },
  '/platform': { title: 'Platform Console', breadcrumb: ['AcademyHub', 'Platform Console'] },
  '/dashboard': { title: 'Dashboard', breadcrumb: ['AcademyHub', 'Dashboard'] },
  '/students': { title: 'Students', breadcrumb: ['AcademyHub', 'Students'] },
  '/classes': { title: 'Classes', breadcrumb: ['AcademyHub', 'Classes'] },
  '/sessions': { title: 'Academic Sessions', breadcrumb: ['AcademyHub', 'Academic Sessions'] },
  '/fee-structures': { title: 'Fee Structures', breadcrumb: ['AcademyHub', 'Finance', 'Fee Structures'] },
  '/payments': { title: 'Payments', breadcrumb: ['AcademyHub', 'Finance', 'Payments'] },
  '/receipts': { title: 'Receipts', breadcrumb: ['AcademyHub', 'Finance', 'Receipts'] },
  '/reports': { title: 'Reports', breadcrumb: ['AcademyHub', 'Finance', 'Reports'] },
  '/settings': { title: 'Settings', breadcrumb: ['AcademyHub', 'Settings'] },
};

function SchoolOnboardingGate() {
  const { completeOnboarding, acceptInvitation, pendingInvitation, logout, authEmail } = useApp();
  const [fullName, setFullName] = useState(pendingInvitation?.fullName || '');
  const [schoolName, setSchoolName] = useState('');
  const [institutionType, setInstitutionType] = useState<InstitutionType>('Private School');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (pendingInvitation) {
    const handleAccept = async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      setSubmitting(true);
      const res = await acceptInvitation(fullName);
      setSubmitting(false);
      if (!res.ok) setError(res.error || 'Unable to accept invitation.');
    };

    return (
      <div className="max-w-lg mx-auto my-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="h-11 w-11 rounded-xl bg-blue-50 text-[#174B87] flex items-center justify-center mb-4">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Accept your school invitation</h1>
        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
          Your email <span className="font-semibold">{authEmail || pendingInvitation.email}</span> has
          been invited to join a school as{' '}
          <span className="font-semibold text-[#174B87]">
            {getRoleLabel(pendingInvitation.role)}
          </span>
          .
        </p>
        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}
        <form onSubmit={handleAccept} className="space-y-4 mt-5">
          <InputField
            label="Your full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Chidinma Okafor"
            required
          />
          <div className="flex items-center justify-between pt-3">
            <Button type="button" variant="secondary" onClick={() => void logout()}>
              Sign out
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Joining school...' : 'Accept invitation'}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await completeOnboarding({ fullName, schoolName, institutionType });
    setSubmitting(false);
    if (!res.ok) setError(res.error || 'Unable to set up school.');
  };

  return (
    <div className="max-w-lg mx-auto my-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
      <h1 className="text-xl font-bold text-slate-900">Complete your school setup</h1>
      <p className="text-sm text-slate-600 mt-1">
        Your login succeeded. Enter your school details below to create an isolated workspace in
        Supabase.
      </p>
      {error && (
        <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4 mt-5">
        <InputField
          label="Administrator full name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="e.g. Adebisi Ogunleye"
          required
        />
        <InputField
          label="School or institute name"
          value={schoolName}
          onChange={(e) => setSchoolName(e.target.value)}
          placeholder="e.g. Bright Future Academy"
          required
        />
        <SelectField
          label="Institution type"
          value={institutionType}
          onChange={(e) => setInstitutionType(e.target.value as InstitutionType)}
        >
          <option value="Private School">Private School</option>
          <option value="Tutorial Centre">Tutorial Centre</option>
          <option value="Training Institute">Training Institute</option>
        </SelectField>
        <div className="flex items-center justify-between pt-3">
          <Button type="button" variant="secondary" onClick={() => void logout()}>
            Sign out
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Creating workspace...' : 'Create school workspace'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    supabaseConfigured,
    authLoading,
    dataLoading,
    dataError,
    needsSchoolOnboarding,
    refreshWorkspace,
    route,
    navigate,
    user,
    role,
    isSuperAdmin,
    isSchoolAdmin,
    isBursarOrAdmin,
    isSchoolSuspended,
    logout,
    settings,
    sessions,
    terms,
    activeSessionId,
    activeTermId,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const activeTerm = terms.find((t) => t.id === activeTermId);
  const meta = ROUTE_META[route];

  useEffect(() => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, [route]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const displayName = user?.fullName || settings.adminName || 'Administrator';
  const displayEmail = user?.email || settings.adminEmail || '';

  const visibleNavItems = role
    ? NAV_ITEMS.filter((item) => canAccessRoute(role, item.route))
    : NAV_ITEMS.filter((item) => item.group !== 'platform');

  const renderNavSection = (title: string, items: NavItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-5">
        <p className="px-3 mb-2 text-xs font-medium text-slate-400">{title}</p>
        <nav className="flex flex-col gap-0.5" aria-label={title}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = route === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => navigate(item.route)}
                className={`w-full flex items-center gap-3 px-3 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#174B87] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    );
  };

  const homeRoute: RoutePath = role ? getDefaultRouteForRole(role) : '/dashboard';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => navigate(homeRoute)}
          className="text-left cursor-pointer focus-visible:outline-2 rounded-md"
        >
          <BrandMark />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 -mr-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5">
        {renderNavSection(
          'Platform',
          visibleNavItems.filter((i) => i.group === 'platform')
        )}
        {renderNavSection(
          'Administration',
          visibleNavItems.filter((i) => i.group === 'main')
        )}
        {renderNavSection(
          'Finance',
          visibleNavItems.filter((i) => i.group === 'finance')
        )}
        {renderNavSection(
          'System',
          visibleNavItems.filter((i) => i.group === 'system')
        )}
      </div>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <div className="px-2 py-2 mb-1 flex items-center gap-2.5 min-w-0">
          {!isSuperAdmin && (
            <SchoolCrest
              logoUrl={settings.logoUrl}
              schoolName={settings.schoolName}
              size="sm"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-800 truncate">
              {isSuperAdmin ? 'AcademyHub Platform' : settings.schoolName}
            </p>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {isSuperAdmin
                ? 'Super Admin Workspace'
                : activeSession && activeTerm
                  ? `${activeSession.name} · ${activeTerm.name}`
                  : supabaseConfigured
                    ? 'No active term selected'
                    : 'Database not connected'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="w-full flex items-center gap-3 px-3 min-h-[38px] rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          Landing page
        </button>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center gap-3 px-3 min-h-[38px] rounded-lg text-sm font-medium text-[#B91C1C] hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          Log out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F7FB] text-slate-900">
      <aside className="hidden lg:block w-[252px] shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div className="fixed inset-0 bg-slate-900/45" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-[276px] max-w-[85vw] h-full border-r border-slate-200 bg-white z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
                {meta.breadcrumb.map((crumb, idx) => {
                  const isLast = idx === meta.breadcrumb.length - 1;
                  return (
                    <React.Fragment key={crumb}>
                      {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />}
                      <span
                        className={`truncate ${isLast ? 'text-slate-800 font-medium' : 'text-slate-500'}`}
                      >
                        {crumb}
                      </span>
                    </React.Fragment>
                  );
                })}
              </nav>
              <p className="sm:hidden text-sm font-semibold text-slate-900 truncate">{meta.title}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isBursarOrAdmin && !isSchoolSuspended && (
              <button
                type="button"
                onClick={() => navigate('/payments', { paymentTab: 'record' })}
                className="hidden md:inline-flex items-center gap-2 px-3.5 min-h-[38px] rounded-lg text-xs font-semibold bg-[#174B87] text-white hover:bg-[#123D70] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                Record payment
              </button>
            )}

            {isBursarOrAdmin && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setProfileOpen(false);
                }}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative h-10 w-10 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-semibold flex items-center justify-center leading-none tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Notifications</p>
                      <p className="text-xs text-slate-500">{unreadCount} unread updates</p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500">
                        No updates yet. Recent payments and balance alerts will appear here.
                      </p>
                    ) : (
                      notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(item.id);
                            if (item.route) navigate(item.route);
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                            item.read ? 'bg-white' : 'bg-blue-50/45'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-medium text-slate-900">{item.title}</p>
                            <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                              {item.timeLabel}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            )}

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                aria-expanded={profileOpen}
                className="flex items-center gap-2.5 pl-1.5 pr-2 py-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer min-h-[40px]"
              >
                <span className="h-8 w-8 rounded-full bg-[#174B87] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {getInitials(displayName)}
                </span>
                <span className="hidden sm:flex flex-col items-start leading-tight text-left">
                  <span className="text-sm font-semibold text-slate-900 max-w-[140px] truncate">
                    {displayName}
                  </span>
                  <span className="text-xs text-slate-500 max-w-[140px] truncate">
                    {user?.role || settings.adminRole}
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400 hidden sm:block shrink-0" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-lg z-40 py-1.5">
                  <div className="px-4 py-2.5 border-b border-slate-100">
                    <p className="text-sm font-semibold text-slate-900 truncate">{displayName}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {displayEmail || 'Not signed in'}
                    </p>
                    {role && (
                      <p className="text-[11px] font-semibold text-[#174B87] mt-1">
                        {getRoleLabel(role)}
                      </p>
                    )}
                  </div>
                  {isSchoolAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate('/settings')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <User className="h-4 w-4 text-slate-400" />
                      Account &amp; school settings
                    </button>
                  )}
                  {isBursarOrAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate('/sessions')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <CalendarRange className="h-4 w-4 text-slate-400" />
                      Academic sessions
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate('/platform')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Globe className="h-4 w-4 text-slate-400" />
                      Platform console
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {!supabaseConfigured && (
            <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-start gap-3 no-print">
              <Database className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  Connect your Supabase project to enable live records
                </p>
                <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                  Add <code className="font-mono bg-white/80 px-1 py-0.5 rounded border border-amber-200">VITE_SUPABASE_URL</code> and{' '}
                  <code className="font-mono bg-white/80 px-1 py-0.5 rounded border border-amber-200">VITE_SUPABASE_ANON_KEY</code>{' '}
                  to your environment settings, then execute the SQL files in{' '}
                  <code className="font-mono bg-white/80 px-1 py-0.5 rounded border border-amber-200">supabase/migrations/</code>.
                  See <code className="font-mono">SUPABASE_SETUP.md</code> for step-by-step instructions. No mock data is used for database operations.
                </p>
              </div>
            </div>
          )}

          {isSchoolSuspended && !isSuperAdmin && (
            <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 no-print">
              <Ban className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#B91C1C]">
                  This school account is currently suspended
                </p>
                <p className="text-xs text-slate-700 mt-1">
                  Existing records remain safely stored, but recording new payments and staff changes are paused until a platform administrator reactivates your school.
                </p>
              </div>
            </div>
          )}

          {dataError && (
            <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-sm text-[#B91C1C]">{dataError}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void refreshWorkspace()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          {authLoading || dataLoading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-[#174B87] mb-3" aria-hidden="true" />
              <p className="text-sm font-medium">Loading your school records…</p>
            </div>
          ) : needsSchoolOnboarding ? (
            <SchoolOnboardingGate />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
