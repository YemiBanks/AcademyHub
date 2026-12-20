import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  UserX,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SchoolCrest } from '../components/BrandMark';
import { Button, PaymentStatusText } from '../components/ui';
import { useApp } from '../context/AppContext';
import { computeFilteredAnalytics } from '../utils/financialAnalytics';
import { formatCompactCurrency, formatCurrency, formatDate, toMinorUnits } from '../utils/format';

export function DashboardPage() {
  const {
    navigate,
    settings,
    sessions,
    terms,
    activeSessionId,
    activeTermId,
    classes,
    students,
    feeStructures,
    studentFeeAssignments,
    payments,
    dataLoading,
    dataError,
    refreshWorkspace,
    getStudentById,
    getClassById,
    isSchoolSuspended,
  } = useApp();

  const [sessionFilter, setSessionFilter] = useState<string>(activeSessionId || 'all');
  const [termFilter, setTermFilter] = useState<string>(activeTermId || 'all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  // Sync default filter once workspace loads active session/term on first visit
  const [initializedPeriod, setInitializedPeriod] = useState(Boolean(activeSessionId));
  useEffect(() => {
    if (!initializedPeriod && activeSessionId) {
      setSessionFilter(activeSessionId);
      setTermFilter(activeTermId || 'all');
      setInitializedPeriod(true);
    }
  }, [activeSessionId, activeTermId, initializedPeriod]);

  const availableTerms = useMemo(
    () => (sessionFilter === 'all' ? terms : terms.filter((t) => t.sessionId === sessionFilter)),
    [sessionFilter, terms]
  );

  const hasCustomFilters = Boolean(
    classFilter !== 'all' ||
      dateFrom ||
      dateTo ||
      sessionFilter !== (activeSessionId || 'all') ||
      termFilter !== (activeTermId || 'all')
  );

  const clearFilters = () => {
    setSessionFilter(activeSessionId || 'all');
    setTermFilter(activeTermId || 'all');
    setClassFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const analytics = useMemo(
    () =>
      computeFilteredAnalytics({
        students,
        classes,
        sessions,
        terms,
        feeStructures,
        studentFeeAssignments,
        payments,
        filters: {
          sessionId: sessionFilter,
          termId: termFilter,
          classId: classFilter,
          dateFrom,
          dateTo,
        },
      }),
    [
      classFilter,
      classes,
      dateFrom,
      dateTo,
      feeStructures,
      payments,
      sessionFilter,
      sessions,
      studentFeeAssignments,
      students,
      termFilter,
      terms,
    ]
  );

  const classChartData = useMemo(
    () => analytics.classRows.filter((row) => row.expected > 0 || row.collected > 0 || row.outstanding > 0),
    [analytics.classRows]
  );

  const recentPayments = analytics.validPayments.slice(0, 8);

  if (dataLoading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-slate-500">
        <Loader2 className="h-7 w-7 animate-spin text-[#174B87] mb-3" aria-hidden="true" />
        <p className="text-sm font-medium">Loading dashboard analytics…</p>
      </div>
    );
  }

  if (dataError) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#B91C1C]">Unable to load dashboard data</p>
            <p className="text-xs text-red-800/85 mt-1">{dataError}</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void refreshWorkspace()}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div>
      {/* School Header */}
      <div className="mb-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <SchoolCrest logoUrl={settings.logoUrl} schoolName={settings.schoolName} size="md" />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
              {settings.schoolName}
            </h1>
            <p className="text-sm text-slate-500 truncate mt-0.5">
              {settings.schoolMotto || `${settings.institutionType} · Real-time fee collection overview`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button variant="secondary" onClick={() => navigate('/reports')}>
            View reports
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          {!isSchoolSuspended && (
            <Button onClick={() => navigate('/payments', { paymentTab: 'record' })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record payment
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <section
        aria-label="Dashboard filters"
        className="mb-6 bg-white border border-slate-200 rounded-xl p-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="dash-session" className="block text-xs font-medium text-slate-600 mb-1">
              Academic session
            </label>
            <select
              id="dash-session"
              value={sessionFilter}
              onChange={(e) => {
                const next = e.target.value;
                setSessionFilter(next);
                if (next === 'all') {
                  setTermFilter('all');
                } else {
                  const first = terms.find((t) => t.sessionId === next);
                  setTermFilter(first?.id || 'all');
                }
              }}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-term" className="block text-xs font-medium text-slate-600 mb-1">
              Term
            </label>
            <select
              id="dash-term"
              value={termFilter}
              onChange={(e) => setTermFilter(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All terms</option>
              {availableTerms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-class" className="block text-xs font-medium text-slate-600 mb-1">
              Class
            </label>
            <select
              id="dash-class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All classes</option>
              {classes
                .filter((c) => c.status === 'Active')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-date-from" className="block text-xs font-medium text-slate-600 mb-1">
              From date
            </label>
            <input
              id="dash-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="dash-date-to" className="block text-xs font-medium text-slate-600 mb-1">
              To date
            </label>
            <input
              id="dash-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        {(hasCustomFilters || analytics.reversedCountInScope > 0) && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Valid totals exclude reversed payments
              {analytics.reversedCountInScope > 0
                ? ` (${analytics.reversedCountInScope} reversed · ${formatCurrency(
                    analytics.reversedAmountInScope,
                    settings.currency
                  )} excluded)`
                : ''}
              .
            </span>
            {hasCustomFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 font-medium text-[#174B87] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* 8 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Total students"
          value={String(analytics.totalStudents)}
          sublabel="Active enrolled students"
          icon={<Users className="h-5 w-5 text-[#174B87]" aria-hidden="true" />}
        />
        <KpiCard
          label="Total classes"
          value={String(analytics.totalClasses)}
          sublabel="Active classes in filter"
          icon={<BookOpen className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />}
        />
        <KpiCard
          label="Total expected fees"
          value={formatCurrency(analytics.totalExpected, settings.currency)}
          sublabel="Assigned fees after adjustments"
          icon={<Wallet className="h-5 w-5 text-slate-700" aria-hidden="true" />}
        />
        <KpiCard
          label="Total amount collected"
          value={formatCurrency(analytics.totalCollected, settings.currency)}
          sublabel={`${analytics.collectionRate}% collection rate`}
          valueTone="text-[#15803D]"
          icon={<TrendingUp className="h-5 w-5 text-[#16A34A]" aria-hidden="true" />}
        />
        <KpiCard
          label="Total outstanding balance"
          value={formatCurrency(analytics.totalOutstanding, settings.currency)}
          sublabel={`${analytics.debtRows.length} students with balance`}
          valueTone="text-[#B45309]"
          icon={<AlertCircle className="h-5 w-5 text-[#D97706]" aria-hidden="true" />}
        />
        <KpiCard
          label="Fully paid students"
          value={String(analytics.paidCount)}
          sublabel="Zero outstanding balance"
          valueTone="text-[#15803D]"
          icon={<CheckCircle2 className="h-5 w-5 text-[#16A34A]" aria-hidden="true" />}
        />
        <KpiCard
          label="Partially paid students"
          value={String(analytics.partialCount)}
          sublabel="Instalments received"
          valueTone="text-[#B45309]"
          icon={<Clock className="h-5 w-5 text-[#D97706]" aria-hidden="true" />}
        />
        <KpiCard
          label="Unpaid students"
          value={String(analytics.unpaidCount)}
          sublabel="No valid payment yet"
          valueTone="text-[#B91C1C]"
          icon={<UserX className="h-5 w-5 text-[#DC2626]" aria-hidden="true" />}
        />
      </div>

      {/* Charts Row 1: Monthly Collections + Expected vs Collected */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Monthly payment collections</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Valid fee payments received per month
            </p>
          </div>
          {analytics.monthlyRows.length === 0 ? (
            <ChartEmptyState message="No valid payments recorded for the selected filters." />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.monthlyRows} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="monthlyFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#174B87" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#174B87" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactCurrency(Number(v), settings.currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), settings.currency)}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="Collected"
                    stroke="#174B87"
                    strokeWidth={2.5}
                    fill="url(#monthlyFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Expected vs. collected fees</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparison of total billed fees against collected payments
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#94A3B8]" aria-hidden="true" />
                Expected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#16A34A]" aria-hidden="true" />
                Collected
              </span>
            </div>
          </div>
          {classChartData.length === 0 ? (
            <ChartEmptyState
              message="No fee obligations configured for the selected period."
              action={
                <Button variant="secondary" size="sm" onClick={() => navigate('/fee-structures')}>
                  Configure fee structures
                </Button>
              }
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classChartData} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactCurrency(Number(v), settings.currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), settings.currency)}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.name || ''}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Bar dataKey="expected" name="Expected" fill="#94A3B8" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="collected" name="Collected" fill="#16A34A" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Charts Row 2: Collections by Class + Payment Methods + Payment Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Collections by class</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Collected vs. remaining balance per class
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#174B87]" aria-hidden="true" />
                Collected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#CBD5E1]" aria-hidden="true" />
                Outstanding
              </span>
            </div>
          </div>
          {classChartData.length === 0 ? (
            <ChartEmptyState message="No class collection data yet." />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classChartData} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactCurrency(Number(v), settings.currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), settings.currency)}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.name || ''}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Bar dataKey="collected" name="Collected" stackId="a" fill="#174B87" maxBarSize={38} />
                  <Bar
                    dataKey="outstanding"
                    name="Outstanding"
                    stackId="a"
                    fill="#CBD5E1"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={38}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">Payment methods</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Valid collections by channel</p>
          {analytics.methodRows.length === 0 ? (
            <ChartEmptyState message="No valid payments recorded yet." />
          ) : (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
              <div className="h-44 w-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.methodRows}
                      dataKey="amount"
                      nameKey="method"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {analytics.methodRows.map((entry) => (
                        <Cell key={entry.method} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatCurrency(Number(val), settings.currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 w-full divide-y divide-slate-100 text-xs">
                {analytics.methodRows.map((entry) => (
                  <div key={entry.method} className="py-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-slate-700 font-medium truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: entry.color }}
                        aria-hidden="true"
                      />
                      {entry.method}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {entry.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">Payment status</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Student distribution</p>
          {analytics.totalStudents === 0 ? (
            <ChartEmptyState message="No active students found." />
          ) : (
            <div className="flex flex-col items-center gap-3">
              <div className="h-40 w-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.statusDistribution.filter((s) => s.count > 0)}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={42}
                      outerRadius={66}
                      paddingAngle={2}
                    >
                      {analytics.statusDistribution
                        .filter((s) => s.count > 0)
                        .map((entry) => (
                          <Cell key={entry.status} fill={entry.color} />
                        ))}
                    </Pie>
                    <Tooltip formatter={(val) => `${val} students`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full divide-y divide-slate-100 text-xs">
                {analytics.statusDistribution.map((entry) => {
                  const pct =
                    analytics.totalStudents > 0
                      ? Math.round((entry.count / analytics.totalStudents) * 100)
                      : 0;
                  return (
                    <div key={entry.status} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden="true"
                        />
                        {entry.label}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {entry.count} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Recent Payments Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent payments</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest valid payments matching your active filters
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500">
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              Today:{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatCurrency(analytics.todayCollected, settings.currency)}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => navigate('/payments', { paymentTab: 'history' })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#174B87] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {recentPayments.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No valid payments found</p>
            <p className="text-xs text-slate-500 mt-1">
              Record a fee payment or adjust the session, term, class, or date filters above.
            </p>
            {!isSchoolSuspended && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => navigate('/payments', { paymentTab: 'record' })}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Record payment
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Payment ref.</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Balance status</th>
                  <th className="px-5 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPayments.map((payment) => {
                  const student = getStudentById(payment.studentId);
                  const cls = getClassById(payment.classId);
                  const status = toMinorUnits(payment.balanceAfterPayment) === 0 ? 'Paid' : 'Partial';
                  return (
                    <tr key={payment.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900 whitespace-nowrap">
                          {student
                            ? [student.firstName, student.middleName, student.lastName]
                                .filter(Boolean)
                                .join(' ')
                            : 'Student'}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {student?.studentCode || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-mono text-slate-700 whitespace-nowrap">
                        {payment.paymentReference || payment.receiptNumber}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {cls?.name || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {payment.paymentMethod}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {formatDate(payment.paymentDate)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(payment.amountPaid, settings.currency)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <PaymentStatusText status={status} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate('/receipts', { receiptId: payment.id })}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sublabel,
  icon,
  valueTone = 'text-slate-900',
}: {
  label: string;
  value: string;
  sublabel: string;
  icon: React.ReactNode;
  valueTone?: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1.5 truncate ${valueTone}`}>
          {value}
        </p>
        <p className="text-xs text-slate-500 mt-1 truncate">{sublabel}</p>
      </div>
      <span className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
        {icon}
      </span>
    </div>
  );
}

function ChartEmptyState({
  message,
  action,
}: {
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="h-56 flex flex-col items-center justify-center text-center text-sm text-slate-500 px-4">
      <p>{message}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
