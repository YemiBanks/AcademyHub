import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Globe,
  Loader2,
  Mail,
  Phone,
  ReceiptText,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { SchoolCrest } from '../components/BrandMark';
import { StaffManagementSection } from '../components/StaffManagementSection';
import { Button, InputField, PageIntro, SelectField } from '../components/ui';
import { useApp } from '../context/AppContext';
import { validateLogoFile } from '../services/academyService';
import { CurrencyCode, SchoolSettings } from '../types';
import { formatCurrency, isValidEmail, isValidPhone, isValidWebsiteUrl } from '../utils/format';

const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = [
  { code: 'NGN', label: 'Nigerian Naira (₦)' },
  { code: 'USD', label: 'US Dollar ($)' },
  { code: 'GBP', label: 'British Pound (£)' },
  { code: 'GHS', label: 'Ghanaian Cedi (₵)' },
];

export function SettingsPage() {
  const {
    settings,
    updateSettings,
    uploadLogo,
    deleteLogo,
    isSchoolAdmin,
    isSchoolSuspended,
    supabaseConfigured,
  } = useApp();

  const [tab, setTab] = useState<'school' | 'staff'>('school');
  const [form, setForm] = useState<SchoolSettings>(settings);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [logoError, setLogoError] = useState('');
  const [logoSuccess, setLogoSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const isDirty = useMemo(() => {
    return (
      form.schoolName !== settings.schoolName ||
      form.schoolMotto !== settings.schoolMotto ||
      form.institutionType !== settings.institutionType ||
      form.schoolAddress !== settings.schoolAddress ||
      form.schoolPhone !== settings.schoolPhone ||
      form.secondaryPhone !== settings.secondaryPhone ||
      form.schoolEmail !== settings.schoolEmail ||
      form.schoolWebsite !== settings.schoolWebsite ||
      form.contactPersonName !== settings.contactPersonName ||
      form.currency !== settings.currency ||
      form.receiptTitle !== settings.receiptTitle ||
      form.receiptSignatory !== settings.receiptSignatory ||
      form.receiptFooterNote !== settings.receiptFooterNote ||
      form.receiptPrefix !== settings.receiptPrefix ||
      form.studentIdPrefix !== settings.studentIdPrefix ||
      form.adminName !== settings.adminName ||
      form.adminEmail !== settings.adminEmail
    );
  }, [form, settings]);

  const logoDisabled = !supabaseConfigured || isSchoolSuspended || uploadingLogo || removingLogo;

  const updateField = <K extends keyof SchoolSettings>(key: K, value: SchoolSettings[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
    if (successMsg) setSuccessMsg('');
  };

  const processLogoFile = async (file: File | undefined | null) => {
    if (!file) return;
    setLogoError('');
    setLogoSuccess('');

    if (!supabaseConfigured) {
      setLogoError('Connect your Supabase project before uploading a school logo.');
      return;
    }

    const validationError = validateLogoFile(file);
    if (validationError) {
      setLogoError(validationError);
      return;
    }

    setUploadingLogo(true);
    const res = await uploadLogo(file);
    setUploadingLogo(false);

    if (!res.ok) {
      setLogoError(res.error || 'Could not upload logo to storage.');
      return;
    }
    setLogoSuccess('School logo uploaded securely and applied to your dashboard and future receipts.');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLogoInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void processLogoFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (logoDisabled) return;
    const file = e.dataTransfer.files?.[0];
    void processLogoFile(file);
  };

  const handleRemoveLogo = async () => {
    setLogoError('');
    setLogoSuccess('');
    setRemovingLogo(true);
    const res = await deleteLogo();
    setRemovingLogo(false);
    if (!res.ok) {
      setLogoError(res.error || 'Could not remove school logo.');
      return;
    }
    setLogoSuccess('School logo removed. Your school initials will be displayed instead.');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!supabaseConfigured) {
      setError('Connect your Supabase project to save school settings.');
      return;
    }
    if (!form.schoolName.trim()) {
      setError('School or institute name is required.');
      return;
    }
    if (!form.receiptPrefix.trim()) {
      setError('Receipt number prefix is required (e.g. ACH-RCP).');
      return;
    }
    if (!form.studentIdPrefix.trim()) {
      setError('Student ID prefix is required (e.g. ACH-2026).');
      return;
    }
    if (!isValidEmail(form.schoolEmail)) {
      setError('Please enter a valid official school email address.');
      return;
    }
    if (!isValidEmail(form.adminEmail)) {
      setError('Please enter a valid administrator email address.');
      return;
    }
    if (!isValidPhone(form.schoolPhone)) {
      setError('Please enter a valid primary contact phone number.');
      return;
    }
    if (!isValidPhone(form.secondaryPhone)) {
      setError('Please enter a valid secondary phone number.');
      return;
    }
    if (!isValidWebsiteUrl(form.schoolWebsite)) {
      setError('Website URL must start with http:// or https:// (for example https://yourschool.edu).');
      return;
    }

    setSaving(true);
    const res = await updateSettings({
      schoolName: form.schoolName,
      schoolMotto: form.schoolMotto,
      institutionType: form.institutionType,
      schoolAddress: form.schoolAddress,
      schoolPhone: form.schoolPhone,
      secondaryPhone: form.secondaryPhone,
      schoolEmail: form.schoolEmail,
      schoolWebsite: form.schoolWebsite,
      contactPersonName: form.contactPersonName,
      currency: form.currency,
      receiptTitle: form.receiptTitle.trim() || 'School Fee Payment Receipt',
      receiptSignatory: form.receiptSignatory.trim() || 'Authorised Bursar / Admin',
      receiptFooterNote: form.receiptFooterNote,
      receiptPrefix: form.receiptPrefix.trim().toUpperCase(),
      studentIdPrefix: form.studentIdPrefix.trim().toUpperCase(),
      adminName: form.adminName,
      adminEmail: form.adminEmail,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Could not save school settings.');
      return;
    }
    setSuccessMsg('School profile and receipt settings saved to Supabase.');
  };

  const handleReset = () => {
    setForm(settings);
    setError('');
    setSuccessMsg('');
  };

  const previewPhones = [form.schoolPhone, form.secondaryPhone].filter(Boolean).join(' · ');

  return (
    <div>
      <PageIntro
        title="Settings"
        description="Manage your school profile, logo, contact information, currency, receipt branding, and staff roles."
      />

      {isSchoolAdmin && (
        <div className="flex items-center gap-2 border-b border-slate-200 mb-6" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'school'}
            onClick={() => setTab('school')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'school'
                ? 'border-[#174B87] text-[#174B87]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            School profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'staff'}
            onClick={() => setTab('staff')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'staff'
                ? 'border-[#174B87] text-[#174B87]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            Staff &amp; roles
          </button>
        </div>
      )}

      {tab === 'staff' && isSchoolAdmin ? (
        <StaffManagementSection />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 space-y-6">
            {/* 1. School Logo Card (independent Storage upload) */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">School logo</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Displayed across the dashboard, sidebar, and generated payment receipts.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 shrink-0">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                  Stored securely
                </span>
              </div>

              {logoError && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs font-medium text-[#B91C1C]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{logoError}</span>
                </div>
              )}

              {logoSuccess && (
                <div
                  role="status"
                  className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2 text-xs font-medium text-[#15803D]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{logoSuccess}</span>
                </div>
              )}

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!logoDisabled) setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`flex flex-col sm:flex-row sm:items-center gap-5 p-4 rounded-xl border-2 border-dashed transition-colors ${
                  dragActive
                    ? 'border-[#174B87] bg-blue-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="shrink-0">
                  <SchoolCrest
                    logoUrl={settings.logoUrl}
                    schoolName={form.schoolName || settings.schoolName}
                    size="lg"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {settings.logoUrl ? 'Update your school emblem' : 'Upload your school emblem'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Drag and drop a PNG, JPG, or WebP image (maximum 2 MB). Recommended square
                    aspect ratio for crisp receipt printing.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 mt-3.5">
                    <label
                      className={`inline-flex items-center gap-2 px-3.5 min-h-[38px] rounded-lg text-xs font-semibold border transition-colors ${
                        logoDisabled
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      {uploadingLogo ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          {settings.logoUrl ? 'Replace logo' : 'Upload logo'}
                        </>
                      )}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoInputChange}
                        disabled={logoDisabled}
                        className="sr-only"
                      />
                    </label>
                    {settings.logoUrl && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveLogo()}
                        disabled={logoDisabled}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg text-xs font-medium text-[#B91C1C] hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      >
                        {removingLogo ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            Removing...
                          </>
                        ) : (
                          <>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove logo
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {!supabaseConfigured && (
                <p className="text-[11px] text-[#B45309] mt-2.5">
                  Logo uploads use Supabase Storage and are disabled until your Supabase environment
                  variables are configured.
                </p>
              )}
            </section>

            {/* 2–5. Main School Profile Form */}
            <form onSubmit={handleSave} className="space-y-6" noValidate>
              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs font-medium text-[#B91C1C]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs font-medium text-[#15803D]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* Institution Profile */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                  <Building2 className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-900">Institution profile</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InputField
                    label="School or institute name"
                    value={form.schoolName}
                    onChange={(e) => updateField('schoolName', e.target.value)}
                    placeholder="e.g. Bright Future Academy"
                    required
                  />
                  <SelectField
                    label="Institution type"
                    value={form.institutionType}
                    onChange={(e) =>
                      updateField('institutionType', e.target.value as SchoolSettings['institutionType'])
                    }
                  >
                    <option value="Private School">Private School</option>
                    <option value="Tutorial Centre">Tutorial Centre</option>
                    <option value="Training Institute">Training Institute</option>
                  </SelectField>
                </div>

                <InputField
                  label="School motto or tagline"
                  value={form.schoolMotto}
                  onChange={(e) => updateField('schoolMotto', e.target.value)}
                  placeholder="e.g. Excellence, Integrity and Service"
                  hint="Optional. Shown on the dashboard header and printed receipts."
                />
              </section>

              {/* Contact Details */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                  <Phone className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-900">Contact details</h2>
                </div>

                <InputField
                  label="School physical address"
                  value={form.schoolAddress}
                  onChange={(e) => updateField('schoolAddress', e.target.value)}
                  placeholder="e.g. 14 Admiralty Way, Lekki Phase 1, Lagos"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InputField
                    label="Primary phone number"
                    type="tel"
                    value={form.schoolPhone}
                    onChange={(e) => updateField('schoolPhone', e.target.value)}
                    placeholder="+234 803 000 0000"
                  />
                  <InputField
                    label="Secondary phone number"
                    type="tel"
                    value={form.secondaryPhone}
                    onChange={(e) => updateField('secondaryPhone', e.target.value)}
                    placeholder="Optional alternate line"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InputField
                    label="Official school email"
                    type="email"
                    value={form.schoolEmail}
                    onChange={(e) => updateField('schoolEmail', e.target.value)}
                    placeholder="bursary@school.edu.ng"
                  />
                  <InputField
                    label="Website URL"
                    type="url"
                    value={form.schoolWebsite}
                    onChange={(e) => updateField('schoolWebsite', e.target.value)}
                    placeholder="https://school.edu.ng"
                  />
                </div>

                <InputField
                  label="Primary contact person"
                  value={form.contactPersonName}
                  onChange={(e) => updateField('contactPersonName', e.target.value)}
                  placeholder="e.g. Mrs. Funke Adeyemi (Bursar)"
                  hint="Optional reference contact for parent enquiries and billing records."
                />
              </section>

              {/* Currency & Receipt Configuration */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                  <ReceiptText className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Currency &amp; receipt configuration
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <SelectField
                    label="School currency"
                    value={form.currency}
                    onChange={(e) => updateField('currency', e.target.value as CurrencyCode)}
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </SelectField>
                  <InputField
                    label="Student ID prefix"
                    value={form.studentIdPrefix}
                    onChange={(e) => updateField('studentIdPrefix', e.target.value)}
                    hint="e.g. ACH-2026-0001"
                    required
                  />
                  <InputField
                    label="Receipt number prefix"
                    value={form.receiptPrefix}
                    onChange={(e) => updateField('receiptPrefix', e.target.value)}
                    hint="e.g. ACH-RCP-000126"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InputField
                    label="Receipt heading title"
                    value={form.receiptTitle}
                    onChange={(e) => updateField('receiptTitle', e.target.value)}
                    placeholder="School Fee Payment Receipt"
                  />
                  <InputField
                    label="Authorised signatory label"
                    value={form.receiptSignatory}
                    onChange={(e) => updateField('receiptSignatory', e.target.value)}
                    placeholder="Authorised Bursar / Admin"
                  />
                </div>

                <div>
                  <label
                    htmlFor="footer-note"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Receipt footer message
                  </label>
                  <textarea
                    id="footer-note"
                    rows={3}
                    value={form.receiptFooterNote}
                    onChange={(e) => updateField('receiptFooterNote', e.target.value)}
                    placeholder="Thank you for your prompt payment. Please retain this receipt for your financial records."
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    Updates apply to newly issued receipts. Previously generated receipts preserve
                    their original immutable snapshot.
                  </p>
                </div>
              </section>

              {/* Administrator Profile */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                  <UserCheck className="h-4 w-4 text-[#174B87]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-900">Primary administrator</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InputField
                    label="Administrator name"
                    value={form.adminName}
                    onChange={(e) => updateField('adminName', e.target.value)}
                  />
                  <InputField
                    label="Administrator email"
                    type="email"
                    value={form.adminEmail}
                    onChange={(e) => updateField('adminEmail', e.target.value)}
                  />
                </div>
              </section>

              {/* Sticky-feeling action footer */}
              <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {isDirty ? (
                    <span className="font-medium text-[#B45309]">You have unsaved changes.</span>
                  ) : (
                    'All school settings are up to date.'
                  )}
                </p>
                <div className="flex items-center justify-end gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleReset}
                    disabled={!isDirty || saving}
                  >
                    Reset changes
                  </Button>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={saving || isSchoolSuspended || !supabaseConfigured}
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Saving...
                      </>
                    ) : (
                      'Save settings'
                    )}
                  </Button>
                </div>
              </div>
            </form>
          </div>

          {/* Live Receipt Header Preview */}
          <aside className="xl:col-span-4 space-y-4 sticky top-24">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-semibold text-slate-500">Live receipt preview</p>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {form.currency}
                </span>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                <div className="p-4 bg-slate-50/70 border-b border-slate-200">
                  <div className="flex items-start gap-3">
                    <SchoolCrest
                      logoUrl={settings.logoUrl}
                      schoolName={form.schoolName || 'School Name'}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#174B87] leading-tight truncate">
                        {form.schoolName || 'School Name'}
                      </p>
                      {form.schoolMotto && (
                        <p className="text-[11px] italic text-slate-500 mt-0.5 line-clamp-1">
                          {form.schoolMotto}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                        {form.schoolAddress || 'School address'}
                      </p>
                      {previewPhones && (
                        <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1 break-all">
                          <Phone className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>{previewPhones}</span>
                        </p>
                      )}
                      {form.schoolEmail && (
                        <p className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1 break-all">
                          <Mail className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>{form.schoolEmail}</span>
                        </p>
                      )}
                      {form.schoolWebsite && (
                        <p className="text-[10px] text-[#174B87] mt-0.5 flex items-center gap-1 break-all">
                          <Globe className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>{form.schoolWebsite}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-slate-900 truncate">
                    {form.receiptTitle || 'School Fee Payment Receipt'}
                  </p>
                  <span className="text-[11px] font-mono font-bold text-[#174B87] tabular-nums shrink-0">
                    {formatCurrency(65000, form.currency)}
                  </span>
                </div>

                <div className="px-4 py-2.5 flex justify-between text-[10px] font-mono tabular-nums text-slate-600 border-b border-slate-100">
                  <span>{(form.receiptPrefix || 'ACH-RCP').toUpperCase()}-000126</span>
                  <span>{(form.studentIdPrefix || 'ACH-2026').toUpperCase()}-0016</span>
                </div>

                <div className="p-4 bg-slate-50/40">
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {form.receiptFooterNote || 'Thank you for your payment.'}
                  </p>
                  <div className="mt-4 pt-2 border-t border-slate-200 flex items-end justify-between gap-2">
                    <span className="text-[10px] text-slate-400">
                      {form.contactPersonName ? `Attn: ${form.contactPersonName}` : form.institutionType}
                    </span>
                    <div className="text-right">
                      <div className="w-24 border-b border-slate-300 h-3 ml-auto" aria-hidden="true" />
                      <p className="text-[10px] font-medium text-slate-600 mt-1">
                        {form.receiptSignatory || 'Authorised Bursar / Admin'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
