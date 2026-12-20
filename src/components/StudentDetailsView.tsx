import React, { useMemo } from 'react';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Calendar,
  CreditCard,
  Mail,
  Pencil,
  Phone,
  Printer,
  RotateCcw,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Student } from '../types';
import { formatCurrency, formatDate, fromMinorUnits, getInitials, subtractMoney, sumMoney, toMinorUnits } from '../utils/format';
import { Button, PaymentStatusText, RecordStatusText } from './ui';

interface StudentDetailsViewProps {
  student: Student;
  onBack: () => void;
  onEdit: (student: Student) => void;
  onArchiveToggle: (student: Student) => void;
}

function formatAgeFromDob(dob: string | null): string | null {
  if (!dob) return null;
  const birth = new Date(dob + 'T00:00:00');
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 ? `${age} yr${age === 1 ? '' : 's'}` : null;
}

export function StudentDetailsView({
  student,
  onBack,
  onEdit,
  onArchiveToggle,
}: StudentDetailsViewProps) {
  const {
    settings,
    activeSessionId,
    activeTermId,
    sessions,
    terms,
    payments,
    receipts,
    studentFeeAssignments,
    feeStructures,
    getClassById,
    getSessionById,
    getTermById,
    getStudentSummaries,
    navigate,
    canManageSchool,
    isBursarOrAdmin,
    isSchoolSuspended,
  } = useApp();

  const fullName = [student.firstName, student.middleName, student.lastName]
    .filter(Boolean)
    .join(' ');
  const cls = getClassById(student.classId);
  const ses = getSessionById(student.sessionId);
  const activeTermSummary = useMemo(
    () =>
      getStudentSummaries(activeSessionId, activeTermId).find(
        (s) => s.student.id === student.id
      ) || null,
    [activeSessionId, activeTermId, getStudentSummaries, student.id]
  );

  const studentPayments = useMemo(
    () =>
      payments
        .filter((p) => p.studentId === student.id)
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt)),
    [payments, student.id]
  );

  // Build term-by-term ledger across all assigned/configured/paid periods
  const termLedger = useMemo(() => {
    const keys = new Map<
      string,
      {
        sessionId: string;
        termId: string;
        baseFee: number;
        discounts: number;
        additionalCharges: number;
        adjustmentDelta: number;
        feeDue: number;
        paid: number;
        paymentCount: number;
      }
    >();

    studentFeeAssignments
      .filter((a) => a.studentId === student.id)
      .forEach((a) => {
        const key = `${a.sessionId}:${a.termId}`;
        keys.set(key, {
          sessionId: a.sessionId,
          termId: a.termId,
          baseFee: a.baseFeeAmount,
          discounts: sumMoney([a.discountAmount, a.scholarshipAmount]),
          additionalCharges: a.additionalCharges,
          adjustmentDelta: a.adjustmentDelta,
          feeDue: a.amountDue,
          paid: 0,
          paymentCount: 0,
        });
      });

    // Ensure active term appears if a class fee structure exists for it
    if (activeSessionId && activeTermId) {
      const activeKey = `${activeSessionId}:${activeTermId}`;
      if (!keys.has(activeKey)) {
        const fs = feeStructures.find(
          (f) =>
            f.classId === student.classId &&
            f.sessionId === activeSessionId &&
            f.termId === activeTermId
        );
        if (fs) {
          keys.set(activeKey, {
            sessionId: activeSessionId,
            termId: activeTermId,
            baseFee: fs.amount,
            discounts: 0,
            additionalCharges: 0,
            adjustmentDelta: 0,
            feeDue: fs.amount,
            paid: 0,
            paymentCount: 0,
          });
        }
      }
    }

    studentPayments.forEach((p) => {
      if (p.status === 'Reversed') return;
      const key = `${p.sessionId}:${p.termId}`;
      const existing = keys.get(key) || {
        sessionId: p.sessionId,
        termId: p.termId,
        baseFee: p.totalFeeAtPayment,
        discounts: 0,
        additionalCharges: 0,
        adjustmentDelta: 0,
        feeDue: p.totalFeeAtPayment,
        paid: 0,
        paymentCount: 0,
      };
      existing.paid = sumMoney([existing.paid, p.amountPaid]);
      existing.paymentCount += 1;
      if (toMinorUnits(existing.feeDue) === 0 && toMinorUnits(p.totalFeeAtPayment) > 0) {
        existing.feeDue = p.totalFeeAtPayment;
        existing.baseFee = p.totalFeeAtPayment;
      }
      keys.set(key, existing);
    });

    return Array.from(keys.values())
      .map((row) => {
        const balance = fromMinorUnits(Math.max(0, toMinorUnits(subtractMoney(row.feeDue, row.paid))));
        const status: 'Paid' | 'Partial' | 'Unpaid' =
          toMinorUnits(row.feeDue) > 0 && toMinorUnits(balance) === 0
            ? 'Paid'
            : toMinorUnits(row.paid) > 0
              ? 'Partial'
              : 'Unpaid';
        return {
          ...row,
          sessionName: sessions.find((s) => s.id === row.sessionId)?.name || 'Session',
          termName: terms.find((t) => t.id === row.termId)?.name || 'Term',
          balance,
          status,
        };
      })
      .sort((a, b) => a.sessionName.localeCompare(b.sessionName) || a.termName.localeCompare(b.termName));
  }, [activeSessionId, activeTermId, feeStructures, sessions, student.classId, student.id, studentFeeAssignments, studentPayments, terms]);

  const allTimeBilled = useMemo(
    () => sumMoney(termLedger.map((r) => r.feeDue)),
    [termLedger]
  );
  const allTimePaid = useMemo(
    () => sumMoney(studentPayments.filter((p) => p.status !== 'Reversed').map((p) => p.amountPaid)),
    [studentPayments]
  );
  const allTimeBalance = fromMinorUnits(Math.max(0, toMinorUnits(subtractMoney(allTimeBilled, allTimePaid))));
  const hasFinancialRecords =
    studentPayments.length > 0 ||
    receipts.some((r) => r.studentId === student.id) ||
    studentFeeAssignments.some((a) => a.studentId === student.id);

  const age = formatAgeFromDob(student.dateOfBirth);
  const canEdit = canManageSchool && !isSchoolSuspended;

  return (
    <div className="space-y-6">
      {/* Top Bar / Breadcrumb Back */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#174B87] transition-colors w-fit cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Students directory
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {isBursarOrAdmin && !isSchoolSuspended && student.status === 'Active' && (
            <Button
              size="sm"
              onClick={() => navigate('/payments', { paymentTab: 'record', studentId: student.id })}
            >
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              Record payment
            </Button>
          )}
          {canEdit && (
            <>
              <Button variant="secondary" size="sm" onClick={() => onEdit(student)}>
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit student
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onArchiveToggle(student)}>
                {student.status === 'Active' ? (
                  <>
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    Archive
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restore
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Student Identity Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-14 rounded-2xl bg-[#174B87] text-white font-bold text-lg flex items-center justify-center shrink-0">
            {getInitials(`${student.firstName} ${student.lastName}`)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                {fullName}
              </h1>
              <RecordStatusText status={student.status} />
            </div>
            <p className="text-sm text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                {student.studentCode}
              </span>
              <span>· {cls?.name || 'Class'}</span>
              <span>· {ses?.name || 'Session'}</span>
            </p>
          </div>
        </div>

        {hasFinancialRecords && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-600 shrink-0 w-fit">
            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
            Financial records protected
          </div>
        )}
      </section>

      {/* Personal & Academic Information Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personal Information */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 pb-3.5 mb-4 border-b border-slate-100">
            <User className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Personal information</h2>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <InfoItem label="First name" value={student.firstName} />
            <InfoItem label="Middle name" value={student.middleName || '—'} />
            <InfoItem label="Last name" value={student.lastName} />
            <InfoItem label="Admission number" value={student.studentCode} mono />
            <InfoItem label="Gender" value={student.gender || 'Not specified'} />
            <InfoItem
              label="Date of birth"
              value={
                student.dateOfBirth
                  ? `${formatDate(student.dateOfBirth)}${age ? ` (${age})` : ''}`
                  : 'Not provided'
              }
            />
          </dl>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 mb-3">Parent / Guardian contact</p>
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2.5 text-slate-700">
                <User className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="font-medium text-slate-900">{student.guardianName || '—'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700">
                <Phone className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="font-mono tabular-nums">{student.phone || '—'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700">
                <Mail className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="break-all">{student.email || '—'}</span>
              </div>
            </dl>
          </div>
        </section>

        {/* Academic Information */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 pb-3.5 mb-4 border-b border-slate-100">
              <BookOpen className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">Academic information</h2>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <InfoItem label="Assigned class" value={cls?.name || '—'} />
              <InfoItem label="Class code" value={cls?.classCode || '—'} mono />
              <InfoItem label="Category" value={cls?.category || '—'} />
              <InfoItem label="Academic session" value={ses?.name || '—'} />
              <InfoItem
                label="Admission date"
                value={formatDate(student.dateRegistered)}
              />
              <InfoItem
                label="Student status"
                value={student.status === 'Active' ? 'Active' : 'Archived (Inactive)'}
              />
              {student.archivedAt && (
                <InfoItem
                  label="Archived on"
                  value={formatDate(student.archivedAt.slice(0, 10))}
                />
              )}
            </dl>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Current period: {getSessionById(activeSessionId)?.name || '—'} ·{' '}
              {getTermById(activeTermId)?.name || '—'}
            </span>
            <button
              type="button"
              onClick={() => navigate('/classes')}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Manage classes
            </button>
          </div>
        </section>
      </div>

      {/* Financial Information (Strictly hidden from Staff role) */}
      {isBursarOrAdmin && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Current term balance</p>
              <p
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  (activeTermSummary?.balance ?? 0) > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
                }`}
              >
                {formatCurrency(activeTermSummary?.balance ?? 0, settings.currency)}
              </p>
              <div className="mt-1.5">
                <PaymentStatusText status={activeTermSummary?.status || 'Unpaid'} />
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Total billed (all terms)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatCurrency(allTimeBilled, settings.currency)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {termLedger.length} term{termLedger.length === 1 ? '' : 's'} billed
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Total paid (all time)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
                {formatCurrency(allTimePaid, settings.currency)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {studentPayments.length} transaction{studentPayments.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Overall outstanding</p>
              <p
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  allTimeBalance > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {formatCurrency(allTimeBalance, settings.currency)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {allTimeBalance === 0 ? 'All dues settled' : 'Balance remaining'}
              </p>
            </div>
          </section>

          {/* Term-by-Term Fee Breakdown */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
              <Wallet className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Fee obligations &amp; balances by term
              </h2>
            </div>

            {termLedger.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-slate-500">
                No fee obligations have been assigned to this student yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Period</th>
                      <th className="px-4 py-3 text-right">Total fees</th>
                      <th className="px-4 py-3 text-right">Discounts</th>
                      <th className="px-4 py-3 text-right">Charges</th>
                      <th className="px-4 py-3 text-right">Final payable</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {termLedger.map((row) => (
                      <tr key={`${row.sessionId}:${row.termId}`} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 whitespace-nowrap">
                          <p className="font-medium text-slate-900">{row.termName}</p>
                          <p className="text-xs text-slate-500">{row.sessionName}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCurrency(row.baseFee, settings.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                          {toMinorUnits(row.discounts) > 0
                            ? `-${formatCurrency(row.discounts, settings.currency)}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B45309] whitespace-nowrap">
                          {toMinorUnits(row.additionalCharges) > 0
                            ? `+${formatCurrency(row.additionalCharges, settings.currency)}`
                            : '—'}
                          {toMinorUnits(row.adjustmentDelta) !== 0 && (
                            <span className="block text-[11px] text-slate-500">
                              adj {row.adjustmentDelta > 0 ? '+' : ''}
                              {formatCurrency(row.adjustmentDelta, settings.currency)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#174B87] whitespace-nowrap">
                          {formatCurrency(row.feeDue, settings.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D] font-medium whitespace-nowrap">
                          {formatCurrency(row.paid, settings.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(row.balance, settings.currency)}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <PaymentStatusText status={row.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Payment History */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Payment history</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  All recorded transactions and printable official receipts
                </p>
              </div>
              {!isSchoolSuspended && allTimeBalance > 0 && (
                <Button
                  size="sm"
                  onClick={() => navigate('/payments', { paymentTab: 'record', studentId: student.id })}
                >
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  Record payment
                </Button>
              )}
            </div>

            {studentPayments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-slate-500">
                No payments recorded for this student yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Receipt</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3 text-right">Amount paid</th>
                      <th className="px-4 py-3 text-right">Balance after</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentPayments.map((p) => {
                      const isReversed = p.status === 'Reversed';
                      return (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-50/70 ${isReversed ? 'bg-red-50/30 text-slate-400' : ''}`}
                        >
                          <td className="px-5 py-3 font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                            <span className={isReversed ? 'line-through text-slate-500' : 'text-slate-900'}>
                              {p.receiptNumber}
                            </span>
                            {p.paymentReference && p.paymentReference !== p.receiptNumber && (
                              <span className="block text-[11px] font-normal text-slate-400">
                                {p.paymentReference}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                            {formatDate(p.paymentDate)}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {getSessionById(p.sessionId)?.name} · {getTermById(p.termId)?.name}
                          </td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                            {p.paymentMethod}
                            {p.transactionReference && (
                              <span className="block text-[11px] font-mono text-slate-400">
                                {p.transactionReference}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                            <span className={isReversed ? 'line-through text-[#B91C1C]' : 'text-[#15803D]'}>
                              {formatCurrency(p.amountPaid, settings.currency)}
                            </span>
                            {isReversed && (
                              <span className="block text-[11px] font-sans font-semibold text-[#B91C1C]">
                                Reversed
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {isReversed ? '—' : formatCurrency(p.balanceAfterPayment, settings.currency)}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => navigate('/receipts', { receiptId: p.id })}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                              Receipt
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
      )}
    </div>
  );
}

function InfoItem({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd
        className={`font-medium text-slate-900 mt-0.5 ${
          mono ? 'font-mono tabular-nums text-[13px]' : ''
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
