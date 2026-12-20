import { extractErrorMessage, requireSupabase } from '../lib/supabase';
import {
  AcademicSession,
  AcademicTerm,
  FeeAdjustment,
  FeeAdjustmentDirection,
  FeeAdjustmentType,
  FeeStructure,
  FeeStructureItem,
  InstitutionType,
  PaymentMethod,
  PaymentRecord,
  PaymentReversal,
  PlatformOverview,
  Profile,
  ReceiptRecord,
  RecordStatus,
  School,
  SchoolClass,
  SchoolSettings,
  SchoolStatus,
  StaffInvitation,
  StaffRole,
  Student,
  StudentFeeAssignment,
  StudentGender,
  TermType,
} from '../types';
import {
  mapClass,
  mapFeeAdjustment,
  mapFeeStructure,
  mapFeeStructureItem,
  mapPayment,
  mapPaymentReversal,
  mapPlatformOverview,
  mapProfile,
  mapReceipt,
  mapSchool,
  mapSession,
  mapStaffInvitation,
  mapStudent,
  mapStudentFeeAssignment,
  mapTerm,
} from './mappers';

export interface SchoolWorkspaceBundle {
  school: School | null;
  profile: Profile;
  sessions: AcademicSession[];
  terms: AcademicTerm[];
  classes: SchoolClass[];
  students: Student[];
  feeStructures: FeeStructure[];
  studentFeeAssignments: StudentFeeAssignment[];
  feeAdjustments: FeeAdjustment[];
  payments: PaymentRecord[];
  paymentReversals: PaymentReversal[];
  receipts: ReceiptRecord[];
  staffMembers: Profile[];
  staffInvitations: StaffInvitation[];
}

export async function fetchProfileForUser(userId: string): Promise<Profile | null> {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(extractErrorMessage(error));
  return data ? mapProfile(data) : null;
}

export async function checkPendingInvitation(email: string): Promise<StaffInvitation | null> {
  const sb = requireSupabase();
  const cleaned = email.trim().toLowerCase();
  if (!cleaned) return null;
  const { data, error } = await sb
    .from('staff_invitations')
    .select('*')
    .eq('status', 'Pending')
    .ilike('email', cleaned)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data ? mapStaffInvitation(data) : null;
}

export async function acceptStaffInvitation(fullName = ''): Promise<Profile> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('accept_staff_invitation', {
    p_full_name: fullName.trim(),
  });
  if (error) throw new Error(extractErrorMessage(error));
  return mapProfile(data as Record<string, unknown>);
}

export async function onboardSchoolAndAdmin(payload: {
  fullName: string;
  schoolName: string;
  institutionType: InstitutionType;
  currency?: string;
}): Promise<School> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('onboard_school', {
    p_full_name: payload.fullName,
    p_school_name: payload.schoolName,
    p_institution_type: payload.institutionType,
    p_currency: payload.currency || 'NGN',
  });
  if (error) throw new Error(extractErrorMessage(error));
  return mapSchool(data as Record<string, unknown>);
}

