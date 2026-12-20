import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { extractErrorMessage, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  acceptStaffInvitation,
  activateTermRpc,
  archiveAcademicSessionRpc,
  archiveStudentRpc,
  assignFeeStructureToStudentsRpc,
  checkPendingInvitation,
  createAcademicSession,
  createAcademicTerm,
  createSchoolClass,
  deleteFeeStructureInDb,
  deleteOrArchiveStudentInDb,
  fetchPlatformOverview,
  inviteStaffMember,
  loadSchoolWorkspace,
  manageSchoolStaffRpc,
  onboardSchoolAndAdmin,
  recordFeeAdjustmentRpc,
  recordStudentPaymentRpc,
  registerStudentRpc,
  removeSchoolLogo,
  reverseStudentPaymentRpc,
  revokeStaffInvitation,
  saveFeeStructureWithItemsRpc,
  setActiveSessionRpc,
  updateAcademicSessionInDb,
  updateAcademicTermInDb,
  updateSchoolClass,
  updateSchoolSettingsInDb,
  updateSchoolStatusRpc,
  updateStudentInDb,
  uploadSchoolLogo,
} from '../services/academyService';
import {
  AcademicSession,
  AcademicTerm,
  FeeAdjustment,
  FeeAdjustmentDirection,
  FeeAdjustmentType,
  FeeStructure,
  InstitutionType,
  NotificationItem,
  PaymentMethod,
  PaymentRecord,
  PaymentReversal,
  PaymentStatus,
  PaymentTab,
  PlatformOverview,
  Profile,
  ReceiptRecord,
  RoutePath,
  School,
  SchoolClass,
  SchoolSettings,
  SchoolStatus,
  StaffInvitation,
  StaffRole,
  Student,
  StudentFeeAssignment,
  StudentFinancialSummary,
  TermType,
  ToastMessage,
  UserAccount,
  UserRole,
  getDefaultRouteForRole,
  getRoleLabel,
} from '../types';
import { formatCurrency, fromMinorUnits, getTodayISO, subtractMoney, sumMoney, toMinorUnits } from '../utils/format';

const VALID_ROUTES: RoutePath[] = [
  '/',
  '/login',
  '/register',
  '/reset-password',
  '/platform',
  '/dashboard',
  '/students',
  '/classes',
  '/sessions',
  '/fee-structures',
  '/payments',
  '/receipts',
  '/reports',
  '/settings',
];

const PUBLIC_ROUTES: RoutePath[] = ['/', '/login', '/register', '/reset-password'];

const DEFAULT_EMPTY_SETTINGS: SchoolSettings = {
  schoolName: 'AcademyHub',
  schoolMotto: '',
  schoolAddress: '',
  schoolPhone: '',
  secondaryPhone: '',
  schoolEmail: '',
  schoolWebsite: '',
  contactPersonName: '',
  currency: 'NGN',
  adminName: '',
  adminEmail: '',
  adminRole: 'School Administrator',
  institutionType: 'Private School',
  logoUrl: null,
  logoStoragePath: null,
  receiptTitle: 'School Fee Payment Receipt',
  receiptSignatory: 'Authorised Bursar / Admin',
  receiptFooterNote:
    'Thank you for your prompt payment. Please retain this receipt for your financial records.',
  receiptPrefix: 'ACH-RCP',
  studentIdPrefix: 'ACH-2026',
};

function parseHashRoute(): RoutePath {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const path = raw.split('?')[0] as RoutePath;
  return VALID_ROUTES.includes(path) ? path : '/';
}

type ActionResult<T = object> = { ok: boolean; error?: string } & T;

interface AppContextValue {
  supabaseConfigured: boolean;
  authLoading: boolean;
  dataLoading: boolean;
  dataError: string | null;
  authError: string | null;
  clearAuthError: () => void;
  isRecoverySession: boolean;
  needsSchoolOnboarding: boolean;
  pendingInvitation: StaffInvitation | null;
  authEmail: string;
  refreshWorkspace: () => Promise<void>;

  role: UserRole | null;
  isSuperAdmin: boolean;
  isSchoolAdmin: boolean;
  isBursarOrAdmin: boolean;
  isStaff: boolean;
  canManageSchool: boolean;
  isSchoolSuspended: boolean;

  route: RoutePath;
  navigate: (
    path: RoutePath,
    options?: { paymentTab?: PaymentTab; receiptId?: string; studentId?: string; classFilter?: string }
  ) => void;
  paymentTab: PaymentTab;
  setPaymentTab: (tab: PaymentTab) => void;
  selectedReceiptId: string | null;
  setSelectedReceiptId: (id: string | null) => void;
  selectedStudentId: string | null;
  setSelectedStudentId: (id: string | null) => void;
  preselectedClassFilter: string;
  setPreselectedClassFilter: (classId: string) => void;

  user: UserAccount | null;
  school: School | null;
  profile: Profile | null;
  login: (email: string, password: string) => Promise<ActionResult<{ redirectTo?: RoutePath }>>;
  register: (payload: {
    fullName: string;
    schoolName: string;
    institutionType: InstitutionType;
    email: string;
    password: string;
  }) => Promise<ActionResult<{ confirmationRequired?: boolean; joinedViaInvite?: boolean }>>;
  completeOnboarding: (payload: {
    fullName: string;
    schoolName: string;
    institutionType: InstitutionType;
  }) => Promise<ActionResult>;
  acceptInvitation: (fullName?: string) => Promise<ActionResult>;
  requestPasswordReset: (email: string) => Promise<ActionResult>;
  updatePassword: (newPassword: string) => Promise<ActionResult>;
  logout: () => Promise<void>;

  staffMembers: Profile[];
  staffInvitations: StaffInvitation[];
  inviteStaff: (payload: { email: string; fullName: string; role: StaffRole }) => Promise<ActionResult>;
  revokeInvite: (invitationId: string) => Promise<ActionResult>;
  updateStaffMember: (profileId: string, role: StaffRole, isActive: boolean) => Promise<ActionResult>;

  platformOverview: PlatformOverview | null;
  platformLoading: boolean;
  refreshPlatform: () => Promise<void>;
  setSchoolStatus: (schoolId: string, status: SchoolStatus) => Promise<ActionResult>;

  settings: SchoolSettings;
  updateSettings: (next: Partial<SchoolSettings>) => Promise<ActionResult>;
  uploadLogo: (file: File) => Promise<ActionResult<{ logoUrl?: string }>>;
  deleteLogo: () => Promise<ActionResult>;

  sessions: AcademicSession[];
  terms: AcademicTerm[];
  activeSessionId: string;
  activeTermId: string;
  setActiveSessionAndTerm: (sessionId: string, termId: string) => void;
  addSession: (
    name: string,
    startDate: string,
    endDate: string,
    setActive?: boolean,
    options?: { description?: string; seedStandardTerms?: boolean }
  ) => Promise<ActionResult>;
  updateSession: (
    sessionId: string,
    payload: { name: string; description?: string; startDate: string; endDate: string }
  ) => Promise<ActionResult>;
  archiveSession: (sessionId: string, archive: boolean) => Promise<ActionResult>;
  setDefaultSession: (sessionId: string) => Promise<ActionResult>;
  addTerm: (
    sessionId: string,
    name: string,
    startDate: string,
    endDate: string,
    options?: { termType?: TermType; setActive?: boolean }
  ) => Promise<ActionResult>;
  updateTerm: (
    termId: string,
    payload: { name: string; termType?: TermType; startDate: string; endDate: string }
  ) => Promise<ActionResult>;
  setDefaultTerm: (termId: string) => Promise<ActionResult>;

