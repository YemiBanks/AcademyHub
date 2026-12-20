import React, { useMemo, useState } from 'react';
import {
  Eye,
  History,
  Layers,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AssignFeeToStudentsModal,
  FeeStructureBuilderModal,
  FeeStructureDetailsModal,
  RecordFeeAdjustmentModal,
} from '../components/FeeManagementModals';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  PageIntro,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { FeeAdjustmentType, FeeStructure, StudentFeeAssignment } from '../types';
import {
  formatCurrency,
  formatDate,
  fromMinorUnits,
  subtractMoney,
  sumMoney,
  toMinorUnits,
} from '../utils/format';

type FeeTab = 'structures' | 'assignments' | 'adjustments' | 'matrix';

export function FeeStructuresPage() {
  const {
    classes,
    sessions,
    terms,
    students,
    activeSessionId,
    activeTermId,
    feeStructures,
    studentFeeAssignments,
    feeAdjustments,
    payments,
    settings,
    deleteFeeStructure,
    getClassById,
    getSessionById,
    getTermById,
    getStudentById,
    canManageSchool,
    isSchoolSuspended,
  } = useApp();

  const [tab, setTab] = useState<FeeTab>('structures');
  const [sessionFilter, setSessionFilter] = useState(activeSessionId);
  const [termFilter, setTermFilter] = useState(activeTermId);
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [adjTypeFilter, setAdjTypeFilter] = useState<'all' | FeeAdjustmentType>('all');

  // Modal states
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<FeeStructure | null>(null);
  const [viewingFee, setViewingFee] = useState<FeeStructure | null>(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignFeeId, setAssignFeeId] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<StudentFeeAssignment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeeStructure | null>(null);

  const canWrite = canManageSchool && !isSchoolSuspended;

  const filterTerms = useMemo(
    () => terms.filter((t) => t.sessionId === sessionFilter),
    [sessionFilter, terms]
  );

  const filteredFees = useMemo(
    () =>
      feeStructures.filter(
        (f) =>
          f.sessionId === sessionFilter &&
          (termFilter === 'all' || f.termId === termFilter) &&
          (classFilter === 'all' || f.classId === classFilter)
      ),
    [classFilter, feeStructures, sessionFilter, termFilter]
  );

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return studentFeeAssignments
      .filter(
        (a) =>
          a.sessionId === sessionFilter &&
          (termFilter === 'all' || a.termId === termFilter) &&
          (classFilter === 'all' || a.classId === classFilter)
      )
      .filter((a) => {
        if (!q) return true;
        const st = getStudentById(a.studentId);
        if (!st) return false;
        const text = `${st.firstName} ${st.middleName} ${st.lastName} ${st.studentCode}`.toLowerCase();
        return text.includes(q);
      });
  }, [classFilter, getStudentById, search, sessionFilter, studentFeeAssignments, termFilter]);

  const assignmentMetrics = useMemo(() => {
    const totalBase = sumMoney(filteredAssignments.map((a) => a.baseFeeAmount));
    const totalDiscounts = sumMoney(
      filteredAssignments.flatMap((a) => [a.discountAmount, a.scholarshipAmount])
    );
    const totalCharges = sumMoney(filteredAssignments.map((a) => a.additionalCharges));
    const totalPayable = sumMoney(filteredAssignments.map((a) => a.amountDue));
    return { totalBase, totalDiscounts, totalCharges, totalPayable };
  }, [filteredAssignments]);

  const paidByAssignment = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach((p) => {
      if (p.status === 'Reversed') return;
      const current = map.get(p.studentFeeAssignmentId) ?? 0;
      map.set(p.studentFeeAssignmentId, sumMoney([current, p.amountPaid]));
    });
    return map;
  }, [payments]);

  const filteredAdjustments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feeAdjustments.filter((adj) => {
      if (adjTypeFilter !== 'all' && adj.adjustmentType !== adjTypeFilter) return false;
      const assignment = studentFeeAssignments.find((a) => a.id === adj.studentFeeAssignmentId);
      if (assignment && sessionFilter && assignment.sessionId !== sessionFilter) return false;
      if (assignment && termFilter !== 'all' && assignment.termId !== termFilter) return false;
      if (!q) return true;
      const st = getStudentById(adj.studentId);
      const hay = `${st?.firstName || ''} ${st?.lastName || ''} ${st?.studentCode || ''} ${adj.reason} ${adj.adjustedByName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [adjTypeFilter, feeAdjustments, getStudentById, search, sessionFilter, studentFeeAssignments, termFilter]);

  const openAdd = () => {
    setEditing(null);
    setBuilderOpen(true);
  };

  const openEdit = (fee: FeeStructure) => {
    setEditing(fee);
    setBuilderOpen(true);
  };

  const openAssign = (feeId?: string) => {
    setAssignFeeId(feeId || filteredFees[0]?.id || feeStructures[0]?.id || null);
    setAssignModalOpen(true);
  };

  const tabs: Array<{ id: FeeTab; label: string; count?: number }> = [
    { id: 'structures', label: 'Fee structures', count: filteredFees.length },
    { id: 'assignments', label: 'Student assignments', count: filteredAssignments.length },
    { id: 'adjustments', label: 'Adjustment history', count: filteredAdjustments.length },
    { id: 'matrix', label: 'Schedule matrix' },
  ];

  return (
    <div>
      <PageIntro
        title="Fee Management"
        description={
          canWrite
            ? 'Build itemized class fee structures, assign fees to students, and manage audited discounts, scholarships, and adjustments.'
            : 'Review itemized school fee schedules, student obligations, and adjustment history. (Read-only view)'
        }
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                disabled={feeStructures.length === 0}
                onClick={() => openAssign()}
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Assign fees
              </Button>
              <Button onClick={openAdd}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create fee structure
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total assigned fees</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatCurrency(assignmentMetrics.totalBase, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {filteredAssignments.length} student assignment{filteredAssignments.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Discounts &amp; scholarships</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
            -{formatCurrency(assignmentMetrics.totalDiscounts, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Applied reductions</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Additional charges</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#B45309] mt-1">
            +{formatCurrency(assignmentMetrics.totalCharges, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Extra levies &amp; fees</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Final amount payable</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#174B87] mt-1">
            {formatCurrency(assignmentMetrics.totalPayable, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Net expected collection</p>
        </div>
      </section>

      {/* Tabs */}
      <div className="border-b border-slate-200 mb-5 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[#174B87] text-[#174B87]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
                {item.count !== undefined && (
                  <span className={`ml-2 text-xs font-mono tabular-nums ${active ? 'text-[#174B87]' : 'text-slate-400'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select academic session"
            value={sessionFilter}
            onChange={(e) => {
              const next = e.target.value;
              setSessionFilter(next);
              const firstTerm = terms.find((t) => t.sessionId === next);
              setTermFilter(firstTerm?.id || 'all');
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
            aria-label="Select term"
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All terms in session</option>
            {filterTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          {tab !== 'adjustments' && tab !== 'matrix' && (
            <select
              aria-label="Filter by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {tab === 'adjustments' && (
            <select
              aria-label="Filter by adjustment type"
              value={adjTypeFilter}
              onChange={(e) => setAdjTypeFilter(e.target.value as 'all' | FeeAdjustmentType)}
              className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All adjustment types</option>
              <option value="Discount">Discounts</option>
              <option value="Scholarship">Scholarships</option>
              <option value="Additional Charge">Additional charges</option>
              <option value="Waiver">Waivers</option>
              <option value="Manual Adjustment">Manual adjustments</option>
            </select>
          )}
        </div>

        {(tab === 'assignments' || tab === 'adjustments') && (
          <div className="relative w-full lg:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'assignments' ? 'Search student or admission no...' : 'Search student, reason, admin...'}
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* TAB 1: Fee Structures */}
      {tab === 'structures' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredFees.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-6 w-6" />}
              title="No fee structures for this period"
              description="Create an itemized fee schedule for each class so student obligations, discounts, and payments stay accurate."
              action={canWrite ? <Button onClick={openAdd}>Create first fee structure</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Class</th>
                    <th className="px-4 py-3">Term</th>
                    <th className="px-4 py-3">Fee items</th>
                    <th className="px-4 py-3 text-right">Assigned</th>
                    <th className="px-4 py-3 text-right">Total fee</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredFees.map((fee) => {
                    const cls = getClassById(fee.classId);
                    const term = getTermById(fee.termId);
                    const itemCount = fee.items.length || 1;
                    const assignedCount = studentFeeAssignments.filter(
                      (a) => a.sessionId === fee.sessionId && a.termId === fee.termId && a.classId === fee.classId
                    ).length;
                    const classStudentCount = students.filter(
                      (s) => s.status === 'Active' && s.classId === fee.classId
                    ).length;

                    return (
                      <tr key={fee.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="font-semibold text-slate-900">{cls?.name || 'Class'}</p>
                          <p className="text-xs text-slate-500">{cls?.category}</p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                          {term?.name || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 max-w-xs">
                          <p className="font-medium text-slate-800">
                            {itemCount} item{itemCount === 1 ? '' : 's'}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {fee.items.length > 0
                              ? fee.items.map((it) => it.feeName).join(', ')
                              : fee.description || 'Standard School Fee'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {assignedCount} / {classStudentCount}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums font-bold text-[#174B87] whitespace-nowrap">
                          {formatCurrency(fee.amount, settings.currency)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingFee(fee)}
                              aria-label={`View breakdown for ${cls?.name}`}
                              title="View breakdown"
                              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#174B87] cursor-pointer"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openAssign(fee.id)}
                                  aria-label={`Assign ${cls?.name} fee to students`}
                                  title="Assign to students"
                                  className="p-2 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#174B87] cursor-pointer"
                                >
                                  <Users className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEdit(fee)}
                                  aria-label={`Edit fee for ${cls?.name}`}
                                  title="Edit structure"
                                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(fee)}
                                  aria-label={`Remove fee for ${cls?.name}`}
                                  title="Remove structure"
                                  className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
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
      )}

      {/* TAB 2: Student Fee Assignments */}
      {tab === 'assignments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredAssignments.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No student fee assignments found"
              description="Assign a configured fee structure to students to track individual discounts, scholarships, extra charges, and balances."
              action={
                canWrite && feeStructures.length > 0 ? (
                  <Button onClick={() => openAssign()}>Assign fee structure</Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Class / Term</th>
                    <th className="px-4 py-3 text-right">Total fees</th>
                    <th className="px-4 py-3 text-right">Discounts</th>
                    <th className="px-4 py-3 text-right">Charges</th>
                    <th className="px-4 py-3 text-right">Final payable</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    {canWrite && <th className="px-5 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssignments.map((assignment) => {
                    const student = getStudentById(assignment.studentId);
                    const cls = getClassById(assignment.classId);
                    const term = getTermById(assignment.termId);
                    const discountsTotal = sumMoney([
                      assignment.discountAmount,
                      assignment.scholarshipAmount,
                    ]);
                    const paid = paidByAssignment.get(assignment.id) ?? 0;
                    const balance = fromMinorUnits(
                      Math.max(0, toMinorUnits(subtractMoney(assignment.amountDue, paid)))
                    );

                    return (
                      <tr key={assignment.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="font-semibold text-slate-900">
                            {student
                              ? [student.firstName, student.middleName, student.lastName]
                                  .filter(Boolean)
                                  .join(' ')
                              : 'Student'}
                          </p>
                          <p className="text-xs font-mono tabular-nums text-slate-500">
                            {student?.studentCode || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="text-slate-800 font-medium">{cls?.name || 'Class'}</p>
                          <p className="text-xs text-slate-500">{term?.name || 'Term'}</p>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCurrency(assignment.baseFeeAmount, settings.currency)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                          {discountsTotal > 0
                            ? `-${formatCurrency(discountsTotal, settings.currency)}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#B45309] whitespace-nowrap">
                          {assignment.additionalCharges > 0
                            ? `+${formatCurrency(assignment.additionalCharges, settings.currency)}`
                            : '—'}
                          {toMinorUnits(assignment.adjustmentDelta) !== 0 && (
                            <span className="block text-[11px] text-slate-500">
                              adj {assignment.adjustmentDelta > 0 ? '+' : ''}
                              {formatCurrency(assignment.adjustmentDelta, settings.currency)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums font-bold text-[#174B87] whitespace-nowrap">
                          {formatCurrency(assignment.amountDue, settings.currency)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          <span className={balance > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                            {formatCurrency(balance, settings.currency)}
                          </span>
                        </td>
                        {canWrite && (
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setAdjustTarget(assignment)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#174B87] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                              Adjust fee
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Immutable Adjustment History */}
      {tab === 'adjustments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredAdjustments.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="No fee adjustments recorded"
              description="Every discount, scholarship, waiver, additional charge, or manual adjustment is logged here permanently with reason and timestamp."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Date &amp; time</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Change</th>
                    <th className="px-4 py-3 text-right">Payable update</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-5 py-3">Authorised by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAdjustments.map((adj) => {
                    const st = getStudentById(adj.studentId);
                    const isIncrease = adj.deltaAmount > 0;
                    const createdDate = adj.createdAt ? adj.createdAt.slice(0, 10) : '';
                    const createdTime = adj.createdAt
                      ? new Date(adj.createdAt).toLocaleTimeString('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    return (
                      <tr key={adj.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="font-mono text-xs text-slate-800 tabular-nums">
                            {formatDate(createdDate)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                            {createdTime}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="font-medium text-slate-900">
                            {st ? `${st.firstName} ${st.lastName}` : 'Student'}
                          </p>
                          <p className="text-xs font-mono text-slate-500">
                            {st?.studentCode || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="text-xs font-semibold text-slate-700">
                            {adj.adjustmentType}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          <span className={isIncrease ? 'text-[#B45309]' : 'text-[#15803D]'}>
                            {isIncrease ? '+' : '-'}
                            {formatCurrency(Math.abs(adj.amount), settings.currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {formatCurrency(adj.previousAmountDue, settings.currency)} →{' '}
                          <span className="font-semibold text-slate-900">
                            {formatCurrency(adj.newAmountDue, settings.currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 max-w-xs">
                          {adj.reason}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600 text-xs whitespace-nowrap">
                          {adj.adjustedByName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Session Comparison Matrix */}
      {tab === 'matrix' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Fee schedule overview ({getSessionById(sessionFilter)?.name})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Quick comparison of total expected class fees across terms in the selected session
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Class</th>
                  {filterTerms.map((term) => (
                    <th key={term.id} className="px-4 py-3 text-right whitespace-nowrap">
                      {term.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classes
                  .filter((c) => c.status === 'Active')
                  .map((cls) => (
                    <tr key={cls.id}>
                      <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {cls.name}
                      </td>
                      {filterTerms.map((term) => {
                        const match = feeStructures.find(
                          (f) =>
                            f.classId === cls.id &&
                            f.sessionId === sessionFilter &&
                            f.termId === term.id
                        );
                        return (
                          <td
                            key={term.id}
                            className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap"
                          >
                            {match ? (
                              <button
                                type="button"
                                onClick={() => setViewingFee(match)}
                                className="text-slate-900 font-medium hover:text-[#174B87] hover:underline cursor-pointer"
                              >
                                {formatCurrency(match.amount, settings.currency)}
                              </button>
                            ) : (
                              <span className="text-slate-400 text-xs font-sans">Not set</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modals */}
      <FeeStructureBuilderModal
        open={builderOpen}
        editing={editing}
        defaultClassId={classFilter !== 'all' ? classFilter : classes.find((c) => c.status === 'Active')?.id || ''}
        defaultSessionId={sessionFilter}
        defaultTermId={termFilter === 'all' ? filterTerms[0]?.id || '' : termFilter}
        onClose={() => setBuilderOpen(false)}
      />

      <FeeStructureDetailsModal
        fee={viewingFee}
        onClose={() => setViewingFee(null)}
        onEdit={(fee) => openEdit(fee)}
        onAssign={(fee) => openAssign(fee.id)}
      />

      <AssignFeeToStudentsModal
        open={assignModalOpen}
        initialFeeStructureId={assignFeeId}
        onClose={() => setAssignModalOpen(false)}
      />

      <RecordFeeAdjustmentModal
        assignment={adjustTarget}
        onClose={() => setAdjustTarget(null)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Remove fee structure?"
        message="Existing student fee assignments and historical payment receipts will remain completely intact."
        confirmLabel="Remove"
        onConfirm={() => {
          if (deleteTarget) void deleteFeeStructure(deleteTarget.id);
        }}
      />
    </div>
  );
}
