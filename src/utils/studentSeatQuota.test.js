import { describe, it, expect } from 'vitest';
import {
  SEAT_EXCLUDED_STATUSES,
  OCCUPIED_SEAT_STATUS_FILTER,
  isOccupiedStudentSeat,
  countOccupiedStudentSeats
} from './studentSeatQuota';

describe('studentSeatQuota', () => {
  it('excludes left, withdrawn and graduated statuses from occupied seats', () => {
    expect(SEAT_EXCLUDED_STATUSES).toEqual(['left', 'withdrawn', 'graduated']);
    expect(OCCUPIED_SEAT_STATUS_FILTER).toBe('("left","withdrawn","graduated")');

    expect(isOccupiedStudentSeat({ status: 'active' })).toBe(true);
    expect(isOccupiedStudentSeat({ status: 'inactive' })).toBe(true);
    expect(isOccupiedStudentSeat({ status: undefined })).toBe(true);
    expect(isOccupiedStudentSeat({ status: 'left' })).toBe(false);
    expect(isOccupiedStudentSeat({ status: 'withdrawn' })).toBe(false);
    expect(isOccupiedStudentSeat({ status: 'graduated' })).toBe(false);
    expect(isOccupiedStudentSeat({ status: 'active', isWithdrawn: true })).toBe(false);
    expect(isOccupiedStudentSeat(null)).toBe(false);
  });

  it('counts only students occupying a plan seat', () => {
    const students = [
      { id: '1', status: 'active' },
      { id: '2', status: 'inactive' },
      { id: '3', status: 'left' },
      { id: '4', status: 'withdrawn' },
      { id: '5', status: 'graduated' },
      { id: '6', status: 'active', isWithdrawn: true }
    ];

    expect(countOccupiedStudentSeats(students)).toBe(2);
    expect(countOccupiedStudentSeats(null)).toBe(0);
    expect(countOccupiedStudentSeats([])).toBe(0);
  });
});
