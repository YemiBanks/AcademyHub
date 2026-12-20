import {
  AcademicSession,
  AcademicTerm,
  ClassCategory,
  CurrencyCode,
  FeeAdjustment,
  FeeAdjustmentType,
  FeeItemSnapshot,
  FeeStructure,
  FeeStructureItem,
  InstitutionType,
  InvitationStatus,
  PaymentLifecycleStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentReversal,
  PlatformOverview,
  PlatformSchoolSummary,
  Profile,
  ReceiptRecord,
  RecordStatus,
  School,
  SchoolClass,
  SchoolStatus,
  StaffInvitation,
  StaffRole,
  Student,
  StudentFeeAssignment,
  StudentGender,
  TermType,
  UserRole,
} from '../types';
import { subtractMoney } from '../utils/format';

export function mapSchool(row: Record<string, unknown>): School {
  return {
    id: String(row.id),
    schoolName: String(row.school_name ?? ''),
    institutionType: (row.institution_type as InstitutionType) || 'Private School',
    schoolMotto: String(row.school_motto ?? ''),
    schoolAddress: String(row.school_address ?? ''),
    schoolPhone: String(row.school_phone ?? ''),
    secondaryPhone: String(row.secondary_phone ?? ''),
    schoolEmail: String(row.school_email ?? ''),
    schoolWebsite: String(row.school_website ?? ''),
    contactPersonName: String(row.contact_person_name ?? ''),
    logoUrl: row.logo_url ? String(row.logo_url) : null,
    logoStoragePath: row.logo_storage_path ? String(row.logo_storage_path) : null,
    currency: (row.currency as CurrencyCode) || 'NGN',
    receiptTitle: String(row.receipt_title || 'School Fee Payment Receipt'),
    receiptSignatory: String(row.receipt_signatory || 'Authorised Bursar / Admin'),
    receiptFooterNote: String(row.receipt_footer_note ?? ''),
    receiptPrefix: String(row.receipt_prefix ?? 'ACH-RCP'),
    studentIdPrefix: String(row.student_id_prefix ?? 'ACH-2026'),
    nextStudentSeq: Number(row.next_student_seq ?? 1),
    nextReceiptSeq: Number(row.next_receipt_seq ?? 1),
    nextPaymentSeq: Number(row.next_payment_seq ?? 1),
    status: (row.status as SchoolStatus) || 'Active',
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapProfile(row: Record<string, unknown>): Profile {
  const rawRole = String(row.role ?? 'staff');
  const normalizedRole: UserRole =
    rawRole === 'super_admin' ||
    rawRole === 'school_admin' ||
    rawRole === 'bursar' ||
    rawRole === 'staff'
      ? rawRole
      : rawRole === 'admin'
      ? 'school_admin'
      : 'staff';

  return {
    id: String(row.id),
    schoolId: row.school_id ? String(row.school_id) : null,
    fullName: String(row.full_name ?? ''),
    email: String(row.email ?? ''),
    role: normalizedRole,
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapStaffInvitation(row: Record<string, unknown>): StaffInvitation {
  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    email: String(row.email ?? ''),
    fullName: String(row.full_name ?? ''),
    role: (row.role as StaffRole) === 'bursar' ? 'bursar' : 'staff',
    status: (row.status as InvitationStatus) || 'Pending',
    invitedBy: row.invited_by ? String(row.invited_by) : null,
    acceptedBy: row.accepted_by ? String(row.accepted_by) : null,
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapPlatformOverview(data: Record<string, unknown>): PlatformOverview {
  const stats = (data.stats as Record<string, unknown>) || {};
  const schoolsRaw = Array.isArray(data.schools) ? (data.schools as Record<string, unknown>[]) : [];

  const schools: PlatformSchoolSummary[] = schoolsRaw.map((s) => ({
    id: String(s.id),
    schoolName: String(s.school_name ?? ''),
    institutionType: (s.institution_type as InstitutionType) || 'Private School',
    schoolEmail: String(s.school_email ?? ''),
    currency: (s.currency as CurrencyCode) || 'NGN',
    status: (s.status as SchoolStatus) || 'Active',
    createdAt: String(s.created_at ?? ''),
    studentCount: Number(s.student_count ?? 0),
    staffCount: Number(s.staff_count ?? 0),
    totalCollected: Number(s.total_collected ?? 0),
    paymentCount: Number(s.payment_count ?? 0),
  }));

  return {
    stats: {
      totalSchools: Number(stats.total_schools ?? 0),
      activeSchools: Number(stats.active_schools ?? 0),
      suspendedSchools: Number(stats.suspended_schools ?? 0),
      totalStudents: Number(stats.total_students ?? 0),
      totalUsers: Number(stats.total_users ?? 0),
      totalPayments: Number(stats.total_payments ?? 0),
      totalRevenue: Number(stats.total_revenue ?? 0),
    },
    schools,
  };
}

export function mapSession(row: Record<string, unknown>): AcademicSession {
  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    startDate: String(row.start_date ?? ''),
    endDate: String(row.end_date ?? ''),
    isActive: Boolean(row.is_active),
    isArchived: Boolean(row.is_archived),
    archivedAt: row.archived_at ? String(row.archived_at) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapTerm(row: Record<string, unknown>): AcademicTerm {
  const rawType = String(row.term_type ?? '');
  const inferredName = String(row.name ?? '').trim().toLowerCase();
  const termType: TermType =
    rawType === 'First Term' || rawType === 'Second Term' || rawType === 'Third Term' || rawType === 'Custom'
      ? rawType
      : inferredName === 'first term'
        ? 'First Term'
        : inferredName === 'second term'
          ? 'Second Term'
          : inferredName === 'third term'
            ? 'Third Term'
            : 'Custom';

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    sessionId: String(row.session_id),
    name: String(row.name ?? ''),
    termType,
    sortOrder: Number(row.sort_order ?? (termType === 'First Term' ? 1 : termType === 'Second Term' ? 2 : termType === 'Third Term' ? 3 : 4)),
    startDate: String(row.start_date ?? ''),
    endDate: String(row.end_date ?? ''),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapClass(row: Record<string, unknown>): SchoolClass {
  const rawCategory = String(row.category ?? 'Secondary');
  const category: ClassCategory =
    rawCategory === 'Nursery' || rawCategory === 'Primary' || rawCategory === 'Secondary' || rawCategory === 'Training'
      ? rawCategory
      : 'Secondary';

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    sessionId: row.session_id ? String(row.session_id) : null,
    classCode: String(row.class_code ?? ''),
    name: String(row.name ?? ''),
    category,
    description: String(row.description ?? ''),
    status: (row.status as RecordStatus) || 'Active',
    archivedAt: row.archived_at ? String(row.archived_at) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapStudent(row: Record<string, unknown>): Student {
  const rawGender = String(row.gender ?? '');
  const gender: StudentGender =
    rawGender === 'Male' || rawGender === 'Female' || rawGender === 'Other' ? rawGender : '';

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    studentCode: String(row.student_code ?? ''),
    firstName: String(row.first_name ?? ''),
    middleName: String(row.middle_name ?? ''),
    lastName: String(row.last_name ?? ''),
    gender,
    dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : null,
    classId: String(row.class_id),
    sessionId: String(row.session_id),
    guardianName: String(row.guardian_name ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    dateRegistered: String(row.date_registered ?? ''),
    status: (row.status as RecordStatus) || 'Active',
    archivedAt: row.archived_at ? String(row.archived_at) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapFeeStructureItem(row: Record<string, unknown>): FeeStructureItem {
  return {
    id: row.id ? String(row.id) : undefined,
    schoolId: row.school_id ? String(row.school_id) : undefined,
    feeStructureId: row.fee_structure_id ? String(row.fee_structure_id) : undefined,
    feeName: String(row.fee_name ?? ''),
    amount: Number(row.amount ?? 0),
    description: String(row.description ?? ''),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapFeeStructure(
  row: Record<string, unknown>,
  items: FeeStructureItem[] = []
): FeeStructure {
  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    classId: String(row.class_id),
    sessionId: String(row.session_id),
    termId: String(row.term_id),
    amount: Number(row.amount ?? 0),
    description: String(row.description ?? ''),
    items,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapStudentFeeAssignment(row: Record<string, unknown>): StudentFeeAssignment {
  const rawSnapshot = Array.isArray(row.fee_items_snapshot)
    ? (row.fee_items_snapshot as Record<string, unknown>[])
    : [];
  const feeItemsSnapshot: FeeItemSnapshot[] = rawSnapshot.map((item) => ({
    feeName: String(item.fee_name ?? item.feeName ?? ''),
    amount: Number(item.amount ?? 0),
    description: String(item.description ?? ''),
  }));

  const amountDue = Number(row.amount_due ?? 0);
  const rawBase = row.base_fee_amount !== undefined && row.base_fee_amount !== null
    ? Number(row.base_fee_amount)
    : amountDue;
  const discountAmount = Number(row.discount_amount ?? 0);
  const scholarshipAmount = Number(row.scholarship_amount ?? 0);
  const additionalCharges = Number(row.additional_charges ?? 0);
  const adjustmentDelta = Number(row.adjustment_delta ?? 0);

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    studentId: String(row.student_id),
    classId: String(row.class_id),
    feeStructureId: row.fee_structure_id ? String(row.fee_structure_id) : null,
    sessionId: String(row.session_id),
    termId: String(row.term_id),
    baseFeeAmount:
      rawBase === 0 &&
      amountDue > 0 &&
      discountAmount === 0 &&
      scholarshipAmount === 0 &&
      additionalCharges === 0 &&
      adjustmentDelta === 0
        ? amountDue
        : rawBase,
    discountAmount,
    scholarshipAmount,
    additionalCharges,
    adjustmentDelta,
    amountDue,
    feeItemsSnapshot,
    assignedBy: row.assigned_by ? String(row.assigned_by) : null,
    assignedAt: row.assigned_at ? String(row.assigned_at) : String(row.created_at ?? ''),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapFeeAdjustment(row: Record<string, unknown>): FeeAdjustment {
  const rawType = String(row.adjustment_type ?? 'Manual Adjustment');
  const adjustmentType: FeeAdjustmentType =
    rawType === 'Discount' ||
    rawType === 'Scholarship' ||
    rawType === 'Additional Charge' ||
    rawType === 'Waiver' ||
    rawType === 'Manual Adjustment'
      ? rawType
      : 'Manual Adjustment';

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    studentFeeAssignmentId: String(row.student_fee_assignment_id),
    studentId: String(row.student_id),
    adjustmentType,
    amount: Number(row.amount ?? 0),
    deltaAmount: Number(row.delta_amount ?? 0),
    reason: String(row.reason ?? ''),
    adjustedBy: row.adjusted_by ? String(row.adjusted_by) : null,
    adjustedByName: String(row.adjusted_by_name ?? 'School Admin'),
    previousAmountDue: Number(row.previous_amount_due ?? 0),
    newAmountDue: Number(row.new_amount_due ?? 0),
    createdAt: String(row.created_at ?? ''),
  };
}

export function mapPayment(row: Record<string, unknown>): PaymentRecord {
  const status: PaymentLifecycleStatus =
    String(row.status ?? 'Valid') === 'Reversed' ? 'Reversed' : 'Valid';

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    studentFeeAssignmentId: String(row.student_fee_assignment_id),
    receiptNumber: String(row.receipt_number ?? ''),
    paymentReference: String(row.payment_reference ?? row.receipt_number ?? ''),
    studentId: String(row.student_id),
    classId: String(row.class_id),
    sessionId: String(row.session_id),
    termId: String(row.term_id),
    totalFeeAtPayment: Number(row.total_fee_at_payment ?? 0),
    previousPaymentsAtPayment: Number(row.previous_payments_at_payment ?? 0),
    amountPaid: Number(row.amount_paid ?? 0),
    balanceAfterPayment: Number(row.balance_after_payment ?? 0),
    paymentDate: String(row.payment_date ?? ''),
    paymentMethod: (row.payment_method as PaymentMethod) || 'Cash',
    transactionReference: String(row.transaction_reference ?? ''),
    notes: String(row.notes ?? ''),
    recordedBy: String(row.recorded_by_name ?? ''),
    recordedByUserId: row.recorded_by ? String(row.recorded_by) : null,
    status,
    reversedAt: row.reversed_at ? String(row.reversed_at) : null,
    reversedBy: row.reversed_by ? String(row.reversed_by) : null,
    reversedByName: String(row.reversed_by_name ?? ''),
    reversalReason: String(row.reversal_reason ?? ''),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function mapPaymentReversal(row: Record<string, unknown>): PaymentReversal {
  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    paymentId: String(row.payment_id),
    studentId: String(row.student_id),
    paymentReference: String(row.payment_reference ?? ''),
    receiptNumber: String(row.receipt_number ?? ''),
    reversedAmount: Number(row.reversed_amount ?? 0),
    reason: String(row.reason ?? ''),
    reversedBy: row.reversed_by ? String(row.reversed_by) : null,
    reversedByName: String(row.reversed_by_name ?? 'School Admin'),
    previousStatus: String(row.previous_status ?? 'Valid') === 'Reversed' ? 'Reversed' : 'Valid',
    newStatus: String(row.new_status ?? 'Reversed') === 'Valid' ? 'Valid' : 'Reversed',
    createdAt: String(row.created_at ?? ''),
  };
}

export function mapReceipt(row: Record<string, unknown>): ReceiptRecord {
  const totalFeeSnapshot = Number(row.total_fee_snapshot ?? 0);
  const previousPaymentsSnapshot = Number(row.previous_payments_snapshot ?? 0);
  const rawPrevBalance =
    row.previous_balance_snapshot !== undefined && row.previous_balance_snapshot !== null
      ? Number(row.previous_balance_snapshot)
      : Math.max(0, subtractMoney(totalFeeSnapshot, previousPaymentsSnapshot));

  return {
    id: String(row.id),
    schoolId: String(row.school_id),
    paymentId: String(row.payment_id),
    studentId: String(row.student_id),
    receiptNumber: String(row.receipt_number ?? ''),
    paymentReferenceSnapshot: row.payment_reference_snapshot
      ? String(row.payment_reference_snapshot)
      : '',
    previousBalanceSnapshot: rawPrevBalance,
    schoolNameSnapshot: String(row.school_name_snapshot ?? ''),
    schoolAddressSnapshot: String(row.school_address_snapshot ?? ''),
    schoolPhoneSnapshot: String(row.school_phone_snapshot ?? ''),
    schoolEmailSnapshot: String(row.school_email_snapshot ?? ''),
    schoolLogoSnapshot: row.school_logo_snapshot ? String(row.school_logo_snapshot) : null,
    schoolMottoSnapshot: row.school_motto_snapshot ? String(row.school_motto_snapshot) : '',
    schoolWebsiteSnapshot: row.school_website_snapshot ? String(row.school_website_snapshot) : '',
    receiptTitleSnapshot: row.receipt_title_snapshot
      ? String(row.receipt_title_snapshot)
      : 'School Fee Payment Receipt',
    receiptSignatorySnapshot: row.receipt_signatory_snapshot
      ? String(row.receipt_signatory_snapshot)
      : 'Authorised Bursar / Admin',
    currencySnapshot: (row.currency_snapshot as CurrencyCode) || 'NGN',
    footerNoteSnapshot: String(row.footer_note_snapshot ?? ''),
    studentNameSnapshot: String(row.student_name_snapshot ?? ''),
    studentCodeSnapshot: String(row.student_code_snapshot ?? ''),
    classNameSnapshot: String(row.class_name_snapshot ?? ''),
    sessionNameSnapshot: String(row.session_name_snapshot ?? ''),
    termNameSnapshot: String(row.term_name_snapshot ?? ''),
    totalFeeSnapshot,
    previousPaymentsSnapshot,
    amountPaidSnapshot: Number(row.amount_paid_snapshot ?? 0),
    balanceAfterSnapshot: Number(row.balance_after_snapshot ?? 0),
    paymentDateSnapshot: String(row.payment_date_snapshot ?? ''),
    paymentMethodSnapshot: (row.payment_method_snapshot as PaymentMethod) || 'Cash',
    transactionReference: String(row.transaction_reference ?? ''),
    notes: String(row.notes ?? ''),
    recordedByName: String(row.recorded_by_name ?? ''),
    issuedAt: String(row.issued_at ?? ''),
  };
}