export async function loadSchoolWorkspace(userId: string): Promise<SchoolWorkspaceBundle | null> {
  const sb = requireSupabase();
  const profile = await fetchProfileForUser(userId);
  if (!profile) return null;

  // Super Admin has no school_id and uses the Platform Console instead
  if (profile.role === 'super_admin' || !profile.schoolId) {
    return {
      school: null,
      profile,
      sessions: [],
      terms: [],
      classes: [],
      students: [],
      feeStructures: [],
      studentFeeAssignments: [],
      feeAdjustments: [],
      payments: [],
      paymentReversals: [],
      receipts: [],
      staffMembers: [],
      staffInvitations: [],
    };
  }

  const schoolId = profile.schoolId;
  const canViewFinance = profile.role === 'school_admin' || profile.role === 'bursar';
  const isSchoolAdmin = profile.role === 'school_admin';

  // Core academic & directory data visible to all active school members
  const [schoolRes, sessionsRes, termsRes, classesRes, studentsRes] = await Promise.all([
    sb.from('schools').select('*').eq('id', schoolId).single(),
    sb.from('academic_sessions').select('*').eq('school_id', schoolId).order('start_date', { ascending: false }),
    sb.from('terms').select('*').eq('school_id', schoolId).order('start_date', { ascending: true }),
    sb.from('classes').select('*').eq('school_id', schoolId).order('name', { ascending: true }),
    sb.from('students').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
  ]);

  const coreError =
    schoolRes.error || sessionsRes.error || termsRes.error || classesRes.error || studentsRes.error;
  if (coreError) throw new Error(extractErrorMessage(coreError));

  let feeStructures: FeeStructure[] = [];
  let studentFeeAssignments: StudentFeeAssignment[] = [];
  let feeAdjustments: FeeAdjustment[] = [];
  let payments: PaymentRecord[] = [];
  let paymentReversals: PaymentReversal[] = [];
  let receipts: ReceiptRecord[] = [];

  if (canViewFinance) {
    const [
      feesRes,
      feeItemsRes,
      assignmentsRes,
      adjustmentsRes,
      paymentsRes,
      reversalsRes,
      receiptsRes,
    ] = await Promise.all([
      sb.from('fee_structures').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
      sb.from('fee_structure_items').select('*').eq('school_id', schoolId).order('sort_order', { ascending: true }),
      sb.from('student_fee_assignments').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
      sb.from('fee_adjustments').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
      sb.from('payments').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
      sb.from('payment_reversals').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
      sb.from('receipts').select('*').eq('school_id', schoolId).order('issued_at', { ascending: false }),
    ]);

    const financeError =
      feesRes.error ||
      feeItemsRes.error ||
      assignmentsRes.error ||
      adjustmentsRes.error ||
      paymentsRes.error ||
      reversalsRes.error ||
      receiptsRes.error;
    if (financeError) throw new Error(extractErrorMessage(financeError));

    const itemsByStructure = new Map<string, FeeStructureItem[]>();
    (feeItemsRes.data || []).forEach((row) => {
      const mapped = mapFeeStructureItem(row);
      const key = mapped.feeStructureId || '';
      if (!key) return;
      const list = itemsByStructure.get(key) || [];
      list.push(mapped);
      itemsByStructure.set(key, list);
    });

    feeStructures = (feesRes.data || []).map((row) =>
      mapFeeStructure(row, itemsByStructure.get(String(row.id)) || [])
    );
    studentFeeAssignments = (assignmentsRes.data || []).map(mapStudentFeeAssignment);
    feeAdjustments = (adjustmentsRes.data || []).map(mapFeeAdjustment);
    payments = (paymentsRes.data || []).map(mapPayment);
    paymentReversals = (reversalsRes.data || []).map(mapPaymentReversal);
    receipts = (receiptsRes.data || []).map(mapReceipt);
  }

  let staffMembers: Profile[] = [];
  let staffInvitations: StaffInvitation[] = [];

  if (isSchoolAdmin) {
    const [staffRes, invitesRes] = await Promise.all([
      sb.from('profiles').select('*').eq('school_id', schoolId).order('created_at', { ascending: true }),
      sb.from('staff_invitations').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
    ]);
    const adminError = staffRes.error || invitesRes.error;
    if (adminError) throw new Error(extractErrorMessage(adminError));

    staffMembers = (staffRes.data || []).map(mapProfile);
    staffInvitations = (invitesRes.data || []).map(mapStaffInvitation);
  }

  return {
    school: mapSchool(schoolRes.data),
    profile,
    sessions: (sessionsRes.data || []).map(mapSession),
    terms: (termsRes.data || []).map(mapTerm),
    classes: (classesRes.data || []).map(mapClass),
    students: (studentsRes.data || []).map(mapStudent),
    feeStructures,
    studentFeeAssignments,
    feeAdjustments,
    payments,
    paymentReversals,
    receipts,
    staffMembers,
    staffInvitations,
  };
}

