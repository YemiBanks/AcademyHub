import React, { useMemo, useState } from 'react';
import {
  Archive,
  CalendarRange,
  CheckCircle2,
  Clock,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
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
import { AcademicSession, AcademicTerm, TermType } from '../types';
import { formatDate } from '../utils/format';

const TERM_TYPES: TermType[] = ['First Term', 'Second Term', 'Third Term', 'Custom'];

type SessionStatusFilter = 'all' | 'active' | 'inactive' | 'archived';

export function AcademicSessionsPage() {
  const {
    sessions,
    terms,
    classes,
    students,
    payments,
    addSession,
    updateSession,
    archiveSession,
    setDefaultSession,
    addTerm,
    updateTerm,
    setDefaultTerm,
    canManageSchool,
    isSchoolSuspended,
  } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>('all');
  const [viewMode, setViewMode] = useState<'detailed' | 'table'>('detailed');

  // Session create/edit modal state
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<AcademicSession | null>(null);
  const [sesName, setSesName] = useState('');
  const [sesDescription, setSesDescription] = useState('');
  const [sesStart, setSesStart] = useState('');
  const [sesEnd, setSesEnd] = useState('');
  const [sesActive, setSesActive] = useState(false);
  const [sesSeedTerms, setSesSeedTerms] = useState(true);
  const [sesError, setSesError] = useState('');

  // Term create/edit modal state
  const [termModalOpen, setTermModalOpen] = useState(false);
  const [termTargetSessionId, setTermTargetSessionId] = useState<string | null>(null);
  const [editingTerm, setEditingTerm] = useState<AcademicTerm | null>(null);
  const [termType, setTermType] = useState<TermType>('First Term');
  const [termName, setTermName] = useState('First Term');
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');
  const [termActivateNow, setTermActivateNow] = useState(false);
  const [termError, setTermError] = useState('');

  // Confirm dialogs
  const [confirmSessionArchive, setConfirmSessionArchive] = useState<{
    session: AcademicSession;
    archive: boolean;
  } | null>(null);
  const [confirmActivateSession, setConfirmActivateSession] = useState<AcademicSession | null>(null);
  const [confirmActivateTerm, setConfirmActivateTerm] = useState<AcademicTerm | null>(null);

  const [saving, setSaving] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const canEdit = canManageSchool && !isSchoolSuspended;

  const activeSession = useMemo(() => sessions.find((s) => s.isActive) || null, [sessions]);
  const activeTerm = useMemo(() => terms.find((t) => t.isActive) || null, [terms]);
  const archivedCount = useMemo(() => sessions.filter((s) => s.isArchived).length, [sessions]);

  const sortedTermsForSession = (sessionId: string) =>
    terms
      .filter((t) => t.sessionId === sessionId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.startDate.localeCompare(b.startDate));

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions
      .filter((session) => {
        if (statusFilter === 'active' && !session.isActive) return false;
        if (statusFilter === 'archived' && !session.isArchived) return false;
        if (statusFilter === 'inactive' && (session.isActive || session.isArchived)) return false;

        if (q) {
          const sesTerms = terms.filter((t) => t.sessionId === session.id);
          const matchesSession =
            session.name.toLowerCase().includes(q) ||
            session.description.toLowerCase().includes(q);
          const matchesTerm = sesTerms.some((t) => t.name.toLowerCase().includes(q));
          if (!matchesSession && !matchesTerm) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
        return b.startDate.localeCompare(a.startDate);
      });
  }, [search, sessions, statusFilter, terms]);

  const openAddSession = () => {
    setEditingSession(null);
    setSesName('');
    setSesDescription('');
    setSesStart('');
    setSesEnd('');
    setSesActive(sessions.length === 0);
    setSesSeedTerms(true);
    setSesError('');
    setSessionModalOpen(true);
  };

  const openEditSession = (session: AcademicSession) => {
    setEditingSession(session);
    setSesName(session.name);
    setSesDescription(session.description || '');
    setSesStart(session.startDate);
    setSesEnd(session.endDate);
    setSesActive(session.isActive);
    setSesSeedTerms(false);
    setSesError('');
    setSessionModalOpen(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSesError('');

    const trimmedName = sesName.trim();
    if (!trimmedName) {
      setSesError('Academic session name is required (e.g. 2026/2027 Academic Session).');
      return;
    }
    if (!sesStart || !sesEnd || sesStart >= sesEnd) {
      setSesError('End date must be after the start date.');
      return;
    }

    const duplicate = sessions.find(
      (s) =>
        s.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
        (!editingSession || s.id !== editingSession.id)
    );
    if (duplicate) {
      setSesError(`An academic session named "${trimmedName}" already exists.`);
      return;
    }

    setSaving(true);
    try {
      if (editingSession) {
        const res = await updateSession(editingSession.id, {
          name: trimmedName,
          description: sesDescription.trim(),
          startDate: sesStart,
          endDate: sesEnd,
        });
        if (!res.ok) {
          setSesError(res.error || 'Could not update academic session.');
          return;
        }
      } else {
        const res = await addSession(trimmedName, sesStart, sesEnd, sesActive, {
          description: sesDescription.trim(),
          seedStandardTerms: sesSeedTerms,
        });
        if (!res.ok) {
          setSesError(res.error || 'Could not create academic session.');
          return;
        }
      }
      setSessionModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openAddTerm = (session: AcademicSession) => {
    const existingTypes = new Set(
      terms.filter((t) => t.sessionId === session.id).map((t) => t.termType)
    );
    const suggestedType: TermType = !existingTypes.has('First Term')
      ? 'First Term'
      : !existingTypes.has('Second Term')
        ? 'Second Term'
        : !existingTypes.has('Third Term')
          ? 'Third Term'
          : 'Custom';

    setEditingTerm(null);
    setTermTargetSessionId(session.id);
    setTermType(suggestedType);
    setTermName(suggestedType === 'Custom' ? '' : suggestedType);
    setTermStart(session.startDate);
    setTermEnd(session.endDate);
    setTermActivateNow(false);
    setTermError('');
    setTermModalOpen(true);
  };

  const openEditTerm = (term: AcademicTerm) => {
    setEditingTerm(term);
    setTermTargetSessionId(term.sessionId);
    setTermType(term.termType);
    setTermName(term.name);
    setTermStart(term.startDate);
    setTermEnd(term.endDate);
    setTermActivateNow(false);
    setTermError('');
    setTermModalOpen(true);
  };

  const handleTermTypeChange = (nextType: TermType) => {
    setTermType(nextType);
    if (nextType !== 'Custom') {
      setTermName(nextType);
    } else if (
      termName === 'First Term' ||
      termName === 'Second Term' ||
      termName === 'Third Term'
    ) {
      setTermName('');
    }
  };

  const handleSaveTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termTargetSessionId) return;
    setTermError('');

    const trimmedName = termName.trim();
    if (!trimmedName) {
      setTermError('Term name is required.');
      return;
    }
    if (!termStart || !termEnd || termStart >= termEnd) {
      setTermError('End date must be after the start date.');
      return;
    }

    const duplicate = terms.find(
      (t) =>
        t.sessionId === termTargetSessionId &&
        t.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
        (!editingTerm || t.id !== editingTerm.id)
    );
    if (duplicate) {
      setTermError(`A term named "${trimmedName}" already exists in this academic session.`);
      return;
    }

    setSaving(true);
    try {
      if (editingTerm) {
        const res = await updateTerm(editingTerm.id, {
          name: trimmedName,
          termType,
          startDate: termStart,
          endDate: termEnd,
        });
        if (!res.ok) {
          setTermError(res.error || 'Could not update term.');
          return;
        }
      } else {
        const res = await addTerm(termTargetSessionId, trimmedName, termStart, termEnd, {
          termType,
          setActive: termActivateNow,
        });
        if (!res.ok) {
          setTermError(res.error || 'Could not add term.');
          return;
        }
      }
      setTermModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!confirmSessionArchive) return;
    setConfirmLoading(true);
    try {
      await archiveSession(confirmSessionArchive.session.id, confirmSessionArchive.archive);
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleConfirmActivateSession = async () => {
    if (!confirmActivateSession) return;
    setConfirmLoading(true);
    try {
      await setDefaultSession(confirmActivateSession.id);
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleConfirmActivateTerm = async () => {
    if (!confirmActivateTerm) return;
    setConfirmLoading(true);
    try {
      await setDefaultTerm(confirmActivateTerm.id);
    } finally {
      setConfirmLoading(false);
    }
  };

  const renderSessionStatus = (session: AcademicSession) => {
    if (session.isActive) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Active
        </span>
      );
    }
    if (session.isArchived) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
          <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Archived
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#174B87] whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Inactive
      </span>
    );
  };

  const targetSessionForTerm = sessions.find((s) => s.id === termTargetSessionId);

  return (
    <div>
      <PageIntro
        title="Academic Sessions & Terms"
        description={
          canEdit
            ? 'Create, edit, activate, and archive academic sessions and terms. All historical records stay preserved.'
            : 'Browse configured academic sessions, terms, and historical payment counts. (Read-only view)'
        }
        actions={
          canEdit ? (
            <Button onClick={openAddSession}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New session
            </Button>
          ) : undefined
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total sessions</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {sessions.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active session</p>
          <p className="text-base font-bold text-[#174B87] mt-1.5 truncate">
            {activeSession ? activeSession.name : 'None active'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active term</p>
          <p className="text-base font-bold text-[#15803D] mt-1.5 truncate">
            {activeTerm ? activeTerm.name : 'None active'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Archived sessions</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-700 mt-1">
            {archivedCount}
          </p>
        </div>
      </div>

      {/* Search, Filter & View Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sessions or terms..."
              aria-label="Search academic sessions or terms"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SessionStatusFilter)}
            aria-label="Filter sessions by status"
            className="min-h-[40px] px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive (ready)</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setViewMode('detailed')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'detailed'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            Detailed
          </button>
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
        </div>
      </div>

      {/* Results */}
      {filteredSessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            icon={<CalendarRange className="h-6 w-6" />}
            title="No academic sessions found"
            description={
              sessions.length === 0
                ? 'Create your first academic session (e.g. 2026/2027 Academic Session) to begin organising terms, classes, and fees.'
                : 'No sessions match your current search or status filter.'
            }
            action={
              sessions.length === 0 && canEdit ? (
                <Button onClick={openAddSession}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create first session
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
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
                  <th className="px-5 py-3">Academic session</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3 text-right">Terms</th>
                  <th className="px-4 py-3 text-right">Classes</th>
                  <th className="px-4 py-3 text-right">Payments</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSessions.map((session) => {
                  const sesTerms = sortedTermsForSession(session.id);
                  const sesClasses = classes.filter((c) => c.sessionId === session.id).length;
                  const sesPayments = payments.filter((p) => p.sessionId === session.id).length;

                  return (
                    <tr
                      key={session.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        session.isArchived ? 'bg-slate-50/40' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900 whitespace-nowrap">
                          {session.name}
                        </p>
                        {session.description && (
                          <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">
                            {session.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDate(session.startDate)} – {formatDate(session.endDate)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {sesTerms.length}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {sesClasses}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {sesPayments}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {renderSessionStatus(session)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewMode('detailed')}
                            className="px-2.5 py-1 text-xs font-semibold text-[#174B87] hover:bg-blue-50 rounded-md cursor-pointer"
                          >
                            View terms
                          </button>
                          {canEdit && (
                            <>
                              {!session.isActive && !session.isArchived && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmActivateSession(session)}
                                  className="px-2.5 py-1 text-xs font-semibold text-[#15803D] hover:bg-emerald-50 rounded-md cursor-pointer"
                                >
                                  Activate
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditSession(session)}
                                aria-label={`Edit ${session.name}`}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              {!session.isActive && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmSessionArchive({
                                      session,
                                      archive: !session.isArchived,
                                    })
                                  }
                                  aria-label={
                                    session.isArchived
                                      ? `Restore ${session.name}`
                                      : `Archive ${session.name}`
                                  }
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  {session.isArchived ? (
                                    <RotateCcw className="h-4 w-4" />
                                  ) : (
                                    <Archive className="h-4 w-4" />
                                  )}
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
        </div>
      ) : (
        <div className="space-y-5">
          {filteredSessions.map((session) => {
            const sessionTerms = sortedTermsForSession(session.id);
            const sessionPaymentCount = payments.filter((p) => p.sessionId === session.id).length;
            const sessionClassCount = classes.filter((c) => c.sessionId === session.id).length;
            const sessionStudentCount = students.filter((s) => s.sessionId === session.id).length;

            return (
              <section
                key={session.id}
                className={`bg-white border rounded-xl overflow-hidden ${
                  session.isActive
                    ? 'border-[#174B87]/35'
                    : session.isArchived
                      ? 'border-slate-200 bg-slate-50/30'
                      : 'border-slate-200'
                }`}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${
                        session.isActive
                          ? 'bg-[#174B87] text-white'
                          : session.isArchived
                            ? 'bg-slate-200 text-slate-500'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <CalendarRange className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-lg font-bold text-slate-900">{session.name}</h2>
                        {renderSessionStatus(session)}
                      </div>
                      {session.description && (
                        <p className="text-xs text-slate-600 mt-0.5">{session.description}</p>
                      )}
                      <p className="text-xs text-slate-500 mt-1">
                        <span className="font-mono tabular-nums">
                          {formatDate(session.startDate)} – {formatDate(session.endDate)}
                        </span>
                        {' · '}
                        <span className="font-mono tabular-nums">{sessionClassCount}</span> classes
                        {' · '}
                        <span className="font-mono tabular-nums">{sessionStudentCount}</span> students
                        {' · '}
                        <span className="font-mono tabular-nums">{sessionPaymentCount}</span> payments
                      </p>
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!session.isActive && !session.isArchived && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmActivateSession(session)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                          Set active
                        </Button>
                      )}
                      {!session.isArchived && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openAddTerm(session)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Add term
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditSession(session)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      {!session.isActive && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setConfirmSessionArchive({
                              session,
                              archive: !session.isArchived,
                            })
                          }
                        >
                          {session.isArchived ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Restore
                            </>
                          ) : (
                            <>
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                              Archive
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-100 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 sm:px-6 py-2.5">Term / Training period</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5">Start date</th>
                        <th className="px-4 py-2.5">End date</th>
                        <th className="px-4 py-2.5 text-right">Payments</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-5 sm:px-6 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sessionTerms.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-6 text-center text-slate-500 text-sm">
                            No terms configured yet for this session.
                          </td>
                        </tr>
                      ) : (
                        sessionTerms.map((term) => {
                          const termPayments = payments.filter((p) => p.termId === term.id).length;
                          return (
                            <tr key={term.id} className="hover:bg-slate-50/70">
                              <td className="px-5 sm:px-6 py-3 font-medium text-slate-900 whitespace-nowrap">
                                {term.name}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                                {term.termType}
                              </td>
                              <td className="px-4 py-3 text-slate-600 font-mono text-xs tabular-nums whitespace-nowrap">
                                {formatDate(term.startDate)}
                              </td>
                              <td className="px-4 py-3 text-slate-600 font-mono text-xs tabular-nums whitespace-nowrap">
                                {formatDate(term.endDate)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {termPayments}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                {term.isActive ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Active term
                                  </span>
                                ) : session.isArchived ? (
                                  <span className="text-xs text-slate-400">Archived</span>
                                ) : (
                                  <span className="text-xs text-slate-500">Inactive</span>
                                )}
                              </td>
                              <td className="px-5 sm:px-6 py-3 text-right whitespace-nowrap">
                                {canEdit ? (
                                  <div className="inline-flex items-center gap-2">
                                    {!term.isActive && !session.isArchived && (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmActivateTerm(term)}
                                        className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                                      >
                                        Set active
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openEditTerm(term)}
                                      aria-label={`Edit ${term.name}`}
                                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Create / Edit Session Modal */}
      <Modal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title={editingSession ? `Edit ${editingSession.name}` : 'Create academic session'}
        description="Previous sessions, classes, fee structures, payments, and receipts are always preserved."
        size="md"
      >
        <form onSubmit={handleSaveSession} className="space-y-4" noValidate>
          {sesError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
              {sesError}
            </div>
          )}
          <InputField
            label="Session name"
            value={sesName}
            onChange={(e) => setSesName(e.target.value)}
            placeholder="e.g. 2026/2027 Academic Session"
            required
          />
          <InputField
            label="Description"
            value={sesDescription}
            onChange={(e) => setSesDescription(e.target.value)}
            placeholder="Optional notes (e.g. Regular school calendar)"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField
              label="Start date"
              type="date"
              value={sesStart}
              onChange={(e) => setSesStart(e.target.value)}
              required
            />
            <InputField
              label="End date"
              type="date"
              value={sesEnd}
              onChange={(e) => setSesEnd(e.target.value)}
              required
            />
          </div>

          {!editingSession && (
            <div className="space-y-2.5 pt-2">
              <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sesSeedTerms}
                  onChange={(e) => setSesSeedTerms(e.target.checked)}
                  className="h-4 w-4 mt-0.5 accent-[#174B87]"
                />
                <span>
                  Automatically create <strong>First Term</strong>, <strong>Second Term</strong>,
                  and <strong>Third Term</strong> (dates can be edited anytime)
                </span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sesActive}
                  onChange={(e) => setSesActive(e.target.checked)}
                  className="h-4 w-4 accent-[#174B87]"
                />
                Set as the active academic session immediately
              </label>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setSessionModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingSession ? 'Save changes' : 'Create session'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Term Modal */}
      <Modal
        open={termModalOpen}
        onClose={() => setTermModalOpen(false)}
        title={editingTerm ? `Edit ${editingTerm.name}` : 'Add term or training period'}
        description={
          targetSessionForTerm
            ? `Session: ${targetSessionForTerm.name}. Choose a standard term or create a custom cohort.`
            : 'Choose a standard term or create a custom cohort.'
        }
        size="md"
      >
        <form onSubmit={handleSaveTerm} className="space-y-4" noValidate>
          {termError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
              {termError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField
              label="Term type"
              value={termType}
              onChange={(e) => handleTermTypeChange(e.target.value as TermType)}
              required
            >
              {TERM_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type === 'Custom' ? 'Custom term / cohort' : type}
                </option>
              ))}
            </SelectField>
            <InputField
              label="Term name"
              value={termName}
              onChange={(e) => setTermName(e.target.value)}
              placeholder={termType === 'Custom' ? 'e.g. Summer Bootcamp' : termType}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField
              label="Start date"
              type="date"
              value={termStart}
              onChange={(e) => setTermStart(e.target.value)}
              required
            />
            <InputField
              label="End date"
              type="date"
              value={termEnd}
              onChange={(e) => setTermEnd(e.target.value)}
              required
            />
          </div>

          {!editingTerm && targetSessionForTerm && !targetSessionForTerm.isArchived && (
            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={termActivateNow}
                onChange={(e) => setTermActivateNow(e.target.checked)}
                className="h-4 w-4 accent-[#174B87]"
              />
              Set as the active term immediately
            </label>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setTermModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingTerm ? 'Save changes' : 'Add term'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Archive / Restore Session */}
      <ConfirmDialog
        open={!!confirmSessionArchive}
        onClose={() => setConfirmSessionArchive(null)}
        onConfirm={handleConfirmArchive}
        loading={confirmLoading}
        danger={!!confirmSessionArchive?.archive}
        confirmLabel={confirmSessionArchive?.archive ? 'Archive session' : 'Restore session'}
        title={
          confirmSessionArchive?.archive
            ? `Archive ${confirmSessionArchive.session.name}?`
            : `Restore ${confirmSessionArchive?.session.name || 'session'}?`
        }
        message={
          confirmSessionArchive?.archive
            ? `Archiving "${confirmSessionArchive.session.name}" marks it as a past session. All terms, classes, student records, fee structures, payments, and receipts will remain safely preserved and available for reporting.`
            : `Restoring "${confirmSessionArchive?.session.name}" makes it available again for updates and activation.`
        }
      />

      {/* Confirm Activate Session */}
      <ConfirmDialog
        open={!!confirmActivateSession}
        onClose={() => setConfirmActivateSession(null)}
        onConfirm={handleConfirmActivateSession}
        loading={confirmLoading}
        danger={false}
        confirmLabel="Activate session"
        title={`Switch active session to ${confirmActivateSession?.name || ''}?`}
        message={`This sets "${confirmActivateSession?.name}" (and its first term) as your school's default active academic period. Previous sessions and all their financial records remain preserved and viewable.`}
      />

      {/* Confirm Activate Term */}
      <ConfirmDialog
        open={!!confirmActivateTerm}
        onClose={() => setConfirmActivateTerm(null)}
        onConfirm={handleConfirmActivateTerm}
        loading={confirmLoading}
        danger={false}
        confirmLabel="Activate term"
        title={`Activate ${confirmActivateTerm?.name || ''}?`}
        message={(() => {
          if (!confirmActivateTerm) return '';
          const parentSession = sessions.find((s) => s.id === confirmActivateTerm.sessionId);
          return `This sets "${confirmActivateTerm.name}"${parentSession ? ` in ${parentSession.name}` : ''} as the current active term for fee collection and dashboard summaries. All earlier records stay intact.`;
        })()}
      />
    </div>
  );
}
