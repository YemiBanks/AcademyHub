import {
  AcademicSession,
  AcademicTerm,
  FeeStructure,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  SchoolClass,
  Student,
  StudentFeeAssignment,
} from '../types';
import { fromMinorUnits, getTodayISO, subtractMoney, sumMoney, toMinorUnits } from './format';

export const METHOD_COLORS: Record<PaymentMethod, string> = {
  'Bank Transfer': '#174B87',
  POS: '#2563EB',
  Cash: '#16A34A',
  Cheque: '#D97706',
  Other: '#64748B',
};

export const STATUS_COLORS: Record<PaymentStatus, string> = {
  Paid: '#16A34A',
  Partial: '#D97706',
  Unpaid: '#DC2626',
};

export interface AnalyticsFilters {
  sessionId: string; // 'all' or session uuid
  termId: string; // 'all' or term uuid
  classId: string; // 'all' or class uuid
  dateFrom: string; // '' or YYYY-MM-DD
  dateTo: string; // '' or YYYY-MM-DD
}

export interface StudentAnalyticsRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  guardianName: string;
  phone: string;
  classId: string;
  className: string;
  totalFee: number;
  totalPaid: number;
  balance: number;
  status: PaymentStatus;
  paymentCount: number;
  lastPaymentDate: string | null;
}

export interface ClassAnalyticsRow {
  classId: string;
  name: string;
  category: string;
  shortName: string;
  students: number;
  expected: number;
  collected: number;
  outstanding: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  rate: number;
}

export interface SessionAnalyticsRow {
  sessionId: string;
  name: string;
  isActive: boolean;
  isArchived: boolean;
  termCount: number;
  students: number;
  expected: number;
  collected: number;
  outstanding: number;
  paymentCount: number;
  rate: number;
}

export interface DailyCollectionRow {
  date: string;
  count: number;
  total: number;
  cash: number;
  bankTransfer: number;
  pos: number;
  other: number;
}

export interface MonthlyCollectionRow {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Oct 2026
  count: number;
  total: number;
}

export interface PaymentMethodRow {
  method: PaymentMethod;
  amount: number;
  count: number;
  percentage: number;
  color: string;
}

export interface StatusDistributionRow {
  status: PaymentStatus;
  label: string;
  count: number;
  color: string;
}

export interface FilteredAnalytics {
  totalStudents: number;
  totalClasses: number;
  totalExpected: number;
  totalCollected: number;
  totalOutstanding: number;
  todayCollected: number;
  collectionRate: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  validPayments: PaymentRecord[];
  reversedCountInScope: number;
  reversedAmountInScope: number;
  studentRows: StudentAnalyticsRow[];
  debtRows: StudentAnalyticsRow[];
  classRows: ClassAnalyticsRow[];
  sessionRows: SessionAnalyticsRow[];
  dailyRows: DailyCollectionRow[];
  monthlyRows: MonthlyCollectionRow[];
  methodRows: PaymentMethodRow[];
  statusDistribution: StatusDistributionRow[];
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const year = Number(y);
  const month = Number(m);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return monthKey;
  }
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

function safeRate(collected: number, expected: number): number {
  const expMinor = toMinorUnits(expected);
  if (expMinor <= 0) return 0;
  return Math.min(100, Math.round((toMinorUnits(collected) / expMinor) * 100));
}

function getStudentPeriodFee(
  student: Student,
  sessionId: string,
  termId: string,
  assignments: StudentFeeAssignment[],
  feeStructures: FeeStructure[]
): number {
  const assignment = assignments.find(
    (a) => a.studentId === student.id && a.sessionId === sessionId && a.termId === termId
  );
  if (assignment) return assignment.amountDue;

  const structure = feeStructures.find(
    (f) => f.classId === student.classId && f.sessionId === sessionId && f.termId === termId
  );
  return structure?.amount ?? 0;
}

/**
 * Computes comprehensive dashboard & financial report analytics from real Supabase state.
 * Uses integer minor-unit arithmetic and strictly excludes reversed payments from valid totals.
 */
