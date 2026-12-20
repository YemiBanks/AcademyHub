import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Eye,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InputField,
  Modal,
  PageIntro,
  SelectField,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { ClassCategory, RecordStatus, SchoolClass } from '../types';
import { formatCurrency } from '../utils/format';

const CLASS_CATEGORIES: ClassCategory[] = ['Nursery', 'Primary', 'Secondary', 'Training'];

export function ClassesPage() {
  const {
    classes,
    sessions,
    students,
    feeStructures,
    activeSessionId,
    activeTermId,
    settings,
    addClass,
    updateClass,
    toggleClassStatus,
    navigate,
    canManageSchool,
    isBursarOrAdmin,
    isSchoolSuspended,
  } = useApp();

  const [search, setSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ClassCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RecordStatus>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolClass | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [sessionId, setSessionId] = useState<string>('');
  const [category, setCategory] = useState<ClassCategory>('Primary');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<RecordStatus>('Active');

  // Class Details modal state
  const [viewingClassId, setViewingClassId] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState('');

  // Archive / Restore confirmation dialog
  const [confirmToggleTarget, setConfirmToggleTarget] = useState<SchoolClass | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const canEdit = canManageSchool && !isSchoolSuspended;

  const sessionMap = useMemo(() => {
    const map = new Map<string, (typeof sessions)[number]>();
    sessions.forEach((s) => map.set(s.id, s));
    return map;
  }, [sessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions.find((s) => s.isActive) || sessions[0] || null,
    [activeSessionId, sessions]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes
      .filter((cls) => {
        if (categoryFilter !== 'all' && cls.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && cls.status !== statusFilter) return false;
        if (sessionFilter === 'unassigned' && cls.sessionId !== null) return false;
        if (sessionFilter !== 'all' && sessionFilter !== 'unassigned' && cls.sessionId !== sessionFilter) {
          return false;
        }
        if (q) {
          const sesName = cls.sessionId ? (sessionMap.get(cls.sessionId)?.name || '') : '';
          const match =
            cls.name.toLowerCase().includes(q) ||
            cls.classCode.toLowerCase().includes(q) ||
            cls.description.toLowerCase().includes(q) ||
            sesName.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [categoryFilter, classes, search, sessionFilter, sessionMap, statusFilter]);

  const activeClassesCount = useMemo(
    () => classes.filter((c) => c.status === 'Active').length,
    [classes]
  );
  const archivedClassesCount = classes.length - activeClassesCount;
  const totalAssignedActiveStudents = useMemo(
    () => students.filter((s) => s.status === 'Active').length,
    [students]
  );

  const viewingClass = useMemo(
    () => classes.find((c) => c.id === viewingClassId) || null,
    [classes, viewingClassId]
  );

  const viewingClassStudents = useMemo(() => {
    if (!viewingClass) return [];
    const q = studentSearch.trim().toLowerCase();
    return students
      .filter((s) => s.classId === viewingClass.id)
      .filter((s) => {
        if (!q) return true;
        const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
        return (
          fullName.includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.guardianName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.firstName.localeCompare(b.firstName));
  }, [studentSearch, students, viewingClass]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setSessionId(activeSession?.id || '');
    setCategory('Primary');
    setDescription('');
    setStatus('Active');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (cls: SchoolClass) => {
    setEditing(cls);
    setName(cls.name);
    setSessionId(cls.sessionId || '');
    setCategory(cls.category);
    setDescription(cls.description);
    setStatus(cls.status);
    setError('');
    setModalOpen(true);
  };

  const openDetails = (cls: SchoolClass) => {
    setViewingClassId(cls.id);
    setStudentSearch('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Class name is required (e.g. Nursery 1, Primary 1, JSS 1, SSS 1).');
      return;
    }

    const resolvedSessionId = sessionId || null;
    const duplicate = classes.find(
      (c) =>
        (c.sessionId || null) === resolvedSessionId &&
        c.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
        (!editing || c.id !== editing.id)
    );
    if (duplicate) {
      const sesLabel = resolvedSessionId ? sessionMap.get(resolvedSessionId)?.name : 'this school';
      setError(
        `A class named "${trimmedName}" already exists in ${sesLabel || 'the selected academic session'}.`
      );
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const res = await updateClass(editing.id, {
          name: trimmedName,
          sessionId: resolvedSessionId,
          category,
          description,
          status,
        });
        if (!res.ok) {
          setError(res.error || 'Could not update class.');
          return;
        }
      } else {
        const res = await addClass({
          name: trimmedName,
          sessionId: resolvedSessionId,
          category,
          description,
          status,
        });
        if (!res.ok) {
          setError(res.error || 'Could not create class.');
          return;
        }
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!confirmToggleTarget) return;
    setConfirmLoading(true);
    try {
      await toggleClassStatus(confirmToggleTarget.id);
    } finally {
      setConfirmLoading(false);
    }
  };

  const renderClassStatus = (clsStatus: RecordStatus) => {
    if (clsStatus === 'Active') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] whitespace-nowrap">
          <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
          Active
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
        <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Archived
      </span>
    );
  };

  const getFeeForClass = (classId: string) =>
    feeStructures.find(
      (f) => f.classId === classId && f.sessionId === activeSessionId && f.termId === activeTermId
    );

  const hasUnassignedClasses = classes.some((c) => !c.sessionId);

  return (
    <div>
      <PageIntro
        title="Classes"
        description={
          canEdit
            ? 'Organise nursery, primary, secondary, and training institute classes by academic session.'
            : 'Browse classes, student assignments, and active term fees. (Read-only view)'
        }
        actions={
          canEdit ? (
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add class
            </Button>
          ) : undefined
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total classes</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {classes.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active classes</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
            {activeClassesCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Archived classes</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-600 mt-1">
            {archivedClassesCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Assigned students</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#174B87] mt-1">
            {totalAssignedActiveStudents}
          </p>
        </div>
      </div>

      {/* Search, Filters & View Toggle */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search class name or code..."
              aria-label="Search classes"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            />
          </div>

          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            aria-label="Filter by academic session"
            className="min-h-[40px] px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.isActive ? ' (Active)' : s.isArchived ? ' (Archived)' : ''}
              </option>
            ))}
            {hasUnassignedClasses && <option value="unassigned">Unassigned session</option>}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ClassCategory)}
            aria-label="Filter by category"
            className="min-h-[40px] px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All categories</option>
            {CLASS_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | RecordStatus)}
            aria-label="Filter by status"
            className="min-h-[40px] px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Archived</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            Cards
          </button>
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="No classes found"
            description={
              classes.length === 0
                ? 'Add classes like Nursery 1, Primary 1, JSS 1, or SSS 1 to start registering students.'
                : 'No classes match your current search and filter criteria.'
            }
            action={
              classes.length === 0 && canEdit ? (
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create first class
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setSessionFilter('all');
                    setCategoryFilter('all');
                    setStatusFilter('all');
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Class</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Academic session</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  {isBursarOrAdmin && <th className="px-4 py-3 text-right">Current term fee</th>}
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((cls) => {
                  const ses = cls.sessionId ? sessionMap.get(cls.sessionId) : null;
                  const studentCount = students.filter(
                    (s) => s.classId === cls.id && s.status === 'Active'
                  ).length;
                  const activeFee = getFeeForClass(cls.id);

                  return (
                    <tr
                      key={cls.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        cls.status === 'Inactive' ? 'bg-slate-50/40' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => openDetails(cls)}
                          className="font-semibold text-slate-900 hover:text-[#174B87] text-left cursor-pointer"
                        >
                          {cls.name}
                        </button>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {cls.classCode}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {cls.category}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {ses ? ses.name : <span className="text-slate-400">All / Unassigned</span>}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {studentCount}
                      </td>
                      {isBursarOrAdmin && (
                        <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[#174B87] whitespace-nowrap">
                          {activeFee
                            ? formatCurrency(activeFee.amount, settings.currency)
                            : <span className="text-slate-400 font-normal">Not set</span>}
                        </td>
                      )}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {renderClassStatus(cls.status)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetails(cls)}
                            aria-label={`View details for ${cls.name}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#174B87] cursor-pointer"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(cls)}
                                aria-label={`Edit ${cls.name}`}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmToggleTarget(cls)}
                                aria-label={
                                  cls.status === 'Active'
                                    ? `Archive ${cls.name}`
                                    : `Restore ${cls.name}`
                                }
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                {cls.status === 'Active' ? (
                                  <Archive className="h-4 w-4" />
                                ) : (
                                  <RotateCcw className="h-4 w-4" />
                                )}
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
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((cls) => {
            const ses = cls.sessionId ? sessionMap.get(cls.sessionId) : null;
            const studentCount = students.filter(
              (s) => s.classId === cls.id && s.status === 'Active'
            ).length;
            const activeFee = getFeeForClass(cls.id);

            return (
              <div
                key={cls.id}
                className={`bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between ${
                  cls.status === 'Inactive' ? 'bg-slate-50/40' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono tabular-nums">{cls.classCode}</span> · {cls.category}
                      </p>
                      <h2 className="text-lg font-semibold text-slate-900 mt-1">{cls.name}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {ses ? ses.name : 'All / Unassigned session'}
                      </p>
                    </div>
                    {renderClassStatus(cls.status)}
                  </div>

                  <p className="text-sm text-slate-600 mt-2.5 leading-relaxed min-h-[38px]">
                    {cls.description || 'No description added.'}
                  </p>

                  <div
                    className={`grid ${isBursarOrAdmin ? 'grid-cols-2' : 'grid-cols-1'} gap-4 mt-4 pt-4 border-t border-slate-100`}
                  >
                    <div>
                      <p className="text-xs text-slate-500">Active students</p>
                      <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5 inline-flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        {studentCount}
                      </p>
                    </div>
                    {isBursarOrAdmin && (
                      <div>
                        <p className="text-xs text-slate-500">Current term fee</p>
                        <p className="text-base font-bold font-mono tabular-nums text-[#174B87] mt-0.5">
                          {activeFee
                            ? formatCurrency(activeFee.amount, settings.currency)
                            : 'Not set'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 mt-5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openDetails(cls)}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Details &amp; students
                  </button>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(cls)}
                        aria-label={`Edit ${cls.name}`}
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmToggleTarget(cls)}
                        aria-label={
                          cls.status === 'Active' ? `Archive ${cls.name}` : `Restore ${cls.name}`
                        }
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        {cls.status === 'Active' ? (
                          <Archive className="h-4 w-4" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Class Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create new class'}
        description="Duplicate class names are prevented within the same school and academic session."
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
              {error}
            </div>
          )}

          <InputField
            label="Class or cohort name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Nursery 1, Primary 2, JSS 1, SSS 1"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField
              label="Academic session"
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
            >
              <option value="">No specific session</option>
              {sessions
                .filter((s) => !s.isArchived || s.id === editing?.sessionId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.isActive ? ' (Active)' : s.isArchived ? ' (Archived)' : ''}
                  </option>
                ))}
            </SelectField>
            <SelectField
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ClassCategory)}
              required
            >
              <option value="Nursery">Nursery</option>
              <option value="Primary">Primary</option>
              <option value="Secondary">Secondary</option>
              <option value="Training">Training Institute</option>
            </SelectField>
          </div>

          <SelectField
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as RecordStatus)}
            required
          >
            <option value="Active">Active</option>
            <option value="Inactive">Archived</option>
          </SelectField>

          <div>
            <label htmlFor="class-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
              Description
            </label>
            <textarea
              id="class-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes about this class, stream, or training cohort"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Create class'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Class Details & Assigned Students Modal */}
      <Modal
        open={!!viewingClass}
        onClose={() => setViewingClassId(null)}
        title={viewingClass ? viewingClass.name : 'Class details'}
        description={
          viewingClass
            ? `${viewingClass.classCode} · ${viewingClass.category}${
                viewingClass.sessionId && sessionMap.get(viewingClass.sessionId)
                  ? ` · ${sessionMap.get(viewingClass.sessionId)!.name}`
                  : ''
              }`
            : ''
        }
        size="lg"
      >
        {viewingClass && (() => {
          const allClassStudents = students.filter((s) => s.classId === viewingClass.id);
          const activeCount = allClassStudents.filter((s) => s.status === 'Active').length;
          const inactiveCount = allClassStudents.length - activeCount;
          const fee = getFeeForClass(viewingClass.id);

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  {renderClassStatus(viewingClass.status)}
                  {viewingClass.description && (
                    <p className="text-sm text-slate-600 mt-2">{viewingClass.description}</p>
                  )}
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const cls = viewingClass;
                        setViewingClassId(null);
                        openEdit(cls);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit class
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const cls = viewingClass;
                        setViewingClassId(null);
                        setConfirmToggleTarget(cls);
                      }}
                    >
                      {viewingClass.status === 'Active' ? (
                        <>
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          Archive
                        </>
                      ) : (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Restore
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>

              <div className={`grid ${isBursarOrAdmin ? 'grid-cols-3' : 'grid-cols-2'} gap-3`}>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <p className="text-xs text-slate-500">Active students</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {activeCount}
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <p className="text-xs text-slate-500">Inactive / archived</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-600 mt-0.5">
                    {inactiveCount}
                  </p>
                </div>
                {isBursarOrAdmin && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <p className="text-xs text-slate-500">Current term fee</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[#174B87] mt-1">
                      {fee ? formatCurrency(fee.amount, settings.currency) : 'Not set'}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Students assigned ({allClassStudents.length})
                  </h3>
                  <div className="relative sm:w-60">
                    <Search
                      className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Filter students..."
                      className="w-full min-h-[34px] pl-8 pr-3 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                {viewingClassStudents.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500 border border-slate-200 rounded-lg bg-slate-50/50">
                    {allClassStudents.length === 0
                      ? 'No students are currently assigned to this class.'
                      : 'No students match your search.'}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-4 py-2.5">Student</th>
                          <th className="px-3 py-2.5">Student ID</th>
                          <th className="px-3 py-2.5">Guardian</th>
                          <th className="px-4 py-2.5 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {viewingClassStudents.map((st) => (
                          <tr key={st.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                              {st.firstName} {st.lastName}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {st.studentCode}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 truncate max-w-[160px]">
                              {st.guardianName || st.phone || '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  st.status === 'Active' ? 'text-[#15803D]' : 'text-slate-400'
                                }`}
                              >
                                {st.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5 pt-4 border-t border-slate-100">
                <Button variant="secondary" onClick={() => setViewingClassId(null)}>
                  Close
                </Button>
                <Button
                  onClick={() => {
                    const clsId = viewingClass.id;
                    setViewingClassId(null);
                    navigate('/students', { classFilter: clsId });
                  }}
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Open in Students directory
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Confirm Archive / Restore Class */}
      <ConfirmDialog
        open={!!confirmToggleTarget}
        onClose={() => setConfirmToggleTarget(null)}
        onConfirm={handleConfirmToggle}
        loading={confirmLoading}
        danger={confirmToggleTarget?.status === 'Active'}
        confirmLabel={confirmToggleTarget?.status === 'Active' ? 'Archive class' : 'Restore class'}
        title={
          confirmToggleTarget?.status === 'Active'
            ? `Archive ${confirmToggleTarget.name}?`
            : `Restore ${confirmToggleTarget?.name || 'class'}?`
        }
        message={(() => {
          if (!confirmToggleTarget) return '';
          const count = students.filter(
            (s) => s.classId === confirmToggleTarget.id && s.status === 'Active'
          ).length;
          return confirmToggleTarget.status === 'Active'
            ? `Archiving "${confirmToggleTarget.name}" removes it from active selections while preserving all ${count} active student assignment${count === 1 ? '' : 's'}, fee structures, payments, and receipts.`
            : `Restoring "${confirmToggleTarget.name}" makes it available again for student registration and fee structures.`;
        })()}
      />
    </div>
  );
}
