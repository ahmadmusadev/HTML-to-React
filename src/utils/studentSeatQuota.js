export const SEAT_EXCLUDED_STATUSES = ['left', 'withdrawn', 'graduated'];

// PostgREST filter matching rows whose status is not one of the excluded seat-statuses.
export const OCCUPIED_SEAT_STATUS_FILTER = '("left","withdrawn","graduated")';

/**
 * Returns true when a student currently occupies a plan seat.
 * Left, withdrawn and graduated students do not consume a seat,
 * and locally marked withdrawn records are excluded as well.
 */
export function isOccupiedStudentSeat(student) {
  if (!student || student.isWithdrawn) return false;
  return !SEAT_EXCLUDED_STATUSES.includes(student.status);
}

export function countOccupiedStudentSeats(students) {
  if (!Array.isArray(students)) return 0;
  return students.filter(isOccupiedStudentSeat).length;
}
