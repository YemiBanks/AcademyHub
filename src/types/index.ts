export type RoutePath =
  | '/'
  | '/login'
  | '/register'
  | '/reset-password'
  | '/platform'
  | '/dashboard'
  | '/students'
  | '/classes'
  | '/sessions'
  | '/fee-structures'
  | '/payments'
  | '/receipts'
  | '/reports'
  | '/settings';

export type PaymentTab = 'record' | 'history' | 'outstanding' | 'reversals';

export type PaymentMethod = 'Bank Transfer' | 'Cash' | 'POS' | 'Cheque' | 'Other';

export type PaymentStatus = 'Paid' | 'Partial' | 'Unpaid';

export type RecordStatus = 'Active' | 'Inactive';

export type SchoolStatus = 'Active' | 'Suspended';

export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'GHS';

export type UserRole = 'super_admin' | 'school_admin' | 'bursar' | 'staff';

export type StaffRole = 'bursar' | 'staff';

export type InvitationStatus = 'Pending' | 'Accepted' | 'Revoked';

export type InstitutionType = 'Private School' | 'Tutorial Centre' | 'Training Institute';

export interface School {
  id: string;
  schoolName: string;
  institutionType: InstitutionType;
  schoolMotto: string;
  schoolAddress: string;
  schoolPhone: string;
  secondaryPhone: string;
  schoolEmail: string;
  schoolWebsite: string;
  contactPersonName: string;
  logoUrl: string | null;
  logoStoragePath: string | null;
  currency: CurrencyCode;
  receiptTitle: string;
  receiptSignatory: string;
  receiptFooterNote: string;
  receiptPrefix: string;
  studentIdPrefix: string;
  nextStudentSeq: number;
  nextReceiptSeq: number;
  nextPaymentSeq?: number;
  status: SchoolStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Profile {
  id: string;
  schoolId: string | null;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffInvitation {
  id: string;
  schoolId: string;
  email: string;
  fullName: string;
  role: StaffRole;
  status: InvitationStatus;
  invitedBy: string | null;
  acceptedBy: string | null;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformStats {
  totalSchools: number;
  activeSchools: number;
  suspendedSchools: number;
  totalStudents: number;
  totalUsers: number;
  totalPayments: number;
  totalRevenue: number;
}

export interface PlatformSchoolSummary {
  id: string;
  schoolName: string;
  institutionType: InstitutionType;
  schoolEmail: string;
  currency: CurrencyCode;
  status: SchoolStatus;
  createdAt: string;
  studentCount: number;
  staffCount: number;
  totalCollected: number;
  paymentCount: number;
}

export interface PlatformOverview {
  stats: PlatformStats;
  schools: PlatformSchoolSummary[];
}

export interface SchoolSettings {
  schoolName: string;
  schoolMotto: string;
  schoolAddress: string;
  schoolPhone: string;
  secondaryPhone: string;
  schoolEmail: string;
  schoolWebsite: string;
  contactPersonName: string;
  currency: CurrencyCode;
  adminName: string;
  adminEmail: string;
  adminRole: string;
  institutionType: InstitutionType;
  logoUrl: string | null;
  logoStoragePath: string | null;
  receiptTitle: string;
  receiptSignatory: string;
  receiptFooterNote: string;
  receiptPrefix: string;
  studentIdPrefix: string;
}

export type TermType = 'First Term' | 'Second Term' | 'Third Term' | 'Custom';

export type ClassCategory = 'Nursery' | 'Primary' | 'Secondary' | 'Training';

export interface AcademicTerm {
  id: string;
  schoolId: string;
  sessionId: string;
  name: string;
  termType: TermType;
  sortOrder: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AcademicSession {
  id: string;
  schoolId: string;
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface SchoolClass {
  id: string;
  schoolId: string;
  sessionId: string | null;
  classCode: string;
  name: string;
  category: ClassCategory;
  description: string;
  status: RecordStatus;
  archivedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface FeeStructureItem {
  id?: string;
  schoolId?: string;
  feeStructureId?: string;
  feeName: string;
  amount: number;
  description: string;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface FeeStructure {
  id: string;
  schoolId: string;
  classId: string;
  sessionId: string;
  termId: string;
  amount: number;
  description: string;
  items: FeeStructureItem[];
  createdAt: string;
  updatedAt?: string;
}

export interface FeeItemSnapshot {
  feeName: string;
  amount: number;
  description: string;
}

export interface StudentFeeAssignment {
  id: string;
  schoolId: string;
  studentId: string;
  classId: string;
  feeStructureId: string | null;
  sessionId: string;
  termId: string;
  baseFeeAmount: number;
  discountAmount: number;
  scholarshipAmount: number;
  additionalCharges: number;
  adjustmentDelta: number;
  amountDue: number;
  feeItemsSnapshot: FeeItemSnapshot[];
  assignedBy?: string | null;
  assignedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export type FeeAdjustmentType =
  | 'Discount'
  | 'Scholarship'
  | 'Additional Charge'
  | 'Waiver'
  | 'Manual Adjustment';

export type FeeAdjustmentDirection = 'increase' | 'decrease';

export interface FeeAdjustment {
  id: string;
  schoolId: string;
  studentFeeAssignmentId: string;
  studentId: string;
  adjustmentType: FeeAdjustmentType;
  amount: number;
  deltaAmount: number;
  reason: string;
  adjustedBy: string | null;
  adjustedByName: string;
  previousAmountDue: number;
  newAmountDue: number;
  createdAt: string;
}

export type StudentGender = '' | 'Male' | 'Female' | 'Other';

export interface Student {
  id: string;
  schoolId: string;
  studentCode: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: StudentGender;
  dateOfBirth: string | null;
  classId: string;
  sessionId: string;
  guardianName: string;
  phone: string;
  email: string;
  dateRegistered: string;
  status: RecordStatus;
  archivedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type PaymentLifecycleStatus = 'Valid' | 'Reversed';

export interface PaymentRecord {
  id: string;
  schoolId: string;
  studentFeeAssignmentId: string;
  receiptNumber: string;
  paymentReference: string;
  studentId: string;
  classId: string;
  sessionId: string;
  termId: string;
  totalFeeAtPayment: number;
  previousPaymentsAtPayment: number;
  amountPaid: number;
  balanceAfterPayment: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionReference: string;
  notes: string;
  recordedBy: string;
  recordedByUserId?: string | null;
  status: PaymentLifecycleStatus;
  reversedAt: string | null;
  reversedBy: string | null;
  reversedByName: string;
  reversalReason: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PaymentReversal {
  id: string;
  schoolId: string;
  paymentId: string;
  studentId: string;
  paymentReference: string;
  receiptNumber: string;
  reversedAmount: number;
  reason: string;
  reversedBy: string | null;
  reversedByName: string;
  previousStatus: PaymentLifecycleStatus;
  newStatus: PaymentLifecycleStatus;
  createdAt: string;
}

export interface ReceiptRecord {
  id: string;
  schoolId: string;
  paymentId: string;
  studentId: string;
  receiptNumber: string;
  paymentReferenceSnapshot?: string;
  previousBalanceSnapshot?: number;
  schoolNameSnapshot: string;
  schoolAddressSnapshot: string;
  schoolPhoneSnapshot: string;
  schoolEmailSnapshot: string;
  schoolLogoSnapshot: string | null;
  schoolMottoSnapshot?: string;
  schoolWebsiteSnapshot?: string;
  receiptTitleSnapshot?: string;
  receiptSignatorySnapshot?: string;
  currencySnapshot: CurrencyCode;
  footerNoteSnapshot: string;
  studentNameSnapshot: string;
  studentCodeSnapshot: string;
  classNameSnapshot: string;
  sessionNameSnapshot: string;
  termNameSnapshot: string;
  totalFeeSnapshot: number;
  previousPaymentsSnapshot: number;
  amountPaidSnapshot: number;
  balanceAfterSnapshot: number;
  paymentDateSnapshot: string;
  paymentMethodSnapshot: PaymentMethod;
  transactionReference: string;
  notes: string;
  recordedByName: string;
  issuedAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timeLabel: string;
  read: boolean;
  category: 'payment' | 'balance' | 'system';
  route?: RoutePath;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface StudentFinancialSummary {
  student: Student;
  className: string;
  totalFee: number;
  totalPaid: number;
  balance: number;
  status: PaymentStatus;
  paymentCount: number;
  lastPaymentDate: string | null;
}

export interface UserAccount {
  id: string;
  schoolId: string | null;
  fullName: string;
  email: string;
  role: string;
  rawRole: UserRole;
  schoolName: string;
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'school_admin':
      return 'School Admin';
    case 'bursar':
      return 'Bursar';
    case 'staff':
    default:
      return 'Staff';
  }
}

export function getDefaultRouteForRole(role: UserRole): RoutePath {
  switch (role) {
    case 'super_admin':
      return '/platform';
    case 'school_admin':
      return '/dashboard';
    case 'bursar':
      return '/payments';
    case 'staff':
    default:
      return '/students';
  }
}

export const ROLE_ALLOWED_ROUTES: Record<UserRole, RoutePath[]> = {
  super_admin: ['/platform'],
  school_admin: [
    '/dashboard',
    '/students',
    '/classes',
    '/sessions',
    '/fee-structures',
    '/payments',
    '/receipts',
    '/reports',
    '/settings',
  ],
  bursar: [
    '/dashboard',
    '/students',
    '/classes',
    '/sessions',
    '/fee-structures',
    '/payments',
    '/receipts',
    '/reports',
  ],
  staff: ['/students', '/classes'],
};

export function canAccessRoute(role: UserRole, route: RoutePath): boolean {
  return ROLE_ALLOWED_ROUTES[role]?.includes(route) ?? false;
}
