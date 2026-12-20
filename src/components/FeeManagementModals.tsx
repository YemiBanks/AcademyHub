import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Info,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  FeeAdjustmentDirection,
  FeeAdjustmentType,
  FeeStructure,
  StudentFeeAssignment,
} from '../types';
import {
  formatCurrency,
  fromMinorUnits,
  getCurrencySymbol,
  parseMoneyInput,
  sumMoney,
  toMinorUnits,
} from '../utils/format';
import { Button, InputField, Modal, SelectField } from './ui';

const FEE_ITEM_PRESETS = [
  'Tuition fee',
  'Examination fee',
  'Library fee',
  'ICT fee',
  'Sports fee',
  'Development levy',
  'Other fee',
];

interface DraftFeeItem {
  key: string;
  feeName: string;
  amount: string;
  description: string;
}

function makeDraftItem(feeName = '', amount = '', description = ''): DraftFeeItem {
  return {
    key: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    feeName,
    amount,
    description,
  };
}

// =============================================================================
// 1. Multi-Item Fee Structure Builder Modal
// =============================================================================
interface FeeStructureBuilderModalProps {
  open: boolean;
  editing: FeeStructure | null;
  defaultClassId: string;
  defaultSessionId: string;
  defaultTermId: string;
  onClose: () => void;
}

