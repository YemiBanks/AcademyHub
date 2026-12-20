import React, { useMemo, useState } from 'react';
import {
  Ban,
  Building2,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { Button, ConfirmDialog, EmptyState, PageIntro } from '../components/ui';
import { useApp } from '../context/AppContext';
import { PlatformSchoolSummary, SchoolStatus } from '../types';
import { formatCurrency, formatDate } from '../utils/format';

export function PlatformAdminPage() {
  const { platformOverview, platformLoading, refreshPlatform, setSchoolStatus } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | SchoolStatus>('All');
  const [pendingToggle, setPendingToggle] = useState<PlatformSchoolSummary | null>(null);

  const stats = platformOverview?.stats;
  const schools = platformOverview?.schools || [];

  const filteredSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schools.filter((school) => {
      if (statusFilter !== 'All' && school.status !== statusFilter) return false;
      if (!q) return true;
      return (
        school.schoolName.toLowerCase().includes(q) ||
        school.schoolEmail.toLowerCase().includes(q) ||
        school.institutionType.toLowerCase().includes(q)
      );
    });
  }, [schools, search, statusFilter]);

  const kpis = [
    {
      label: 'Registered schools',
      value: String(stats?.totalSchools ?? 0),
      sub: `${stats?.activeSchools ?? 0} active · ${stats?.suspendedSchools ?? 0} suspended`,
      icon: Building2,
      color: 'text-[#174B87]',
      bg: 'bg-blue-50',
    },
    {
      label: 'Active students',
      value: (stats?.totalStudents ?? 0).toLocaleString(),
      sub: 'Across all schools',
      icon: Users,
      color: 'text-[#2563EB]',
      bg: 'bg-blue-50',
    },
    {
      label: 'School accounts',
      value: (stats?.totalUsers ?? 0).toLocaleString(),
      sub: 'Admins, bursars & staff',
      icon: ShieldCheck,
      color: 'text-[#16A34A]',
      bg: 'bg-green-50',
    },
    {
      label: 'Recorded payments',
      value: (stats?.totalPayments ?? 0).toLocaleString(),
      sub: formatCurrency(stats?.totalRevenue ?? 0, 'NGN') + ' total volume',
      icon: CreditCard,
      color: 'text-[#174B87]',
      bg: 'bg-slate-100',
    },
  ];

  const handleConfirmToggle = async () => {
    if (!pendingToggle) return;
    const nextStatus: SchoolStatus = pendingToggle.status === 'Active' ? 'Suspended' : 'Active';
    await setSchoolStatus(pendingToggle.id, nextStatus);
    setPendingToggle(null);
  };

  return (
    <div className="space-y-6">
      <PageIntro
        title="Platform Console"
        description="Monitor registered institutions, platform-wide activity, and school account access."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refreshPlatform()}
            disabled={platformLoading}
          >
            <RefreshCw className={`h-4 w-4 ${platformLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {platformLoading ? 'Refreshing...' : 'Refresh metrics'}
          </Button>
        }
      />

      {/* Platform KPI grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    {item.label}
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
                    {item.value}
                  </p>
                </div>
                <div className={`h-10 w-10 rounded-lg ${item.bg} ${item.color} flex items-center justify-center shrink-0`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-3 truncate">{item.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Note about multi-currency volume */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
        <Wallet className="h-4.5 w-4.5 text-[#174B87] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs text-slate-700 leading-relaxed">
          Individual school totals below are formatted in each institution&apos;s configured currency.
          Platform-wide revenue sums raw payment amounts across registered institutions.
        </p>
      </div>

      {/* Registered schools directory */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Registered schools</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {filteredSchools.length} of {schools.length} institutions shown
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search school or email..."
                className="w-full sm:w-64 min-h-[38px] pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter schools by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | SchoolStatus)}
              className="min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            >
              <option value="All">All statuses</option>
              <option value="Active">Active</option>
              <option value="Suspended">Suspended</option>
            </select>
          </div>
        </div>

        {platformLoading && schools.length === 0 ? (
          <div className="py-12 text-center">
            <div className="h-7 w-7 border-2 border-[#174B87] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-slate-600 mt-3">Loading registered schools...</p>
          </div>
        ) : filteredSchools.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No schools found"
            description={
              schools.length === 0
                ? 'No institutions have completed registration yet.'
                : 'Adjust your search query or status filter to view more schools.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">School</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Students</th>
                  <th className="py-3 px-4 text-right">Staff</th>
                  <th className="py-3 px-4 text-right">Payments</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                  <th className="py-3 px-4">Registered</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredSchools.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{s.schoolName}</p>
                      <p className="text-xs text-slate-500">{s.schoolEmail || 'No email provided'}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                      {s.institutionType}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {s.status === 'Active' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]">
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Suspended
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                      {s.studentCount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                      {s.staffCount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                      {s.paymentCount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(s.totalCollected, s.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {s.createdAt ? formatDate(s.createdAt.slice(0, 10)) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <Button
                        variant={s.status === 'Active' ? 'secondary' : 'success'}
                        size="sm"
                        onClick={() => setPendingToggle(s)}
                      >
                        {s.status === 'Active' ? 'Suspend' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingToggle)}
        onClose={() => setPendingToggle(null)}
        onConfirm={() => void handleConfirmToggle()}
        danger={pendingToggle?.status === 'Active'}
        title={
          pendingToggle?.status === 'Active'
            ? `Suspend ${pendingToggle?.schoolName}?`
            : `Activate ${pendingToggle?.schoolName}?`
        }
        message={
          pendingToggle?.status === 'Active'
            ? 'Suspended schools remain stored safely, but recording new payments is blocked until the school is reactivated.'
            : 'Reactivating this school restores full payment recording and normal access immediately.'
        }
        confirmLabel={pendingToggle?.status === 'Active' ? 'Suspend school' : 'Activate school'}
      />
    </div>
  );
}