export function computeFilteredAnalytics(params: {
  students: Student[];
  classes: SchoolClass[];
  sessions: AcademicSession[];
  terms: AcademicTerm[];
  feeStructures: FeeStructure[];
  studentFeeAssignments: StudentFeeAssignment[];
  payments: PaymentRecord[];
  filters: AnalyticsFilters;
}): FilteredAnalytics {
  const {
    students,
    classes,
    sessions,
    terms,
    feeStructures,
    studentFeeAssignments,
    payments,
    filters,
  } = params;

  const activeClasses = classes.filter(
    (c) => c.status === 'Active' && (filters.classId === 'all' || c.id === filters.classId)
  );
  const activeStudents = students.filter(
    (s) => s.status === 'Active' && (filters.classId === 'all' || s.classId === filters.classId)
  );
  const studentIdSet = new Set(activeStudents.map((s) => s.id));
  const classMap = new Map(classes.map((c) => [c.id, c]));

  // Determine which (sessionId, termId) pairs are in scope for obligation calculations
  const scopedTerms = terms.filter((t) => {
    if (filters.sessionId !== 'all' && t.sessionId !== filters.sessionId) return false;
    if (filters.termId !== 'all' && t.id !== filters.termId) return false;
    return true;
  });

  // Payments matching session/term/class filters (date filter applied for collection views)
  const matchesPeriodAndClass = (p: PaymentRecord) => {
    if (filters.sessionId !== 'all' && p.sessionId !== filters.sessionId) return false;
    if (filters.termId !== 'all' && p.termId !== filters.termId) return false;
    if (filters.classId !== 'all' && p.classId !== filters.classId) return false;
    return true;
  };

  const matchesDateRange = (p: PaymentRecord) => {
    if (filters.dateFrom && p.paymentDate < filters.dateFrom) return false;
    if (filters.dateTo && p.paymentDate > filters.dateTo) return false;
    return true;
  };

  const paymentsInScope = payments.filter((p) => matchesPeriodAndClass(p) && matchesDateRange(p));
  const validPayments = paymentsInScope
    .filter((p) => p.status !== 'Reversed')
    .sort((a, b) => {
      const dateCmp = b.paymentDate.localeCompare(a.paymentDate);
      return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
    });

  const reversedInScope = paymentsInScope.filter((p) => p.status === 'Reversed');
  const reversedCountInScope = reversedInScope.length;
  const reversedAmountInScope = sumMoney(reversedInScope.map((p) => p.amountPaid));

  // Valid payments matching period & class (for exact student obligation balances)
  const validPaymentsForBalances = payments.filter(
    (p) => p.status !== 'Reversed' && matchesPeriodAndClass(p)
  );

  // Build per-student financial rows
  const hasSpecificTerm = filters.sessionId !== 'all' && filters.termId !== 'all';

  const studentRows: StudentAnalyticsRow[] = activeStudents.map((student) => {
    const cls = classMap.get(student.classId);

    // Compute expected fee across in-scope terms
    let totalFee = 0;
    if (hasSpecificTerm) {
      totalFee = getStudentPeriodFee(
        student,
        filters.sessionId,
        filters.termId,
        studentFeeAssignments,
        feeStructures
      );
    } else {
      // When viewing All terms / All sessions, sum every period where the student has an assignment
      // or a matching fee structure in scoped terms
      const feeTerms = scopedTerms.filter((t) => {
        const hasAssign = studentFeeAssignments.some(
          (a) => a.studentId === student.id && a.sessionId === t.sessionId && a.termId === t.id
        );
        const hasStruct = feeStructures.some(
          (f) => f.classId === student.classId && f.sessionId === t.sessionId && f.termId === t.id
        );
        return hasAssign || hasStruct;
      });
      totalFee = sumMoney(
        feeTerms.map((t) =>
          getStudentPeriodFee(
            student,
            t.sessionId,
            t.id,
            studentFeeAssignments,
            feeStructures
          )
        )
      );
    }

    const stValidPayments = validPaymentsForBalances
      .filter((p) => p.studentId === student.id)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
    const stDateFilteredPayments = validPayments.filter((p) => p.studentId === student.id);

    const paidTowardObligation = sumMoney(stValidPayments.map((p) => p.amountPaid));
    const rawBalance = subtractMoney(totalFee, paidTowardObligation);
    const balance = fromMinorUnits(Math.max(0, toMinorUnits(rawBalance)));

    let status: PaymentStatus = 'Unpaid';
    if (toMinorUnits(totalFee) > 0 && toMinorUnits(balance) === 0) {
      status = 'Paid';
    } else if (toMinorUnits(paidTowardObligation) > 0 && toMinorUnits(balance) > 0) {
      status = 'Partial';
    }

    // Display collected amount respecting date range filter when set
    const displayPaid =
      filters.dateFrom || filters.dateTo
        ? sumMoney(stDateFilteredPayments.map((p) => p.amountPaid))
        : paidTowardObligation;

    const fullName = [student.firstName, student.middleName, student.lastName]
      .filter(Boolean)
      .join(' ');

    return {
      studentId: student.id,
      studentCode: student.studentCode,
      fullName,
      guardianName: student.guardianName,
      phone: student.phone,
      classId: student.classId,
      className: cls?.name || 'Unassigned',
      totalFee,
      totalPaid: displayPaid,
      balance,
      status,
      paymentCount: (filters.dateFrom || filters.dateTo ? stDateFilteredPayments : stValidPayments).length,
      lastPaymentDate: (filters.dateFrom || filters.dateTo ? stDateFilteredPayments : stValidPayments)[0]?.paymentDate || null,
    };
  });

  // Totals across active students & valid payments
  const totalExpected = sumMoney(studentRows.map((r) => r.totalFee));
  const totalCollected = sumMoney(validPayments.map((p) => p.amountPaid));
  const totalPaidAllTimeInPeriod = sumMoney(
    validPaymentsForBalances
      .filter((p) => studentIdSet.has(p.studentId))
      .map((p) => p.amountPaid)
  );
  // Accurate outstanding balance reflects remaining unpaid obligations (never artificially inflated by date window)
  const totalOutstanding = fromMinorUnits(
    Math.max(0, toMinorUnits(subtractMoney(totalExpected, totalPaidAllTimeInPeriod)))
  );

  const todayISO = getTodayISO();
  const todayCollected = sumMoney(
    payments
      .filter(
        (p) =>
          p.status !== 'Reversed' &&
          p.paymentDate === todayISO &&
          (filters.classId === 'all' || p.classId === filters.classId)
      )
      .map((p) => p.amountPaid)
  );

  const paidCount = studentRows.filter((r) => r.status === 'Paid').length;
  const partialCount = studentRows.filter((r) => r.status === 'Partial').length;
  const unpaidCount = studentRows.filter((r) => r.status === 'Unpaid').length;
  const collectionRate = safeRate(totalPaidAllTimeInPeriod, totalExpected);

  // Outstanding debt rows (sorted highest debt first)
  const debtRows = [...studentRows]
    .filter((r) => toMinorUnits(r.balance) > 0)
    .sort((a, b) => toMinorUnits(b.balance) - toMinorUnits(a.balance));

  // Class breakdown rows
  const classRows: ClassAnalyticsRow[] = activeClasses.map((cls) => {
    const rows = studentRows.filter((r) => r.classId === cls.id);
    const expected = sumMoney(rows.map((r) => r.totalFee));
    const collectedInPeriod = sumMoney(
      validPayments.filter((p) => p.classId === cls.id).map((p) => p.amountPaid)
    );
    const collectedForBalance = sumMoney(
      validPaymentsForBalances.filter((p) => p.classId === cls.id).map((p) => p.amountPaid)
    );
    const outstanding = fromMinorUnits(
      Math.max(0, toMinorUnits(subtractMoney(expected, collectedForBalance)))
    );

    return {
      classId: cls.id,
      name: cls.name,
      category: cls.category,
      shortName: cls.name.length > 12 ? `${cls.name.slice(0, 12)}…` : cls.name,
      students: rows.length,
      expected,
      collected: collectedInPeriod,
      outstanding,
      paidCount: rows.filter((r) => r.status === 'Paid').length,
      partialCount: rows.filter((r) => r.status === 'Partial').length,
      unpaidCount: rows.filter((r) => r.status === 'Unpaid').length,
      rate: safeRate(collectedForBalance, expected),
    };
  });

  // Academic session breakdown rows (ignores session filter so admins can compare sessions cleanly,
  // still respects class & date filters!)
  const sessionRows: SessionAnalyticsRow[] = sessions.map((session) => {
    const sessionTerms = terms.filter((t) => t.sessionId === session.id);
    const sessionValidPayments = payments.filter(
      (p) =>
        p.status !== 'Reversed' &&
        p.sessionId === session.id &&
        (filters.classId === 'all' || p.classId === filters.classId) &&
        matchesDateRange(p)
    );
    const sessionValidAllDates = payments.filter(
      (p) =>
        p.status !== 'Reversed' &&
        p.sessionId === session.id &&
        (filters.classId === 'all' || p.classId === filters.classId)
    );

    const expected = sumMoney(
      activeStudents.flatMap((st) =>
        sessionTerms.map((t) =>
          getStudentPeriodFee(st, session.id, t.id, studentFeeAssignments, feeStructures)
        )
      )
    );
    const collected = sumMoney(sessionValidPayments.map((p) => p.amountPaid));
    const collectedAllDates = sumMoney(sessionValidAllDates.map((p) => p.amountPaid));
    const outstanding = fromMinorUnits(
      Math.max(0, toMinorUnits(subtractMoney(expected, collectedAllDates)))
    );

    const uniqueStudents = new Set<string>([
      ...studentFeeAssignments
        .filter((a) => a.sessionId === session.id && studentIdSet.has(a.studentId))
        .map((a) => a.studentId),
      ...sessionValidAllDates
        .filter((p) => studentIdSet.has(p.studentId))
        .map((p) => p.studentId),
    ]);

    return {
      sessionId: session.id,
      name: session.name,
      isActive: session.isActive,
      isArchived: session.isArchived,
      termCount: sessionTerms.length,
      students: uniqueStudents.size || activeStudents.length,
      expected,
      collected,
      outstanding,
      paymentCount: sessionValidPayments.length,
      rate: safeRate(collectedAllDates, expected),
    };
  });

  // Daily collection aggregation (valid payments only)
  const dailyMap = new Map<
    string,
    { count: number; total: number[]; cash: number[]; bank: number[]; pos: number[]; other: number[] }
  >();
  validPayments.forEach((p) => {
    const key = p.paymentDate || 'Unknown';
    if (!dailyMap.has(key)) {
      dailyMap.set(key, { count: 0, total: [], cash: [], bank: [], pos: [], other: [] });
    }
    const bucket = dailyMap.get(key)!;
    bucket.count += 1;
    bucket.total.push(p.amountPaid);
    if (p.paymentMethod === 'Cash') bucket.cash.push(p.amountPaid);
    else if (p.paymentMethod === 'Bank Transfer') bucket.bank.push(p.amountPaid);
    else if (p.paymentMethod === 'POS') bucket.pos.push(p.amountPaid);
    else bucket.other.push(p.amountPaid);
  });

  const dailyRows: DailyCollectionRow[] = Array.from(dailyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, b]) => ({
      date,
      count: b.count,
      total: sumMoney(b.total),
      cash: sumMoney(b.cash),
      bankTransfer: sumMoney(b.bank),
      pos: sumMoney(b.pos),
      other: sumMoney(b.other),
    }));

  // Monthly collection aggregation (chronological ascending for trend chart)
  const monthlyMap = new Map<string, { count: number; amounts: number[] }>();
  validPayments.forEach((p) => {
    if (!p.paymentDate || p.paymentDate.length < 7) return;
    const key = p.paymentDate.slice(0, 7);
    if (!monthlyMap.has(key)) {
      monthlyMap.set(key, { count: 0, amounts: [] });
    }
    const bucket = monthlyMap.get(key)!;
    bucket.count += 1;
    bucket.amounts.push(p.amountPaid);
  });

  const monthlyRows: MonthlyCollectionRow[] = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([monthKey, b]) => ({
      monthKey,
      label: formatMonthLabel(monthKey),
      count: b.count,
      total: sumMoney(b.amounts),
    }));

  // Payment method breakdown (valid payments only)
  const methodMap = new Map<PaymentMethod, { count: number; amounts: number[] }>();
  validPayments.forEach((p) => {
    if (!methodMap.has(p.paymentMethod)) {
      methodMap.set(p.paymentMethod, { count: 0, amounts: [] });
    }
    const bucket = methodMap.get(p.paymentMethod)!;
    bucket.count += 1;
    bucket.amounts.push(p.amountPaid);
  });

  const methodRows: PaymentMethodRow[] = Array.from(methodMap.entries())
    .map(([method, b]) => {
      const amount = sumMoney(b.amounts);
      return {
        method,
        amount,
        count: b.count,
        percentage:
          toMinorUnits(totalCollected) > 0
            ? Math.round((toMinorUnits(amount) / toMinorUnits(totalCollected)) * 100)
            : 0,
        color: METHOD_COLORS[method] || '#64748B',
      };
    })
    .sort((a, b) => toMinorUnits(b.amount) - toMinorUnits(a.amount));

  // Payment status distribution
  const statusDistribution: StatusDistributionRow[] = [
    { status: 'Paid', label: 'Fully paid', count: paidCount, color: STATUS_COLORS.Paid },
    { status: 'Partial', label: 'Partially paid', count: partialCount, color: STATUS_COLORS.Partial },
    { status: 'Unpaid', label: 'Unpaid', count: unpaidCount, color: STATUS_COLORS.Unpaid },
  ];

  return {
    totalStudents: activeStudents.length,
    totalClasses: activeClasses.length,
    totalExpected,
    totalCollected,
    totalOutstanding,
    todayCollected,
    collectionRate,
    paidCount,
    partialCount,
    unpaidCount,
    validPayments,
    reversedCountInScope,
    reversedAmountInScope,
    studentRows,
    debtRows,
    classRows,
    sessionRows,
    dailyRows,
    monthlyRows,
    methodRows,
    statusDistribution,
  };
}