export function FeeStructureBuilderModal({
  open,
  editing,
  defaultClassId,
  defaultSessionId,
  defaultTermId,
  onClose,
}: FeeStructureBuilderModalProps) {
  const {
    classes,
    sessions,
    terms,
    settings,
    feeStructures,
    saveFeeStructureWithItems,
  } = useApp();

  const [classId, setClassId] = useState(defaultClassId);
  const [sessionId, setSessionId] = useState(defaultSessionId);
  const [termId, setTermId] = useState(defaultTermId);
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<DraftFeeItem[]>([makeDraftItem('Tuition fee')]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setClassId(editing.classId);
      setSessionId(editing.sessionId);
      setTermId(editing.termId);
      setDescription(editing.description);
      if (editing.items.length > 0) {
        setItems(
          editing.items.map((it) =>
            makeDraftItem(it.feeName, String(it.amount), it.description || '')
          )
        );
      } else {
        setItems([
          makeDraftItem('Standard School Fee', String(editing.amount), editing.description || ''),
        ]);
      }
    } else {
      setClassId(defaultClassId || classes.find((c) => c.status === 'Active')?.id || classes[0]?.id || '');
      const initialSession = defaultSessionId || sessions[0]?.id || '';
      setSessionId(initialSession);
      const validTerms = terms.filter((t) => t.sessionId === initialSession);
      setTermId(
        validTerms.some((t) => t.id === defaultTermId)
          ? defaultTermId
          : validTerms[0]?.id || ''
      );
      setDescription('');
      setItems([makeDraftItem('Tuition fee')]);
    }
  }, [classes, defaultClassId, defaultSessionId, defaultTermId, editing, open, sessions, terms]);

  const modalTerms = useMemo(
    () => terms.filter((t) => t.sessionId === sessionId),
    [sessionId, terms]
  );

  const totalAmount = useMemo(() => {
    const validAmounts = items.map((it) => parseMoneyInput(it.amount) ?? 0);
    return sumMoney(validAmounts);
  }, [items]);

  const duplicateExists = useMemo(() => {
    if (editing) return false;
    return feeStructures.some(
      (f) => f.classId === classId && f.sessionId === sessionId && f.termId === termId
    );
  }, [classId, editing, feeStructures, sessionId, termId]);

  const addItemRow = (presetName = '') => {
    if (presetName) {
      const exists = items.some((it) => it.feeName.trim().toLowerCase() === presetName.toLowerCase());
      if (exists) {
        setError(`"${presetName}" is already in the list.`);
        return;
      }
      setError('');
    }
    setItems((prev) => [...prev, makeDraftItem(presetName)]);
  };

  const updateItem = (key: string, patch: Partial<Omit<DraftFeeItem, 'key'>>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const removeItem = (key: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!classId || !sessionId || !termId) {
      setError('Select a class, academic session, and term.');
      return;
    }
    if (duplicateExists) {
      setError('A fee structure already exists for this class, session, and term. Edit the existing schedule instead.');
      return;
    }

    const parsedItems: Array<{ feeName: string; amount: number; description: string }> = [];
    const seen = new Set<string>();

    for (const row of items) {
      const name = row.feeName.trim();
      if (!name) {
        setError('Every fee item must have a name.');
        return;
      }
      const norm = name.toLowerCase();
      if (seen.has(norm)) {
        setError(`Duplicate fee item "${name}". Each fee item must have a unique name.`);
        return;
      }
      seen.add(norm);

      const amountNum = parseMoneyInput(row.amount);
      if (amountNum === null || toMinorUnits(amountNum) <= 0) {
        setError(`Enter a valid amount greater than zero (up to 2 decimal places) for "${name}".`);
        return;
      }

      parsedItems.push({
        feeName: name,
        amount: amountNum,
        description: row.description.trim(),
      });
    }

    setSaving(true);
    try {
      const res = await saveFeeStructureWithItems({
        id: editing?.id || null,
        classId,
        sessionId,
        termId,
        description,
        items: parsedItems,
      });
      if (!res.ok) {
        setError(res.error || 'Could not save fee structure.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const currencySymbol = getCurrencySymbol(settings.currency);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit itemized fee structure' : 'Create fee structure'}
      description="Configure multiple fee items for a class, session, and term. Totals are calculated automatically with exact precision."
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {editing && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-[#174B87]">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Historical records are protected: updating this fee structure applies only to future student assignments and will not silently alter existing student balances or past receipts.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* School Period & Class */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SelectField
            label="Class"
            value={classId}
            disabled={!!editing}
            onChange={(e) => setClassId(e.target.value)}
            required
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.category})
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Academic session"
            value={sessionId}
            disabled={!!editing}
            onChange={(e) => {
              const next = e.target.value;
              setSessionId(next);
              setTermId(terms.find((t) => t.sessionId === next)?.id || '');
            }}
            required
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Term / Period"
            value={termId}
            disabled={!!editing}
            onChange={(e) => setTermId(e.target.value)}
            required
          >
            {modalTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </SelectField>
        </div>

        {duplicateExists && (
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-[#B45309]">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            A fee structure already exists for this class, session, and term.
          </div>
        )}

        {/* Fee Items Builder */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Fee items</h3>
              <p className="text-xs text-slate-500">Add every charge included in this term&apos;s bill.</p>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => addItemRow()}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add fee item
            </Button>
          </div>

          {/* Preset quick-add buttons */}
          <div className="flex flex-wrap gap-1.5">
            {FEE_ITEM_PRESETS.map((preset) => {
              const alreadyAdded = items.some(
                (it) => it.feeName.trim().toLowerCase() === preset.toLowerCase()
              );
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => addItemRow(preset)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                    alreadyAdded
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-[#2563EB] hover:text-[#174B87] cursor-pointer'
                  }`}
                >
                  + {preset}
                </button>
              );
            })}
          </div>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden bg-slate-50/40">
            {items.map((row, index) => (
              <div key={row.key} className="p-3 sm:p-3.5 bg-white grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Fee name {index === 0 && <span className="text-[#DC2626]">*</span>}
                  </label>
                  <input
                    type="text"
                    value={row.feeName}
                    onChange={(e) => updateItem(row.key, { feeName: e.target.value })}
                    placeholder="e.g. Tuition fee"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Amount ({currencySymbol})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={row.amount}
                    onChange={(e) => updateItem(row.key, { amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Description (optional)
                  </label>
                  <input
                    type="text"
                    value={row.description}
                    onChange={(e) => updateItem(row.key, { description: e.target.value })}
                    placeholder="Short note"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-1 flex md:justify-end md:pt-5">
                  <button
                    type="button"
                    disabled={items.length === 1}
                    onClick={() => removeItem(row.key)}
                    aria-label="Remove fee item"
                    className={`p-2 rounded-lg transition-colors ${
                      items.length === 1
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-500 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}

            {/* Auto-calculated Total Strip */}
            <div className="px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Calculated total ({items.length} item{items.length === 1 ? '' : 's'})
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-[#174B87]">
                {formatCurrency(totalAmount, settings.currency)}
              </span>
            </div>
          </div>
        </div>

        <InputField
          label="Schedule notes (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="e.g. Standard boarding or day-student billing note for this term"
        />

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || duplicateExists}>
            {saving ? 'Saving...' : editing ? 'Update fee structure' : 'Save fee structure'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// =============================================================================
// 2. View Fee Structure Itemized Breakdown Modal
// =============================================================================
interface FeeStructureDetailsModalProps {
  fee: FeeStructure | null;
  onClose: () => void;
  onEdit: (fee: FeeStructure) => void;
  onAssign: (fee: FeeStructure) => void;
}

export function FeeStructureDetailsModal({
  fee,
  onClose,
  onEdit,
  onAssign,
}: FeeStructureDetailsModalProps) {
  const { settings, getClassById, getSessionById, getTermById, canManageSchool, isSchoolSuspended } =
    useApp();

  if (!fee) return null;
  const cls = getClassById(fee.classId);
  const ses = getSessionById(fee.sessionId);
  const term = getTermById(fee.termId);

  const itemsToShow =
    fee.items.length > 0
      ? fee.items
      : [{ feeName: 'Standard School Fee', amount: fee.amount, description: fee.description }];

  return (
    <Modal
      open={!!fee}
      onClose={onClose}
      title={`${cls?.name || 'Class'} — ${term?.name || 'Term'}`}
      description={`${ses?.name || 'Academic session'}${fee.description ? ` · ${fee.description}` : ''}`}
      size="lg"
    >
      <div className="space-y-4">
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Fee item</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemsToShow.map((item, idx) => (
                <tr key={item.id || idx}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{item.feeName}</td>
                  <td className="px-4 py-2.5 text-slate-500">{item.description || '—'}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {formatCurrency(item.amount, settings.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200">
              <tr>
                <td colSpan={2} className="px-4 py-3 font-semibold text-slate-900">
                  Total standard class fee
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#174B87]">
                  {formatCurrency(fee.amount, settings.currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canManageSchool && !isSchoolSuspended && (
            <>
              <Button variant="secondary" onClick={() => { onClose(); onEdit(fee); }}>
                Edit structure
              </Button>
              <Button onClick={() => { onClose(); onAssign(fee); }}>
                <Users className="h-4 w-4" aria-hidden="true" />
                Assign to students
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

// =============================================================================
// 3. Assign Fee Structure to Students Modal (Duplicate-Safe)
// =============================================================================
interface AssignFeeToStudentsModalProps {
  open: boolean;
  initialFeeStructureId: string | null;
  onClose: () => void;
}

export function AssignFeeToStudentsModal({
  open,
  initialFeeStructureId,
  onClose,
}: AssignFeeToStudentsModalProps) {
  const {
    feeStructures,
    students,
    studentFeeAssignments,
    settings,
    getClassById,
    getSessionById,
    getTermById,
    assignFeeStructureToStudents,
  } = useApp();

  const [feeId, setFeeId] = useState(initialFeeStructureId || '');
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'class' | 'all'>('class');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSearch('');
    const nextFeeId = initialFeeStructureId || feeStructures[0]?.id || '';
    setFeeId(nextFeeId);
    setScopeFilter('class');
    setSelectedIds(new Set());
  }, [feeStructures, initialFeeStructureId, open]);

  const activeFee = useMemo(
    () => feeStructures.find((f) => f.id === feeId) || null,
    [feeId, feeStructures]
  );

  // Set of student IDs who already have an assignment for this fee's session+term
  const alreadyAssignedIds = useMemo(() => {
    if (!activeFee) return new Set<string>();
    return new Set(
      studentFeeAssignments
        .filter((a) => a.sessionId === activeFee.sessionId && a.termId === activeFee.termId)
        .map((a) => a.studentId)
    );
  }, [activeFee, studentFeeAssignments]);

  const candidateStudents = useMemo(() => {
    if (!activeFee) return [];
    const term = search.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'Active')
      .filter((s) => (scopeFilter === 'class' ? s.classId === activeFee.classId : true))
      .filter((s) => {
        if (!term) return true;
        const full = `${s.firstName} ${s.middleName} ${s.lastName} ${s.studentCode}`.toLowerCase();
        return full.includes(term);
      })
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName));
  }, [activeFee, scopeFilter, search, students]);

  const eligibleVisible = useMemo(
    () => candidateStudents.filter((s) => !alreadyAssignedIds.has(s.id)),
    [alreadyAssignedIds, candidateStudents]
  );

  const toggleStudent = (id: string) => {
    if (alreadyAssignedIds.has(id)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllEligible = () => {
    const allSelected =
      eligibleVisible.length > 0 && eligibleVisible.every((s) => selectedIds.has(s.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligibleVisible.map((s) => s.id)));
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!activeFee) {
      setError('Select a fee structure.');
      return;
    }
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      setError('Select at least one unassigned student.');
      return;
    }
    setSaving(true);
    try {
      const res = await assignFeeStructureToStudents(activeFee.id, ids);
      if (!res.ok) {
        setError(res.error || 'Could not assign fee structure.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Assign fee structure to students"
      description="Create immutable fee snapshots for students. Students who already have a fee assignment for this session and term are automatically prevented from duplicates."
      size="xl"
    >
      <form onSubmit={handleAssign} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        <SelectField
          label="Fee structure"
          value={feeId}
          onChange={(e) => {
            setFeeId(e.target.value);
            setSelectedIds(new Set());
          }}
        >
          {feeStructures.map((f) => (
            <option key={f.id} value={f.id}>
              {getClassById(f.classId)?.name || 'Class'} · {getSessionById(f.sessionId)?.name} ·{' '}
              {getTermById(f.termId)?.name} — {formatCurrency(f.amount, settings.currency)}
            </option>
          ))}
        </SelectField>

        {activeFee && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-600">
              Total class fee:{' '}
              <span className="font-mono font-bold text-[#174B87]">
                {formatCurrency(activeFee.amount, settings.currency)}
              </span>{' '}
              ({activeFee.items.length || 1} fee item{(activeFee.items.length || 1) === 1 ? '' : 's'})
            </span>
            <span className="text-slate-500">
              {selectedIds.size} selected · {eligibleVisible.length} eligible shown
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name or admission no..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Student scope"
              value={scopeFilter}
              onChange={(e) => {
                setScopeFilter(e.target.value as 'class' | 'all');
                setSelectedIds(new Set());
              }}
              className="min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="class">Students in this class</option>
              <option value="all">All active students</option>
            </select>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={eligibleVisible.length === 0}
              onClick={toggleSelectAllEligible}
            >
              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
              {eligibleVisible.length > 0 && eligibleVisible.every((s) => selectedIds.has(s.id))
                ? 'Clear'
                : 'Select eligible'}
            </Button>
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
          {candidateStudents.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              No active students match your filter.
            </p>
          ) : (
            candidateStudents.map((student) => {
              const assigned = alreadyAssignedIds.has(student.id);
              const checked = selectedIds.has(student.id);
              return (
                <label
                  key={student.id}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm transition-colors ${
                    assigned
                      ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={assigned}
                      onChange={() => toggleStudent(student.id)}
                      className="h-4 w-4 rounded border-slate-300 text-[#174B87] focus:ring-[#2563EB]"
                    />
                    <div className="min-w-0">
                      <p className={`font-medium truncate ${assigned ? 'text-slate-500' : 'text-slate-900'}`}>
                        {[student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ')}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {student.studentCode} · {getClassById(student.classId)?.name || 'Class'}
                      </p>
                    </div>
                  </div>
                  {assigned && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Already assigned
                    </span>
                  )}
                </label>
              );
            })
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || selectedIds.size === 0}>
            {saving
              ? 'Assigning...'
              : `Assign to ${selectedIds.size} student${selectedIds.size === 1 ? '' : 's'}`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// =============================================================================
// 4. Record Authorized Fee Adjustment Modal
// =============================================================================
interface RecordFeeAdjustmentModalProps {
  assignment: StudentFeeAssignment | null;
  onClose: () => void;
}

const ADJUSTMENT_TYPES: FeeAdjustmentType[] = [
  'Discount',
  'Scholarship',
  'Additional Charge',
  'Waiver',
  'Manual Adjustment',
];

export function RecordFeeAdjustmentModal({
  assignment,
  onClose,
}: RecordFeeAdjustmentModalProps) {
  const {
    settings,
    payments,
    getStudentById,
    getSessionById,
    getTermById,
    recordFeeAdjustment,
  } = useApp();

  const [adjustmentType, setAdjustmentType] = useState<FeeAdjustmentType>('Discount');
  const [direction, setDirection] = useState<FeeAdjustmentDirection>('decrease');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!assignment) return;
    setAdjustmentType('Discount');
    setDirection('decrease');
    setAmount('');
    setReason('');
    setError('');
  }, [assignment]);

  const student = assignment ? getStudentById(assignment.studentId) : undefined;
  const totalPaid = useMemo(() => {
    if (!assignment) return 0;
    return sumMoney(
      payments
        .filter((p) => p.status !== 'Reversed' && p.studentFeeAssignmentId === assignment.id)
        .map((p) => p.amountPaid)
    );
  }, [assignment, payments]);

  const previewNewPayable = useMemo(() => {
    if (!assignment) return 0;
    const parsed = parseMoneyInput(amount);
    if (parsed === null || parsed <= 0) return assignment.amountDue;
    const isIncrease =
      adjustmentType === 'Additional Charge' ||
      (adjustmentType === 'Manual Adjustment' && direction === 'increase');
    const signedMinor = isIncrease ? toMinorUnits(parsed) : -toMinorUnits(parsed);
    return fromMinorUnits(toMinorUnits(assignment.amountDue) + signedMinor);
  }, [adjustmentType, amount, assignment, direction]);

  if (!assignment) return null;

  const belowZero = toMinorUnits(previewNewPayable) < 0;
  const belowPaid = toMinorUnits(previewNewPayable) < toMinorUnits(totalPaid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedAmount = parseMoneyInput(amount);
    if (parsedAmount === null || toMinorUnits(parsedAmount) <= 0) {
      setError('Enter a valid positive amount (up to 2 decimal places).');
      return;
    }
    if (belowZero) {
      setError('This adjustment exceeds the current final amount payable.');
      return;
    }
    if (belowPaid) {
      setError(
        `Final amount payable cannot be reduced below the total already paid (${formatCurrency(totalPaid, settings.currency)}).`
      );
      return;
    }
    if (reason.trim().length < 3) {
      setError('Please enter a clear reason (at least 3 characters) for audit records.');
      return;
    }

    setSaving(true);
    try {
      const res = await recordFeeAdjustment({
        assignmentId: assignment.id,
        adjustmentType,
        amount: parsedAmount,
        reason,
        direction: adjustmentType === 'Manual Adjustment' ? direction : undefined,
      });
      if (!res.ok) {
        setError(res.error || 'Could not record fee adjustment.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!assignment}
      onClose={onClose}
      title="Record fee adjustment"
      description={
        student
          ? `${student.firstName} ${student.lastName} · ${getSessionById(assignment.sessionId)?.name} · ${getTermById(assignment.termId)?.name}`
          : 'Record an authorized discount, scholarship, additional charge, or adjustment.'
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* Current Breakdown Summary */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Base class fees</span>
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {formatCurrency(assignment.baseFeeAmount, settings.currency)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Discounts &amp; scholarships</span>
            <span className="font-mono tabular-nums text-[#15803D]">
              -{formatCurrency(sumMoney([assignment.discountAmount, assignment.scholarshipAmount]), settings.currency)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Additional charges</span>
            <span className="font-mono tabular-nums text-[#B45309]">
              +{formatCurrency(assignment.additionalCharges, settings.currency)}
            </span>
          </div>
          {toMinorUnits(assignment.adjustmentDelta) !== 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">Manual adjustments</span>
              <span className="font-mono tabular-nums text-slate-700">
                {assignment.adjustmentDelta > 0 ? '+' : ''}
                {formatCurrency(assignment.adjustmentDelta, settings.currency)}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-slate-900">
            <span>Current payable</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(assignment.amountDue, settings.currency)}
            </span>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>Already paid</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(totalPaid, settings.currency)}
            </span>
          </div>
        </div>

        <SelectField
          label="Adjustment type"
          value={adjustmentType}
          onChange={(e) => setAdjustmentType(e.target.value as FeeAdjustmentType)}
        >
          {ADJUSTMENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </SelectField>

        {adjustmentType === 'Manual Adjustment' && (
          <SelectField
            label="Effect on payable amount"
            value={direction}
            onChange={(e) => setDirection(e.target.value as FeeAdjustmentDirection)}
          >
            <option value="decrease">Decrease final amount payable (-)</option>
            <option value="increase">Increase final amount payable (+)</option>
          </SelectField>
        )}

        <InputField
          label={`Amount (${getCurrencySymbol(settings.currency)})`}
          type="text"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          required
        />

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            Reason <span className="text-[#DC2626]">*</span>
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Approved 25% sibling discount, merit scholarship, or late registration charge"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none resize-none"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Permanently logged with your name, reason, and timestamp.
          </p>
        </div>

        {/* Live Result Preview */}
        <div
          className={`flex items-center justify-between p-3 rounded-lg border text-sm font-semibold ${
            belowZero || belowPaid
              ? 'bg-red-50 border-red-200 text-[#B91C1C]'
              : 'bg-blue-50 border-blue-200 text-[#174B87]'
          }`}
        >
          <span>New final payable</span>
          <span className="font-mono tabular-nums">
            {formatCurrency(previewNewPayable, settings.currency)}
          </span>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || belowZero || belowPaid}>
            {saving ? 'Recording...' : 'Record adjustment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
