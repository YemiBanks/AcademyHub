import React, { useEffect, useState } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PaymentRecord } from '../types';
import { formatCurrency, formatDate } from '../utils/format';
import { Button, Modal } from './ui';

interface ReversePaymentModalProps {
  payment: PaymentRecord | null;
  onClose: () => void;
}

export function ReversePaymentModal({ payment, onClose }: ReversePaymentModalProps) {
  const { settings, getStudentById, getSessionById, getTermById, reversePayment } = useApp();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!payment) return;
    setReason('');
    setConfirmed(false);
    setError('');
  }, [payment]);

  if (!payment) return null;

  const student = getStudentById(payment.studentId);
  const ses = getSessionById(payment.sessionId);
  const term = getTermById(payment.termId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (reason.trim().length < 5) {
      setError('Please enter a clear reversal reason (at least 5 characters) for audit history.');
      return;
    }
    if (!confirmed) {
      setError('Please confirm that you want to reverse this posted payment.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await reversePayment(payment.id, reason);
      if (!res.ok) {
        setError(res.error || 'Could not reverse payment.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={!!payment}
      onClose={onClose}
      title="Reverse posted payment"
      description="Reversals cannot be undone. The original transaction remains preserved in history and is excluded from valid payment totals."
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E]">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Reversing this payment will immediately restore{' '}
            <strong className="font-mono">{formatCurrency(payment.amountPaid, settings.currency)}</strong>{' '}
            to the student&apos;s outstanding balance and write a permanent audit log entry.
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Payment reference</span>
            <span className="font-mono font-semibold text-slate-900">{payment.paymentReference}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Receipt number</span>
            <span className="font-mono text-slate-700">{payment.receiptNumber}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Student</span>
            <span className="font-medium text-slate-900">
              {student ? `${student.firstName} ${student.lastName}` : 'Student'}
              {student?.studentCode ? ` (${student.studentCode})` : ''}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Period</span>
            <span className="text-slate-700">
              {ses?.name || 'Session'} · {term?.name || 'Term'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Payment date &amp; method</span>
            <span className="text-slate-700">
              {formatDate(payment.paymentDate)} · {payment.paymentMethod}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-slate-900">
            <span>Amount to reverse</span>
            <span className="font-mono text-[#B91C1C]">
              {formatCurrency(payment.amountPaid, settings.currency)}
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="reversal-reason" className="block text-sm font-medium text-slate-700 mb-1.5">
            Reason for reversal <span className="text-[#DC2626]">*</span>
          </label>
          <textarea
            id="reversal-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Duplicate cash entry, bounced bank transfer, or wrong student selected"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none resize-none"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Permanently recorded with your administrator name and timestamp.
          </p>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#DC2626] focus:ring-[#DC2626]"
          />
          <span>
            I confirm this payment reversal is authorised and understand that this action cannot be undone.
          </span>
        </label>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={submitting || !confirmed || reason.trim().length < 5}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Reversing...' : 'Confirm reversal'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
