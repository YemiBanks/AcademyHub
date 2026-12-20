import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/ui';
import { useApp } from '../context/AppContext';

export function ResetPasswordPage() {
  const {
    authLoading,
    authEmail,
    isRecoverySession,
    supabaseConfigured,
    updatePassword,
    navigate,
    user,
  } = useApp();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const hasValidSession = Boolean(isRecoverySession || authEmail || user);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await updatePassword(newPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Unable to update your password. Your recovery link may have expired.');
      return;
    }
    setSuccess(true);
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex flex-col justify-center px-4 sm:px-8 py-12">
      <div className="w-full max-w-md mx-auto">
        <div className="flex items-center justify-between mb-8">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to sign in
          </button>
          <BrandMark size="sm" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {authLoading ? (
            <div className="py-8 text-center">
              <div className="h-7 w-7 border-2 border-[#174B87] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm text-slate-600 mt-3">Verifying your reset link...</p>
            </div>
          ) : success ? (
            <div className="text-center py-2">
              <div className="h-12 w-12 rounded-xl bg-green-50 text-[#16A34A] flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Password updated</h1>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Your new password is active. You can continue straight to your dashboard or sign in
                again anytime.
              </p>
              <Button className="w-full mt-6" size="lg" onClick={() => navigate('/login')}>
                Go to sign in
              </Button>
            </div>
          ) : !supabaseConfigured || !hasValidSession ? (
            <div className="text-center py-2">
              <div className="h-12 w-12 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center mx-auto mb-4">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Reset link required</h1>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                {!supabaseConfigured
                  ? 'Supabase is not configured yet. Connect your project before resetting passwords.'
                  : 'This password reset link is missing or has expired. Request a fresh link from the sign-in page.'}
              </p>
              <Button className="w-full mt-6" size="lg" onClick={() => navigate('/login')}>
                Return to sign in
              </Button>
            </div>
          ) : (
            <>
              <div className="h-11 w-11 rounded-xl bg-blue-50 text-[#174B87] flex items-center justify-center mb-4">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Set new password</h1>
              <p className="text-sm text-slate-600 mt-1">
                {authEmail
                  ? `Choose a strong new password for ${authEmail}.`
                  : 'Choose a strong new password for your AcademyHub account.'}
              </p>

              {error && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4 mt-6" noValidate>
                <div>
                  <label htmlFor="reset-new-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                    New password <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reset-new-password"
                      type={showNew ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      required
                      className="w-full min-h-[42px] pl-3 pr-11 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((prev) => !prev)}
                      aria-label={showNew ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reset-confirm-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Confirm new password <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reset-confirm-password"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      required
                      className="w-full min-h-[42px] pl-3 pr-11 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={showConfirm ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" size="lg" className="w-full mt-2" disabled={submitting}>
                  {submitting ? 'Updating password...' : 'Update password'}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
