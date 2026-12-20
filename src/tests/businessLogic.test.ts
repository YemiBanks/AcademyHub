import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCurrency,
  formatExactCurrency,
  fromMinorUnits,
  isValidEmail,
  isValidPhone,
  isValidWebsiteUrl,
  parseMoneyInput,
  subtractMoney,
  sumMoney,
  toMinorUnits,
} from '../utils/format';
import { computeFilteredAnalytics } from '../utils/financialAnalytics';
import { resolveReceiptData } from '../utils/receiptPdf';
import { canAccessRoute, getDefaultRouteForRole } from '../types';
import type {
  AcademicSession,
  AcademicTerm,
  FeeStructure,
  PaymentRecord,
  ReceiptRecord,
  SchoolClass,
  SchoolSettings,
  Student,
  StudentFeeAssignment,
} from '../types';

const TEST_SESSION: AcademicSession = {
  id: 'ses-1',
  schoolId: 'sch-1',
  name: '2026/2027 Session',
  description: '',
  startDate: '2026-09-01',
  endDate: '2027-07-31',
  isActive: true,
  isArchived: false,
  archivedAt: null,
  createdAt: '2026-09-01T08:00:00Z',
};

const TEST_TERM: AcademicTerm = {
  id: 'trm-1',
  schoolId: 'sch-1',
  sessionId: 'ses-1',
  name: 'First Term',
  termType: 'First Term',
  sortOrder: 1,
  startDate: '2026-09-01',
  endDate: '2026-12-18',
  isActive: true,
};

const TEST_CLASSES: SchoolClass[] = [
  {
    id: 'cls-jss1',
    schoolId: 'sch-1',
    sessionId: 'ses-1',
    classCode: 'JSS1',
    name: 'JSS 1',
    category: 'Secondary',
    description: '',
    status: 'Active',
    archivedAt: null,
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'cls-pry1',
    schoolId: 'sch-1',
    sessionId: 'ses-1',
    classCode: 'PRY1',
    name: 'Primary 1',
    category: 'Primary',
    description: '',
    status: 'Active',
    archivedAt: null,
    createdAt: '2026-09-01T08:00:00Z',
  },
];

const TEST_STUDENTS: Student[] = [
  {
    id: 'stu-1',
    schoolId: 'sch-1',
    studentCode: 'ACH-2026-0001',
    firstName: 'Ada',
    middleName: 'Ngozi',
    lastName: 'Okafor',
    gender: 'Female',
    dateOfBirth: '2014-05-12',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    guardianName: 'Chidi Okafor',
    phone: '08031234567',
    email: 'chidi@example.com',
    dateRegistered: '2026-09-01',
    status: 'Active',
    archivedAt: null,
  },
  {
    id: 'stu-2',
    schoolId: 'sch-1',
    studentCode: 'ACH-2026-0002',
    firstName: 'Tunde',
    middleName: '',
    lastName: 'Balogun',
    gender: 'Male',
    dateOfBirth: '2015-02-20',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    guardianName: 'Amina Balogun',
    phone: '08029876543',
    email: '',
    dateRegistered: '2026-09-01',
    status: 'Active',
    archivedAt: null,
  },
  {
    id: 'stu-3',
    schoolId: 'sch-1',
    studentCode: 'ACH-2026-0003',
    firstName: 'Zainab',
    middleName: '',
    lastName: 'Musa',
    gender: 'Female',
    dateOfBirth: '2018-08-03',
    classId: 'cls-pry1',
    sessionId: 'ses-1',
    guardianName: 'Ibrahim Musa',
    phone: '08055551234',
    email: '',
    dateRegistered: '2026-09-02',
    status: 'Active',
    archivedAt: null,
  },
];

