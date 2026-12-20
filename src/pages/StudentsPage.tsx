import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { StudentDetailsView } from '../components/StudentDetailsView';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InputField,
  Modal,
  PageIntro,
  PaymentStatusText,
  RecordStatusText,
  SelectField,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { PaymentStatus, RecordStatus, Student, StudentGender } from '../types';
import {
  formatCurrency,
  getTodayISO,
  isValidEmail,
  isValidPhone,
} from '../utils/format';

interface StudentFormState {
  studentCode: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: StudentGender;
  dateOfBirth: string;
  classId: string;
  sessionId: string;
  guardianName: string;
  phone: string;
  email: string;
  dateRegistered: string;
  status: RecordStatus;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50];

export function StudentsPage() {
  const {
    students,
    classes,
    sessions,
    activeSessionId,
    activeTermId,
    payments,
    receipts,
    studentFeeAssignments,
    settings,
    school,
    getStudentSummaries,
    getSessionById,
    addStudent,
    updateStudent,
    archiveStudent,
    deleteOrArchiveStudent,
    preselectedClassFilter,
    setPreselectedClassFilter,
    canManageSchool,
    isBursarOrAdmin,
    isStaff,
    isSchoolSuspended,
  } = useApp();

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>(preselectedClassFilter || 'all');
  const [sessionFilter, setSessionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [recordFilter, setRecordFilter] = useState<'all' | RecordStatus>('all');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState<StudentFormState>({
    studentCode: '',
    firstName: '',
    middleName: '',
    lastName: '',
    gender: '',
    dateOfBirth: '',
    classId: classes.find((c) => c.status === 'Active')?.id || classes[0]?.id || '',
    sessionId: activeSessionId,
    guardianName: '',
    phone: '',
    email: '',
    dateRegistered: getTodayISO(),
    status: 'Active',
  });

  const [viewingStudentId, setViewingStudentId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    student: Student;
    mode: 'archive' | 'restore' | 'delete';
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const canEdit = canManageSchool && !isSchoolSuspended;

  // Keep classFilter synced when navigating from Classes page
  useEffect(() => {
    if (preselectedClassFilter) {
      setClassFilter(preselectedClassFilter);
    }
  }, [preselectedClassFilter]);

  const summaries = useMemo(
    () => getStudentSummaries(activeSessionId, activeTermId),
    [activeSessionId, activeTermId, getStudentSummaries]
  );

  const hasFinancialRecords = (studentId: string) =>
    payments.some((p) => p.studentId === studentId) ||
    receipts.some((r) => r.studentId === studentId) ||
    studentFeeAssignments.some((a) => a.studentId === studentId);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries
      .filter((item) => {
        if (classFilter !== 'all' && item.student.classId !== classFilter) return false;
        if (sessionFilter !== 'all' && item.student.sessionId !== sessionFilter) return false;
        if (isBursarOrAdmin && statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (recordFilter !== 'all' && item.student.status !== recordFilter) return false;
        if (q) {
          const fullName = [
            item.student.firstName,
            item.student.middleName,
            item.student.lastName,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          const code = item.student.studentCode.toLowerCase();
          const guardian = item.student.guardianName.toLowerCase();
          const phone = item.student.phone.toLowerCase();
          const email = item.student.email.toLowerCase();
          if (
            !fullName.includes(q) &&
            !code.includes(q) &&
            !guardian.includes(q) &&
            !phone.includes(q) &&
            !email.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.student.firstName.localeCompare(b.student.firstName));
  }, [classFilter, isBursarOrAdmin, recordFilter, search, sessionFilter, statusFilter, summaries]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setPage(1);
  }, [search, classFilter, sessionFilter, statusFilter, recordFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginated = filtered.slice(startIndex, startIndex + pageSize);

  const viewingStudent = useMemo(
    () => students.find((s) => s.id === viewingStudentId) || null,
    [students, viewingStudentId]
  );

  const activeCount = useMemo(
    () => students.filter((s) => s.status === 'Active').length,
    [students]
  );
  const archivedCount = students.length - activeCount;
  const owingCount = useMemo(
    () =>
      summaries.filter((s) => s.student.status === 'Active' && s.balance > 0).length,
    [summaries]
  );

  const hasActiveFilters =
    search.trim() !== '' ||
    classFilter !== 'all' ||
    sessionFilter !== 'all' ||
    statusFilter !== 'all' ||
    recordFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setClassFilter('all');
    setSessionFilter('all');
    setStatusFilter('all');
    setRecordFilter('all');
    setPreselectedClassFilter('');
  };

  const nextAdmissionPreview = `${(settings.studentIdPrefix || 'ACH-2026').toUpperCase()}-${String(
    school?.nextStudentSeq ?? 1
  ).padStart(4, '0')}`;

  const openAddModal = () => {
    setEditingStudent(null);
    setFormError('');
    setFormState({
      studentCode: nextAdmissionPreview,
      firstName: '',
      middleName: '',
      lastName: '',
      gender: '',
      dateOfBirth: '',
      classId: classes.find((c) => c.status === 'Active')?.id || classes[0]?.id || '',
      sessionId: activeSessionId || sessions.find((s) => !s.isArchived)?.id || '',
      guardianName: '',
      phone: '',
      email: '',
      dateRegistered: getTodayISO(),
      status: 'Active',
    });
    setFormOpen(true);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setFormError('');
    setFormState({
      studentCode: student.studentCode,
      firstName: student.firstName,
      middleName: student.middleName,
      lastName: student.lastName,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth || '',
      classId: student.classId,
      sessionId: student.sessionId,
      guardianName: student.guardianName,
      phone: student.phone,
      email: student.email,
      dateRegistered: student.dateRegistered || getTodayISO(),
      status: student.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const today = getTodayISO();
    if (!formState.firstName.trim()) {
      setFormError('Student first name is required.');
      return;
    }
    if (!formState.lastName.trim()) {
      setFormError('Student last name is required.');
      return;
    }
    if (!formState.classId) {
      setFormError('Please select a class for this student.');
      return;
    }
    if (!formState.sessionId) {
      setFormError('Please select an academic session for this student.');
      return;
    }
    if (!formState.guardianName.trim()) {
      setFormError('Parent or guardian name is required.');
      return;
    }
    if (!formState.phone.trim() || !isValidPhone(formState.phone)) {
      setFormError('Please enter a valid parent or guardian phone number.');
      return;
    }
    if (formState.email.trim() && !isValidEmail(formState.email)) {
      setFormError('Please enter a valid parent or guardian email address.');
      return;
    }
    if (formState.dateOfBirth && formState.dateOfBirth > today) {
      setFormError('Date of birth cannot be in the future.');
      return;
    }
    if (!formState.dateRegistered) {
      setFormError('Admission date is required.');
      return;
    }
    if (formState.dateRegistered > today) {
      setFormError('Admission date cannot be in the future.');
      return;
    }

    if (editingStudent) {
      const code = formState.studentCode.trim().toUpperCase();
      if (!code) {
        setFormError('Admission number cannot be empty.');
        return;
      }
      const duplicateCode = students.find(
        (s) =>
          s.id !== editingStudent.id &&
          s.studentCode.trim().toLowerCase() === code.toLowerCase()
      );
      if (duplicateCode) {
        setFormError(`Admission number "${code}" is already assigned to another student.`);
        return;
      }
    }

    setSaving(true);
    try {
      if (editingStudent) {
        const res = await updateStudent(editingStudent.id, {
          studentCode: formState.studentCode.trim().toUpperCase(),
          firstName: formState.firstName,
          middleName: formState.middleName,
          lastName: formState.lastName,
          gender: formState.gender,
          dateOfBirth: formState.dateOfBirth || null,
          classId: formState.classId,
          sessionId: formState.sessionId,
          guardianName: formState.guardianName,
          phone: formState.phone,
          email: formState.email,
          dateRegistered: formState.dateRegistered,
          status: formState.status,
        });
        if (!res.ok) {
          setFormError(res.error || 'Could not update student record.');
          return;
        }
      } else {
        const res = await addStudent({
          firstName: formState.firstName,
          middleName: formState.middleName,
          lastName: formState.lastName,
          gender: formState.gender,
          dateOfBirth: formState.dateOfBirth || null,
          classId: formState.classId,
          sessionId: formState.sessionId,
          guardianName: formState.guardianName,
          phone: formState.phone,
          email: formState.email,
          dateRegistered: formState.dateRegistered,
          status: formState.status,
        });
        if (!res.ok) {
          setFormError(res.error || 'Could not register student.');
          return;
        }
      }
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmTarget) return;
    setConfirmLoading(true);
    try {
      if (confirmTarget.mode === 'archive') {
        await archiveStudent(confirmTarget.student.id, true);
      } else if (confirmTarget.mode === 'restore') {
        await archiveStudent(confirmTarget.student.id, false);
      } else {
        const res = await deleteOrArchiveStudent(confirmTarget.student.id);
        if (res.ok && res.action === 'deleted' && viewingStudentId === confirmTarget.student.id) {
          setViewingStudentId(null);
        }
      }
    } finally {
      setConfirmLoading(false);
    }
  };

  const fullNameOf = (s: Student) =>
    [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');

  // Shared modals rendered in both list and detail view
  const renderModals = () => (
    <>
      {/* Add / Edit Student Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingStudent ? 'Edit student profile' : 'Register new student'}
        description={
          editingStudent
            ? `Updating record for ${editingStudent.studentCode}`
            : 'A unique admission number is automatically generated by Supabase for your school.'
        }
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-5" noValidate>
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
              {formError}
            </div>
          )}

          {/* Admission Number & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField
              label="Admission number"
              value={editingStudent ? formState.studentCode : nextAdmissionPreview}
              onChange={(e) => setFormState((s) => ({ ...s, studentCode: e.target.value }))}
              disabled={!editingStudent}
              hint={
                editingStudent
                  ? 'Must remain unique within your school.'
                  : 'Auto-generated securely upon registration.'
              }
              required={!!editingStudent}
            />
            <InputField
              label="Admission date"
              type="date"
              max={getTodayISO()}
              value={formState.dateRegistered}
              onChange={(e) => setFormState((s) => ({ ...s, dateRegistered: e.target.value }))}
              required
            />
          </div>

          {/* Personal Details */}
          <div className="pt-3 border-t border-slate-100 space-y-4">
            <p className="text-xs font-semibold text-slate-500">Personal information</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <InputField
                label="First name"
                value={formState.firstName}
                onChange={(e) => setFormState((s) => ({ ...s, firstName: e.target.value }))}
                placeholder="e.g. Daniel"
                required
              />
              <InputField
                label="Middle name"
                value={formState.middleName}
                onChange={(e) => setFormState((s) => ({ ...s, middleName: e.target.value }))}
                placeholder="Optional"
              />
              <InputField
                label="Last name"
                value={formState.lastName}
                onChange={(e) => setFormState((s) => ({ ...s, lastName: e.target.value }))}
                placeholder="e.g. Adeyemi"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SelectField
                label="Gender"
                value={formState.gender}
                onChange={(e) => setFormState((s) => ({ ...s, gender: e.target.value as StudentGender }))}
              >
                <option value="">Not specified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </SelectField>
              <InputField
                label="Date of birth"
                type="date"
                max={getTodayISO()}
                value={formState.dateOfBirth}
                onChange={(e) => setFormState((s) => ({ ...s, dateOfBirth: e.target.value }))}
                hint="Optional"
              />
            </div>
          </div>

          {/* Academic Placement */}
          <div className="pt-3 border-t border-slate-100 space-y-4">
            <p className="text-xs font-semibold text-slate-500">Academic placement</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <SelectField
                label="Class / Training group"
                value={formState.classId}
                onChange={(e) => setFormState((s) => ({ ...s, classId: e.target.value }))}
                required
              >
                <option value="" disabled>
                  Select class
                </option>
                {classes
                  .filter((c) => c.status === 'Active' || c.id === editingStudent?.classId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.status === 'Inactive' ? ' (Archived)' : ''}
                    </option>
                  ))}
              </SelectField>

              <SelectField
                label="Academic session"
                value={formState.sessionId}
                onChange={(e) => setFormState((s) => ({ ...s, sessionId: e.target.value }))}
                required
              >
                <option value="" disabled>
                  Select session
                </option>
                {sessions
                  .filter((s) => !s.isArchived || s.id === editingStudent?.sessionId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.isActive ? ' (Active)' : s.isArchived ? ' (Archived)' : ''}
                    </option>
                  ))}
              </SelectField>

              <SelectField
                label="Student status"
                value={formState.status}
                onChange={(e) => setFormState((s) => ({ ...s, status: e.target.value as RecordStatus }))}
                required
              >
                <option value="Active">Active</option>
                <option value="Inactive">Archived</option>
              </SelectField>
            </div>
          </div>

          {/* Parent / Guardian Contact */}
          <div className="pt-3 border-t border-slate-100 space-y-4">
            <p className="text-xs font-semibold text-slate-500">Parent or guardian information</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField
                label="Parent / Guardian name"
                value={formState.guardianName}
                onChange={(e) => setFormState((s) => ({ ...s, guardianName: e.target.value }))}
                placeholder="e.g. Mrs. Folake Adeyemi"
                required
              />
              <InputField
                label="Phone number"
                type="tel"
                value={formState.phone}
                onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
                placeholder="+234 803 000 0000"
                required
              />
            </div>

            <InputField
              label="Parent / Guardian email"
              type="email"
              value={formState.email}
              onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
              placeholder="Optional — e.g. guardian@example.com"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingStudent ? 'Save changes' : 'Register student'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Archive / Restore / Delete Confirmation */}
      <ConfirmDialog
        open={!!confirmTarget}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmAction}
        loading={confirmLoading}
        danger={confirmTarget?.mode === 'delete'}
        confirmLabel={
          confirmTarget?.mode === 'archive'
            ? 'Archive student'
            : confirmTarget?.mode === 'restore'
              ? 'Restore student'
              : 'Delete student'
        }
        title={
          confirmTarget?.mode === 'archive'
            ? 'Archive student record?'
            : confirmTarget?.mode === 'restore'
              ? 'Restore student record?'
              : 'Delete student record?'
        }
        message={
          confirmTarget?.mode === 'archive'
            ? `Archiving ${fullNameOf(confirmTarget.student)} marks them Inactive while safely preserving all academic, fee, payment, and receipt history.`
            : confirmTarget?.mode === 'restore'
              ? `Restoring ${fullNameOf(confirmTarget.student)} marks them Active again in their assigned class.`
              : confirmTarget
                ? `Are you sure you want to permanently delete ${fullNameOf(confirmTarget.student)}? This student has no financial records. This action cannot be undone.`
                : ''
        }
      />
    </>
  );

  // Full Student Details View
  if (viewingStudent) {
    return (
      <>
        <StudentDetailsView
          student={viewingStudent}
          onBack={() => setViewingStudentId(null)}
          onEdit={(st) => openEditModal(st)}
          onArchiveToggle={(st) =>
            setConfirmTarget({
              student: st,
              mode: st.status === 'Active' ? 'archive' : 'restore',
            })
          }
        />
        {renderModals()}
      </>
    );
  }

  return (
    <div>
      <PageIntro
        title="Students"
        description={
          canEdit
            ? 'Register, manage, search, and archive students with complete academic and financial profiles.'
            : 'Browse student records and class assignments. (Read-only view)'
        }
        actions={
          canEdit ? (
            <Button onClick={openAddModal}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add student
            </Button>
          ) : undefined
        }
      />

      {/* Summary KPIs */}
      <div className={`grid grid-cols-2 ${isBursarOrAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-4 mb-6`}>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total students</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {students.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active students</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
            {activeCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Archived students</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-600 mt-1">
            {archivedCount}
          </p>
        </div>
        {isBursarOrAdmin && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">With pending balance</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#B45309] mt-1">
              {owingCount}
            </p>
          </div>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-5 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, admission no., guardian, or phone..."
              aria-label="Search students"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2.5">
            <select
              aria-label="Filter by class"
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setPreselectedClassFilter(e.target.value === 'all' ? '' : e.target.value);
              }}
              className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.status === 'Inactive' ? ' (Archived)' : ''}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by academic session"
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.isActive ? ' (Active)' : s.isArchived ? ' (Archived)' : ''}
                </option>
              ))}
            </select>

            {isBursarOrAdmin && (
              <select
                aria-label="Filter by payment status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
                className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All fee statuses</option>
                <option value="Paid">Fully Paid</option>
                <option value="Partial">Partially Paid</option>
                <option value="Unpaid">Unpaid</option>
              </select>
            )}

            <select
              aria-label="Filter by record status"
              value={recordFilter}
              onChange={(e) => setRecordFilter(e.target.value as 'all' | RecordStatus)}
              className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">Active &amp; Archived</option>
              <option value="Active">Active only</option>
              <option value="Inactive">Archived only</option>
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
            <span>
              Showing <strong className="text-slate-800">{filtered.length}</strong> matching{' '}
              {filtered.length === 1 ? 'student' : 'students'}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Clear all filters
            </button>
          </div>
        )}
      </div>

      {/* Table / Mobile Cards */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No matching students found"
            description={
              students.length === 0
                ? 'Register your first student to automatically generate an admission number and track records.'
                : 'Try adjusting your search or filter selections.'
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : canEdit ? (
                <Button onClick={openAddModal}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add student
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Session</th>
                    {isStaff ? (
                      <>
                        <th className="px-4 py-3">Guardian</th>
                        <th className="px-4 py-3">Phone</th>
                      </>
                    ) : (
                      <>
                        <th className="px-4 py-3 text-right">Fee due</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Balance</th>
                        <th className="px-4 py-3">Fee status</th>
                      </>
                    )}
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginated.map((item) => {
                    const hasFinance = hasFinancialRecords(item.student.id);
                    const ses = getSessionById(item.student.sessionId);
                    return (
                      <tr
                        key={item.student.id}
                        className={`hover:bg-slate-50/70 transition-colors ${
                          item.student.status === 'Inactive' ? 'bg-slate-50/40' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={() => setViewingStudentId(item.student.id)}
                            className="text-left group cursor-pointer"
                          >
                            <p className="font-semibold text-slate-900 group-hover:text-[#174B87] whitespace-nowrap">
                              {fullNameOf(item.student)}
                            </p>
                            <p className="text-xs font-mono text-slate-500 tabular-nums">
                              {item.student.studentCode}
                            </p>
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                          {item.className}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 text-xs whitespace-nowrap">
                          {ses?.name || '—'}
                        </td>
                        {isStaff ? (
                          <>
                            <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                              {item.student.guardianName || '—'}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                              {item.student.phone || '—'}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {formatCurrency(item.totalFee, settings.currency)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#15803D] font-medium whitespace-nowrap">
                              {formatCurrency(item.totalPaid, settings.currency)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {formatCurrency(item.balance, settings.currency)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <PaymentStatusText status={item.status} />
                            </td>
                          </>
                        )}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <RecordStatusText status={item.student.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingStudentId(item.student.id)}
                              aria-label={`View profile for ${fullNameOf(item.student)}`}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#174B87] cursor-pointer"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(item.student)}
                                  aria-label={`Edit ${fullNameOf(item.student)}`}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                {item.student.status === 'Inactive' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmTarget({ student: item.student, mode: 'restore' })
                                    }
                                    aria-label={`Restore ${fullNameOf(item.student)}`}
                                    className="p-1.5 rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-[#15803D] cursor-pointer"
                                  >
                                    <RotateCcw className="h-4 w-4" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmTarget({ student: item.student, mode: 'archive' })
                                    }
                                    aria-label={`Archive ${fullNameOf(item.student)}`}
                                    className="p-1.5 rounded-lg text-slate-500 hover:bg-amber-50 hover:text-[#B45309] cursor-pointer"
                                  >
                                    <Archive className="h-4 w-4" />
                                  </button>
                                )}
                                {!hasFinance && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmTarget({ student: item.student, mode: 'delete' })
                                    }
                                    aria-label={`Delete ${fullNameOf(item.student)}`}
                                    className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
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

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {paginated.map((item) => (
                <div key={item.student.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {fullNameOf(item.student)}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        <span className="font-mono tabular-nums">{item.student.studentCode}</span> ·{' '}
                        {item.className}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {getSessionById(item.student.sessionId)?.name || '—'}
                      </p>
                    </div>
                    {isBursarOrAdmin ? (
                      <PaymentStatusText status={item.status} />
                    ) : (
                      <RecordStatusText status={item.student.status} />
                    )}
                  </div>
                  {isBursarOrAdmin ? (
                    <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-100 text-xs">
                      <div>
                        <p className="text-slate-500">Fee due</p>
                        <p className="font-mono tabular-nums font-medium text-slate-800 mt-0.5">
                          {formatCurrency(item.totalFee, settings.currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Paid</p>
                        <p className="font-mono tabular-nums font-medium text-[#15803D] mt-0.5">
                          {formatCurrency(item.totalPaid, settings.currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Balance</p>
                        <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {formatCurrency(item.balance, settings.currency)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                      <span className="font-medium text-slate-700">Guardian:</span>{' '}
                      {item.student.guardianName || '—'} · {item.student.phone || 'No phone'}
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-3">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1"
                      onClick={() => setViewingStudentId(item.student.id)}
                    >
                      View profile
                    </Button>
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openEditModal(item.student)}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination Bar */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Showing{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {startIndex + 1}–{Math.min(startIndex + pageSize, filtered.length)}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {filtered.length}
                  </strong>{' '}
                  {filtered.length === 1 ? 'student' : 'students'}
                </span>
                <label className="inline-flex items-center gap-1.5">
                  <span>Rows:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="Rows per page"
                    className="px-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  aria-label="Previous page"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Prev
                </button>
                <span className="px-2.5 font-mono tabular-nums text-slate-700">
                  Page <strong>{safePage}</strong> / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  aria-label="Next page"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {renderModals()}
    </div>
  );
}