export async function inviteStaffMember(
  schoolId: string,
  invitedBy: string,
  payload: { email: string; fullName: string; role: StaffRole }
): Promise<StaffInvitation> {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('staff_invitations')
    .insert({
      school_id: schoolId,
      email: payload.email.trim().toLowerCase(),
      full_name: payload.fullName.trim(),
      role: payload.role,
      status: 'Pending',
      invited_by: invitedBy,
    })
    .select('*')
    .single();
  if (error) throw new Error(extractErrorMessage(error));
  return mapStaffInvitation(data);
}

export async function revokeStaffInvitation(
  schoolId: string,
  invitationId: string
): Promise<StaffInvitation> {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('staff_invitations')
    .update({ status: 'Revoked' })
    .eq('id', invitationId)
    .eq('school_id', schoolId)
    .select('*')
    .single();
  if (error) throw new Error(extractErrorMessage(error));
  return mapStaffInvitation(data);
}

export async function manageSchoolStaffRpc(
  profileId: string,
  role: StaffRole,
  isActive: boolean
): Promise<Profile> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('manage_school_staff', {
    p_profile_id: profileId,
    p_role: role,
    p_is_active: isActive,
  });
  if (error) throw new Error(extractErrorMessage(error));
  return mapProfile(data as Record<string, unknown>);
}

export async function fetchPlatformOverview(): Promise<PlatformOverview> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('get_platform_overview');
  if (error) throw new Error(extractErrorMessage(error));
  return mapPlatformOverview((data as Record<string, unknown>) || {});
}

export async function updateSchoolStatusRpc(
  schoolId: string,
  status: SchoolStatus
): Promise<School> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('set_school_status', {
    p_school_id: schoolId,
    p_status: status,
  });
  if (error) throw new Error(extractErrorMessage(error));
  return mapSchool(data as Record<string, unknown>);
}

const SCHOOL_LOGOS_BUCKET = 'school-logos';
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