const TEST_STRUCTURES: FeeStructure[] = [
  {
    id: 'fee-jss1',
    schoolId: 'sch-1',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    amount: 100000,
    description: 'JSS 1 First Term',
    items: [
      { feeName: 'Tuition', amount: 80000, description: '' },
      { feeName: 'ICT & Library', amount: 20000, description: '' },
    ],
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'fee-pry1',
    schoolId: 'sch-1',
    classId: 'cls-pry1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    amount: 60000,
    description: 'Primary 1 First Term',
    items: [{ feeName: 'Tuition', amount: 60000, description: '' }],
    createdAt: '2026-09-01T08:00:00Z',
  },
];

const TEST_ASSIGNMENTS: StudentFeeAssignment[] = [
  {
    id: 'asg-1',
    schoolId: 'sch-1',
    studentId: 'stu-1',
    classId: 'cls-jss1',
    feeStructureId: 'fee-jss1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    baseFeeAmount: 100000,
    discountAmount: 10000, // 10k sibling discount
    scholarshipAmount: 0,
    additionalCharges: 5000, // 5k bus fee
    adjustmentDelta: 0,
    amountDue: 95000, // 100,000 - 10,000 + 5,000
    feeItemsSnapshot: [],
    createdAt: '2026-09-01T08:00:00Z',
  },
];

const TEST_PAYMENTS: PaymentRecord[] = [
  // Full settlement for Ada (95,000 in two valid instalments: 50,000.25 + 44,999.75)
  {
    id: 'pay-1',
    schoolId: 'sch-1',
    studentFeeAssignmentId: 'asg-1',
    receiptNumber: 'ACH-RCP-000001',
    paymentReference: 'ACH-PAY-000001',
    studentId: 'stu-1',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    totalFeeAtPayment: 95000,
    previousPaymentsAtPayment: 0,
    amountPaid: 50000.25,
    balanceAfterPayment: 44999.75,
    paymentDate: '2026-09-10',
    paymentMethod: 'Bank Transfer',
    transactionReference: 'TRX-001',
    notes: 'First instalment',
    recordedBy: 'Bursar Jane',
    status: 'Valid',
    reversedAt: null,
    reversedBy: null,
    reversedByName: '',
    reversalReason: '',
    createdAt: '2026-09-10T10:00:00Z',
  },
  {
    id: 'pay-2',
    schoolId: 'sch-1',
    studentFeeAssignmentId: 'asg-1',
    receiptNumber: 'ACH-RCP-000002',
    paymentReference: 'ACH-PAY-000002',
    studentId: 'stu-1',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    totalFeeAtPayment: 95000,
    previousPaymentsAtPayment: 50000.25,
    amountPaid: 44999.75,
    balanceAfterPayment: 0,
    paymentDate: '2026-10-05',
    paymentMethod: 'POS',
    transactionReference: 'POS-002',
    notes: 'Final balance',
    recordedBy: 'Bursar Jane',
    status: 'Valid',
    reversedAt: null,
    reversedBy: null,
    reversedByName: '',
    reversalReason: '',
    createdAt: '2026-10-05T11:30:00Z',
  },
  // Partial valid payment for Tunde (35,000 of 100,000)
  {
    id: 'pay-3',
    schoolId: 'sch-1',
    studentFeeAssignmentId: 'asg-2',
    receiptNumber: 'ACH-RCP-000003',
    paymentReference: 'ACH-PAY-000003',
    studentId: 'stu-2',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    totalFeeAtPayment: 100000,
    previousPaymentsAtPayment: 0,
    amountPaid: 35000,
    balanceAfterPayment: 65000,
    paymentDate: '2026-10-12',
    paymentMethod: 'Cash',
    transactionReference: '',
    notes: '',
    recordedBy: 'Bursar Jane',
    status: 'Valid',
    reversedAt: null,
    reversedBy: null,
    reversedByName: '',
    reversalReason: '',
    createdAt: '2026-10-12T09:15:00Z',
  },
  // Reversed payment for Tunde (20,000 — MUST be excluded from valid totals & balances!)
  {
    id: 'pay-4-rev',
    schoolId: 'sch-1',
    studentFeeAssignmentId: 'asg-2',
    receiptNumber: 'ACH-RCP-000004',
    paymentReference: 'ACH-PAY-000004',
    studentId: 'stu-2',
    classId: 'cls-jss1',
    sessionId: 'ses-1',
    termId: 'trm-1',
    totalFeeAtPayment: 100000,
    previousPaymentsAtPayment: 35000,
    amountPaid: 20000,
    balanceAfterPayment: 45000,
    paymentDate: '2026-10-15',
    paymentMethod: 'Bank Transfer',
    transactionReference: 'TRX-BOUNCED',
    notes: '',
    recordedBy: 'Bursar Jane',
    status: 'Reversed',
    reversedAt: '2026-10-16T08:00:00Z',
    reversedBy: 'admin-1',
    reversedByName: 'Admin John',
    reversalReason: 'Bounced transfer returned by bank',
    createdAt: '2026-10-15T14:00:00Z',
  },
];

