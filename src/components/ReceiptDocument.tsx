import { Ban, CheckCircle2 } from 'lucide-react';
import { PaymentRecord, ReceiptRecord, SchoolSettings, Student } from '../types';
import { formatCurrency, formatLongDate, toMinorUnits } from '../utils/format';
import { resolveReceiptData } from '../utils/receiptPdf';
import { SchoolCrest } from './BrandMark';

interface ReceiptDocumentProps {
  receipt?: ReceiptRecord | null;
  payment: PaymentRecord;
  student: Student | undefined;
  className: string;
  sessionName: string;
  termName: string;
  settings: SchoolSettings;
}

export function ReceiptDocument({
  receipt,
  payment,
  student,
  className,
  sessionName,
  termName,
  settings,
}: ReceiptDocumentProps) {
  const data = resolveReceiptData({
    receipt,
    payment,
    student,
    className,
    sessionName,
    termName,
    settings,
  });

  const isSettled = toMinorUnits(data.balanceAfter) === 0;

  return (
    <article className="print-receipt-card relative bg-white border border-slate-200 rounded-xl overflow-hidden max-w-3xl mx-auto">
      {/* Subtle watermark when the linked payment was later reversed */}
      {data.isReversed && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10 overflow-hidden"
        >
          <span className="text-6xl sm:text-7xl font-black tracking-[0.22em] text-red-600/[0.08] -rotate-24 uppercase">
            Reversed
          </span>
        </div>
      )}

      {/* Top navy accent bar */}
      <div className="h-1.5 bg-[#174B87] print-color-exact" aria-hidden="true" />

      {/* School header */}
      <div className="relative z-20 px-5 sm:px-8 py-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4 bg-slate-50/70 print-color-exact">
        <div className="flex items-start gap-4 min-w-0">
          <SchoolCrest logoUrl={data.logoUrl} schoolName={data.schoolName} size="md" />
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#174B87] tracking-tight break-words">
              {data.schoolName}
            </h2>
            {data.schoolMotto && (
              <p className="text-xs italic text-slate-500 mt-0.5">{data.schoolMotto}</p>
            )}
            {data.schoolAddress && (
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{data.schoolAddress}</p>
            )}
            {(data.schoolPhone || data.schoolEmail || data.schoolWebsite) && (
              <p className="text-xs text-slate-500 mt-0.5 break-words">
                {[data.schoolPhone, data.schoolEmail, data.schoolWebsite].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>
        <div className="sm:text-right shrink-0 border-t sm:border-t-0 border-slate-200 pt-3 sm:pt-0">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-slate-500">
            Official Receipt
          </p>
          <p className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5">
            {data.receiptNumber}
          </p>
          <p className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
            Ref: {data.paymentReference}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{formatLongDate(data.paymentDate)}</p>
        </div>
      </div>

      {/* Receipt title & status */}
      <div className="relative z-20 px-5 sm:px-8 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">{data.receiptTitle}</p>
        {data.isReversed ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]">
            <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Reversed
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {isSettled ? 'Fully paid' : 'Payment verified'}
          </span>
        )}
      </div>

      {/* Reversed audit banner preserving original amounts */}
      {data.isReversed && (
        <div className="relative z-20 mx-5 sm:mx-8 mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#991B1B] print-color-exact">
          <p className="font-semibold">
            This payment was reversed — original receipt snapshot preserved for audit records.
          </p>
          <p className="mt-1 text-red-800/90 leading-relaxed">
            {data.reversedAt ? `Reversed on ${formatLongDate(data.reversedAt)}` : 'Reversed'}
            {data.reversedByName ? ` by ${data.reversedByName}` : ''}
            {data.reversalReason ? ` — Reason: ${data.reversalReason}` : '.'}
          </p>
        </div>
      )}

      {/* Student & payment metadata */}
      <div className="relative z-20 px-5 sm:px-8 py-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5 border-b border-slate-200">
        <DetailRow label="Student name" value={data.studentName} />
        <DetailRow label="Admission number" value={data.studentCode} mono />
        <DetailRow label="Class / Group" value={data.className} />
        <DetailRow label="Academic session" value={data.sessionName} />
        <DetailRow label="Term / Period" value={data.termName} />
        <DetailRow label="Payment date" value={formatLongDate(data.paymentDate)} />
        <DetailRow label="Payment method" value={data.paymentMethod} />
        <DetailRow label="Payment reference" value={data.paymentReference} mono />
        {data.transactionReference && (
          <DetailRow label="Transaction ref." value={data.transactionReference} mono />
        )}
        <DetailRow label="Recorded by" value={data.recordedBy} />
      </div>

      {/* Payment breakdown */}
      <div className="relative z-20 px-5 sm:px-8 py-6 border-b border-slate-200">
        <p className="text-[11px] font-semibold tracking-wider uppercase text-slate-500 mb-3">
          Payment Breakdown
        </p>
        <div className="divide-y divide-slate-100">
          <MoneyRow label="Total school fees" value={formatCurrency(data.totalFee, data.currency)} />
          <MoneyRow
            label="Previous payments"
            value={formatCurrency(data.previousPayments, data.currency)}
          />
          <MoneyRow
            label="Previous balance (before this payment)"
            value={formatCurrency(data.previousBalance, data.currency)}
          />
          <MoneyRow
            label="Amount paid"
            value={formatCurrency(data.amountPaid, data.currency)}
            emphasis="primary"
          />
          <MoneyRow
            label="Remaining balance"
            value={formatCurrency(data.balanceAfter, data.currency)}
            emphasis={isSettled ? 'success' : 'warning'}
          />
        </div>

        {data.notes && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500">Notes</p>
            <p className="text-sm text-slate-700 mt-1 leading-relaxed">{data.notes}</p>
          </div>
        )}
      </div>

      {/* Footer & signatory */}
      <div className="relative z-20 px-5 sm:px-8 py-6 bg-slate-50/50 print-color-exact flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div className="max-w-md">
          <p className="text-xs text-slate-600 leading-relaxed">{data.footerNote}</p>
          <p className="text-[11px] text-slate-400 mt-2">
            Generated by AcademyHub · {data.schoolName}
          </p>
        </div>
        <div className="sm:text-right shrink-0">
          <div className="w-44 border-b border-slate-300 h-8 sm:ml-auto" aria-hidden="true" />
          <p className="text-xs font-semibold text-slate-800 mt-1.5">
            {data.recordedBy !== '—' ? data.recordedBy : 'School Administrator'}
          </p>
          <p className="text-xs text-slate-500">{data.receiptSignatory}</p>
        </div>
      </div>
    </article>
  );
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-2">
      <span className="text-xs text-slate-500 shrink-0">{label}</span>
      <span
        className={`text-sm font-medium text-slate-900 text-right break-all sm:break-normal ${
          mono ? 'font-mono tabular-nums text-[13px]' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function MoneyRow({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: 'primary' | 'success' | 'warning';
}) {
  const rowBg =
    emphasis === 'primary'
      ? 'bg-blue-50/70 -mx-3 px-3 rounded-lg print-color-exact'
      : emphasis === 'success'
        ? 'bg-emerald-50/60 -mx-3 px-3 rounded-lg print-color-exact'
        : emphasis === 'warning'
          ? 'bg-amber-50/60 -mx-3 px-3 rounded-lg print-color-exact'
          : '';
  const valueClass =
    emphasis === 'primary'
      ? 'text-[#174B87] text-lg font-bold'
      : emphasis === 'success'
        ? 'text-[#15803D] text-base font-bold'
        : emphasis === 'warning'
          ? 'text-[#B45309] text-base font-bold'
          : 'text-slate-900 text-sm font-semibold';

  return (
    <div className={`flex items-center justify-between gap-4 py-3 ${rowBg}`}>
      <span
        className={`text-sm ${emphasis ? 'font-semibold text-slate-900' : 'text-slate-600'}`}
      >
        {label}
      </span>
      <span className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${valueClass}`}>
        {value}
      </span>
    </div>
  );
}
