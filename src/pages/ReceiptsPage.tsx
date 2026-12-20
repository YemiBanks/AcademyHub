import { useMemo, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import { ReceiptDocument } from '../components/ReceiptDocument';
import { Button, EmptyState, PageIntro } from '../components/ui';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDate, sumMoney, toMinorUnits } from '../utils/format';
import { downloadReceiptPdf, resolveReceiptData } from '../utils/receiptPdf';

export function ReceiptsPage() {
  const {
    payments,
    sessions,
    selectedReceiptId,
    setSelectedReceiptId,
    settings,
    getStudentById,
    getClassById,
    getSessionById,
    getTermById,
    getReceiptByPaymentId,
    pushToast,
    navigate,
    isSchoolSuspended,
  } = useApp();

  const [receiptSearch, setReceiptSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const previewRef = useRef<HTMLDivElement>(null);

  const hasFilters = Boolean(
    receiptSearch.trim() || studentSearch.trim() || sessionFilter !== 'all' || dateFrom || dateTo
  );

  const clearFilters = () => {
    setReceiptSearch('');
    setStudentSearch('');
    setSessionFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  // Build unified receipt history entries backed by immutable receipt snapshots
  const allEntries = useMemo(() => {
    return [...payments]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((payment) => {
        const receipt = getReceiptByPaymentId(payment.id);
        const student = getStudentById(payment.studentId);
        const cls = getClassById(payment.classId);
        const session = getSessionById(payment.sessionId);
        const term = getTermById(payment.termId);

        const displayReceiptNo = receipt?.receiptNumber || payment.receiptNumber;
        const displayPaymentRef =
          (receipt?.paymentReferenceSnapshot && receipt.paymentReferenceSnapshot.trim()) ||
          payment.paymentReference ||
          payment.receiptNumber;
        const displayStudentName =
          receipt?.studentNameSnapshot ||
          (student
            ? [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ')
            : 'Student');
        const displayStudentCode = receipt?.studentCodeSnapshot || student?.studentCode || '';
        const displaySessionName = receipt?.sessionNameSnapshot || session?.name || '—';
        const displayTermName = receipt?.termNameSnapshot || term?.name || '—';
        const displayClassName = receipt?.classNameSnapshot || cls?.name || '—';
        const displayDate = receipt?.paymentDateSnapshot || payment.paymentDate;
        const displayAmount = receipt?.amountPaidSnapshot ?? payment.amountPaid;
        const displayBalance = receipt?.balanceAfterSnapshot ?? payment.balanceAfterPayment;
        const displayCurrency = receipt?.currencySnapshot || settings.currency;

        return {
          payment,
          receipt,
          student,
          className: displayClassName,
          sessionName: displaySessionName,
          termName: displayTermName,
          displayReceiptNo,
          displayPaymentRef,
          displayStudentName,
          displayStudentCode,
          displayDate,
          displayAmount,
          displayBalance,
          displayCurrency,
        };
      });
  }, [
    getClassById,
    getReceiptByPaymentId,
    getSessionById,
    getStudentById,
    getTermById,
    payments,
    settings.currency,
  ]);

  const filteredEntries = useMemo(() => {
    const rQuery = receiptSearch.trim().toLowerCase();
    const sQuery = studentSearch.trim().toLowerCase();

    return allEntries.filter((entry) => {
      if (rQuery) {
        const matchesReceipt =
          entry.displayReceiptNo.toLowerCase().includes(rQuery) ||
          entry.displayPaymentRef.toLowerCase().includes(rQuery) ||
          (entry.receipt?.transactionReference || entry.payment.transactionReference || '')
            .toLowerCase()
            .includes(rQuery);
        if (!matchesReceipt) return false;
      }

      if (sQuery) {
        const matchesStudent =
          entry.displayStudentName.toLowerCase().includes(sQuery) ||
          entry.displayStudentCode.toLowerCase().includes(sQuery);
        if (!matchesStudent) return false;
      }

      if (sessionFilter !== 'all') {
        const selectedSession = sessions.find((s) => s.id === sessionFilter);
        const matchesSessionId = entry.payment.sessionId === sessionFilter;
        const matchesSessionName =
          selectedSession &&
          entry.sessionName.trim().toLowerCase() === selectedSession.name.trim().toLowerCase();
        if (!matchesSessionId && !matchesSessionName) return false;
      }

      if (dateFrom && entry.displayDate < dateFrom) return false;
      if (dateTo && entry.displayDate > dateTo) return false;

      return true;
    });
  }, [allEntries, dateFrom, dateTo, receiptSearch, sessionFilter, sessions, studentSearch]);

  const validFilteredTotal = useMemo(
    () =>
      sumMoney(
        filteredEntries
          .filter((entry) => entry.payment.status !== 'Reversed')
          .map((entry) => entry.displayAmount)
      ),
    [filteredEntries]
  );

  // Support selecting either by paymentId or receipt.id
  const activeEntry =
    allEntries.find(
      (entry) =>
        selectedReceiptId &&
        (entry.payment.id === selectedReceiptId || entry.receipt?.id === selectedReceiptId)
    ) ||
    filteredEntries[0] ||
    null;

  const handleSelectEntry = (paymentId: string) => {
    setSelectedReceiptId(paymentId);
    // On mobile/tablet stacked layouts, gently bring preview into view
    if (window.innerWidth < 1280 && previewRef.current) {
      previewRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDownloadPdf = async () => {
    if (!activeEntry || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const resolved = resolveReceiptData({
        receipt: activeEntry.receipt,
        payment: activeEntry.payment,
        student: activeEntry.student,
        className: activeEntry.className,
        sessionName: activeEntry.sessionName,
        termName: activeEntry.termName,
        settings,
      });
      await downloadReceiptPdf(resolved);
      pushToast(
        'success',
        'Receipt PDF downloaded',
        `${resolved.receiptNumber} has been saved as a PDF document.`
      );
    } catch {
      pushToast(
        'error',
        'Unable to generate PDF',
        'Please try again or use the Print button to save as PDF.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div>
      <div className="no-print">
        <PageIntro
          title="Receipts"
          description="View automatic immutable receipts, search history, print cleanly on A4/Letter paper, or download as PDF."
          actions={
            <>
              {!isSchoolSuspended && (
                <Button
                  variant="secondary"
                  onClick={() => navigate('/payments', { paymentTab: 'record' })}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New payment
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={!activeEntry}
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print receipt
              </Button>
              <Button
                disabled={!activeEntry || downloadingPdf}
                onClick={() => void handleDownloadPdf()}
              >
                {downloadingPdf ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                {downloadingPdf ? 'Generating PDF…' : 'Download PDF'}
              </Button>
            </>
          }
        />
      </div>

      {payments.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl no-print">
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="No receipts issued yet"
            description="Every successful fee payment automatically generates a unique, immutable receipt ready for printing and PDF download."
            action={
              !isSchoolSuspended ? (
                <Button onClick={() => navigate('/payments', { paymentTab: 'record' })}>
                  Record first payment
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {/* Filter Bar */}
          <section
            aria-label="Receipt filters"
            className="bg-white border border-slate-200 rounded-xl p-4 mb-5 no-print"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-3">
                <label
                  htmlFor="receipt-number-search"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Receipt no. / payment ref.
                </label>
                <div className="relative">
                  <Search
                    className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="receipt-number-search"
                    type="search"
                    value={receiptSearch}
                    onChange={(e) => setReceiptSearch(e.target.value)}
                    placeholder="e.g. RCP-000001 or PAY-"
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="receipt-student-search"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Student name or admission no.
                </label>
                <div className="relative">
                  <Search
                    className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="receipt-student-search"
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student..."
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="receipt-session-filter"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Academic session
                </label>
                <select
                  id="receipt-session-filter"
                  value={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.value)}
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

              <div className="lg:col-span-2">
                <label
                  htmlFor="receipt-date-from"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  From date
                </label>
                <input
                  id="receipt-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="receipt-date-to"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  To date
                </label>
                <input
                  id="receipt-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>
                  Showing <strong className="text-slate-900 tabular-nums">{filteredEntries.length}</strong>{' '}
                  of <strong className="text-slate-900 tabular-nums">{allEntries.length}</strong>{' '}
                  receipts
                </span>
                <span>
                  Valid total:{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {formatCurrency(validFilteredTotal, settings.currency)}
                  </strong>
                </span>
              </div>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 font-medium text-[#174B87] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear filters
                </button>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Receipt History List */}
            <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Receipt History
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {filteredEntries.length}
                </span>
              </div>

              <div className="max-h-[640px] overflow-y-auto divide-y divide-slate-100">
                {filteredEntries.length === 0 ? (
                  <div className="p-6 text-center">
                    <p className="text-sm text-slate-600 font-medium">No matching receipts</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Adjust your receipt number, student, session, or date filters.
                    </p>
                    {hasFilters && (
                      <Button variant="secondary" size="sm" className="mt-4" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    )}
                  </div>
                ) : (
                  filteredEntries.map((entry) => {
                    const isSelected = activeEntry?.payment.id === entry.payment.id;
                    const isReversed = entry.payment.status === 'Reversed';
                    const isFullyPaid = toMinorUnits(entry.displayBalance) === 0;

                    return (
                      <button
                        key={entry.payment.id}
                        type="button"
                        onClick={() => handleSelectEntry(entry.payment.id)}
                        className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer border-l-3 ${
                          isSelected
                            ? 'bg-blue-50/70 border-l-[#174B87]'
                            : 'hover:bg-slate-50 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={`text-xs font-mono font-bold tabular-nums ${
                              isSelected ? 'text-[#174B87]' : 'text-slate-900'
                            }`}
                          >
                            {entry.displayReceiptNo}
                          </span>
                          <span
                            className={`text-sm font-mono font-bold tabular-nums ${
                              isReversed ? 'text-slate-400 line-through' : 'text-slate-900'
                            }`}
                          >
                            {formatCurrency(entry.displayAmount, entry.displayCurrency)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className="truncate text-xs font-medium text-slate-700">
                            {entry.displayStudentName}
                          </span>
                          <span className="whitespace-nowrap shrink-0 text-[11px] text-slate-500">
                            {formatDate(entry.displayDate)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-500">
                          <span className="truncate font-mono">{entry.displayPaymentRef}</span>
                          {isReversed ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C] shrink-0">
                              <Ban className="h-3 w-3" aria-hidden="true" />
                              Reversed
                            </span>
                          ) : isFullyPaid ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] shrink-0">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Fully paid
                            </span>
                          ) : (
                            <span className="truncate shrink-0">{entry.termName}</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Printable Preview */}
            <div ref={previewRef} className="xl:col-span-8 print-only-container scroll-mt-20">
              {activeEntry ? (
                <>
                  {/* Compact preview toolbar (hidden on print) */}
                  <div className="no-print max-w-3xl mx-auto mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="text-xs text-slate-600">
                      Previewing{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {activeEntry.displayReceiptNo}
                      </span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono text-slate-700">
                        {activeEntry.displayPaymentRef}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => window.print()}>
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        Print
                      </Button>
                      <Button
                        size="sm"
                        disabled={downloadingPdf}
                        onClick={() => void handleDownloadPdf()}
                      >
                        {downloadingPdf ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        PDF
                      </Button>
                    </div>
                  </div>

                  <ReceiptDocument
                    receipt={activeEntry.receipt}
                    payment={activeEntry.payment}
                    student={activeEntry.student}
                    className={activeEntry.className}
                    sessionName={activeEntry.sessionName}
                    termName={activeEntry.termName}
                    settings={settings}
                  />
                </>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500 no-print">
                  Select a receipt from the history list to preview, print, or download as PDF.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
