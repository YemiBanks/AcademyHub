import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Database, Eye, EyeOff } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button, InputField, Modal } from '../components/ui';
import { useApp } from '../context/AppContext';

export function LoginPage() {
  const { login, requestPasswordReset, navigate, supabaseConfigured, authError, clearAuthError } =
    useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    clearAuthError();
    if (!email.trim() || !password.trim()) {
      setError('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    const result = await login(email, password);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Unable to sign in.');
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetSubmitting(true);
    const res = await requestPasswordReset(resetEmail);
    setResetSubmitting(false);
    if (!res.ok) {
      setResetError(res.error || 'Unable to send reset link.');
      return;
    }
    setResetSent(true);
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex flex-col lg:flex-row">
      <div className="hidden lg:flex lg:w-[44%] bg-[#174B87] text-white p-12 flex-col justify-between">
        <div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="cursor-pointer focus-visible:outline-2 rounded-md"
          >
            <BrandMark inverted />
          </button>
          <div className="mt-16 max-w-md">
            <h1 className="text-3xl font-bold tracking-tight leading-tight">
              Clear school fee tracking for every term.
            </h1>
            <p className="text-blue-100 mt-4 leading-relaxed text-sm">
              Sign in with your school administrator account to manage students, fee structures,
              payments, outstanding balances, and immutable receipts stored securely in Supabase.
            </p>
            <ul className="mt-8 space-y-3 text-sm text-blue-50">
              {[
                'Multi-school Row Level Security isolates every institution',
                'Atomic balance checks and unique sequential receipt numbers',
                'Immutable receipt snapshots preserved across fee updates',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4.5 w-4.5 text-blue-200 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="text-xs text-blue-200">© 2026 AcademyHub · School Fee Payment & Receipt System</p>
      </div>

      <div className="flex-1 flex flex-col justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center justify-between mb-8">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to home
            </button>
            <div className="lg:hidden">
              <BrandMark size="sm" />
            </div>
          </div>

          {!supabaseConfigured && (
            <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
              <Database className="h-4.5 w-4.5 text-[#B45309] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-slate-700 leading-relaxed">
                Supabase environment variables (<code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>) are not configured yet.
                Follow <code className="font-mono">SUPABASE_SETUP.md</code> to connect your database.
              </p>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sign in to AcademyHub</h2>
            <p className="text-sm text-slate-600 mt-1">
              You will be redirected to the right workspace for your role (Super Admin, School Admin, Bursar, or Staff).
            </p>

            {(error || authError) && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
                {error || authError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 mt-6" noValidate>
              <InputField
                label="Email address"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@yourschool.edu.ng"
                required
              />

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="text-sm font-medium text-slate-700">
                    Password <span className="text-[#DC2626]">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setResetSent(false);
                      setResetError('');
                      setForgotOpen(true);
                    }}
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="w-full min-h-[42px] pl-3 pr-11 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full mt-2" disabled={submitting || !supabaseConfigured}>
                {submitting ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 text-center">
              <p className="text-sm text-slate-600">
                New school or training centre?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="font-semibold text-[#174B87] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Reset password"
        description="Supabase Auth will email a password reset link to your address."
        size="sm"
      >
        {resetSent ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              If an account exists for <span className="font-semibold">{resetEmail}</span>, a
              password reset link has been sent.
            </p>
            <Button className="w-full" onClick={() => setForgotOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            {resetError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
                {resetError}
              </div>
            )}
            <InputField
              label="Account email"
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="name@yourschool.edu.ng"
              required
            />
            <div className="flex justify-end gap-2.5">
              <Button variant="secondary" onClick={() => setForgotOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={resetSubmitting || !supabaseConfigured}>
                {resetSubmitting ? 'Sending...' : 'Send reset link'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
