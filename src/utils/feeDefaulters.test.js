import { describe, it, expect } from 'vitest';
import { getFeeDefaulters, getCountedMonthsForStudent } from './feeDefaulters';

describe('feeDefaulters pure calculation logic', () => {
  it('1) lists November as unpaid when student skipped November and paid December', () => {
    const students = [
      {
        id: 'uuid-1',
        admRegNo: '101',
        name: 'احمد',
        isAdmissionProfile: true,
        isWithdrawn: false,
        status: 'active',
        admDate: '2026-10-05'
      }
    ];
    const feeRecords = [
      { isFeeRecord: true, studentId: '101', studentUuid: 'uuid-1', feeMonth: '2026-10', status: 'paid' },
      { isFeeRecord: true, studentId: '101', studentUuid: 'uuid-1', feeMonth: '2026-12', status: 'paid' }
    ];

    const defaulters = getFeeDefaulters(students, feeRecords, '2026-12');
    expect(defaulters).toHaveLength(1);
    expect(defaulters[0].student.id).toBe('uuid-1');
    expect(defaulters[0].unpaidMonths).toEqual(['2026-11']);
    expect(defaulters[0].unpaidLabel).toContain('نومبر 2026');
  });

  it('2) excludes student from defaulters when a separate receipt exists for November', () => {
    const students = [
      {
        id: 'uuid-1',
        admRegNo: '101',
        name: 'احمد',
        isAdmissionProfile: true,
        isWithdrawn: false,
        status: 'active',
        admDate: '2026-10-05'
      }
    ];
    const feeRecords = [
      { isFeeRecord: true, studentId: '101', studentUuid: 'uuid-1', feeMonth: '2026-10', status: 'paid' },
      { isFeeRecord: true, studentId: '101', studentUuid: 'uuid-1', feeMonth: '2026-11', status: 'paid' },
      { isFeeRecord: true, studentId: '101', studentUuid: 'uuid-1', feeMonth: '2026-12', status: 'paid' }
    ];

    const defaulters = getFeeDefaulters(students, feeRecords, '2026-12');
    expect(defaulters).toHaveLength(0);
  });

  it('3) does not count newly admitted student in months prior to their admission month', () => {
    const students = [
      {
        id: 'uuid-new',
        admRegNo: '202',
        name: 'زید',
        isAdmissionProfile: true,
        isWithdrawn: false,
        status: 'active',
        admDate: '2026-11-12'
      }
    ];
    const feeRecords = [
      { isFeeRecord: true, studentId: '202', studentUuid: 'uuid-new', feeMonth: '2026-11', status: 'paid' },
      { isFeeRecord: true, studentId: '202', studentUuid: 'uuid-new', feeMonth: '2026-12', status: 'paid' }
    ];

    // Viewing October (before November admission) should have zero counted months -> not a defaulter
    expect(getFeeDefaulters(students, [], '2026-10')).toHaveLength(0);
    // Viewing December with Nov & Dec paid -> not a defaulter for Apr..Oct
    expect(getFeeDefaulters(students, feeRecords, '2026-12')).toHaveLength(0);
  });

  it('4) excludes graduated, inactive, and left/withdrawn students', () => {
    const students = [
      { id: 'u1', admRegNo: '1', name: 'سعد', isAdmissionProfile: true, isWithdrawn: false, status: 'graduated', admDate: '2026-04-01' },
      { id: 'u2', admRegNo: '2', name: 'عمر', isAdmissionProfile: true, isWithdrawn: false, status: 'inactive', admDate: '2026-04-01' },
      { id: 'u3', admRegNo: '3', name: 'بلال', isAdmissionProfile: true, isWithdrawn: true, status: 'left', admDate: '2026-04-01' },
      { id: 'u4', admRegNo: '4', name: 'حمزہ', isAdmissionProfile: true, isWithdrawn: false, status: 'active', admDate: '2026-12-01' }
    ];

    const defaulters = getFeeDefaulters(students, [], '2026-12');
    expect(defaulters).toHaveLength(1);
    expect(defaulters[0].student.id).toBe('u4');
  });

  it('5) treats status "pending" fee records as unpaid (and does not use feeArrears as condition)', () => {
    const students = [
      {
        id: 'uuid-p',
        admRegNo: '303',
        name: 'طلحہ',
        isAdmissionProfile: true,
        isWithdrawn: false,
        status: 'active',
        admDate: '2026-12-01'
      },
      {
        id: 'uuid-arr',
        admRegNo: '304',
        name: 'حذیفہ',
        isAdmissionProfile: true,
        isWithdrawn: false,
        status: 'active',
        admDate: '2026-12-01'
      }
    ];
    const feeRecords = [
      { isFeeRecord: true, studentId: '303', studentUuid: 'uuid-p', feeMonth: '2026-12', status: 'pending', feeArrears: 0 },
      { isFeeRecord: true, studentId: '304', studentUuid: 'uuid-arr', feeMonth: '2026-12', status: 'paid', feeArrears: 1500 }
    ];

    const defaulters = getFeeDefaulters(students, feeRecords, '2026-12');
    expect(defaulters).toHaveLength(1);
    expect(defaulters[0].student.id).toBe('uuid-p');
    expect(defaulters[0].unpaidMonths).toEqual(['2026-12']);
  });

  it('6) starts academic year from previous April for January through March months', () => {
    const student = {
      id: 'uuid-jan',
      admRegNo: '404',
      name: 'اسامہ',
      isAdmissionProfile: true,
      isWithdrawn: false,
      status: 'active',
      admDate: '2025-06-01'
    };

    const countedFeb = getCountedMonthsForStudent(student, '2027-02');
    expect(countedFeb[0]).toBe('2026-04');
    expect(countedFeb[countedFeb.length - 1]).toBe('2027-02');
    expect(countedFeb).toHaveLength(11);

    const countedMar = getCountedMonthsForStudent(student, '2027-03');
    expect(countedMar[0]).toBe('2026-04');
    expect(countedMar[countedMar.length - 1]).toBe('2027-03');
    expect(countedMar).toHaveLength(12);

    // When admDate is missing, only the selected month is counted
    const noAdmStudent = { id: 'uuid-noadm', admRegNo: '405', isAdmissionProfile: true, isWithdrawn: false, status: 'active' };
    expect(getCountedMonthsForStudent(noAdmStudent, '2027-01')).toEqual(['2027-01']);
  });
});