function getLogoExtension(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

export function validateLogoFile(file: File): string | null {
  if (!ALLOWED_LOGO_TYPES.includes(file.type as (typeof ALLOWED_LOGO_TYPES)[number])) {
    return 'Please upload a PNG, JPG, or WebP image. SVG files are not allowed for security reasons.';
  }
  if (file.size > MAX_LOGO_BYTES) {
    return 'Logo image must be 2 MB or smaller.';
  }
  return null;
}

export async function uploadSchoolLogo(
  schoolId: string,
  file: File,
  previousStoragePath?: string | null
): Promise<{ publicUrl: string; storagePath: string; school: School }> {
  const validationError = validateLogoFile(file);
  if (validationError) throw new Error(validationError);

  const sb = requireSupabase();
  const ext = getLogoExtension(file.type);
  const storagePath = `${schoolId}/logo-${Date.now()}.${ext}`;

  const { error: uploadError } = await sb.storage
    .from(SCHOOL_LOGOS_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    if (uploadError.message.toLowerCase().includes('bucket not found')) {
      throw new Error(
        'Storage bucket "school-logos" is missing. Run supabase/migrations/004_school_management_and_storage.sql in your Supabase SQL Editor.'
      );
    }
    throw new Error(extractErrorMessage(uploadError));
  }

  const { data: pubData } = sb.storage.from(SCHOOL_LOGOS_BUCKET).getPublicUrl(storagePath);
  const publicUrl = pubData.publicUrl;

  const { data: schoolData, error: schoolErr } = await sb
    .from('schools')
    .update({
      logo_url: publicUrl,
      logo_storage_path: storagePath,
    })
    .eq('id', schoolId)
    .select('*')
    .single();

  if (schoolErr) {
    // Clean up orphaned object if DB update fails
    await sb.storage.from(SCHOOL_LOGOS_BUCKET).remove([storagePath]);
    throw new Error(extractErrorMessage(schoolErr));
  }

  // Clean up previous logo file belonging strictly to this school's folder
  if (
    previousStoragePath &&
    previousStoragePath.startsWith(`${schoolId}/`) &&
    previousStoragePath !== storagePath
  ) {
    await sb.storage.from(SCHOOL_LOGOS_BUCKET).remove([previousStoragePath]);
  }

  return { publicUrl, storagePath, school: mapSchool(schoolData) };
}

export async function removeSchoolLogo(
  schoolId: string,
  storagePath?: string | null
): Promise<School> {
  const sb = requireSupabase();

  const { data: schoolData, error: schoolErr } = await sb
    .from('schools')
    .update({
      logo_url: null,
      logo_storage_path: null,
    })
    .eq('id', schoolId)
    .select('*')
    .single();

  if (schoolErr) throw new Error(extractErrorMessage(schoolErr));

  if (storagePath && storagePath.startsWith(`${schoolId}/`)) {
    await sb.storage.from(SCHOOL_LOGOS_BUCKET).remove([storagePath]);
  }

  return mapSchool(schoolData);
}

export async function updateSchoolSettingsInDb(
  schoolId: string,
  profileId: string,
  next: Partial<SchoolSettings>
): Promise<{ school: School; profile: Profile | null }> {
  const sb = requireSupabase();
  const schoolPatch: Record<string, unknown> = {};
  if (next.schoolName !== undefined) schoolPatch.school_name = next.schoolName.trim();
  if (next.institutionType !== undefined) schoolPatch.institution_type = next.institutionType;
  if (next.schoolMotto !== undefined) schoolPatch.school_motto = next.schoolMotto.trim();
  if (next.schoolAddress !== undefined) schoolPatch.school_address = next.schoolAddress.trim();
  if (next.schoolPhone !== undefined) schoolPatch.school_phone = next.schoolPhone.trim();
  if (next.secondaryPhone !== undefined) schoolPatch.secondary_phone = next.secondaryPhone.trim();
  if (next.schoolEmail !== undefined) schoolPatch.school_email = next.schoolEmail.trim();
  if (next.schoolWebsite !== undefined) schoolPatch.school_website = next.schoolWebsite.trim();
  if (next.contactPersonName !== undefined) {
    schoolPatch.contact_person_name = next.contactPersonName.trim();
  }
  if (next.currency !== undefined) schoolPatch.currency = next.currency;
  if (next.logoUrl !== undefined) schoolPatch.logo_url = next.logoUrl;
  if (next.logoStoragePath !== undefined) schoolPatch.logo_storage_path = next.logoStoragePath;
  if (next.receiptTitle !== undefined) schoolPatch.receipt_title = next.receiptTitle.trim();
  if (next.receiptSignatory !== undefined) {
    schoolPatch.receipt_signatory = next.receiptSignatory.trim();
  }
  if (next.receiptFooterNote !== undefined) schoolPatch.receipt_footer_note = next.receiptFooterNote.trim();
  if (next.receiptPrefix !== undefined) schoolPatch.receipt_prefix = next.receiptPrefix.trim();
  if (next.studentIdPrefix !== undefined) schoolPatch.student_id_prefix = next.studentIdPrefix.trim();

  const { data: schoolData, error: schoolErr } = await sb
    .from('schools')
    .update(schoolPatch)
    .eq('id', schoolId)
    .select('*')
    .single();
  if (schoolErr) throw new Error(extractErrorMessage(schoolErr));

  let updatedProfile: Profile | null = null;
  if (next.adminName !== undefined || next.adminEmail !== undefined) {
    const profilePatch: Record<string, unknown> = {};
    if (next.adminName !== undefined) profilePatch.full_name = next.adminName.trim();
    if (next.adminEmail !== undefined) profilePatch.email = next.adminEmail.trim();
    const { data: pData, error: pErr } = await sb
      .from('profiles')
      .update(profilePatch)
      .eq('id', profileId)
      .eq('school_id', schoolId)
      .select('*')
      .single();
    if (pErr) throw new Error(extractErrorMessage(pErr));
    updatedProfile = mapProfile(pData);
  }

  return { school: mapSchool(schoolData), profile: updatedProfile };
}

export async function createAcademicSession(
  _schoolId: string,
  payload: {
    name: string;
    description?: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    seedStandardTerms?: boolean;
  }
): Promise<{ session: AcademicSession; terms: AcademicTerm[] }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('create_academic_session_with_terms', {
    p_name: payload.name.trim(),
    p_start_date: payload.startDate,
    p_end_date: payload.endDate,
    p_description: (payload.description || '').trim(),
    p_set_active: payload.isActive,
    p_seed_standard_terms: payload.seedStandardTerms ?? true,
  });
  if (error) {
    if (error.message.includes('uq_sessions_school_name_ci')) {
      throw new Error(`An academic session named "${payload.name.trim()}" already exists.`);
    }
    throw new Error(extractErrorMessage(error));
  }
  const result = data as { session: Record<string, unknown>; terms: Record<string, unknown>[] };
  return {
    session: mapSession(result.session),
    terms: Array.isArray(result.terms) ? result.terms.map(mapTerm) : [],
  };
}

