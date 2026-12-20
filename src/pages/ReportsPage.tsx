import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarRange,
  CreditCard,
  Download,
  FileDown,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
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
import { Button, EmptyState, PageIntro, PaymentStatusText } from '../components/ui';
import { useApp } from '../context/AppContext';
import { computeFilteredAnalytics } from '../utils/financialAnalytics';
import {
  exportRowsToCsv,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  getTodayISO,
  sumMoney,
} from '../utils/format';
import { downloadFinancialReportPdf, formatPdfCurrency } from '../utils/reportPdf';

type ReportTab =
  | 'daily'
  | 'monthly'
  | 'students'
  | 'debt'
  | 'classes'
  | 'sessions'
  | 'methods';

const REPORT_TABS: Array<{
  id: ReportTab;
  label: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'daily',
    label: 'Daily collections',
    title: 'Daily Collection Report',
    subtitle: 'Day-by-day summary of valid fee payments broken down by payment channel.',
    icon: Calendar,
  },
  {
    id: 'monthly',
    label: 'Monthly collections',
    title: 'Monthly Collection Report',
    subtitle: 'Month-by-month revenue totals and transaction counts.',
    icon: CalendarRange,
  },
  {
    id: 'students',
    label: 'Student payments',
    title: 'Student Payment Report',
    subtitle: 'Individual student fee obligations, valid payments, balances, and status.',
    icon: Users,
  },
  {
    id: 'debt',
    label: 'Outstanding debt',
    title: 'Outstanding Debt Report',
    subtitle: 'Active students with remaining fee balances sorted from highest debt.',
    icon: AlertCircle,
  },
  {
    id: 'classes',
    label: 'Class financial',
    title: 'Class Financial Report',
    subtitle: 'Expected fees, collections, outstanding balances, and recovery rates per class.',
    icon: Layers,
  },
  {
    id: 'sessions',
    label: 'Academic sessions',
    title: 'Academic Session Report',
    subtitle: 'Cross-session comparison of expected fees, collections, and outstanding balances.',
    icon: CalendarRange,
  },
  {
    id: 'methods',
    label: 'Payment methods',
    title: 'Payment Method Report',
    subtitle: 'Total valid payments received through Cash, Bank Transfer, POS, Cheque, and Other.',
    icon: CreditCard,
  },
];

