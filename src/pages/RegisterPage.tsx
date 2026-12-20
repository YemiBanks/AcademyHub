import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Database, Eye, EyeOff } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button, InputField, SelectField } from '../components/ui';
import { useApp } from '../context/AppContext';
import { InstitutionType } from '../types';

export function RegisterPage() {
  const { register, navigate, supabaseConfigured } = useApp();
  const [accountMode, setAccountMode] = useState<'school' | 'invite'>('school');
  const [fullName, setFullName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [institutionType, setInstitutionType] = useState<InstitutionType>('Private School');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (accountMode === 'school' && !schoolName.trim()) {
      setError('Please enter your school or institute name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const result = await register({
      fullName,
      schoolName: accountMode === 'school' ? schoolName : '',
      institutionType,
      email,
      password,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Could not create account.');
      return;
    }
    if (result.confirmationRequired) {
      setConfirmationSent(true);
    }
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
              Set up your institution’s fee ledger in minutes.
            </h1>
            <p className="text-blue-100 mt-4 leading-relaxed text-sm">
              Each school gets its own isolated workspace protected by PostgreSQL Row Level
              Security so student records and receipts stay private to your institution.
            </p>
            <ul className="mt-8 space-y-3 text-sm text-blue-50">
              {[
                'Custom school name, crest, and receipt footer branding',
                'Supports Nigerian Naira (₦) and multiple currencies',
                'Mobile-friendly workspace for bursars on any phone',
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
        <div className="w-full max-w-lg mx-auto">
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
                Supabase environment variables are not configured yet. Follow{' '}
                <code className="font-mono">SUPABASE_SETUP.md</code> to connect your project before
                registering a school.
              </p>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            {confirmationSent ? (
              <div className="space-y-4">
                <CheckCircle2 className="h-10 w-10 text-[#16A34A]" aria-hidden="true" />
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Confirm your email</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  We sent a verification link to <span className="font-semibold">{email}</span>.
                  Once confirmed, sign in to complete your workspace setup for{' '}
                  <span className="font-semibold">{schoolName}</span>.
                </p>
                <Button className="w-full" onClick={() => navigate('/login')}>
                  Go to sign in
                </Button>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  {accountMode === 'school' ? 'Create institution account' : 'Join your school'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {accountMode === 'school'
                    ? 'Register as the School Admin for your institution.'
                    : 'Sign up with the email address invited by your School Admin.'}
                </p>

                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg mt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMode('school');
                      setError('');
                    }}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      accountMode === 'school'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    New school
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMode('invite');
                      setError('');
                    }}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      accountMode === 'invite'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Invited staff / bursar
                  </button>
                </div>

                {error && (
                  <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 mt-5" noValidate>
                  {accountMode === 'school' ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <InputField
                          label="Administrator full name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Adebisi Ogunleye"
                          required
                        />
                        <SelectField
                          label="Institution type"
                          value={institutionType}
                          onChange={(e) => setInstitutionType(e.target.value as InstitutionType)}
                          required
                        >
                          <option value="Private School">Private School</option>
                          <option value="Tutorial Centre">Tutorial Centre</option>
                          <option value="Training Institute">Training Institute</option>
                        </SelectField>
                      </div>

                      <InputField
                        label="School or institute name"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="e.g. Bright Future Academy"
                        required
                      />
                    </>
                  ) : (
                    <>
                      <InputField
                        label="Your full name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Chidinma Okafor"
                        required
                      />
                      <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-slate-700 leading-relaxed">
                        Your role (Bursar or Staff) is pre-assigned by your School Admin. You cannot change roles during signup.
                      </div>
                    </>
                  )}

                  <InputField
                    label={accountMode === 'school' ? 'Work email address' : 'Invited email address'}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      accountMode === 'school'
                        ? 'admin@yourschool.edu.ng'
                        : 'bursar@yourschool.edu.ng'
                    }
                    required
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="reg-password"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Password <span className="text-[#DC2626]">*</span>
                      </label>
                      <div className="relative">
                        <input
                          id="reg-password"
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Min. 6 characters"
                          required
                          className="w-full min-h-[42px] pl-3 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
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
                    <InputField
                      label="Confirm password"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      required
                    />
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full mt-2"
                    disabled={submitting || !supabaseConfigured}
                  >
                    {submitting ? 'Creating account...' : 'Create account'}
                  </Button>
                </form>

                <div className="mt-6 pt-5 border-t border-slate-100 text-center">
                  <p className="text-sm text-slate-600">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="font-semibold text-[#174B87] hover:underline cursor-pointer"
                    >
                      Sign in
                    </button>
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
