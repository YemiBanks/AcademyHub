import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  History,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { ReversePaymentModal } from '../components/ReversePaymentModal';
import {
  Button,
  EmptyState,
  InputField,
  PageIntro,
  PaymentStatusText,
  SelectField,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { PaymentMethod, PaymentRecord, PaymentStatus } from '../types';
import {
  formatCurrency,
  formatDate,
  fromMinorUnits,
  getCurrencySymbol,
  getTodayISO,
  parseMoneyInput,
  subtractMoney,
  sumMoney,
  toMinorUnits,
} from '../utils/format';

// Primary payment methods required for offline school-received recording
const PRIMARY_PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Bank Transfer', 'POS', 'Other'];
const HISTORY_PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Bank Transfer', 'POS', 'Cheque', 'Other'];

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function PaymentsPage() {
  const {
    paymentTab,
    setPaymentTab,
    selectedStudentId,
    setSelectedStudentId,
    students,
    classes,
    sessions,
    terms,
    activeSessionId,
    activeTermId,
    studentFeeAssignments,
    feeStructures,
    payments,
    paymentReversals,
    settings,
    user,
    canManageSchool,
    isSchoolSuspended,
    getStudentFeeAmount,
    getStudentPaidAmount,
    getStudentSummaries,
    getStudentById,
    getClassById,
    getSessionById,
    getTermById,
    recordPayment,
    navigate,
  } = useApp();

  // --- Record Payment Form State ---
  const [formSessionId, setFormSessionId] = useState(activeSessionId);
  const [formTermId, setFormTermId] = useState(activeTermId);
  const [studentQuery, setStudentQuery] = useState('');
  const [formStudentId, setFormStudentId] = useState<string>(
    selectedStudentId || students.find((s) => s.status === 'Active')?.id || ''
  );
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer');
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [formError, setFormError] = useState('');
  const [lastRecordedPayment, setLastRecordedPayment] = useState<PaymentRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // --- Reversal Modal State ---
  const [reverseTarget, setReverseTarget] = useState<PaymentRecord | null>(null);

  const canReverse = canManageSchool && !isSchoolSuspended;

  useEffect(() => {
    if (activeSessionId && !formSessionId) setFormSessionId(activeSessionId);
    if (activeTermId && !formTermId) setFormTermId(activeTermId);
  }, [activeSessionId, activeTermId, formSessionId, formTermId]);

  useEffect(() => {
    if (selectedStudentId) {
      setFormStudentId(selectedStudentId);
      setLastRecordedPayment(null);
      setSelectedStudentId(null);
    }
  }, [selectedStudentId, setSelectedStudentId]);

  const formTerms = useMemo(
    () => terms.filter((t) => t.sessionId === formSessionId),
    [formSessionId, terms]
  );

  const matchingStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'Active')
      .filter((s) => {
        if (!q) return true;
        return (
          `${s.firstName} ${s.middleName} ${s.lastName}`.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName));
  }, [studentQuery, students]);

  const chosenStudent = students.find((s) => s.id === formStudentId);
  const chosenClass = chosenStudent ? getClassById(chosenStudent.classId) : undefined;

  const activeAssignment = useMemo(
    () =>
      formStudentId
        ? studentFeeAssignments.find(
            (a) =>
              a.studentId === formStudentId &&
              a.sessionId === formSessionId &&
              a.termId === formTermId
          ) || null
        : null,
    [formSessionId, formStudentId, formTermId, studentFeeAssignments]
  );

  const fallbackStructure = useMemo(
    () =>
      chosenStudent
        ? feeStructures.find(
            (f) =>
              f.classId === chosenStudent.classId &&
              f.sessionId === formSessionId &&
              f.termId === formTermId
          ) || null
        : null,
    [chosenStudent, feeStructures, formSessionId, formTermId]
  );

  // Breakdown: Total payable = Assigned fees - Discounts + Additional charges (+ manual adjustments)
  const assignedFeeBase = activeAssignment
    ? activeAssignment.baseFeeAmount
    : fallbackStructure?.amount ?? 0;
  const totalDiscounts = activeAssignment
    ? sumMoney([activeAssignment.discountAmount, activeAssignment.scholarshipAmount])
    : 0;
  const totalAdditionalCharges = activeAssignment ? activeAssignment.additionalCharges : 0;
  const totalManualAdjustments = activeAssignment ? activeAssignment.adjustmentDelta : 0;

  const totalPayable = formStudentId
    ? getStudentFeeAmount(formStudentId, formSessionId, formTermId)
    : 0;
  const validPaymentsSum = formStudentId
    ? getStudentPaidAmount(formStudentId, formSessionId, formTermId)
    : 0;
  const currentBalance = fromMinorUnits(
    Math.max(0, toMinorUnits(subtractMoney(totalPayable, validPaymentsSum)))
  );

  const parsedEnteredAmount = parseMoneyInput(amountPaid);
  const enteredMinor = parsedEnteredAmount !== null ? toMinorUnits(parsedEnteredAmount) : 0;
  const balanceMinor = toMinorUnits(currentBalance);
  const isOverpayment = parsedEnteredAmount !== null && enteredMinor > balanceMinor && balanceMinor > 0;
  const overpaymentExcess = isOverpayment
    ? fromMinorUnits(enteredMinor - balanceMinor)
    : 0;

  const projectedBalance =
    parsedEnteredAmount !== null && !isOverpayment && enteredMinor > 0
      ? fromMinorUnits(Math.max(0, balanceMinor - enteredMinor))
      : currentBalance;

  const currentStatus: PaymentStatus =
    toMinorUnits(totalPayable) > 0 && balanceMinor === 0
      ? 'Paid'
      : toMinorUnits(validPaymentsSum) > 0 && balanceMinor > 0
        ? 'Partial'
        : 'Unpaid';

  const projectedStatus: PaymentStatus =
    toMinorUnits(totalPayable) > 0 && toMinorUnits(projectedBalance) === 0
      ? 'Paid'
      : toMinorUnits(sumMoney([validPaymentsSum, parsedEnteredAmount ?? 0])) > 0 &&
          toMinorUnits(projectedBalance) > 0
        ? 'Partial'
        : 'Unpaid';

  const duplicateTxRefPayment = useMemo(() => {
    const cleaned = transactionReference.trim().toLowerCase();
    if (!cleaned) return null;
    return (
      payments.find(
        (p) => p.status !== 'Reversed' && p.transactionReference.trim().toLowerCase() === cleaned
      ) || null
    );
  }, [payments, transactionReference]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    setLastRecordedPayment(null);

    if (!formStudentId || !chosenStudent) {
      setFormError('Please select an active student.');
      return;
    }
    if (!formSessionId || !formTermId) {
      setFormError('Please select both academic session and term.');
      return;
    }
    if (totalPayable <= 0) {
      setFormError('No payable fee exists for this student in the selected period.');
      return;
    }
    if (balanceMinor <= 0) {
      setFormError('This student has already fully paid for this term.');
      return;
    }
    if (parsedEnteredAmount === null || enteredMinor <= 0) {
      setFormError('Enter a valid payment amount greater than zero (up to 2 decimal places).');
      return;
    }
    if (isOverpayment) {
      setFormError(
        `Overpayment blocked: ${formatCurrency(parsedEnteredAmount, settings.currency)} exceeds the outstanding balance of ${formatCurrency(currentBalance, settings.currency)} by ${formatCurrency(overpaymentExcess, settings.currency)}.`
      );
      return;
    }
    if (!paymentDate || paymentDate > getTodayISO()) {
      setFormError('Payment date cannot be in the future.');
      return;
    }
    if (duplicateTxRefPayment) {
      setFormError(
        `Duplicate payment reference: "${transactionReference.trim()}" is already linked to ${duplicateTxRefPayment.paymentReference}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await recordPayment({
        studentId: formStudentId,
        sessionId: formSessionId,
        termId: formTermId,
        amountPaid: parsedEnteredAmount,
        paymentDate,
        paymentMethod,
        transactionReference,
        notes,
        idempotencyKey,
      });

      if (!res.ok) {
        setFormError(res.error || 'Could not record payment.');
        return;
      }

      setLastRecordedPayment(res.payment || null);
      setAmountPaid('');
      setTransactionReference('');
      setNotes('');
      setIdempotencyKey(generateIdempotencyKey());
    } finally {
      setSubmitting(false);
    }
  };

  // --- History Filter State ---
  const [historySearch, setHistorySearch] = useState('');
  const [historyMethod, setHistoryMethod] = useState<'all' | PaymentMethod>('all');
  const [historyStatus, setHistoryStatus] = useState<'all' | 'Valid' | 'Reversed'>('all');
  const [historyClass, setHistoryClass] = useState('all');
  const [historySession, setHistorySession] = useState('all');
  const [historySort, setHistorySort] = useState<'date-desc' | 'date-asc' | 'amount-desc'>('date-desc');

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return [...payments]
      .filter((p) => {
        if (historyMethod !== 'all' && p.paymentMethod !== historyMethod) return false;
        if (historyStatus !== 'all' && p.status !== historyStatus) return false;
        if (historyClass !== 'all' && p.classId !== historyClass) return false;
        if (historySession !== 'all' && p.sessionId !== historySession) return false;
        if (q) {
          const st = getStudentById(p.studentId);
          const hay = `${st?.firstName || ''} ${st?.middleName || ''} ${st?.lastName || ''} ${st?.studentCode || ''} ${p.receiptNumber} ${p.paymentReference} ${p.transactionReference} ${p.recordedBy}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (historySort === 'date-asc') return a.paymentDate.localeCompare(b.paymentDate);
        if (historySort === 'amount-desc') return b.amountPaid - a.amountPaid;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [
    getStudentById,
    historyClass,
    historyMethod,
    historySearch,
    historySession,
    historySort,
    historyStatus,
    payments,
  ]);

  const validHistorySum = useMemo(
    () => sumMoney(filteredHistory.filter((p) => p.status !== 'Reversed').map((p) => p.amountPaid)),
    [filteredHistory]
  );
  const validHistoryCount = useMemo(
    () => filteredHistory.filter((p) => p.status !== 'Reversed').length,
    [filteredHistory]
  );
  const reversedHistoryCount = useMemo(
    () => filteredHistory.filter((p) => p.status === 'Reversed').length,
    [filteredHistory]
  );

  // --- Outstanding Filter State ---
  const [outSession, setOutSession] = useState(activeSessionId);
  const [outTerm, setOutTerm] = useState(activeTermId);
  const [outClass, setOutClass] = useState('all');
  const [outStatus, setOutStatus] = useState<'all' | 'Unpaid' | 'Partial'>('all');
  const [outSearch, setOutSearch] = useState('');

  useEffect(() => {
    if (activeSessionId && !outSession) setOutSession(activeSessionId);
    if (activeTermId && !outTerm) setOutTerm(activeTermId);
  }, [activeSessionId, activeTermId, outSession, outTerm]);

  const outTerms = useMemo(() => terms.filter((t) => t.sessionId === outSession), [outSession, terms]);

  const outstandingRows = useMemo(() => {
    const q = outSearch.trim().toLowerCase();
    return getStudentSummaries(outSession, outTerm)
      .filter((s) => s.student.status === 'Active' && toMinorUnits(s.balance) > 0)
      .filter((s) => {
        if (outStatus !== 'all' && s.status !== outStatus) return false;
        if (outClass !== 'all' && s.student.classId !== outClass) return false;
        if (q) {
          const name = `${s.student.firstName} ${s.student.middleName} ${s.student.lastName}`.toLowerCase();
          if (!name.includes(q) && !s.student.studentCode.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.balance - a.balance);
  }, [getStudentSummaries, outClass, outSearch, outSession, outStatus, outTerm]);

  const totalOutstandingSum = useMemo(
    () => sumMoney(outstandingRows.map((r) => r.balance)),
    [outstandingRows]
  );

  // --- Reversal Audit Filter ---
  const [revSearch, setRevSearch] = useState('');
  const filteredReversals = useMemo(() => {
    const q = revSearch.trim().toLowerCase();
    if (!q) return paymentReversals;
    return paymentReversals.filter((r) => {
      const st = getStudentById(r.studentId);
      const hay = `${st?.firstName || ''} ${st?.lastName || ''} ${st?.studentCode || ''} ${r.paymentReference} ${r.receiptNumber} ${r.reason} ${r.reversedByName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [getStudentById, paymentReversals, revSearch]);

  return (
    <div>
      <PageIntro
        title="Payment Management"
        description="Record school-received full or partial fee payments, prevent duplicates and overpayments, and manage audited reversals. (No online payment gateway.)"
        actions={
          paymentTab !== 'record' && !isSchoolSuspended ? (
            <Button onClick={() => setPaymentTab('record')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record payment
            </Button>
          ) : undefined
        }
      />

      {/* Segmented Tabs */}
      <div className="overflow-x-auto mb-6">
        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg min-w-max"
          role="tablist"
          aria-label="Payment views"
        >
          {[
            { id: 'record' as const, label: 'Record Payment', icon: CreditCard },
            { id: 'history' as const, label: `Payment History (${payments.length})`, icon: History },
            {
              id: 'outstanding' as const,
              label: `Outstanding (${outstandingRows.length})`,
              icon: AlertCircle,
            },
            {
              id: 'reversals' as const,
              label: `Reversal Log (${paymentReversals.length})`,
              icon: RotateCcw,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = paymentTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPaymentTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: RECORD PAYMENT */}
      {paymentTab === 'record' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRecordPayment}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
            noValidate
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Record received payment</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Log full or partial payments received directly by the school (Cash, Bank Transfer, POS, or Other).
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                Recorded by: <strong className="text-slate-700">{user?.fullName || 'Authorised user'}</strong>
              </span>
            </div>

            {isSchoolSuspended && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-[#92400E]">
                This school account is suspended. New payments cannot be recorded right now.
              </div>
            )}

            {formError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
                {formError}
              </div>
            )}

            {lastRecordedPayment && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-900">
                        Payment posted &amp; balance updated
                      </p>
                      <p className="text-xs text-emerald-800 mt-0.5 font-mono tabular-nums">
                        Ref: {lastRecordedPayment.paymentReference} · Receipt: {lastRecordedPayment.receiptNumber}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => navigate('/receipts', { receiptId: lastRecordedPayment.id })}
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Print receipt
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-200/80 text-xs">
                  <div>
                    <span className="text-emerald-700 block">Amount paid</span>
                    <span className="font-mono font-bold text-emerald-950">
                      {formatCurrency(lastRecordedPayment.amountPaid, settings.currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-emerald-700 block">New balance</span>
                    <span className="font-mono font-bold text-emerald-950">
                      {formatCurrency(lastRecordedPayment.balanceAfterPayment, settings.currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-emerald-700 block">Payment status</span>
                    <PaymentStatusText
                      status={toMinorUnits(lastRecordedPayment.balanceAfterPayment) === 0 ? 'Paid' : 'Partial'}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SelectField
                label="Academic session"
                value={formSessionId}
                onChange={(e) => {
                  const next = e.target.value;
                  setFormSessionId(next);
                  setFormTermId(terms.find((t) => t.sessionId === next)?.id || '');
                  setLastRecordedPayment(null);
                  setFormError('');
                }}
                required
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Term"
                value={formTermId}
                onChange={(e) => {
                  setFormTermId(e.target.value);
                  setLastRecordedPayment(null);
                  setFormError('');
                }}
                required
              >
                {formTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </SelectField>
            </div>

            <div className="space-y-2">
              <InputField
                label="Find student"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search by student name or admission number..."
              />
              <SelectField
                label="Select student"
                value={formStudentId}
                onChange={(e) => {
                  setFormStudentId(e.target.value);
                  setFormError('');
                  setLastRecordedPayment(null);
                }}
                required
              >
                <option value="">Choose a student...</option>
                {matchingStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {[s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')} ({s.studentCode}) —{' '}
                    {getClassById(s.classId)?.name || 'Class'}
                  </option>
                ))}
              </SelectField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <InputField
                  label={`Amount paid (${getCurrencySymbol(settings.currency)})`}
                  type="text"
                  inputMode="decimal"
                  value={amountPaid}
                  onChange={(e) => {
                    setAmountPaid(e.target.value);
                    setFormError('');
                  }}
                  placeholder="0.00"
                  required
                />
                {currentBalance > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setAmountPaid(String(currentBalance));
                        setFormError('');
                      }}
                      className="font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Pay full balance ({formatCurrency(currentBalance, settings.currency)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const half = fromMinorUnits(Math.round(toMinorUnits(currentBalance) / 2));
                        if (half > 0) {
                          setAmountPaid(String(half));
                          setFormError('');
                        }
                      }}
                      className="font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                    >
                      50% part payment
                    </button>
                  </div>
                )}
              </div>

              <InputField
                label="Payment date"
                type="date"
                max={getTodayISO()}
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>

            {/* Explicit Overpayment Guard Banner */}
            {isOverpayment && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2 text-xs text-[#B91C1C]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Overpayment detected:</strong> Amount entered exceeds the outstanding balance of{' '}
                    <span className="font-mono font-semibold">
                      {formatCurrency(currentBalance, settings.currency)}
                    </span>{' '}
                    by{' '}
                    <span className="font-mono font-semibold">
                      {formatCurrency(overpaymentExcess, settings.currency)}
                    </span>
                    . Overpayments are blocked to keep balances accurate.
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setAmountPaid(String(currentBalance));
                    setFormError('');
                  }}
                >
                  Use exact balance
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SelectField
                label="Payment method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                required
              >
                {PRIMARY_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </SelectField>

              <div>
                <InputField
                  label="Transaction reference"
                  value={transactionReference}
                  onChange={(e) => {
                    setTransactionReference(e.target.value);
                    setFormError('');
                  }}
                  placeholder={
                    paymentMethod === 'Cash'
                      ? 'Optional for cash payments'
                      : 'e.g. GTB-98234110'
                  }
                />
                {duplicateTxRefPayment && (
                  <p className="mt-1 text-xs font-medium text-[#B91C1C]">
                    Already used by valid payment {duplicateTxRefPayment.paymentReference}.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="pay-notes" className="block text-sm font-medium text-slate-700 mb-1.5">
                Additional notes
              </label>
              <textarea
                id="pay-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note (e.g. First instalment paid by guardian)"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setAmountPaid('');
                  setTransactionReference('');
                  setNotes('');
                  setFormError('');
                }}
              >
                Clear
              </Button>
              <Button
                type="submit"
                size="lg"
                disabled={
                  submitting ||
                  isSchoolSuspended ||
                  !chosenStudent ||
                  currentBalance <= 0 ||
                  isOverpayment ||
                  !!duplicateTxRefPayment
                }
              >
                {submitting ? 'Recording payment...' : 'Record payment & generate receipt'}
              </Button>
            </div>
          </form>

          {/* Live Fee Obligation & Balance Breakdown Sidebar */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 h-fit space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live fee &amp; balance calculation</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Total payable = Assigned fees − Discounts + Additional charges
              </p>
            </div>

            {chosenStudent ? (
              <div>
                <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {[chosenStudent.firstName, chosenStudent.middleName, chosenStudent.lastName]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        {chosenStudent.studentCode}
                      </span>{' '}
                      · {chosenClass?.name || 'Unassigned'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {getSessionById(formSessionId)?.name} · {getTermById(formTermId)?.name}
                    </p>
                  </div>
                  <PaymentStatusText status={currentStatus} />
                </div>

                <div className="divide-y divide-slate-100 text-sm mt-1">
                  <SummaryRow
                    label="Assigned fees"
                    value={formatCurrency(assignedFeeBase, settings.currency)}
                  />
                  {toMinorUnits(totalDiscounts) > 0 && (
                    <SummaryRow
                      label="Discounts / scholarships"
                      value={`-${formatCurrency(totalDiscounts, settings.currency)}`}
                      tone="text-[#15803D]"
                    />
                  )}
                  {toMinorUnits(totalAdditionalCharges) > 0 && (
                    <SummaryRow
                      label="Additional charges"
                      value={`+${formatCurrency(totalAdditionalCharges, settings.currency)}`}
                      tone="text-[#B45309]"
                    />
                  )}
                  {toMinorUnits(totalManualAdjustments) !== 0 && (
                    <SummaryRow
                      label="Fee adjustments"
                      value={`${totalManualAdjustments > 0 ? '+' : ''}${formatCurrency(totalManualAdjustments, settings.currency)}`}
                      tone="text-slate-700"
                    />
                  )}
                  <SummaryRow
                    label="Total payable"
                    value={formatCurrency(totalPayable, settings.currency)}
                    tone="text-slate-900 font-bold"
                  />
                  <SummaryRow
                    label="Valid payments"
                    value={formatCurrency(validPaymentsSum, settings.currency)}
                    tone="text-[#15803D]"
                  />
                  <SummaryRow
                    label="Current outstanding"
                    value={formatCurrency(currentBalance, settings.currency)}
                    tone={currentBalance === 0 ? 'text-[#15803D]' : 'text-[#B45309]'}
                  />
                  <SummaryRow
                    label="Amount being paid"
                    value={formatCurrency(
                      parsedEnteredAmount !== null && !isOverpayment ? parsedEnteredAmount : 0,
                      settings.currency
                    )}
                    tone="text-[#174B87]"
                  />
                </div>

                <div className="pt-4 mt-1 border-t border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-900 block text-sm">
                      Balance after payment
                    </span>
                    <div className="mt-1">
                      <PaymentStatusText status={projectedStatus} />
                    </div>
                  </div>
                  <span className="text-xl font-bold font-mono tabular-nums text-[#174B87]">
                    {formatCurrency(projectedBalance, settings.currency)}
                  </span>
                </div>

                {totalPayable <= 0 ? (
                  <p className="mt-4 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-3">
                    No fee structure or assignment exists for {chosenClass?.name || 'this student'} in this period.
                  </p>
                ) : currentBalance === 0 ? (
                  <p className="mt-4 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                    Fully paid: no outstanding balance remains for this term.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-4">
                Select a student to view their fee breakdown and real-time balance calculation.
              </p>
            )}

            <p className="text-[11px] text-slate-400 pt-3 border-t border-slate-100">
              Posted payments are immutable and receive a unique payment reference plus official receipt number. If an error occurs, School Admins must use the audited Reversal process.
            </p>
          </aside>
        </div>
      )}

      {/* TAB 2: PAYMENT HISTORY */}
      {paymentTab === 'history' && (
        <div className="space-y-4">
          {/* Quick History KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Valid collected (filtered)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
                {formatCurrency(validHistorySum, settings.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Valid transactions</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {validHistoryCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Reversed transactions</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#B91C1C] mt-1">
                {reversedHistoryCount}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search student, admission no., payment ref, receipt, tx ref..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <select
                aria-label="Filter by status"
                value={historyStatus}
                onChange={(e) => setHistoryStatus(e.target.value as 'all' | 'Valid' | 'Reversed')}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All statuses</option>
                <option value="Valid">Valid only</option>
                <option value="Reversed">Reversed</option>
              </select>
              <select
                aria-label="Filter by payment method"
                value={historyMethod}
                onChange={(e) => setHistoryMethod(e.target.value as 'all' | PaymentMethod)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All methods</option>
                {HISTORY_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by class"
                value={historyClass}
                onChange={(e) => setHistoryClass(e.target.value)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by session"
                value={historySession}
                onChange={(e) => setHistorySession(e.target.value)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All sessions</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort payments"
                value={historySort}
                onChange={(e) => setHistorySort(e.target.value as typeof historySort)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="date-desc">Newest first</option>
                <option value="date-asc">Oldest first</option>
                <option value="amount-desc">Highest amount</option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredHistory.length === 0 ? (
              <EmptyState
                icon={<History className="h-6 w-6" />}
                title="No payments match these filters"
                description="Try clearing your search term or switching the selected class, status, or method."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Payment ref / Receipt</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Class &amp; Period</th>
                      <th className="px-4 py-3">Date &amp; Method</th>
                      <th className="px-4 py-3">Recorded by</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHistory.map((p) => {
                      const st = getStudentById(p.studentId);
                      const cls = getClassById(p.classId);
                      const term = getTermById(p.termId);
                      const isReversed = p.status === 'Reversed';
                      return (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            isReversed ? 'bg-red-50/30' : ''
                          }`}
                        >
                          <td className="px-5 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap">
                            <span className={`font-semibold block ${isReversed ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                              {p.paymentReference}
                            </span>
                            <span className="text-[11px] text-slate-500">{p.receiptNumber}</span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="font-medium text-slate-900">
                              {st ? `${st.firstName} ${st.lastName}` : 'Student'}
                            </p>
                            <p className="text-xs font-mono text-slate-500 tabular-nums">
                              {st?.studentCode || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="text-slate-800">{cls?.name || '—'}</p>
                            <p className="text-xs text-slate-500">{term?.name || '—'}</p>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="text-xs font-mono tabular-nums text-slate-700">
                              {formatDate(p.paymentDate)} · <span className="font-sans">{p.paymentMethod}</span>
                            </p>
                            {p.transactionReference && (
                              <p className="text-[11px] font-mono text-slate-400">
                                {p.transactionReference}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                            {p.recordedBy || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                            <span className={isReversed ? 'line-through text-[#B91C1C]' : 'text-[#15803D]'}>
                              {formatCurrency(p.amountPaid, settings.currency)}
                            </span>
                            {!isReversed && (
                              <span className="block text-[11px] font-normal text-slate-500">
                                Bal: {formatCurrency(p.balanceAfterPayment, settings.currency)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {isReversed ? (
                              <div className="text-xs">
                                <span className="font-semibold text-[#B91C1C]">Reversed</span>
                                {p.reversalReason && (
                                  <span className="block text-[11px] text-slate-500 max-w-[160px] truncate" title={p.reversalReason}>
                                    {p.reversalReason}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-[#15803D]">Valid</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => navigate('/receipts', { receiptId: p.id })}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                              >
                                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                Receipt
                              </button>
                              {canReverse && !isReversed && (
                                <button
                                  type="button"
                                  onClick={() => setReverseTarget(p)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  Reverse
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!canManageSchool && (
            <p className="text-xs text-slate-500">
              Need to reverse an erroneous payment? Contact your School Admin to authorise an audited reversal.
            </p>
          )}
        </div>
      )}

      {/* TAB 3: OUTSTANDING BALANCES */}
      {paymentTab === 'outstanding' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={outSearch}
                  onChange={(e) => setOutSearch(e.target.value)}
                  placeholder="Search student or admission no..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter outstanding by session"
                value={outSession}
                onChange={(e) => {
                  const next = e.target.value;
                  setOutSession(next);
                  setOutTerm(terms.find((t) => t.sessionId === next)?.id || '');
                }}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter outstanding by term"
                value={outTerm}
                onChange={(e) => setOutTerm(e.target.value)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                {outTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter outstanding by class"
                value={outClass}
                onChange={(e) => setOutClass(e.target.value)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter outstanding by status"
                value={outStatus}
                onChange={(e) => setOutStatus(e.target.value as 'all' | 'Unpaid' | 'Partial')}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">Unpaid &amp; partial</option>
                <option value="Unpaid">Unpaid only</option>
                <option value="Partial">Partially paid</option>
              </select>
            </div>

            <div className="sm:text-right shrink-0 pt-2 lg:pt-0 lg:pl-4 border-t lg:border-t-0 lg:border-l border-slate-200">
              <p className="text-xs text-slate-500">Total outstanding</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#B45309]">
                {formatCurrency(totalOutstandingSum, settings.currency)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {outstandingRows.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-6 w-6 text-[#16A34A]" />}
                title="All fees settled"
                description="No active students have an outstanding balance for the selected filters."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3 text-right">Total payable</th>
                      <th className="px-4 py-3 text-right">Valid paid</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {outstandingRows.map((row) => (
                      <tr key={row.student.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="font-semibold text-slate-900">
                            {[row.student.firstName, row.student.middleName, row.student.lastName]
                              .filter(Boolean)
                              .join(' ')}
                          </p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {row.student.studentCode}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                          {row.className}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCurrency(row.totalFee, settings.currency)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                          {formatCurrency(row.totalPaid, settings.currency)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums font-bold text-[#B45309] whitespace-nowrap">
                          {formatCurrency(row.balance, settings.currency)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <PaymentStatusText status={row.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            disabled={isSchoolSuspended}
                            onClick={() => {
                              setFormSessionId(outSession);
                              setFormTermId(outTerm);
                              setFormStudentId(row.student.id);
                              setLastRecordedPayment(null);
                              setFormError('');
                              setPaymentTab('record');
                            }}
                          >
                            Record payment
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: REVERSAL AUDIT LOG */}
      {paymentTab === 'reversals' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={revSearch}
                onChange={(e) => setRevSearch(e.target.value)}
                placeholder="Search student, reference, reason, or admin..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <p className="text-xs text-slate-500">
              Immutable audit log · {filteredReversals.length} reversal{filteredReversals.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredReversals.length === 0 ? (
              <EmptyState
                icon={<RotateCcw className="h-6 w-6" />}
                title="No payment reversals recorded"
                description="When a School Admin reverses a posted payment, the full audit trail (reason, amount, timestamp, and authoriser) appears here permanently."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Reversed on</th>
                      <th className="px-4 py-3">Payment ref / Receipt</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3 text-right">Amount reversed</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-5 py-3">Authorised by</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReversals.map((rev) => {
                      const st = getStudentById(rev.studentId);
                      const revDate = rev.createdAt ? rev.createdAt.slice(0, 10) : '';
                      const revTime = rev.createdAt
                        ? new Date(rev.createdAt).toLocaleTimeString('en-GB', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '';
                      return (
                        <tr key={rev.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <p className="font-mono text-xs text-slate-800 tabular-nums">
                              {formatDate(revDate)}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {revTime}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs whitespace-nowrap">
                            <span className="font-semibold text-slate-900 block">
                              {rev.paymentReference}
                            </span>
                            <span className="text-[11px] text-slate-500">{rev.receiptNumber}</span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="font-medium text-slate-900">
                              {st ? `${st.firstName} ${st.lastName}` : 'Student'}
                            </p>
                            <p className="text-xs font-mono text-slate-500">
                              {st?.studentCode || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-[#B91C1C] whitespace-nowrap">
                            -{formatCurrency(rev.reversedAmount, settings.currency)}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 max-w-xs">{rev.reason}</td>
                          <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                            {rev.reversedByName}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ReversePaymentModal
        payment={reverseTarget}
        onClose={() => setReverseTarget(null)}
      />
    </div>
  );
}

function SummaryRow({
  label,
  value,
  tone = 'text-slate-900',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-slate-600">{label}</span>
      <span className={`font-mono tabular-nums font-semibold ${tone}`}>{value}</span>
    </div>
  );
}