export async function updateAcademicSessionInDb(
  schoolId: string,
  sessionId: string,
  payload: { name: string; description?: string; startDate: string; endDate: string }
): Promise<AcademicSession> {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('academic_sessions')
    .update({
      name: payload.name.trim(),
      description: (payload.description || '').trim(),
      start_date: payload.startDate,
      end_date: payload.endDate,
    })
    .eq('id', sessionId)
    .eq('school_id', schoolId)
    .select('*')
    .single();
  if (error) {
    if (error.message.includes('uq_sessions_school_name_ci')) {
      throw new Error(`An academic session named "${payload.name.trim()}" already exists.`);
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapSession(data);
}

export async function archiveAcademicSessionRpc(
  sessionId: string,
  archive: boolean
): Promise<AcademicSession> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('archive_academic_session', {
    p_session_id: sessionId,
    p_archive: archive,
  });
  if (error) throw new Error(extractErrorMessage(error));
  return mapSession(data as Record<string, unknown>);
}

export async function setActiveSessionRpc(
  sessionId: string
): Promise<{ session: AcademicSession; term: AcademicTerm }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('set_active_session', {
    p_session_id: sessionId,
  });
  if (error) throw new Error(extractErrorMessage(error));
  const result = data as { session: Record<string, unknown>; term: Record<string, unknown> };
  return {
    session: mapSession(result.session),
    term: mapTerm(result.term),
  };
}

function getTermSortOrder(termType: TermType): number {
  switch (termType) {
    case 'First Term':
      return 1;
    case 'Second Term':
      return 2;
    case 'Third Term':
      return 3;
    default:
      return 4;
  }
}

