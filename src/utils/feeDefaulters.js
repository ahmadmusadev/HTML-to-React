import { getCurrentAcademicYearStart } from './academicYear';
import { monthLabelUrdu } from './PayrollRunLogic';

/**
 * Extracts YYYY-MM from a date or month string (e.g. '2026-11-05' or '2026-11').
 * Returns null if missing or invalid.
 */
export function extractIsoMonth(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4})-(0[1-9]|1[0-2])(?=$|-)/);
  return match ? `${match[1]}-${match[2]}` : null;
}

/**
 * Computes the April start month ('YYYY-04') of the academic year containing targetMonth.
 * Uses local mid-month Date to avoid UTC timezone boundary shifts.
 */
export function getAcademicYearStartMonth(targetMonth) {
  const validMonth = extractIsoMonth(targetMonth);
  if (!validMonth) return null;
  const [yearStr, monthStr] = validMonth.split('-');
  const localDate = new Date(Number(yearStr), Number(monthStr) - 1, 15);
  const startYear = getCurrentAcademicYearStart(localDate);
  return `${startYear}-04`;
}

/**
 * Generates inclusive array of YYYY-MM strings from startMonth to endMonth.
 */
export function listMonthRange(startMonth, endMonth) {
  const startValid = extractIsoMonth(startMonth);
  const endValid = extractIsoMonth(endMonth);
  if (!startValid || !endValid || startValid > endValid) return [];

  let [year, month] = startValid.split('-').map(Number);
  const [endYear, endMonthNum] = endValid.split('-').map(Number);
  const months = [];

  while (year < endYear || (year === endYear && month <= endMonthNum)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

/**
 * Finds the earliest YYYY-MM feeMonth among valid isFeeRecord entries.
 * Returns null if no valid fee record exists.
 */
export function getEarliestFeeMonth(feeRecords = []) {
  let earliest = null;
  (Array.isArray(feeRecords) ? feeRecords : []).forEach((r) => {
    if (!r || !r.isFeeRecord || !r.feeMonth) return;
    const month = extractIsoMonth(r.feeMonth);
    if (month && (!earliest || month < earliest)) {
      earliest = month;
    }
  });
  return earliest;
}

/**
 * Returns the months to check for a given student up to unpaidReportMonth.
 * Start = max(student admDate YYYY-MM, April of target academic year, earliestFeeMonth).
 * If admDate is absent or feeRecords has no fee records at all, only [targetMonth] is checked
 * (unless admDate is strictly after targetMonth, in which case [] is returned).
 */
export function getCountedMonthsForStudent(student, unpaidReportMonth, options = {}) {
  const targetMonth = extractIsoMonth(unpaidReportMonth);
  if (!targetMonth) return [];

  const admMonth = extractIsoMonth(student?.admDate);
  if (admMonth && admMonth > targetMonth) return [];

  const hasEarliestOpt = Object.prototype.hasOwnProperty.call(options || {}, 'earliestFeeMonth');
  const earliestFeeMonth = hasEarliestOpt ? extractIsoMonth(options.earliestFeeMonth) : null;

  // If caller explicitly passed earliestFeeMonth: null (i.e. madrasa has zero fee records),
  // or if student has no admDate, count only the selected month.
  if (!admMonth || (hasEarliestOpt && !earliestFeeMonth)) {
    return [targetMonth];
  }

  const academicStartMonth = getAcademicYearStartMonth(targetMonth);
  let startMonth = admMonth > academicStartMonth ? admMonth : academicStartMonth;
  if (earliestFeeMonth && earliestFeeMonth > startMonth) {
    startMonth = earliestFeeMonth;
  }
  return listMonthRange(startMonth, targetMonth);
}

/**
 * Formats an array of YYYY-MM strings into concise Urdu month labels.
 */
export function formatUnpaidMonthsUrdu(unpaidMonths = []) {
  return (Array.isArray(unpaidMonths) ? unpaidMonths : [])
    .map((m) => monthLabelUrdu(m) || m)
    .filter(Boolean)
    .join('، ');
}

/**
 * Computes fee defaulters across academic-year months up to unpaidReportMonth.
 * Does not consider feeArrears as a defaulter condition.
 */
export function getFeeDefaulters(students = [], feeRecords = [], unpaidReportMonth = '') {
  const targetMonth = extractIsoMonth(unpaidReportMonth);
  if (!targetMonth) return [];

  const eligibleStudents = (Array.isArray(students) ? students : []).filter((s) => {
    if (!s || !s.isAdmissionProfile || s.isWithdrawn) return false;
    if (s.status !== undefined && s.status !== null && s.status !== '' && s.status !== 'active') {
      return false;
    }
    return true;
  });

  const earliestFeeMonth = getEarliestFeeMonth(feeRecords);
  const paidByRegNo = new Map();
  const paidByUuid = new Map();

  (Array.isArray(feeRecords) ? feeRecords : []).forEach((r) => {
    if (!r || !r.isFeeRecord || !r.feeMonth) return;
    if (String(r.status || 'paid').trim().toLowerCase() !== 'paid') return;

    const feeMonth = extractIsoMonth(r.feeMonth) || r.feeMonth;
    if (r.studentId !== undefined && r.studentId !== null && r.studentId !== '') {
      const regKey = String(r.studentId);
      if (!paidByRegNo.has(regKey)) paidByRegNo.set(regKey, new Set());
      paidByRegNo.get(regKey).add(feeMonth);
    }
    if (r.studentUuid) {
      const uuidKey = String(r.studentUuid);
      if (!paidByUuid.has(uuidKey)) paidByUuid.set(uuidKey, new Set());
      paidByUuid.get(uuidKey).add(feeMonth);
    }
  });

  const defaulters = [];
  eligibleStudents.forEach((student) => {
    const countedMonths = getCountedMonthsForStudent(student, targetMonth, { earliestFeeMonth });
    if (!countedMonths.length) return;

    const regSet = (student.admRegNo !== undefined && student.admRegNo !== null && student.admRegNo !== '')
      ? paidByRegNo.get(String(student.admRegNo))
      : null;
    const uuidSet = student.id ? paidByUuid.get(String(student.id)) : null;

    const unpaidMonths = countedMonths.filter((m) => {
      const paidById = regSet ? regSet.has(m) : false;
      const paidByUuidMatch = uuidSet ? uuidSet.has(m) : false;
      return !paidById && !paidByUuidMatch;
    });

    if (unpaidMonths.length > 0) {
      defaulters.push({
        student,
        unpaidMonths,
        unpaidLabel: formatUnpaidMonthsUrdu(unpaidMonths)
      });
    }
  });

  return defaulters;
}