const TEST_SETTINGS: SchoolSettings = {
  schoolName: 'Bright Future Academy (Updated Name)',
  schoolMotto: 'Excellence Always',
  schoolAddress: '12 Main Street, Lagos',
  schoolPhone: '08000000000',
  secondaryPhone: '',
  schoolEmail: 'info@brightfuture.edu.ng',
  schoolWebsite: 'https://brightfuture.edu.ng',
  contactPersonName: 'Admin John',
  currency: 'NGN',
  adminName: 'Admin John',
  adminEmail: 'admin@brightfuture.edu.ng',
  adminRole: 'School Admin',
  institutionType: 'Private School',
  logoUrl: null,
  logoStoragePath: null,
  receiptTitle: 'Official School Fee Receipt',
  receiptSignatory: 'Bursar',
  receiptFooterNote: 'Thank you.',
  receiptPrefix: 'ACH-RCP',
  studentIdPrefix: 'ACH-2026',
};

describe('Monetary Arithmetic & Floating-Point Safety', () => {
  it('avoids IEEE-754 floating-point drift on decimal additions and subtractions', () => {
    assert.equal(sumMoney([0.1, 0.2]), 0.3);
    assert.equal(sumMoney([50000.25, 44999.75]), 95000);
    assert.equal(subtractMoney(95000, 50000.25, 44999.75), 0);
    assert.equal(subtractMoney(50000.3, 20000.1), 30000.2);
    assert.equal(toMinorUnits('12,345.67'), 1234567);
    assert.equal(fromMinorUnits(1234567), 12345.67);
  });

  it('strictly validates user money input strings', () => {
    assert.equal(parseMoneyInput('45000'), 45000);
    assert.equal(parseMoneyInput('12,500.50'), 12500.5);
    assert.equal(parseMoneyInput('0.01'), 0.01);
    assert.equal(parseMoneyInput('-100'), null);
    assert.equal(parseMoneyInput('100.123'), null);
    assert.equal(parseMoneyInput('abc'), null);
    assert.equal(parseMoneyInput(''), null);
  });

  it('formats currency accurately with minor units', () => {
    assert.equal(formatCurrency(65000, 'NGN'), '₦65,000');
    assert.equal(formatCurrency(65000.5, 'NGN'), '₦65,000.50');
    assert.equal(formatExactCurrency(1200, 'USD'), '$1,200.00');
  });
});

