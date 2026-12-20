import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Menu,
  Printer,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button, PaymentStatusText } from '../components/ui';
import { useApp } from '../context/AppContext';
import { PaymentStatus } from '../types';
import { formatCurrency } from '../utils/format';

export function LandingPage() {
  const { navigate } = useApp();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Interactive balance calculator from PRD
  const [totalFee, setTotalFee] = useState(65000);
  const [previousPaid, setPreviousPaid] = useState(20000);
  const [newPayment, setNewPayment] = useState(15000);

  const clampedPaid = Math.max(0, Math.min(totalFee, previousPaid + newPayment));
  const balance = Math.max(0, totalFee - clampedPaid);
  const status: PaymentStatus =
    totalFee > 0 && balance === 0 ? 'Paid' : clampedPaid > 0 ? 'Partial' : 'Unpaid';
  const collectionPct = totalFee > 0 ? Math.round((clampedPaid / totalFee) * 100) : 0;

  const scrollToSection = (id: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="whitespace-nowrap shrink-0 focus-visible:outline-2 rounded-md"
          >
            <BrandMark />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Primary">
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-[#174B87] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('workflow')}
              className="hover:text-[#174B87] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('receipts')}
              className="hover:text-[#174B87] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Receipts
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('schools')}
              className="hover:text-[#174B87] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Who it serves
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={() => navigate('/login')}
              className="hidden sm:inline-flex"
            >
              Sign in
            </Button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle menu"
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 flex flex-col gap-2">
            {[
              { label: 'Features', id: 'features' },
              { label: 'How it works', id: 'workflow' },
              { label: 'Receipts', id: 'receipts' },
              { label: 'Who it serves', id: 'schools' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-slate-100 mt-1">
              <Button className="w-full" onClick={() => navigate('/login')}>
                Sign in
              </Button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-semibold text-[#174B87] mb-3">
                Private schools · Tutorial centres · Training institutes
              </p>
              <h1
                className="font-bold tracking-tight text-slate-900 leading-[1.12] max-w-2xl"
                style={{ fontSize: 'clamp(2.2rem, 4vw, 3.4rem)' }}
              >
                School fee records and printable receipts without the paper ledger.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 mt-5 max-w-xl leading-relaxed">
                AcademyHub helps bursars and school administrators register students, configure
                class fees, record full or instalment payments, track outstanding balances, and
                issue unique receipts in seconds.
              </p>

              <div className="flex flex-wrap items-center gap-4 mt-8">
                <Button size="lg" onClick={() => navigate('/dashboard')}>
                  Open dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="text-sm font-semibold text-slate-700 hover:text-[#174B87] underline underline-offset-4 cursor-pointer min-h-[44px] px-2"
                >
                  Register your institution
                </button>
              </div>

              <div className="grid grid-cols-3 gap-6 max-w-lg mt-10 pt-8 border-t border-slate-200">
                <div>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                    ₦0
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">Manual arithmetic</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                    &lt;1 min
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">To record a payment</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                    A4
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">Print-ready receipts</p>
                </div>
              </div>
            </div>

            {/* Interactive Balance Calculator */}
            <div className="lg:col-span-5 flex flex-col justify-center">
              <div className="bg-[#F5F7FB] border border-slate-200 rounded-xl p-6">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Try the balance calculator
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      See how AcademyHub updates balances per instalment.
                    </p>
                  </div>
                  <PaymentStatusText status={status} />
                </div>

                <div className="space-y-4 mt-5">
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <label htmlFor="calc-fee" className="font-medium text-slate-700">
                        Total school fee
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(totalFee)}
                      </span>
                    </div>
                    <input
                      id="calc-fee"
                      type="range"
                      min={20000}
                      max={150000}
                      step={5000}
                      value={totalFee}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTotalFee(val);
                        if (previousPaid > val) setPreviousPaid(val);
                        if (previousPaid + newPayment > val) {
                          setNewPayment(Math.max(0, val - Math.min(previousPaid, val)));
                        }
                      }}
                      className="w-full accent-[#174B87] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <label htmlFor="calc-prev" className="font-medium text-slate-700">
                        Previous payments
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(previousPaid)}
                      </span>
                    </div>
                    <input
                      id="calc-prev"
                      type="range"
                      min={0}
                      max={totalFee}
                      step={5000}
                      value={previousPaid}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPreviousPaid(val);
                        if (val + newPayment > totalFee) {
                          setNewPayment(Math.max(0, totalFee - val));
                        }
                      }}
                      className="w-full accent-[#174B87] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <label htmlFor="calc-new" className="font-medium text-slate-700">
                        New payment
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-[#174B87]">
                        {formatCurrency(newPayment)}
                      </span>
                    </div>
                    <input
                      id="calc-new"
                      type="range"
                      min={0}
                      max={Math.max(0, totalFee - previousPaid)}
                      step={5000}
                      value={newPayment}
                      onChange={(e) => setNewPayment(Number(e.target.value))}
                      className="w-full accent-[#2563EB] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="mt-6 pt-5 border-t border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">Total paid</span>
                    <span className="font-mono tabular-nums font-semibold text-[#15803D]">
                      {formatCurrency(clampedPaid)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">Outstanding balance</span>
                    <span className="font-mono tabular-nums text-lg font-bold text-slate-900">
                      {formatCurrency(balance)}
                    </span>
                  </div>

                  <div className="pt-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                      <span>Term fee settled</span>
                      <span className="font-mono tabular-nums font-medium">{collectionPct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-[#174B87] transition-all duration-200"
                        style={{ width: `${collectionPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-sm font-semibold text-[#174B87]">Core capabilities</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-2">
            Built to replace handwritten receipt booklets and fragile spreadsheets.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
            <Users className="h-5 w-5 text-[#174B87] mb-4" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-slate-900">
              01. Centralised student & class records
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed max-w-xl">
              Assign every student a unique ID automatically (such as ACH-2026-0001), organise them
              into custom primary, secondary, or training cohorts, and archive departing students
              without losing payment history.
            </p>
          </div>

          <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
            <FileSpreadsheet className="h-5 w-5 text-[#174B87] mb-4" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-slate-900">
              02. Session & term fee structures
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Define one expected fee per class, academic session, and term. Updating next term’s
              fees never alters past receipts.
            </p>
          </div>

          <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
            <CreditCard className="h-5 w-5 text-[#174B87] mb-4" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-slate-900">
              03. Full and instalment tracking
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Record cash, bank transfer, POS, or cheque payments with built-in checks that prevent
              overpayments and duplicate entries.
            </p>
          </div>

          <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
            <Printer className="h-5 w-5 text-[#174B87] mb-4" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-slate-900">
              04. Unique printable payment receipts
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed max-w-xl">
              Every payment generates a sequential receipt number (ACH-RCP-000125) displaying your
              school’s logo, contact details, prior payments, amount paid, remaining balance, and
              authorising bursar signature block.
            </p>
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section id="workflow" className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-sm font-semibold text-[#174B87]">How it works</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-2">
              A straightforward daily workflow any administrator can use.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              {
                step: '01',
                title: 'Configure classes & fees',
                body: 'Add your classes, set the active session and term, and enter expected school fees.',
              },
              {
                step: '02',
                title: 'Register students',
                body: 'Save student and guardian details. Unique student IDs are generated automatically.',
              },
              {
                step: '03',
                title: 'Record payments',
                body: 'Select a student, review their balance, enter the amount received, and pick the method.',
              },
              {
                step: '04',
                title: 'Print or reprint receipts',
                body: 'Preview the clean A4 receipt immediately and print or save as PDF from the browser.',
              },
            ].map((item) => (
              <div key={item.step} className="pt-4 border-t border-slate-200">
                <p className="text-xs font-mono font-semibold text-[#2563EB] tabular-nums">
                  {item.step}
                </p>
                <h3 className="text-base font-semibold text-slate-900 mt-2">{item.title}</h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Receipt Preview & Audiences */}
      <section id="receipts" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-[#174B87]">Standardised receipts</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-2">
              Professional documentation for every parent and trainee.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-4 leading-relaxed">
              Reprint past receipts anytime by searching a student name or receipt number. When you
              hit Print, navigation menus and dashboard controls stay hidden so the page prints
              cleanly.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
              {[
                'Custom school name, crest, address, and contact details',
                'Unique sequential receipt number on every payment',
                'Snapshot of previous payments and balance after payment',
                'Works with standard A4 printers and Save as PDF',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4.5 w-4.5 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="mt-7">
              <Button variant="secondary" onClick={() => navigate('/receipts')}>
                Preview live receipt
              </Button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-base font-bold text-[#174B87]">Bright Future Academy</p>
                  <p className="text-xs text-slate-500">Ibadan, Oyo State, Nigeria</p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-slate-500">Receipt No.</p>
                  <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                    ACH-RCP-000125
                  </p>
                </div>
              </div>
              <div className="px-6 py-5 grid grid-cols-2 gap-4 text-sm border-b border-slate-100">
                <div>
                  <p className="text-xs text-slate-500">Student</p>
                  <p className="font-semibold text-slate-900 mt-0.5">Daniel Adeyemi</p>
                  <p className="text-xs font-mono text-slate-500 tabular-nums">ACH-2026-0001</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Class · Session</p>
                  <p className="font-semibold text-slate-900 mt-0.5">JSS 1</p>
                  <p className="text-xs text-slate-500">2026/2027 · First Term</p>
                </div>
              </div>
              <div className="px-6 py-4 divide-y divide-slate-100 text-sm">
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Total school fee</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">₦65,000</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Previous payments</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">₦20,000</span>
                </div>
                <div className="flex justify-between py-2.5 bg-blue-50/60 -mx-3 px-3 rounded-lg">
                  <span className="font-semibold text-slate-900">Amount paid</span>
                  <span className="font-mono tabular-nums font-bold text-[#174B87]">₦15,000</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Outstanding balance</span>
                  <span className="font-mono tabular-nums font-bold text-[#B45309]">₦30,000</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Who it serves */}
      <section id="schools" className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-sm font-semibold text-[#174B87]">Who it serves</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-2">
              Designed for administrators who want clarity on every Naira collected.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                title: 'Private Schools',
                body: 'Manage Primary, JSS, and SSS classes across First, Second, and Third Term with complete guardian and payment records.',
              },
              {
                title: 'Tutorial Centres',
                body: 'Track exam coaching cohorts, quick walk-in cash and transfer payments, and instantly identify pending student balances.',
              },
              {
                title: 'Training Institutes',
                body: 'Create custom course tracks like Web Development or Data Analysis and manage instalment plans from deposit to completion.',
              },
            ].map((card) => (
              <div key={card.title} className="p-6 rounded-xl border border-slate-200 bg-[#F5F7FB]">
                <ShieldCheck className="h-5 w-5 text-[#174B87] mb-3" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-900">{card.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="bg-[#174B87] rounded-2xl px-6 sm:px-12 py-12 text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Explore the AcademyHub workspace now.
            </h2>
            <p className="text-sm sm:text-base text-blue-100 mt-2 leading-relaxed">
              Test student registration, fee structures, instalment payments, and receipt printing
              backed by your isolated Supabase PostgreSQL workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-lg bg-white text-[#174B87] text-sm font-semibold hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              Open dashboard
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandMark size="sm" />
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-500">
            <button type="button" onClick={() => navigate('/login')} className="hover:text-slate-900 cursor-pointer">
              Sign in
            </button>
            <button type="button" onClick={() => navigate('/register')} className="hover:text-slate-900 cursor-pointer">
              Register
            </button>
            <button type="button" onClick={() => navigate('/dashboard')} className="hover:text-slate-900 cursor-pointer">
              Dashboard
            </button>
            <span>© 2026 AcademyHub</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