export function ReportsPage() {
  const {
    sessions,
    terms,
    activeSessionId,
    activeTermId,
    classes,
    students,
    feeStructures,
    studentFeeAssignments,
    payments,
    settings,
    dataLoading,
    dataError,
    refreshWorkspace,
    pushToast,
    navigate,
  } = useApp();

  const [activeTab, setActiveTab] = useState<ReportTab>('daily');
  const [sessionFilter, setSessionFilter] = useState<string>(activeSessionId || 'all');
  const [termFilter, setTermFilter] = useState<string>(activeTermId || 'all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);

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

  const activeMeta = REPORT_TABS.find((t) => t.id === activeTab) || REPORT_TABS[0];

  const filterSummary = useMemo(() => {
    const sesLabel =
      sessionFilter === 'all'
        ? 'All sessions'
        : sessions.find((s) => s.id === sessionFilter)?.name || 'Session';
    const trmLabel =
      termFilter === 'all' ? 'All terms' : terms.find((t) => t.id === termFilter)?.name || 'Term';
    const clsLabel =
      classFilter === 'all'
        ? 'All classes'
        : classes.find((c) => c.id === classFilter)?.name || 'Class';
    const dateLabel =
      dateFrom || dateTo ? `${dateFrom || 'Start'} to ${dateTo || 'Today'}` : 'All dates';
    return `${sesLabel} · ${trmLabel} · ${clsLabel} · ${dateLabel}`;
  }, [classFilter, classes, dateFrom, dateTo, sessionFilter, sessions, termFilter, terms]);

  const hasFilters = Boolean(
    classFilter !== 'all' ||
      dateFrom ||
      dateTo ||
      sessionFilter !== (activeSessionId || 'all') ||
      termFilter !== (activeTermId || 'all')
  );

  const resetFilters = () => {
    setSessionFilter(activeSessionId || 'all');
    setTermFilter(activeTermId || 'all');
    setClassFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  // Build tabular export payload for whichever of the 7 reports is active
  const buildExportDataset = (forPdf: boolean) => {
    const fmt = (val: number) =>
      forPdf ? formatPdfCurrency(val, settings.currency) : val;

    switch (activeTab) {
      case 'daily': {
        const cashSum = sumMoney(analytics.dailyRows.map((r) => r.cash));
        const bankSum = sumMoney(analytics.dailyRows.map((r) => r.bankTransfer));
        const posSum = sumMoney(analytics.dailyRows.map((r) => r.pos));
        const otherSum = sumMoney(analytics.dailyRows.map((r) => r.other));
        const txSum = analytics.dailyRows.reduce((acc, r) => acc + r.count, 0);
        return {
          headers: ['Date', 'Payments', 'Cash', 'Bank Transfer', 'POS', 'Other', 'Total'],
          rows: analytics.dailyRows.map((r) => [
            forPdf ? formatDate(r.date) : r.date,
            r.count,
            fmt(r.cash),
            fmt(r.bankTransfer),
            fmt(r.pos),
            fmt(r.other),
            fmt(r.total),
          ]),
          totalsRow: ['Total', txSum, fmt(cashSum), fmt(bankSum), fmt(posSum), fmt(otherSum), fmt(analytics.totalCollected)],
          rightAlignCols: [1, 2, 3, 4, 5, 6],
        };
      }
      case 'monthly': {
        const txSum = analytics.monthlyRows.reduce((acc, r) => acc + r.count, 0);
        return {
          headers: ['Month', 'Transactions', 'Total Collected'],
          rows: analytics.monthlyRows.map((r) => [r.label, r.count, fmt(r.total)]),
          totalsRow: ['Total', txSum, fmt(analytics.totalCollected)],
          rightAlignCols: [1, 2],
        };
      }
      case 'students': {
        const paidTotal = sumMoney(analytics.studentRows.map((r) => r.totalPaid));
        return {
          headers: ['Student Name', 'Admission No.', 'Class', 'Expected Fee', 'Paid', 'Balance', 'Status'],
          rows: analytics.studentRows.map((r) => [
            r.fullName,
            r.studentCode,
            r.className,
            fmt(r.totalFee),
            fmt(r.totalPaid),
            fmt(r.balance),
            r.status === 'Paid' ? 'Fully paid' : r.status === 'Partial' ? 'Partially paid' : 'Unpaid',
          ]),
          totalsRow: [
            `Total (${analytics.studentRows.length})`,
            '',
            '',
            fmt(analytics.totalExpected),
            fmt(paidTotal),
            fmt(analytics.totalOutstanding),
            `${analytics.collectionRate}%`,
          ],
          rightAlignCols: [3, 4, 5],
        };
      }
      case 'debt': {
        const debtExpected = sumMoney(analytics.debtRows.map((r) => r.totalFee));
        const debtPaid = sumMoney(analytics.debtRows.map((r) => r.totalPaid));
        const debtBal = sumMoney(analytics.debtRows.map((r) => r.balance));
        return {
          headers: ['Student Name', 'Admission No.', 'Class', 'Parent Phone', 'Expected', 'Paid', 'Balance Due'],
          rows: analytics.debtRows.map((r) => [
            r.fullName,
            r.studentCode,
            r.className,
            r.phone || '—',
            fmt(r.totalFee),
            fmt(r.totalPaid),
            fmt(r.balance),
          ]),
          totalsRow: [
            `Total Debtors (${analytics.debtRows.length})`,
            '',
            '',
            '',
            fmt(debtExpected),
            fmt(debtPaid),
            fmt(debtBal),
          ],
          rightAlignCols: [4, 5, 6],
        };
      }
      case 'classes': {
        const stCount = analytics.classRows.reduce((acc, r) => acc + r.students, 0);
        return {
          headers: ['Class', 'Students', 'Expected', 'Collected', 'Outstanding', 'Paid', 'Partial', 'Unpaid', 'Rate'],
          rows: analytics.classRows.map((r) => [
            r.name,
            r.students,
            fmt(r.expected),
            fmt(r.collected),
            fmt(r.outstanding),
            r.paidCount,
            r.partialCount,
            r.unpaidCount,
            `${r.rate}%`,
          ]),
          totalsRow: [
            'Total',
            stCount,
            fmt(analytics.totalExpected),
            fmt(analytics.totalCollected),
            fmt(analytics.totalOutstanding),
            analytics.paidCount,
            analytics.partialCount,
            analytics.unpaidCount,
            `${analytics.collectionRate}%`,
          ],
          rightAlignCols: [1, 2, 3, 4, 5, 6, 7, 8],
        };
      }
      case 'sessions': {
        const sesExpected = sumMoney(analytics.sessionRows.map((r) => r.expected));
        const sesCollected = sumMoney(analytics.sessionRows.map((r) => r.collected));
        const sesOutstanding = sumMoney(analytics.sessionRows.map((r) => r.outstanding));
        const sesTx = analytics.sessionRows.reduce((acc, r) => acc + r.paymentCount, 0);
        return {
          headers: ['Academic Session', 'Status', 'Terms', 'Transactions', 'Expected', 'Collected', 'Outstanding', 'Rate'],
          rows: analytics.sessionRows.map((r) => [
            r.name,
            r.isArchived ? 'Archived' : r.isActive ? 'Active' : 'Inactive',
            r.termCount,
            r.paymentCount,
            fmt(r.expected),
            fmt(r.collected),
            fmt(r.outstanding),
            `${r.rate}%`,
          ]),
          totalsRow: [
            'All Sessions',
            '',
            '',
            sesTx,
            fmt(sesExpected),
            fmt(sesCollected),
            fmt(sesOutstanding),
            '',
          ],
          rightAlignCols: [2, 3, 4, 5, 6, 7],
        };
      }
      case 'methods':
      default: {
        const txSum = analytics.methodRows.reduce((acc, r) => acc + r.count, 0);
        return {
          headers: ['Payment Method', 'Transactions', 'Amount Collected', 'Share (%)'],
          rows: analytics.methodRows.map((r) => [
            r.method,
            r.count,
            fmt(r.amount),
            `${r.percentage}%`,
          ]),
          totalsRow: ['Total', txSum, fmt(analytics.totalCollected), analytics.totalCollected > 0 ? '100%' : '0%'],
          rightAlignCols: [1, 2, 3],
        };
      }
    }
  };

  const handleExportCsv = () => {
    const dataset = buildExportDataset(false);
    const filename = `academyhub-${activeTab}-report-${getTodayISO()}.csv`;
    exportRowsToCsv(filename, dataset.headers, dataset.rows);
    pushToast('success', 'CSV report downloaded', `${activeMeta.title} exported.`);
  };

  const handleExportPdf = () => {
    setExportingPdf(true);
    try {
      const dataset = buildExportDataset(true);
      downloadFinancialReportPdf({
        title: activeMeta.title,
        subtitle: activeMeta.subtitle,
        filterSummary,
        settings,
        metrics: [
          { label: 'Total expected', value: formatPdfCurrency(analytics.totalExpected, settings.currency) },
          { label: 'Valid collected', value: formatPdfCurrency(analytics.totalCollected, settings.currency) },
          { label: 'Outstanding', value: formatPdfCurrency(analytics.totalOutstanding, settings.currency) },
          { label: 'Collection rate', value: `${analytics.collectionRate}%` },
        ],
        headers: dataset.headers,
        rows: dataset.rows,
        totalsRow: dataset.totalsRow,
        rightAlignCols: dataset.rightAlignCols,
        footnote:
          analytics.reversedCountInScope > 0
            ? `Audit note: ${analytics.reversedCountInScope} reversed payment(s) totaling ${formatPdfCurrency(
                analytics.reversedAmountInScope,
                settings.currency
              )} are excluded from valid collection totals.`
            : 'All amounts reflect valid (non-reversed) payments recorded in Supabase.',
        filename: `academyhub-${activeTab}-report-${getTodayISO()}.pdf`,
      });
      pushToast('success', 'PDF report downloaded', `${activeMeta.title} saved as PDF.`);
    } catch {
      pushToast('error', 'Unable to export PDF', 'Please try again or use the Print button.');
    } finally {
      setExportingPdf(false);
    }
  };

  if (dataLoading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-slate-500">
        <Loader2 className="h-7 w-7 animate-spin text-[#174B87] mb-3" aria-hidden="true" />
        <p className="text-sm font-medium">Loading financial reports…</p>
      </div>
    );
  }

  if (dataError) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#B91C1C]">Unable to load financial reports</p>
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
      <div className="no-print">
        <PageIntro
          title="Financial Reports"
          description="Generate auditable collection, debt, class, session, and payment method reports from live records."
          actions={
            <>
              <Button variant="secondary" onClick={handleExportCsv}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print
              </Button>
              <Button disabled={exportingPdf} onClick={handleExportPdf}>
                {exportingPdf ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                )}
                Export PDF
              </Button>
            </>
          }
        />
      </div>

      {/* Filters */}
      <section
        aria-label="Report filters"
        className="bg-white border border-slate-200 rounded-xl p-4 mb-5 no-print"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="rep-session" className="block text-xs font-medium text-slate-600 mb-1">
              Academic session
            </label>
            <select
              id="rep-session"
              value={sessionFilter}
              onChange={(e) => {
                const next = e.target.value;
                setSessionFilter(next);
                if (next === 'all') {
                  setTermFilter('all');
                } else {
                  setTermFilter(terms.find((t) => t.sessionId === next)?.id || 'all');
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
            <label htmlFor="rep-term" className="block text-xs font-medium text-slate-600 mb-1">
              Term
            </label>
            <select
              id="rep-term"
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
            <label htmlFor="rep-class" className="block text-xs font-medium text-slate-600 mb-1">
              Class
            </label>
            <select
              id="rep-class"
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
            <label htmlFor="rep-from" className="block text-xs font-medium text-slate-600 mb-1">
              From date
            </label>
            <input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="rep-to" className="block text-xs font-medium text-slate-600 mb-1">
              To date
            </label>
            <input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Reversed payments are automatically excluded from all valid totals
            {analytics.reversedCountInScope > 0
              ? ` (${analytics.reversedCountInScope} excluded · ${formatCurrency(
                  analytics.reversedAmountInScope,
                  settings.currency
                )})`
              : ''}
            .
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 font-medium text-[#174B87] hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* 7 Report Tabs */}
      <div className="mb-5 overflow-x-auto no-print">
        <div
          role="tablist"
          aria-label="Financial report types"
          className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 min-w-full sm:min-w-0"
        >
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#174B87] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Print-only Report Header */}
      <div className="hidden print:block mb-4 pb-3 border-b border-slate-300">
        <h1 className="text-xl font-bold text-[#174B87]">{settings.schoolName}</h1>
        <h2 className="text-base font-semibold text-slate-900 mt-1">{activeMeta.title}</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          {filterSummary} · Generated {formatDate(getTodayISO())}
        </p>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <MetricBox label="Total expected" value={formatCurrency(analytics.totalExpected, settings.currency)} />
        <MetricBox
          label="Valid collected"
          value={formatCurrency(analytics.totalCollected, settings.currency)}
          tone="text-[#15803D]"
        />
        <MetricBox
          label="Outstanding balance"
          value={formatCurrency(analytics.totalOutstanding, settings.currency)}
          tone="text-[#B45309]"
        />
        <MetricBox
          label="Collection rate"
          value={`${analytics.collectionRate}%`}
          tone="text-[#174B87]"
        />
      </div>

      {/* Contextual Report Chart (Hidden on long student/debt tables to keep print crisp) */}
      {activeTab === 'monthly' && analytics.monthlyRows.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 mb-6">
          <h2 className="text-base font-semibold text-slate-900">Monthly collection trend</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Valid payments grouped by calendar month</p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.monthlyRows} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactCurrency(Number(v), settings.currency)} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), settings.currency)} contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Bar dataKey="total" name="Collected" fill="#174B87" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {activeTab === 'classes' && analytics.classRows.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 mb-6">
          <h2 className="text-base font-semibold text-slate-900">Expected vs. collected by class</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Active classes within selected filters</p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.classRows} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="shortName" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactCurrency(Number(v), settings.currency)} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), settings.currency)} labelFormatter={(_, p) => p?.[0]?.payload?.name || ''} contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Bar dataKey="expected" name="Expected" fill="#94A3B8" radius={[4, 4, 0, 0]} maxBarSize={26} />
                <Bar dataKey="collected" name="Collected" fill="#174B87" radius={[4, 4, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {activeTab === 'methods' && analytics.methodRows.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 mb-6">
          <h2 className="text-base font-semibold text-slate-900">Channel share</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Proportion of valid collections by payment method</p>
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="h-52 w-52 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={analytics.methodRows} dataKey="amount" nameKey="method" innerRadius={52} outerRadius={80} paddingAngle={2}>
                    {analytics.methodRows.map((entry) => (
                      <Cell key={entry.method} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatCurrency(Number(val), settings.currency)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 w-full divide-y divide-slate-100 text-sm">
              {analytics.methodRows.map((entry) => (
                <div key={entry.method} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                    <span className="h-3 w-3 rounded-sm shrink-0" style={{ backgroundColor: entry.color }} aria-hidden="true" />
                    {entry.method}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrency(entry.amount, settings.currency)} ({entry.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Active Report Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">{activeMeta.title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{activeMeta.subtitle}</p>
        </div>

        {activeTab === 'daily' && (
          analytics.dailyRows.length === 0 ? (
            <EmptyState
              icon={<Calendar className="h-6 w-6" />}
              title="No daily collections"
              description="No valid payments match your current session, term, class, or date filters."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Payments</th>
                    <th className="px-4 py-3 text-right">Cash</th>
                    <th className="px-4 py-3 text-right">Bank Transfer</th>
                    <th className="px-4 py-3 text-right">POS</th>
                    <th className="px-4 py-3 text-right">Other</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.dailyRows.map((row) => (
                    <tr key={row.date} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">{formatDate(row.date)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{row.count}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.cash, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.bankTransfer, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.pos, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.other, settings.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-[#15803D]">{formatCurrency(row.total, settings.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === 'monthly' && (
          analytics.monthlyRows.length === 0 ? (
            <EmptyState
              icon={<CalendarRange className="h-6 w-6" />}
              title="No monthly collections"
              description="No valid payments recorded in this filter scope yet."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Month</th>
                    <th className="px-4 py-3 text-right">Valid transactions</th>
                    <th className="px-5 py-3 text-right">Total collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.monthlyRows.map((row) => (
                    <tr key={row.monthKey} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">{row.label}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{row.count}</td>
                      <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-[#15803D]">{formatCurrency(row.total, settings.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === 'students' && (
          analytics.studentRows.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No students found"
              description="No active students match the selected class filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3 text-right">Expected fee</th>
                    <th className="px-4 py-3 text-right">Valid paid</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right no-print">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.studentRows.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900 whitespace-nowrap">{row.fullName}</p>
                        <p className="text-xs font-mono text-slate-500">{row.studentCode}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.className}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.totalFee, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D] font-medium">{formatCurrency(row.totalPaid, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B45309] font-medium">{formatCurrency(row.balance, settings.currency)}</td>
                      <td className="px-4 py-3 whitespace-nowrap"><PaymentStatusText status={row.status} /></td>
                      <td className="px-5 py-3 text-right whitespace-nowrap no-print">
                        <button
                          type="button"
                          onClick={() => navigate('/students', { studentId: row.studentId })}
                          className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === 'debt' && (
          analytics.debtRows.length === 0 ? (
            <EmptyState
              icon={<AlertCircle className="h-6 w-6" />}
              title="No outstanding balances"
              description="Every active student matching your filters has settled their fee balance."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Parent / Guardian phone</th>
                    <th className="px-4 py-3 text-right">Expected fee</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance due</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.debtRows.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900 whitespace-nowrap">{row.fullName}</p>
                        <p className="text-xs font-mono text-slate-500">{row.studentCode}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.className}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.phone || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.totalFee, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.totalPaid, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-[#B91C1C]">{formatCurrency(row.balance, settings.currency)}</td>
                      <td className="px-5 py-3 whitespace-nowrap"><PaymentStatusText status={row.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === 'classes' && (
          analytics.classRows.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-6 w-6" />}
              title="No class financial records"
              description="Create classes and assign fee structures to view class-level performance."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Class</th>
                    <th className="px-4 py-3 text-right">Students</th>
                    <th className="px-4 py-3 text-right">Expected</th>
                    <th className="px-4 py-3 text-right">Collected</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                    <th className="px-4 py-3 text-right">Paid / Part / Unpaid</th>
                    <th className="px-5 py-3 w-44">Collection rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.classRows.map((row) => (
                    <tr key={row.classId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">{row.name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{row.students}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.expected, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-[#15803D]">{formatCurrency(row.collected, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-[#B45309]">{formatCurrency(row.outstanding, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {row.paidCount} / {row.partialCount} / {row.unpaidCount}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full bg-[#174B87]" style={{ width: `${row.rate}%` }} />
                          </div>
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 w-9 text-right">
                            {row.rate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === 'sessions' && (
          analytics.sessionRows.length === 0 ? (
            <EmptyState
              icon={<CalendarRange className="h-6 w-6" />}
              title="No academic sessions"
              description="Create an academic session to track year-over-year fee performance."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Academic session</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Terms</th>
                    <th className="px-4 py-3 text-right">Valid payments</th>
                    <th className="px-4 py-3 text-right">Expected</th>
                    <th className="px-4 py-3 text-right">Collected</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                    <th className="px-5 py-3 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.sessionRows.map((row) => (
                    <tr key={row.sessionId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">{row.name}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold">
                        {row.isArchived ? (
                          <span className="text-slate-500">Archived</span>
                        ) : row.isActive ? (
                          <span className="text-[#15803D]">Active</span>
                        ) : (
                          <span className="text-slate-500">Inactive</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{row.termCount}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{row.paymentCount}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(row.expected, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-[#15803D]">{formatCurrency(row.collected, settings.currency)}</td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-[#B45309]">{formatCurrency(row.outstanding, settings.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-[#174B87]">{row.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === 'methods' && (
          analytics.methodRows.length === 0 ? (
            <EmptyState
              icon={<CreditCard className="h-6 w-6" />}
              title="No payment channel data"
              description="No valid payments match the selected filters."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Payment method</th>
                    <th className="px-4 py-3 text-right">Valid transactions</th>
                    <th className="px-4 py-3 text-right">Total collected</th>
                    <th className="px-5 py-3 w-48">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.methodRows.map((row) => (
                    <tr key={row.method} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: row.color }} aria-hidden="true" />
                          {row.method}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{row.count}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#15803D]">{formatCurrency(row.amount, settings.currency)}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full" style={{ width: `${row.percentage}%`, backgroundColor: row.color }} />
                          </div>
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 w-9 text-right">
                            {row.percentage}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>
    </div>
  );
}

function MetricBox({
  label,
  value,
  tone = 'text-slate-900',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1.5 truncate ${tone}`}>
        {value}
      </p>
    </div>
  );
}