describe('Payment Calculations, Reversals & Dashboard Analytics', () => {
  it('excludes reversed payments from valid totals and restores student balances', () => {
    const analytics = computeFilteredAnalytics({
      students: TEST_STUDENTS,
      classes: TEST_CLASSES,
      sessions: [TEST_SESSION],
      terms: [TEST_TERM],
      feeStructures: TEST_STRUCTURES,
      studentFeeAssignments: TEST_ASSIGNMENTS,
      payments: TEST_PAYMENTS,
      filters: {
        sessionId: 'ses-1',
        termId: 'trm-1',
        classId: 'all',
        dateFrom: '',
        dateTo: '',
      },
    });

    // Expected: Ada (95,000 assignment) + Tunde (100,000 class fee) + Zainab (60,000 class fee) = 255,000
    assert.equal(analytics.totalStudents, 3);
    assert.equal(analytics.totalClasses, 2);
    assert.equal(analytics.totalExpected, 255000);

    // Valid collected: Ada (50,000.25 + 44,999.75 = 95,000) + Tunde (35,000) = 130,000
    // Reversed 20,000 MUST NOT be included!
    assert.equal(analytics.totalCollected, 130000);
    assert.equal(analytics.totalOutstanding, 125000);
    assert.equal(analytics.reversedCountInScope, 1);
    assert.equal(analytics.reversedAmountInScope, 20000);

    // Student status distribution
    assert.equal(analytics.paidCount, 1); // Ada
    assert.equal(analytics.partialCount, 1); // Tunde
    assert.equal(analytics.unpaidCount, 1); // Zainab

    // Tunde's balance MUST remain 65,000 (100,000 - 35,000), ignoring reversed 20,000
    const tunde = analytics.studentRows.find((r) => r.studentId === 'stu-2');
    assert.ok(tunde);
    assert.equal(tunde.totalPaid, 35000);
    assert.equal(tunde.balance, 65000);
    assert.equal(tunde.status, 'Partial');

    // Outstanding debt report sorted highest balance first: Tunde (65,000) before Zainab (60,000)
    assert.equal(analytics.debtRows.length, 2);
    assert.equal(analytics.debtRows[0].studentId, 'stu-2');
    assert.equal(analytics.debtRows[1].studentId, 'stu-3');

    // Monthly totals exclude reversed 20,000 from October
    const oct = analytics.monthlyRows.find((m) => m.monthKey === '2026-10');
    assert.ok(oct);
    assert.equal(oct.total, 79999.75); // 44,999.75 + 35,000
    assert.equal(oct.count, 2);

    // Payment method totals exclude reversed bank transfer
    const bank = analytics.methodRows.find((m) => m.method === 'Bank Transfer');
    assert.ok(bank);
    assert.equal(bank.amount, 50000.25);
    assert.equal(bank.count, 1);
  });

  it('filters correctly by class and date range without corrupting outstanding balance', () => {
    const analytics = computeFilteredAnalytics({
      students: TEST_STUDENTS,
      classes: TEST_CLASSES,
      sessions: [TEST_SESSION],
      terms: [TEST_TERM],
      feeStructures: TEST_STRUCTURES,
      studentFeeAssignments: TEST_ASSIGNMENTS,
      payments: TEST_PAYMENTS,
      filters: {
        sessionId: 'ses-1',
        termId: 'trm-1',
        classId: 'cls-jss1',
        dateFrom: '2026-10-01',
        dateTo: '2026-10-31',
      },
    });

    assert.equal(analytics.totalStudents, 2);
    assert.equal(analytics.totalClasses, 1);
    assert.equal(analytics.totalExpected, 195000); // Ada 95k + Tunde 100k
    assert.equal(analytics.totalCollected, 79999.75); // Only Oct valid payments
    assert.equal(analytics.totalOutstanding, 65000); // Tunde still owes 65k
  });
});