  classes: SchoolClass[];
  addClass: (
    payload: Omit<SchoolClass, 'id' | 'schoolId' | 'classCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>
  ) => Promise<ActionResult>;
  updateClass: (
    id: string,
    payload: Partial<
      Omit<SchoolClass, 'id' | 'schoolId' | 'classCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>
    >
  ) => Promise<ActionResult>;
  toggleClassStatus: (id: string) => Promise<ActionResult>;

  feeStructures: FeeStructure[];
  studentFeeAssignments: StudentFeeAssignment[];
  feeAdjustments: FeeAdjustment[];
  saveFeeStructureWithItems: (payload: {
    id?: string | null;
    classId: string;
    sessionId: string;
    termId: string;
    description: string;
    items: Array<{ feeName: string; amount: number; description: string }>;
  }) => Promise<ActionResult<{ feeStructure?: FeeStructure }>>;
  assignFeeStructureToStudents: (
    feeStructureId: string,
    studentIds: string[]
  ) => Promise<ActionResult<{ assignedCount?: number; skippedCount?: number }>>;
  recordFeeAdjustment: (payload: {
    assignmentId: string;
    adjustmentType: FeeAdjustmentType;
    amount: number;
    reason: string;
    direction?: FeeAdjustmentDirection;
  }) => Promise<ActionResult>;
  deleteFeeStructure: (id: string) => Promise<ActionResult>;

  students: Student[];
  addStudent: (
    payload: Omit<Student, 'id' | 'schoolId' | 'studentCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>
  ) => Promise<ActionResult<{ student?: Student }>>;
  updateStudent: (
    id: string,
    payload: Partial<Omit<Student, 'id' | 'schoolId' | 'archivedAt' | 'createdAt' | 'updatedAt'>>
  ) => Promise<ActionResult>;
  archiveStudent: (id: string, archive: boolean) => Promise<ActionResult>;
  deleteOrArchiveStudent: (id: string) => Promise<ActionResult<{ action?: 'deleted' | 'archived' }>>;

  payments: PaymentRecord[];
  paymentReversals: PaymentReversal[];
  receipts: ReceiptRecord[];
  recordPayment: (payload: {
    studentId: string;
    sessionId: string;
    termId: string;
    amountPaid: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    transactionReference: string;
    notes: string;
    idempotencyKey?: string;
  }) => Promise<ActionResult<{ payment?: PaymentRecord; receipt?: ReceiptRecord }>>;
  reversePayment: (paymentId: string, reason: string) => Promise<ActionResult>;

  getStudentFeeAmount: (studentId: string, sessionId?: string, termId?: string) => number;
  getStudentPaidAmount: (studentId: string, sessionId?: string, termId?: string) => number;
  getStudentSummaries: (sessionId?: string, termId?: string) => StudentFinancialSummary[];
  getClassById: (id: string) => SchoolClass | undefined;
  getSessionById: (id: string) => AcademicSession | undefined;
  getTermById: (id: string) => AcademicTerm | undefined;
  getStudentById: (id: string) => Student | undefined;
  getReceiptByPaymentId: (paymentId: string) => ReceiptRecord | undefined;