export async function createAcademicTerm(
  schoolId: string,
  payload: {
    sessionId: string;
    name: string;
    termType?: TermType;
    startDate: string;
    endDate: string;
  }
): Promise<AcademicTerm> {
  const sb = requireSupabase();
  const termType: TermType = payload.termType || 'Custom';
  const { data, error } = await sb
    .from('terms')
    .insert({
      school_id: schoolId,
      session_id: payload.sessionId,
      name: payload.name.trim(),
      term_type: termType,
      sort_order: getTermSortOrder(termType),
      start_date: payload.startDate,
      end_date: payload.endDate,
      is_active: false,
    })
    .select('*')
    .single();
  if (error) {
    if (error.message.includes('uq_terms_session_name_ci')) {
      throw new Error(`A term named "${payload.name.trim()}" already exists in this session.`);
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapTerm(data);
}

export async function updateAcademicTermInDb(
  schoolId: string,
  termId: string,
  payload: { name: string; termType?: TermType; startDate: string; endDate: string }
): Promise<AcademicTerm> {
  const sb = requireSupabase();
  const termType: TermType = payload.termType || 'Custom';
  const { data, error } = await sb
    .from('terms')
    .update({
      name: payload.name.trim(),
      term_type: termType,
      sort_order: getTermSortOrder(termType),
      start_date: payload.startDate,
      end_date: payload.endDate,
    })
    .eq('id', termId)
    .eq('school_id', schoolId)
    .select('*')
    .single();
  if (error) {
    if (error.message.includes('uq_terms_session_name_ci')) {
      throw new Error(`A term named "${payload.name.trim()}" already exists in this session.`);
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapTerm(data);
}

export async function activateTermRpc(termId: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc('set_active_term', { p_term_id: termId });
  if (error) throw new Error(extractErrorMessage(error));
}

export async function createSchoolClass(
  schoolId: string,
  classCount: number,
  payload: Omit<SchoolClass, 'id' | 'schoolId' | 'classCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>
): Promise<SchoolClass> {
  const sb = requireSupabase();
  const classCode = `CLS-${String(classCount + 1).padStart(3, '0')}-${Math.floor(100 + Math.random() * 899)}`;
  const { data, error } = await sb
    .from('classes')
    .insert({
      school_id: schoolId,
      session_id: payload.sessionId || null,
      class_code: classCode,
      name: payload.name.trim(),
      category: payload.category,
      description: payload.description.trim(),
      status: payload.status,
      archived_at: payload.status === 'Inactive' ? new Date().toISOString() : null,
    })
    .select('*')
    .single();
  if (error) {
    if (
      error.message.includes('uq_classes_school_session_name_ci') ||
      error.message.includes('uq_classes_school_name_ci')
    ) {
      throw new Error(`A class named "${payload.name.trim()}" already exists for this academic session.`);
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapClass(data);
}

export async function updateSchoolClass(
  schoolId: string,
  id: string,
  payload: Partial<Omit<SchoolClass, 'id' | 'schoolId' | 'classCode' | 'archivedAt' | 'createdAt' | 'updatedAt'>>
): Promise<SchoolClass> {
  const sb = requireSupabase();
  const patch: Record<string, unknown> = {};
  if (payload.name !== undefined) patch.name = payload.name.trim();
  if (payload.sessionId !== undefined) patch.session_id = payload.sessionId || null;
  if (payload.category !== undefined) patch.category = payload.category;
  if (payload.description !== undefined) patch.description = payload.description.trim();
  if (payload.status !== undefined) {
    patch.status = payload.status;
    patch.archived_at = payload.status === 'Inactive' ? new Date().toISOString() : null;
  }

  const { data, error } = await sb
    .from('classes')
    .update(patch)
    .eq('id', id)
    .eq('school_id', schoolId)
    .select('*')
    .single();
  if (error) {
    if (
      error.message.includes('uq_classes_school_session_name_ci') ||
      error.message.includes('uq_classes_school_name_ci')
    ) {
      throw new Error(
        `A class named "${(payload.name || '').trim()}" already exists for this academic session.`
      );
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapClass(data);
}

export async function saveFeeStructureWithItemsRpc(payload: {
  id?: string | null;
  classId: string;
  sessionId: string;
  termId: string;
  description: string;
  items: Array<{ feeName: string; amount: number; description: string }>;
}): Promise<FeeStructure> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('save_fee_structure_with_items', {
    p_fee_structure_id: payload.id || null,
    p_class_id: payload.classId,
    p_session_id: payload.sessionId,
    p_term_id: payload.termId,
    p_description: payload.description.trim(),
    p_items: payload.items.map((item) => ({
      fee_name: item.feeName.trim(),
      amount: item.amount,
      description: item.description.trim(),
    })),
  });
  if (error) throw new Error(extractErrorMessage(error));
  const res = data as { fee_structure: Record<string, unknown>; items?: Record<string, unknown>[] };
  const mappedItems = Array.isArray(res.items) ? res.items.map(mapFeeStructureItem) : [];
  return mapFeeStructure(res.fee_structure, mappedItems);
}

export async function assignFeeStructureToStudentsRpc(
  feeStructureId: string,
  studentIds: string[]
): Promise<{
  assignedCount: number;
  skippedCount: number;
  assignments: StudentFeeAssignment[];
}> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('assign_fee_structure_to_students', {
    p_fee_structure_id: feeStructureId,
    p_student_ids: studentIds,
  });
  if (error) throw new Error(extractErrorMessage(error));
  const res = data as {
    assigned_count?: number;
    skipped_count?: number;
    assignments?: Record<string, unknown>[];
  };
  return {
    assignedCount: Number(res.assigned_count ?? 0),
    skippedCount: Number(res.skipped_count ?? 0),
    assignments: Array.isArray(res.assignments)
      ? res.assignments.map(mapStudentFeeAssignment)
      : [],
  };
}

export async function recordFeeAdjustmentRpc(payload: {
  assignmentId: string;
  adjustmentType: FeeAdjustmentType;
  amount: number;
  reason: string;
  direction?: FeeAdjustmentDirection;
}): Promise<{ assignment: StudentFeeAssignment; adjustment: FeeAdjustment }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('record_fee_adjustment', {
    p_assignment_id: payload.assignmentId,
    p_adjustment_type: payload.adjustmentType,
    p_amount: payload.amount,
    p_reason: payload.reason.trim(),
    p_direction: payload.direction || 'decrease',
  });
  if (error) throw new Error(extractErrorMessage(error));
  const res = data as {
    assignment: Record<string, unknown>;
    adjustment: Record<string, unknown>;
  };
  return {
    assignment: mapStudentFeeAssignment(res.assignment),
    adjustment: mapFeeAdjustment(res.adjustment),
  };
}

export async function deleteFeeStructureInDb(schoolId: string, id: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb
    .from('fee_structures')
    .delete()
    .eq('id', id)
    .eq('school_id', schoolId);
  if (error) throw new Error(extractErrorMessage(error));
}

export async function registerStudentRpc(payload: {
  firstName: string;
  middleName?: string;
  lastName: string;
  gender?: StudentGender;
  dateOfBirth?: string | null;
  classId: string;
  sessionId: string;
  guardianName: string;
  phone: string;
  email: string;
  dateRegistered?: string;
  status: RecordStatus;
}): Promise<Student> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('register_student', {
    p_first_name: payload.firstName.trim(),
    p_last_name: payload.lastName.trim(),
    p_class_id: payload.classId,
    p_session_id: payload.sessionId,
    p_guardian_name: payload.guardianName.trim(),
    p_phone: payload.phone.trim(),
    p_email: payload.email.trim(),
    p_status: payload.status,
    p_middle_name: (payload.middleName || '').trim(),
    p_gender: payload.gender || '',
    p_date_of_birth: payload.dateOfBirth || null,
    p_date_registered: payload.dateRegistered || null,
  });
  if (error) {
    if (
      error.message.includes('uq_students_school_code') ||
      error.message.toLowerCase().includes('duplicate key')
    ) {
      throw new Error('A student with this admission number already exists in your school.');
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapStudent(data as Record<string, unknown>);
}

export async function updateStudentInDb(
  schoolId: string,
  id: string,
  payload: Partial<Omit<Student, 'id' | 'schoolId' | 'archivedAt' | 'createdAt' | 'updatedAt'>>
): Promise<Student> {
  const sb = requireSupabase();
  const patch: Record<string, unknown> = {};
  if (payload.studentCode !== undefined) patch.student_code = payload.studentCode.trim().toUpperCase();
  if (payload.firstName !== undefined) patch.first_name = payload.firstName.trim();
  if (payload.middleName !== undefined) patch.middle_name = payload.middleName.trim();
  if (payload.lastName !== undefined) patch.last_name = payload.lastName.trim();
  if (payload.gender !== undefined) patch.gender = payload.gender;
  if (payload.dateOfBirth !== undefined) patch.date_of_birth = payload.dateOfBirth || null;
  if (payload.classId !== undefined) patch.class_id = payload.classId;
  if (payload.sessionId !== undefined) patch.session_id = payload.sessionId;
  if (payload.guardianName !== undefined) patch.guardian_name = payload.guardianName.trim();
  if (payload.phone !== undefined) patch.phone = payload.phone.trim();
  if (payload.email !== undefined) patch.email = payload.email.trim();
  if (payload.dateRegistered !== undefined) patch.date_registered = payload.dateRegistered;
  if (payload.status !== undefined) {
    patch.status = payload.status;
    patch.archived_at = payload.status === 'Inactive' ? new Date().toISOString() : null;
  }

  const { data, error } = await sb
    .from('students')
    .update(patch)
    .eq('id', id)
    .eq('school_id', schoolId)
    .select('*')
    .single();
  if (error) {
    if (error.message.includes('uq_students_school_code')) {
      throw new Error(
        `Admission number "${(payload.studentCode || '').trim()}" is already assigned to another student.`
      );
    }
    throw new Error(extractErrorMessage(error));
  }
  return mapStudent(data);
}

export async function archiveStudentRpc(studentId: string, archive: boolean): Promise<Student> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('archive_student', {
    p_student_id: studentId,
    p_archive: archive,
  });
  if (error) throw new Error(extractErrorMessage(error));
  return mapStudent(data as Record<string, unknown>);
}

export async function deleteOrArchiveStudentInDb(
  schoolId: string,
  id: string,
  hasFinancialRecords: boolean
): Promise<{ action: 'deleted' | 'archived' }> {
  const sb = requireSupabase();
  if (hasFinancialRecords) {
    await archiveStudentRpc(id, true);
    return { action: 'archived' };
  }
  const { error } = await sb
    .from('students')
    .delete()
    .eq('id', id)
    .eq('school_id', schoolId);
  if (error) {
    // If DB RLS or FK refuses permanent delete due to financial records, archive safely
    if (error.code === '23503' || error.message.toLowerCase().includes('policy')) {
      await archiveStudentRpc(id, true);
      return { action: 'archived' };
    }
    throw new Error(extractErrorMessage(error));
  }
  return { action: 'deleted' };
}

export async function recordStudentPaymentRpc(payload: {
  studentId: string;
  sessionId: string;
  termId: string;
  amountPaid: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionReference: string;
  notes: string;
  idempotencyKey?: string;
}): Promise<{
  payment: PaymentRecord;
  receipt: ReceiptRecord;
  assignment?: StudentFeeAssignment;
}> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('record_student_payment', {
    p_student_id: payload.studentId,
    p_session_id: payload.sessionId,
    p_term_id: payload.termId,
    p_amount_paid: payload.amountPaid,
    p_payment_date: payload.paymentDate,
    p_payment_method: payload.paymentMethod,
    p_transaction_reference: payload.transactionReference.trim(),
    p_notes: payload.notes.trim(),
    p_idempotency_key: payload.idempotencyKey || null,
  });
  if (error) throw new Error(extractErrorMessage(error));
  const result = data as {
    payment: Record<string, unknown>;
    receipt: Record<string, unknown>;
    assignment?: Record<string, unknown>;
  };
  return {
    payment: mapPayment(result.payment),
    receipt: mapReceipt(result.receipt),
    assignment: result.assignment ? mapStudentFeeAssignment(result.assignment) : undefined,
  };
}

export async function reverseStudentPaymentRpc(
  paymentId: string,
  reason: string
): Promise<{ payment: PaymentRecord; reversal: PaymentReversal }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('reverse_student_payment', {
    p_payment_id: paymentId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(extractErrorMessage(error));
  const result = data as {
    payment: Record<string, unknown>;
    reversal: Record<string, unknown>;
  };
  return {
    payment: mapPayment(result.payment),
    reversal: mapPaymentReversal(result.reversal),
  };
}