describe('Immutable Receipt Snapshot Resolution', () => {
  it('preserves historical receipt snapshots and detects reversed status', () => {
    const historicalSnapshot: ReceiptRecord = {
      id: 'rcp-4',
      schoolId: 'sch-1',
      paymentId: 'pay-4-rev',
      studentId: 'stu-2',
      receiptNumber: 'ACH-RCP-000004',
      paymentReferenceSnapshot: 'ACH-PAY-000004',
      schoolNameSnapshot: 'Original School Name 2026',
      schoolAddressSnapshot: '1 Old Road',
      schoolPhoneSnapshot: '08011112222',
      schoolEmailSnapshot: 'old@school.edu.ng',
      schoolLogoSnapshot: null,
      currencySnapshot: 'NGN',
      footerNoteSnapshot: 'Original footer',
      studentNameSnapshot: 'Tunde Balogun',
      studentCodeSnapshot: 'ACH-2026-0002',
      classNameSnapshot: 'JSS 1',
      sessionNameSnapshot: '2026/2027 Session',
      termNameSnapshot: 'First Term',
      totalFeeSnapshot: 100000,
      previousPaymentsSnapshot: 35000,
      amountPaidSnapshot: 20000,
      balanceAfterSnapshot: 45000,
      paymentDateSnapshot: '2026-10-15',
      paymentMethodSnapshot: 'Bank Transfer',
      transactionReference: 'TRX-BOUNCED',
      notes: '',
      recordedByName: 'Bursar Jane',
      issuedAt: '2026-10-15T14:00:00Z',
    };

    const resolved = resolveReceiptData({
      receipt: historicalSnapshot,
      payment: TEST_PAYMENTS[3],
      student: TEST_STUDENTS[1],
      className: 'JSS 1',
      sessionName: '2026/2027 Session',
      termName: 'First Term',
      settings: TEST_SETTINGS,
    });

    // Preserves old school name even after settings updated
    assert.equal(resolved.schoolName, 'Original School Name 2026');
    // Computes previousBalance accurately when legacy snapshot omitted it
    assert.equal(resolved.previousBalance, 65000);
    assert.equal(resolved.paymentReference, 'ACH-PAY-000004');
    assert.equal(resolved.amountPaid, 20000);
    assert.equal(resolved.isReversed, true);
    assert.equal(resolved.reversalReason, 'Bounced transfer returned by bank');
  });
});

describe('Role-Based Access Control & Input Validation', () => {
  it('enforces strict least-privilege route guards per role', () => {
    assert.equal(getDefaultRouteForRole('super_admin'), '/platform');
    assert.equal(canAccessRoute('super_admin', '/platform'), true);
    assert.equal(canAccessRoute('super_admin', '/payments'), false);

    assert.equal(canAccessRoute('school_admin', '/settings'), true);
    assert.equal(canAccessRoute('school_admin', '/payments'), true);
    assert.equal(canAccessRoute('school_admin', '/platform'), false);

    assert.equal(canAccessRoute('bursar', '/payments'), true);
    assert.equal(canAccessRoute('bursar', '/receipts'), true);
    assert.equal(canAccessRoute('bursar', '/reports'), true);
    assert.equal(canAccessRoute('bursar', '/settings'), false);

    assert.equal(canAccessRoute('staff', '/students'), true);
    assert.equal(canAccessRoute('staff', '/classes'), true);
    assert.equal(canAccessRoute('staff', '/dashboard'), false);
    assert.equal(canAccessRoute('staff', '/payments'), false);
    assert.equal(canAccessRoute('staff', '/receipts'), false);
    assert.equal(canAccessRoute('staff', '/reports'), false);
    assert.equal(canAccessRoute('staff', '/settings'), false);
  });

  it('blocks unsafe URL schemes and validates emails and phone numbers', () => {
    assert.equal(isValidWebsiteUrl('https://school.edu.ng'), true);
    assert.equal(isValidWebsiteUrl('http://localhost:3000'), true);
    assert.equal(isValidWebsiteUrl('javascript:alert(1)'), false);
    assert.equal(isValidWebsiteUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isValidWebsiteUrl('vbscript:msgbox(1)'), false);

    assert.equal(isValidEmail('bursar@school.edu.ng'), true);
    assert.equal(isValidEmail('not-an-email'), false);
    assert.equal(isValidPhone('+234 803 123 4567'), true);
    assert.equal(isValidPhone('abc'), false);
  });
});