  notifications: NotificationItem[];
  unreadCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const NOT_CONFIGURED_ERROR =
  'Supabase is not connected yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment variables.';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<RoutePath>(() => parseHashRoute());
  const [paymentTab, setPaymentTab] = useState<PaymentTab>('history');
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [preselectedClassFilter, setPreselectedClassFilter] = useState<string>('all');

  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isRecoverySession, setIsRecoverySession] = useState<boolean>(false);
  const [needsSchoolOnboarding, setNeedsSchoolOnboarding] = useState<boolean>(false);
  const [pendingInvitation, setPendingInvitation] = useState<StaffInvitation | null>(null);
  const deactivatedRef = useRef(false);

  const [school, setSchool] = useState<School | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [activeTermId, setActiveTermId] = useState<string>('');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [studentFeeAssignments, setStudentFeeAssignments] = useState<StudentFeeAssignment[]>([]);
  const [feeAdjustments, setFeeAdjustments] = useState<FeeAdjustment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentReversals, setPaymentReversals] = useState<PaymentReversal[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [staffMembers, setStaffMembers] = useState<Profile[]>([]);
  const [staffInvitations, setStaffInvitations] = useState<StaffInvitation[]>([]);

  const [platformOverview, setPlatformOverview] = useState<PlatformOverview | null>(null);
  const [platformLoading, setPlatformLoading] = useState<boolean>(false);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => new Set());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], title: string, description?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const navigate = useCallback(
    (
      path: RoutePath,
      options?: { paymentTab?: PaymentTab; receiptId?: string; studentId?: string; classFilter?: string }
    ) => {
      if (options?.paymentTab) setPaymentTab(options.paymentTab);
      if (options?.receiptId !== undefined) setSelectedReceiptId(options.receiptId);
      if (options?.studentId !== undefined) setSelectedStudentId(options.studentId);
      if (options?.classFilter !== undefined) setPreselectedClassFilter(options.classFilter);
      if (window.location.hash !== `#${path}`) {
        window.location.hash = `#${path}`;
      }
      setRoute(path);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const clearWorkspace = useCallback(() => {
    setSchool(null);
    setProfile(null);
    setSessions([]);
    setTerms([]);
    setActiveSessionId('');
    setActiveTermId('');
    setClasses([]);
    setFeeStructures([]);
    setStudentFeeAssignments([]);
    setFeeAdjustments([]);
    setStudents([]);
    setPayments([]);
    setPaymentReversals([]);
    setReceipts([]);
    setStaffMembers([]);
    setStaffInvitations([]);
    setPlatformOverview(null);
    setSelectedReceiptId(null);
    setNeedsSchoolOnboarding(false);
    setPendingInvitation(null);
    setDataError(null);
  }, []);

  const refreshPlatform = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setPlatformLoading(true);
    try {
      const overview = await fetchPlatformOverview();
      setPlatformOverview(overview);
    } catch (err) {
      pushToast('error', 'Could not load platform stats', extractErrorMessage(err));
    } finally {
      setPlatformLoading(false);
    }
  }, [pushToast]);

  const loadForUser = useCallback(
    async (userId: string, emailHint = ''): Promise<Profile | null> => {
      if (!isSupabaseConfigured) return null;
      setDataLoading(true);
      setDataError(null);
      try {
        const bundle = await loadSchoolWorkspace(userId);
        if (!bundle) {
          setSchool(null);
          setProfile(null);
          setStaffMembers([]);
          setStaffInvitations([]);
          setPlatformOverview(null);
          if (emailHint) {
            const invite = await checkPendingInvitation(emailHint);
            setPendingInvitation(invite);
          } else {
            setPendingInvitation(null);
          }
          setNeedsSchoolOnboarding(true);
          return null;
        }

        // Enforce active-account check before granting workspace access
        if (!bundle.profile.isActive) {
          const msg =
            'Your account has been deactivated by your school administrator. Please contact your school to restore access.';
          deactivatedRef.current = true;
          setAuthError(msg);
          clearWorkspace();
          if (supabase) await supabase.auth.signOut();
          setAuthUserId(null);
          setAuthEmail('');
          navigate('/login');
          return null;
        }
        deactivatedRef.current = false;

        setNeedsSchoolOnboarding(false);
        setPendingInvitation(null);
        setAuthError(null);
        setSchool(bundle.school);
        setProfile(bundle.profile);
        setSessions(bundle.sessions);
        setTerms(bundle.terms);
        setClasses(bundle.classes);
        setStudents(bundle.students);
        setFeeStructures(bundle.feeStructures);
        setStudentFeeAssignments(bundle.studentFeeAssignments);
        setFeeAdjustments(bundle.feeAdjustments);
        setPayments(bundle.payments);
        setPaymentReversals(bundle.paymentReversals);
        setReceipts(bundle.receipts);
        setStaffMembers(bundle.staffMembers);
        setStaffInvitations(bundle.staffInvitations);

        if (bundle.profile.role === 'super_admin') {
          setPlatformLoading(true);
          try {
            const overview = await fetchPlatformOverview();
            setPlatformOverview(overview);
          } catch (err) {
            setDataError(extractErrorMessage(err, 'Unable to load platform overview.'));
          } finally {
            setPlatformLoading(false);
          }
          return bundle.profile;
        }

        setPlatformOverview(null);

        const defSession = bundle.sessions.find((s) => s.isActive) || bundle.sessions[0];
        const defTerm =
          bundle.terms.find((t) => t.isActive && (!defSession || t.sessionId === defSession.id)) ||
          bundle.terms.find((t) => defSession && t.sessionId === defSession.id) ||
          bundle.terms[0];

        setActiveSessionId((prev) =>
          prev && bundle.sessions.some((s) => s.id === prev) ? prev : defSession?.id || ''
        );
        setActiveTermId((prev) =>
          prev && bundle.terms.some((t) => t.id === prev) ? prev : defTerm?.id || ''
        );
        setSelectedReceiptId((prev) =>
          prev && bundle.payments.some((p) => p.id === prev) ? prev : bundle.payments[0]?.id || null
        );

        return bundle.profile;
      } catch (err) {
        setDataError(extractErrorMessage(err, 'Unable to load school records from Supabase.'));
        return null;
      } finally {
        setDataLoading(false);
      }
    },
    [clearWorkspace, navigate]
  );

  const refreshWorkspace = useCallback(async () => {
    if (authUserId) await loadForUser(authUserId, authEmail);
  }, [authEmail, authUserId, loadForUser]);

  // Listen for real Supabase Auth session state (including PASSWORD_RECOVERY)
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    const hashIndicatesRecovery = window.location.hash.includes('type=recovery');
    if (hashIndicatesRecovery) {
      setIsRecoverySession(true);
      if (window.location.hash !== '#/reset-password') {
        setRoute('/reset-password');
      }
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const uid = data.session?.user?.id || null;
      const email = data.session?.user?.email || '';
      setAuthUserId(uid);
      setAuthEmail(email);
      setAuthLoading(false);
      if (uid && !hashIndicatesRecovery) {
        void loadForUser(uid, email);
      } else if (!uid) {
        clearWorkspace();
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const uid = session?.user?.id || null;
      const email = session?.user?.email || '';

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoverySession(true);
        setAuthUserId(uid);
        setAuthEmail(email);
        setAuthLoading(false);
        navigate('/reset-password');
        return;
      }

      if (event === 'SIGNED_OUT') {
        setIsRecoverySession(false);
        setAuthUserId(null);
        setAuthEmail('');
        setAuthLoading(false);
        clearWorkspace();
        return;
      }

      setAuthUserId(uid);
      setAuthEmail(email);
      setAuthLoading(false);
      if (uid && event !== 'USER_UPDATED') {
        void loadForUser(uid, email);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [clearWorkspace, loadForUser, navigate]);

  // Protect private routes when Supabase is configured and user is signed out
  useEffect(() => {
    if (!isSupabaseConfigured || authLoading) return;
    if (!authUserId && !PUBLIC_ROUTES.includes(route)) {
      navigate('/login');
    }
  }, [authLoading, authUserId, navigate, route]);

  const role: UserRole | null = profile?.role || null;
  const isSuperAdmin = role === 'super_admin';
  const isSchoolAdmin = role === 'school_admin';
  const isBursarOrAdmin = role === 'school_admin' || role === 'bursar';
  const isStaff = role === 'staff';
  const canManageSchool = role === 'school_admin';
  const isSchoolSuspended = school?.status === 'Suspended';

  const user = useMemo<UserAccount | null>(() => {
    if (!profile) return null;
    if (profile.role === 'super_admin') {
      return {
        id: profile.id,
        schoolId: null,
        fullName: profile.fullName,
        email: profile.email,
        role: getRoleLabel(profile.role),
        rawRole: profile.role,
        schoolName: 'AcademyHub Platform',
      };
    }
    if (!school) return null;
    return {
      id: profile.id,
      schoolId: profile.schoolId,
      fullName: profile.fullName,
      email: profile.email,
      role: getRoleLabel(profile.role),
      rawRole: profile.role,
      schoolName: school.schoolName,
    };
  }, [profile, school]);

  const settings = useMemo<SchoolSettings>(() => {
    if (!school) return DEFAULT_EMPTY_SETTINGS;
    return {
      schoolName: school.schoolName,
      schoolMotto: school.schoolMotto,
      schoolAddress: school.schoolAddress,
      schoolPhone: school.schoolPhone,
      secondaryPhone: school.secondaryPhone,
      schoolEmail: school.schoolEmail,
      schoolWebsite: school.schoolWebsite,
      contactPersonName: school.contactPersonName,
      currency: school.currency,
      adminName: profile?.fullName || '',
      adminEmail: profile?.email || '',
      adminRole: user?.role || 'School Administrator',
      institutionType: school.institutionType,
      logoUrl: school.logoUrl,
      logoStoragePath: school.logoStoragePath,
      receiptTitle: school.receiptTitle,
      receiptSignatory: school.receiptSignatory,
      receiptFooterNote: school.receiptFooterNote,
      receiptPrefix: school.receiptPrefix,
      studentIdPrefix: school.studentIdPrefix,
    };
  }, [profile, school, user?.role]);

  const login = useCallback(
    async (email: string, password: string): Promise<ActionResult<{ redirectTo?: RoutePath }>> => {
      if (!supabase) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!email.trim() || !password.trim()) {
        return { ok: false, error: 'Please enter both your email address and password.' };
      }
      setAuthError(null);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) return { ok: false, error: extractErrorMessage(error) };
      if (data.user) {
        setAuthUserId(data.user.id);
        setAuthEmail(data.user.email || email.trim());
        const loadedProfile = await loadForUser(data.user.id, data.user.email || email.trim());
        if (loadedProfile) {
          const targetRoute = getDefaultRouteForRole(loadedProfile.role);
          pushToast(
            'success',
            'Signed in',
            `Welcome back, ${loadedProfile.fullName} (${getRoleLabel(loadedProfile.role)}).`
          );
          navigate(targetRoute);
          return { ok: true, redirectTo: targetRoute };
        }
        // If loadForUser signed out a deactivated account, stay on /login and surface the error
        if (deactivatedRef.current) {
          deactivatedRef.current = false;
          return {
            ok: false,
            error:
              'Your account has been deactivated by your school administrator. Please contact your school to restore access.',
          };
        }
        // Otherwise user needs onboarding (new school or pending invitation)
        navigate('/dashboard');
        return { ok: true, redirectTo: '/dashboard' };
      }
      return { ok: false, error: 'Unable to complete sign-in. Please try again.' };
    },
    [loadForUser, navigate, pushToast]
  );

  const register = useCallback(
    async (payload: {
      fullName: string;
      schoolName: string;
      institutionType: InstitutionType;
      email: string;
      password: string;
    }): Promise<ActionResult<{ confirmationRequired?: boolean; joinedViaInvite?: boolean }>> => {
      if (!supabase) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.fullName.trim()) {
        return { ok: false, error: 'Please fill in your full name.' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())) {
        return { ok: false, error: 'Please enter a valid email address.' };
      }
      if (payload.password.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters.' };
      }

      const { data, error } = await supabase.auth.signUp({
        email: payload.email.trim(),
        password: payload.password,
        options: {
          emailRedirectTo: `${window.location.origin}/#/dashboard`,
          data: {
            full_name: payload.fullName.trim(),
          },
        },
      });
      if (error) return { ok: false, error: extractErrorMessage(error) };

      if (!data.session || !data.user) {
        pushToast(
          'info',
          'Check your email',
          'Confirm your email address, then sign in to finish activating your workspace.'
        );
        return { ok: true, confirmationRequired: true };
      }

      try {
        setAuthUserId(data.user.id);
        setAuthEmail(data.user.email || payload.email.trim());

        // Check if this email has a pre-approved staff/bursar invitation first
        const invite = await checkPendingInvitation(data.user.email || payload.email.trim());
        if (invite) {
          const accepted = await acceptStaffInvitation(payload.fullName);
          await loadForUser(data.user.id, data.user.email || payload.email.trim());
          pushToast(
            'success',
            'Invitation accepted',
            `Joined your school as ${getRoleLabel(accepted.role)}.`
          );
          navigate(getDefaultRouteForRole(accepted.role));
          return { ok: true, joinedViaInvite: true };
        }

        if (!payload.schoolName.trim()) {
          setPendingInvitation(null);
          setNeedsSchoolOnboarding(true);
          navigate('/dashboard');
          return { ok: false, error: 'Please enter your institution name to create a new school.' };
        }

        await onboardSchoolAndAdmin({
          fullName: payload.fullName,
          schoolName: payload.schoolName,
          institutionType: payload.institutionType,
        });
        await loadForUser(data.user.id, data.user.email || payload.email.trim());
        pushToast('success', 'School account created', `${payload.schoolName.trim()} is ready.`);
        navigate('/dashboard');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [loadForUser, navigate, pushToast]
  );

  const completeOnboarding = useCallback(
    async (payload: {
      fullName: string;
      schoolName: string;
      institutionType: InstitutionType;
    }): Promise<ActionResult> => {
      if (!supabase || !authUserId) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        await onboardSchoolAndAdmin(payload);
        await loadForUser(authUserId, authEmail);
        pushToast('success', 'School workspace ready', `${payload.schoolName.trim()} has been created.`);
        navigate('/dashboard');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [authEmail, authUserId, loadForUser, navigate, pushToast]
  );

  const acceptInvitation = useCallback(
    async (fullName = ''): Promise<ActionResult> => {
      if (!supabase || !authUserId) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const accepted = await acceptStaffInvitation(fullName);
        await loadForUser(authUserId, authEmail);
        pushToast('success', 'Welcome to your school', `Signed in as ${getRoleLabel(accepted.role)}.`);
        navigate(getDefaultRouteForRole(accepted.role));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [authEmail, authUserId, loadForUser, navigate, pushToast]
  );

  const requestPasswordReset = useCallback(async (email: string): Promise<ActionResult> => {
    if (!supabase) return { ok: false, error: NOT_CONFIGURED_ERROR };
    if (!email.trim()) return { ok: false, error: 'Please enter your email address.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/#/reset-password`,
    });
    if (error) return { ok: false, error: extractErrorMessage(error) };
    return { ok: true };
  }, []);

  const updatePassword = useCallback(
    async (newPassword: string): Promise<ActionResult> => {
      if (!supabase) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters.' };
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { ok: false, error: extractErrorMessage(error) };
      setIsRecoverySession(false);
      pushToast('success', 'Password updated', 'Your password has been changed securely.');
      if (authUserId) {
        const loaded = await loadForUser(authUserId, authEmail);
        if (loaded) navigate(getDefaultRouteForRole(loaded.role));
      }
      return { ok: true };
    },
    [authEmail, authUserId, loadForUser, navigate, pushToast]
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthUserId(null);
    setAuthEmail('');
    setIsRecoverySession(false);
    setAuthError(null);
    clearWorkspace();
    pushToast('info', 'Signed out', 'You have been returned to the login page.');
    navigate('/login');
  }, [clearWorkspace, navigate, pushToast]);

  const inviteStaff = useCallback(
    async (payload: { email: string; fullName: string; role: StaffRole }): Promise<ActionResult> => {
      if (!school || !profile) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())) {
        return { ok: false, error: 'Please enter a valid email address.' };
      }
      try {
        const created = await inviteStaffMember(school.id, profile.id, payload);
        setStaffInvitations((prev) => [created, ...prev]);
        pushToast(
          'success',
          'Invitation created',
          `${created.email} can now sign up as ${getRoleLabel(created.role)}.`
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [profile, pushToast, school]
  );

  const revokeInvite = useCallback(
    async (invitationId: string): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const updated = await revokeStaffInvitation(school.id, invitationId);
        setStaffInvitations((prev) => prev.map((i) => (i.id === invitationId ? updated : i)));
        pushToast('info', 'Invitation revoked');
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Could not revoke invitation', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school]
  );

  const updateStaffMember = useCallback(
    async (profileId: string, newRole: StaffRole, isActive: boolean): Promise<ActionResult> => {
      try {
        const updated = await manageSchoolStaffRpc(profileId, newRole, isActive);
        setStaffMembers((prev) => prev.map((m) => (m.id === profileId ? updated : m)));
        pushToast(
          'success',
          'Staff updated',
          `${updated.fullName} is now ${getRoleLabel(updated.role)} (${updated.isActive ? 'Active' : 'Inactive'}).`
        );
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Update failed', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast]
  );

  const setSchoolStatus = useCallback(
    async (schoolId: string, status: SchoolStatus): Promise<ActionResult> => {
      try {
        await updateSchoolStatusRpc(schoolId, status);
        await refreshPlatform();
        pushToast(
          'success',
          status === 'Active' ? 'School activated' : 'School suspended',
          `School status updated to ${status}.`
        );
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Could not update school status', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, refreshPlatform]
  );

  const updateSettings = useCallback(
    async (next: Partial<SchoolSettings>): Promise<ActionResult> => {
      if (!school || !profile) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const res = await updateSchoolSettingsInDb(school.id, profile.id, next);
        setSchool(res.school);
        if (res.profile) setProfile(res.profile);
        pushToast('success', 'Settings saved', 'School details and receipt branding updated.');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [profile, pushToast, school]
  );

  const uploadLogo = useCallback(
    async (file: File): Promise<ActionResult<{ logoUrl?: string }>> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const { school: updatedSchool, publicUrl } = await uploadSchoolLogo(
          school.id,
          file,
          school.logoStoragePath
        );
        setSchool(updatedSchool);
        pushToast(
          'success',
          'School logo uploaded',
          'Your new logo is now active on the dashboard and future receipts.'
        );
        return { ok: true, logoUrl: publicUrl };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Logo upload failed', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school]
  );

  const deleteLogo = useCallback(async (): Promise<ActionResult> => {
    if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
    try {
      const updatedSchool = await removeSchoolLogo(school.id, school.logoStoragePath);
      setSchool(updatedSchool);
      pushToast('success', 'School logo removed', 'Default school initials will be displayed.');
      return { ok: true };
    } catch (err) {
      const msg = extractErrorMessage(err);
      pushToast('error', 'Could not remove logo', msg);
      return { ok: false, error: msg };
    }
  }, [pushToast, school]);

  const setActiveSessionAndTerm = useCallback((sessionId: string, termId: string) => {
    setActiveSessionId(sessionId);
    setActiveTermId(termId);
  }, []);

  const addSession = useCallback(
    async (
      name: string,
      startDate: string,
      endDate: string,
      setActive = false,
      options?: { description?: string; seedStandardTerms?: boolean }
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!name.trim()) return { ok: false, error: 'Academic session name is required.' };
      if (!startDate || !endDate || startDate >= endDate) {
        return { ok: false, error: 'End date must be after the start date.' };
      }
      try {
        const { session, terms: createdTerms } = await createAcademicSession(school.id, {
          name,
          description: options?.description,
          startDate,
          endDate,
          isActive: setActive,
          seedStandardTerms: options?.seedStandardTerms ?? true,
        });
        setSessions((prev) =>
          setActive
            ? [session, ...prev.map((s) => ({ ...s, isActive: false }))]
            : [session, ...prev]
        );
        setTerms((prev) =>
          setActive
            ? [...prev.map((t) => ({ ...t, isActive: false })), ...createdTerms]
            : [...prev, ...createdTerms]
        );
        if (setActive && createdTerms[0]) {
          setActiveSessionId(session.id);
          setActiveTermId(createdTerms[0].id);
        }
        pushToast(
          'success',
          'Session created',
          `${session.name} saved with ${createdTerms.length} ${createdTerms.length === 1 ? 'term' : 'terms'}.`
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const updateSession = useCallback(
    async (
      sessionId: string,
      payload: { name: string; description?: string; startDate: string; endDate: string }
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.name.trim()) return { ok: false, error: 'Academic session name is required.' };
      if (!payload.startDate || !payload.endDate || payload.startDate >= payload.endDate) {
        return { ok: false, error: 'End date must be after the start date.' };
      }
      try {
        const updated = await updateAcademicSessionInDb(school.id, sessionId, payload);
        setSessions((prev) => prev.map((s) => (s.id === sessionId ? updated : s)));
        pushToast('success', 'Session updated', `${updated.name} has been updated.`);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const archiveSession = useCallback(
    async (sessionId: string, archive: boolean): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      const target = sessions.find((s) => s.id === sessionId);
      if (!target) return { ok: false, error: 'Academic session not found.' };
      if (archive && target.isActive) {
        return {
          ok: false,
          error: 'Cannot archive the currently active session. Activate another session first.',
        };
      }
      try {
        const updated = await archiveAcademicSessionRpc(sessionId, archive);
        setSessions((prev) => prev.map((s) => (s.id === sessionId ? updated : s)));
        pushToast(
          'success',
          archive ? 'Session archived' : 'Session restored',
          archive
            ? `${updated.name} is archived. All records remain safely accessible.`
            : `${updated.name} has been restored.`
        );
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', archive ? 'Archive failed' : 'Restore failed', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school, sessions]
  );

  const setDefaultTerm = useCallback(
    async (termId: string): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      const term = terms.find((t) => t.id === termId);
      if (!term) return { ok: false, error: 'Term not found.' };
      try {
        await activateTermRpc(termId);
        setTerms((prev) => prev.map((t) => ({ ...t, isActive: t.id === termId })));
        setSessions((prev) => prev.map((s) => ({ ...s, isActive: s.id === term.sessionId })));
        setActiveSessionId(term.sessionId);
        setActiveTermId(term.id);
        pushToast('success', 'Active term updated', `${term.name} is now active.`);
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Could not activate term', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school, terms]
  );

  const setDefaultSession = useCallback(
    async (sessionId: string): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const { session, term } = await setActiveSessionRpc(sessionId);
        setSessions((prev) => prev.map((s) => ({ ...s, isActive: s.id === session.id })));
        setTerms((prev) => prev.map((t) => ({ ...t, isActive: t.id === term.id })));
        setActiveSessionId(session.id);
        setActiveTermId(term.id);
        pushToast(
          'success',
          'Active session updated',
          `${session.name} (${term.name}) is now active.`
        );
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Could not activate session', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school]
  );

  const addTerm = useCallback(
    async (
      sessionId: string,
      name: string,
      startDate: string,
      endDate: string,
      options?: { termType?: TermType; setActive?: boolean }
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!name.trim()) return { ok: false, error: 'Term name is required.' };
      if (!startDate || !endDate || startDate >= endDate) {
        return { ok: false, error: 'End date must be after the start date.' };
      }
      try {
        const term = await createAcademicTerm(school.id, {
          sessionId,
          name,
          termType: options?.termType,
          startDate,
          endDate,
        });
        let finalTerm = term;
        if (options?.setActive) {
          await activateTermRpc(term.id);
          finalTerm = { ...term, isActive: true };
          setTerms((prev) =>
            [...prev.map((t) => ({ ...t, isActive: false })), finalTerm].sort(
              (a, b) => a.sortOrder - b.sortOrder || a.startDate.localeCompare(b.startDate)
            )
          );
          setSessions((prev) => prev.map((s) => ({ ...s, isActive: s.id === sessionId })));
          setActiveSessionId(sessionId);
          setActiveTermId(finalTerm.id);
          pushToast('success', 'Term added & activated', `${finalTerm.name} is now active.`);
        } else {
          setTerms((prev) =>
            [...prev, finalTerm].sort(
              (a, b) => a.sortOrder - b.sortOrder || a.startDate.localeCompare(b.startDate)
            )
          );
          pushToast('success', 'Term added', `${finalTerm.name} has been saved.`);
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const updateTerm = useCallback(
    async (
      termId: string,
      payload: { name: string; termType?: TermType; startDate: string; endDate: string }
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.name.trim()) return { ok: false, error: 'Term name is required.' };
      if (!payload.startDate || !payload.endDate || payload.startDate >= payload.endDate) {
        return { ok: false, error: 'End date must be after the start date.' };
      }
      try {
        const updated = await updateAcademicTermInDb(school.id, termId, payload);
        setTerms((prev) =>
          prev
            .map((t) => (t.id === termId ? updated : t))
            .sort((a, b) => a.sortOrder - b.sortOrder || a.startDate.localeCompare(b.startDate))
        );
        pushToast('success', 'Term updated', `${updated.name} has been updated.`);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const addClass = useCallback(
    async (
      payload: Omit<SchoolClass, 'id' | 'schoolId' | 'classCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.name.trim()) return { ok: false, error: 'Class name is required.' };
      try {
        const created = await createSchoolClass(school.id, classes.length, payload);
        setClasses((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        pushToast('success', 'Class created', `${created.name} is now available.`);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [classes.length, pushToast, school]
  );

  const updateClass = useCallback(
    async (
      id: string,
      payload: Partial<
        Omit<SchoolClass, 'id' | 'schoolId' | 'classCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>
      >
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const updated = await updateSchoolClass(school.id, id, payload);
        setClasses((prev) =>
          prev.map((c) => (c.id === id ? updated : c)).sort((a, b) => a.name.localeCompare(b.name))
        );
        pushToast(
          'success',
          payload.status === 'Inactive'
            ? 'Class archived'
            : payload.status === 'Active'
              ? 'Class updated'
              : 'Class updated',
          payload.status === 'Inactive'
            ? `${updated.name} has been archived. Student and fee history remain intact.`
            : `${updated.name} changes saved.`
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const toggleClassStatus = useCallback(
    async (id: string): Promise<ActionResult> => {
      const target = classes.find((c) => c.id === id);
      if (!target) return { ok: false, error: 'Class not found.' };
      return updateClass(id, { status: target.status === 'Active' ? 'Inactive' : 'Active' });
    },
    [classes, updateClass]
  );

  const saveFeeStructureWithItems = useCallback(
    async (payload: {
      id?: string | null;
      classId: string;
      sessionId: string;
      termId: string;
      description: string;
      items: Array<{ feeName: string; amount: number; description: string }>;
    }): Promise<ActionResult<{ feeStructure?: FeeStructure }>> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.items.length) {
        return { ok: false, error: 'Add at least one fee item to this fee structure.' };
      }
      const seen = new Set<string>();
      for (const item of payload.items) {
        const cleaned = item.feeName.trim();
        if (!cleaned) return { ok: false, error: 'Every fee item must have a name.' };
        const key = cleaned.toLowerCase();
        if (seen.has(key)) {
          return { ok: false, error: `Duplicate fee item name: "${cleaned}".` };
        }
        seen.add(key);
        if (toMinorUnits(item.amount) <= 0) {
          return { ok: false, error: `Amount for "${cleaned}" must be greater than zero.` };
        }
      }
      try {
        const saved = await saveFeeStructureWithItemsRpc(payload);
        setFeeStructures((prev) =>
          payload.id
            ? prev.map((f) => (f.id === saved.id ? saved : f))
            : [saved, ...prev]
        );
        pushToast(
          'success',
          payload.id ? 'Fee structure updated' : 'Fee structure created',
          payload.id
            ? 'Existing student assignments and historical receipts remain unchanged.'
            : `${saved.items.length} fee item${saved.items.length === 1 ? '' : 's'} saved.`
        );
        return { ok: true, feeStructure: saved };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const assignFeeStructureToStudents = useCallback(
    async (
      feeStructureId: string,
      studentIds: string[]
    ): Promise<ActionResult<{ assignedCount?: number; skippedCount?: number }>> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!studentIds.length) {
        return { ok: false, error: 'Select at least one student to assign.' };
      }
      try {
        const result = await assignFeeStructureToStudentsRpc(feeStructureId, studentIds);
        if (result.assignments.length > 0) {
          setStudentFeeAssignments((prev) => {
            const existingIds = new Set(prev.map((a) => a.id));
            const fresh = result.assignments.filter((a) => !existingIds.has(a.id));
            return [...fresh, ...prev];
          });
        }
        if (result.assignedCount > 0) {
          pushToast(
            'success',
            `Assigned to ${result.assignedCount} student${result.assignedCount === 1 ? '' : 's'}`,
            result.skippedCount > 0
              ? `${result.skippedCount} already assigned student${result.skippedCount === 1 ? ' was' : 's were'} skipped to prevent duplicates.`
              : 'Fee snapshot recorded cleanly.'
          );
        } else {
          pushToast(
            'info',
            'No new assignments created',
            'All selected students already have a fee assignment for this session and term.'
          );
        }
        return {
          ok: true,
          assignedCount: result.assignedCount,
          skippedCount: result.skippedCount,
        };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const recordFeeAdjustment = useCallback(
    async (payload: {
      assignmentId: string;
      adjustmentType: FeeAdjustmentType;
      amount: number;
      reason: string;
      direction?: FeeAdjustmentDirection;
    }): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (toMinorUnits(payload.amount) <= 0) {
        return { ok: false, error: 'Adjustment amount must be greater than zero.' };
      }
      if (payload.reason.trim().length < 3) {
        return { ok: false, error: 'Please provide a clear reason (at least 3 characters).' };
      }
      try {
        const res = await recordFeeAdjustmentRpc(payload);
        setStudentFeeAssignments((prev) =>
          prev.map((a) => (a.id === res.assignment.id ? res.assignment : a))
        );
        setFeeAdjustments((prev) => [res.adjustment, ...prev]);
        pushToast(
          'success',
          `${payload.adjustmentType} recorded`,
          'Adjustment logged with reason and timestamp.'
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const deleteFeeStructure = useCallback(
    async (id: string): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        await deleteFeeStructureInDb(school.id, id);
        setFeeStructures((prev) => prev.filter((f) => f.id !== id));
        pushToast('info', 'Fee structure removed', 'Existing student fee assignments and receipts remain intact.');
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Could not remove fee structure', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school]
  );

  const addStudent = useCallback(
    async (
      payload: Omit<
        Student,
        'id' | 'schoolId' | 'studentCode' | 'archivedAt' | 'createdAt' | 'updatedAt'
      >
    ): Promise<ActionResult<{ student?: Student }>> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.firstName.trim()) return { ok: false, error: 'Student first name is required.' };
      if (!payload.lastName.trim()) return { ok: false, error: 'Student last name is required.' };
      if (!payload.classId) return { ok: false, error: 'Please select a class.' };
      if (!payload.sessionId) return { ok: false, error: 'Please select an academic session.' };
      try {
        const created = await registerStudentRpc(payload);
        if (authUserId) await loadForUser(authUserId);
        else setStudents((prev) => [created, ...prev]);
        pushToast(
          'success',
          'Student registered',
          `${created.firstName} ${created.lastName} assigned admission no. ${created.studentCode}.`
        );
        return { ok: true, student: created };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [authUserId, loadForUser, pushToast, school]
  );

  const updateStudent = useCallback(
    async (
      id: string,
      payload: Partial<
        Omit<Student, 'id' | 'schoolId' | 'archivedAt' | 'createdAt' | 'updatedAt'>
      >
    ): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const updated = await updateStudentInDb(school.id, id, payload);
        setStudents((prev) => prev.map((s) => (s.id === id ? updated : s)));
        pushToast('success', 'Student updated', `${updated.firstName} ${updated.lastName} saved.`);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const archiveStudent = useCallback(
    async (id: string, archive: boolean): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      try {
        const updated = await archiveStudentRpc(id, archive);
        setStudents((prev) => prev.map((s) => (s.id === id ? updated : s)));
        pushToast(
          'success',
          archive ? 'Student archived' : 'Student restored',
          archive
            ? `${updated.firstName} ${updated.lastName} has been archived. All academic and financial records remain preserved.`
            : `${updated.firstName} ${updated.lastName} is active again.`
        );
        return { ok: true };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', archive ? 'Archive failed' : 'Restore failed', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast, school]
  );

  const deleteOrArchiveStudent = useCallback(
    async (id: string): Promise<ActionResult<{ action?: 'deleted' | 'archived' }>> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      const hasFinancialRecords =
        payments.some((p) => p.studentId === id) ||
        receipts.some((r) => r.studentId === id) ||
        studentFeeAssignments.some((a) => a.studentId === id);
      try {
        const res = await deleteOrArchiveStudentInDb(school.id, id, hasFinancialRecords);
        if (res.action === 'archived') {
          setStudents((prev) =>
            prev.map((s) =>
              s.id === id ? { ...s, status: 'Inactive', archivedAt: new Date().toISOString() } : s
            )
          );
          pushToast(
            'info',
            'Student archived',
            'Students with financial records are archived instead of deleted to protect history.'
          );
        } else {
          setStudents((prev) => prev.filter((s) => s.id !== id));
          pushToast('info', 'Student deleted');
        }
        return { ok: true, action: res.action };
      } catch (err) {
        const msg = extractErrorMessage(err);
        pushToast('error', 'Action failed', msg);
        return { ok: false, error: msg };
      }
    },
    [payments, pushToast, receipts, school, studentFeeAssignments]
  );

  const getStudentFeeAmount = useCallback(
    (studentId: string, sessionId = activeSessionId, termId = activeTermId) => {
      // Prefer immutable student_fee_assignment when present; fall back to active class fee_structure
      const assignment = studentFeeAssignments.find(
        (a) => a.studentId === studentId && a.sessionId === sessionId && a.termId === termId
      );
      if (assignment) return assignment.amountDue;

      const student = students.find((s) => s.id === studentId);
      if (!student) return 0;
      const fee = feeStructures.find(
        (f) => f.classId === student.classId && f.sessionId === sessionId && f.termId === termId
      );
      return fee?.amount ?? 0;
    },
    [activeSessionId, activeTermId, feeStructures, studentFeeAssignments, students]
  );

  const getStudentPaidAmount = useCallback(
    (studentId: string, sessionId = activeSessionId, termId = activeTermId) => {
      return sumMoney(
        payments
          .filter(
            (p) =>
              p.status !== 'Reversed' &&
              p.studentId === studentId &&
              p.sessionId === sessionId &&
              p.termId === termId
          )
          .map((p) => p.amountPaid)
      );
    },
    [activeSessionId, activeTermId, payments]
  );

  const getStudentSummaries = useCallback(
    (sessionId = activeSessionId, termId = activeTermId): StudentFinancialSummary[] => {
      return students.map((student) => {
        const cls = classes.find((c) => c.id === student.classId);
        const totalFee = getStudentFeeAmount(student.id, sessionId, termId);
        const studentPayments = payments
          .filter(
            (p) =>
              p.status !== 'Reversed' &&
              p.studentId === student.id &&
              p.sessionId === sessionId &&
              p.termId === termId
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const totalPaid = sumMoney(studentPayments.map((p) => p.amountPaid));
        const rawBalance = subtractMoney(totalFee, totalPaid);
        const balance = fromMinorUnits(Math.max(0, toMinorUnits(rawBalance)));
        let status: PaymentStatus = 'Unpaid';
        if (toMinorUnits(totalFee) > 0 && toMinorUnits(balance) === 0) status = 'Paid';
        else if (toMinorUnits(totalPaid) > 0 && toMinorUnits(balance) > 0) status = 'Partial';
        return {
          student,
          className: cls?.name || 'Unassigned',
          totalFee,
          totalPaid,
          balance,
          status,
          paymentCount: studentPayments.length,
          lastPaymentDate: studentPayments[0]?.paymentDate || null,
        };
      });
    },
    [activeSessionId, activeTermId, classes, getStudentFeeAmount, payments, students]
  );

  const recordPayment = useCallback(
    async (payload: {
      studentId: string;
      sessionId: string;
      termId: string;
      amountPaid: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      transactionReference: string;
      notes: string;
      idempotencyKey?: string;
    }): Promise<ActionResult<{ payment?: PaymentRecord; receipt?: ReceiptRecord }>> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (!payload.studentId) return { ok: false, error: 'Please select a valid student.' };
      if (toMinorUnits(payload.amountPaid) <= 0) {
        return { ok: false, error: 'Payment amount must be greater than zero.' };
      }
      if (!payload.paymentDate || payload.paymentDate > getTodayISO()) {
        return { ok: false, error: 'Payment date cannot be in the future.' };
      }
      try {
        const { payment, receipt, assignment } = await recordStudentPaymentRpc(payload);
        setPayments((prev) => [payment, ...prev]);
        setReceipts((prev) => [receipt, ...prev]);
        if (assignment) {
          setStudentFeeAssignments((prev) => {
            const exists = prev.some((a) => a.id === assignment.id);
            return exists
              ? prev.map((a) => (a.id === assignment.id ? assignment : a))
              : [assignment, ...prev];
          });
        }
        setSelectedReceiptId(payment.id);
        pushToast(
          'success',
          'Payment recorded successfully',
          `Ref ${payment.paymentReference} · Receipt ${payment.receiptNumber}`
        );
        return { ok: true, payment, receipt };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const reversePayment = useCallback(
    async (paymentId: string, reason: string): Promise<ActionResult> => {
      if (!school) return { ok: false, error: NOT_CONFIGURED_ERROR };
      if (reason.trim().length < 5) {
        return { ok: false, error: 'Please provide a clear reversal reason (at least 5 characters).' };
      }
      try {
        const res = await reverseStudentPaymentRpc(paymentId, reason);
        setPayments((prev) => prev.map((p) => (p.id === res.payment.id ? res.payment : p)));
        setPaymentReversals((prev) => [res.reversal, ...prev]);
        pushToast(
          'info',
          'Payment reversed',
          `${res.payment.paymentReference} reversed and student balance restored.`
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err) };
      }
    },
    [pushToast, school]
  );

  const getClassById = useCallback((id: string) => classes.find((c) => c.id === id), [classes]);
  const getSessionById = useCallback((id: string) => sessions.find((s) => s.id === id), [sessions]);
  const getTermById = useCallback((id: string) => terms.find((t) => t.id === id), [terms]);
  const getStudentById = useCallback((id: string) => students.find((s) => s.id === id), [students]);
  const getReceiptByPaymentId = useCallback(
    (paymentId: string) => receipts.find((r) => r.paymentId === paymentId),
    [receipts]
  );

  // Derive real notifications from live database records (zero fake alerts, hidden from staff/super_admin)
  const notifications = useMemo<NotificationItem[]>(() => {
    if (!isBursarOrAdmin) return [];
    const items: NotificationItem[] = [];
    payments
      .filter((p) => p.status !== 'Reversed')
      .slice(0, 3)
      .forEach((p) => {
        const st = students.find((s) => s.id === p.studentId);
        const id = `pay-${p.id}`;
        items.push({
          id,
          title: `Payment recorded · ${p.receiptNumber}`,
          message: `${st ? `${st.firstName} ${st.lastName}` : 'Student'} paid ${formatCurrency(p.amountPaid, settings.currency)} via ${p.paymentMethod}.`,
          timeLabel: p.paymentDate,
          read: readNotifIds.has(id),
          category: 'payment',
          route: '/receipts',
        });
      });
    const pendingCount = getStudentSummaries(activeSessionId, activeTermId).filter(
      (s) => s.student.status === 'Active' && s.balance > 0
    ).length;
    if (pendingCount > 0) {
      const id = `bal-${activeSessionId}-${activeTermId}-${pendingCount}`;
      items.push({
        id,
        title: 'Outstanding balances',
        message: `${pendingCount} active student${pendingCount === 1 ? '' : 's'} have unpaid fee balances in the current term.`,
        timeLabel: 'Current term',
        read: readNotifIds.has(id),
        category: 'balance',
        route: '/payments',
      });
    }
    return items;
  }, [activeSessionId, activeTermId, getStudentSummaries, isBursarOrAdmin, payments, readNotifIds, settings.currency, students]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const markNotificationRead = useCallback((id: string) => {
    setReadNotifIds((prev) => new Set(prev).add(id));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotifIds(new Set(notifications.map((n) => n.id)));
  }, [notifications]);

  const value = useMemo<AppContextValue>(
    () => ({
      supabaseConfigured: isSupabaseConfigured,
      authLoading,
      dataLoading,
      dataError,
      authError,
      clearAuthError,
      isRecoverySession,
      needsSchoolOnboarding,
      pendingInvitation,
      authEmail,
      refreshWorkspace,
      role,
      isSuperAdmin,
      isSchoolAdmin,
      isBursarOrAdmin,
      isStaff,
      canManageSchool,
      isSchoolSuspended,
      route,
      navigate,
      paymentTab,
      setPaymentTab,
      selectedReceiptId,
      setSelectedReceiptId,
      selectedStudentId,
      setSelectedStudentId,
      preselectedClassFilter,
      setPreselectedClassFilter,
      user,
      school,
      profile,
      login,
      register,
      completeOnboarding,
      acceptInvitation,
      requestPasswordReset,
      updatePassword,
      logout,
      staffMembers,
      staffInvitations,
      inviteStaff,
      revokeInvite,
      updateStaffMember,
      platformOverview,
      platformLoading,
      refreshPlatform,
      setSchoolStatus,
      settings,
      updateSettings,
      uploadLogo,
      deleteLogo,
      sessions,
      terms,
      activeSessionId,
      activeTermId,
      setActiveSessionAndTerm,
      addSession,
      updateSession,
      archiveSession,
      setDefaultSession,
      addTerm,
      updateTerm,
      setDefaultTerm,
      classes,
      addClass,
      updateClass,
      toggleClassStatus,
      feeStructures,
      studentFeeAssignments,
      feeAdjustments,
      saveFeeStructureWithItems,
      assignFeeStructureToStudents,
      recordFeeAdjustment,
      deleteFeeStructure,
      students,
      addStudent,
      updateStudent,
      archiveStudent,
      deleteOrArchiveStudent,
      payments,
      paymentReversals,
      receipts,
      recordPayment,
      reversePayment,
      getStudentFeeAmount,
      getStudentPaidAmount,
      getStudentSummaries,
      getClassById,
      getSessionById,
      getTermById,
      getStudentById,
      getReceiptByPaymentId,
      notifications,
      unreadCount,
      markNotificationRead,
      markAllNotificationsRead,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      authLoading,
      dataLoading,
      dataError,
      authError,
      clearAuthError,
      isRecoverySession,
      needsSchoolOnboarding,
      pendingInvitation,
      authEmail,
      refreshWorkspace,
      role,
      isSuperAdmin,
      isSchoolAdmin,
      isBursarOrAdmin,
      isStaff,
      canManageSchool,
      isSchoolSuspended,
      route,
      navigate,
      paymentTab,
      selectedReceiptId,
      selectedStudentId,
      preselectedClassFilter,
      user,
      school,
      profile,
      login,
      register,
      completeOnboarding,
      acceptInvitation,
      requestPasswordReset,
      updatePassword,
      logout,
      staffMembers,
      staffInvitations,
      inviteStaff,
      revokeInvite,
      updateStaffMember,
      platformOverview,
      platformLoading,
      refreshPlatform,
      setSchoolStatus,
      settings,
      updateSettings,
      uploadLogo,
      deleteLogo,
      sessions,
      terms,
      activeSessionId,
      activeTermId,
      setActiveSessionAndTerm,
      addSession,
      updateSession,
      archiveSession,
      setDefaultSession,
      addTerm,
      updateTerm,
      setDefaultTerm,
      classes,
      addClass,
      updateClass,
      toggleClassStatus,
      feeStructures,
      studentFeeAssignments,
      feeAdjustments,
      saveFeeStructureWithItems,
      assignFeeStructureToStudents,
      recordFeeAdjustment,
      deleteFeeStructure,
      students,
      addStudent,
      updateStudent,
      archiveStudent,
      deleteOrArchiveStudent,
      payments,
      paymentReversals,
      receipts,
      recordPayment,
      reversePayment,
      getStudentFeeAmount,
      getStudentPaidAmount,
      getStudentSummaries,
      getClassById,
      getSessionById,
      getTermById,
      getStudentById,
      getReceiptByPaymentId,
      notifications,
      unreadCount,
      markNotificationRead,
      markAllNotificationsRead,
      toasts,
      pushToast,
      dismissToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
