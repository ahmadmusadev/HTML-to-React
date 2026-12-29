import { describe, it, expect } from 'vitest';
import {
  isoMonthToRunDate,
  runDateToIsoMonth,
  monthLabelUrdu,
  dateLabelUrdu,
  localTodayIso,
  formatRupees,
  canCreateRunForMonth,
  PAYROLL_ITEM_COLUMNS,
  itemToRow,
  findDrift,
  getFinalizeBlockers,
  totalsFromRows,
  toUrduRunError,
  validateAllAdjustments,
  hasUnsavedChanges,
  canFinalizeMonth
} from './PayrollRunLogic';

describe('PayrollRunLogic - Pure Helpers & Business Logic', () => {
  describe('Month and Date Helpers', () => {
    it('converts iso month to run date', () => {
      expect(isoMonthToRunDate('2026-11')).toBe('2026-11-01');
      expect(isoMonthToRunDate('2025-04')).toBe('2025-04-01');
      expect(() => isoMonthToRunDate('invalid')).toThrow(TypeError);
      expect(() => isoMonthToRunDate('2026-13')).toThrow(TypeError);
    });

    it('converts run date to iso month', () => {
      expect(runDateToIsoMonth('2026-11-01')).toBe('2026-11');
      expect(runDateToIsoMonth('2026-11-25')).toBe('2026-11');
      expect(() => runDateToIsoMonth('invalid')).toThrow(TypeError);
    });

    it('generates Urdu month label correctly', () => {
      expect(monthLabelUrdu('2026-11')).toBe('نومبر 2026');
      expect(monthLabelUrdu('2026-04')).toBe('اپریل 2026');
      expect(monthLabelUrdu('2027-01')).toBe('جنوری 2027');
      expect(monthLabelUrdu('invalid')).toBe('');
    });

    it('accepts DATE month values in YYYY-MM-DD format and rejects invalid dates', () => {
      expect(monthLabelUrdu('2026-11-01')).toBe('نومبر 2026');
      expect(monthLabelUrdu('2026-04-01')).toBe('اپریل 2026');
      expect(monthLabelUrdu('2027-01-31')).toBe('جنوری 2027');
      expect(monthLabelUrdu('2026-11-00')).toBe('');
      expect(monthLabelUrdu('2026-11-32')).toBe('');
      expect(monthLabelUrdu('2026-02-30')).toBe('');
      expect(monthLabelUrdu('2026-13-01')).toBe('');
      expect(monthLabelUrdu('2026-11-1')).toBe('');
      expect(monthLabelUrdu('2026-11-01T00:00:00')).toBe('');
      expect(monthLabelUrdu('')).toBe('');
      expect(monthLabelUrdu(null)).toBe('');
      expect(monthLabelUrdu(undefined)).toBe('');
      expect(monthLabelUrdu('2026-11-01 ')).toBe('');
    });

    it('generates Urdu date label correctly', () => {
      expect(dateLabelUrdu('2026-11-05')).toBe('5 نومبر 2026');
      expect(dateLabelUrdu('2026-01-15')).toBe('15 جنوری 2026');
      expect(dateLabelUrdu('invalid')).toBe('');
    });

    it('formats local Date to YYYY-MM-DD via local getters', () => {
      const d = new Date(2026, 10, 5); // Month 10 is November in 0-indexed Date
      expect(localTodayIso(d)).toBe('2026-11-05');
      expect(() => localTodayIso(null)).toThrow(TypeError);
    });

    it('formats rupees with thousands separators and Urdu suffix', () => {
      expect(formatRupees(10000)).toBe('10,000 روپے');
      expect(formatRupees(2500000)).toBe('2,500,000 روپے');
      expect(formatRupees(0)).toBe('0 روپے');
    });
  });

  describe('canCreateRunForMonth', () => {
    const todayMonth = '2026-12';

    it('rejects future months', () => {
      const res = canCreateRunForMonth({
        month: '2027-01',
        fiscalStartMonth: 4,
        runs: [],
        todayMonth: '2026-12'
      });
      expect(res.allowed).toBe(false);
      expect(res.reasonUrdu).toBe('مستقبل کے مہینے کا پے رول نہیں بنایا جا سکتا۔');
    });

    it('allows opening an already existing run for that month', () => {
      const runs = [
        { id: 'run-1', month: '2026-11-01', status: 'draft' }
      ];
      const res = canCreateRunForMonth({
        month: '2026-11',
        fiscalStartMonth: 4,
        runs,
        todayMonth
      });
      expect(res.allowed).toBe(true);
      expect(res.reasonUrdu).toBe('');
    });

    it('allows any month if NO finalized runs exist in the fiscal year', () => {
      const runs = [
        { id: 'run-0', month: '2025-05-01', status: 'finalized' } // Previous fiscal year
      ];
      const res = canCreateRunForMonth({
        month: '2026-08',
        fiscalStartMonth: 4,
        runs,
        todayMonth
      });
      expect(res.allowed).toBe(true);
      expect(res.reasonUrdu).toBe('');
    });

    it('allows strictly the month after the latest finalized month in the same fiscal year', () => {
      const runs = [
        { id: 'run-1', month: '2026-11-01', status: 'finalized' }
      ];

      // Next month (2026-12) is allowed
      const resNext = canCreateRunForMonth({
        month: '2026-12',
        fiscalStartMonth: 4,
        runs,
        todayMonth: '2026-12'
      });
      expect(resNext.allowed).toBe(true);

      // Earlier month (2026-10) is rejected
      const resEarlier = canCreateRunForMonth({
        month: '2026-10',
        fiscalStartMonth: 4,
        runs,
        todayMonth: '2026-12'
      });
      expect(resEarlier.allowed).toBe(false);
      expect(resEarlier.reasonUrdu).toBe('اس مہینے یا اس کے بعد کا پے رول پہلے ہی فائنل ہو چکا ہے۔');

      // Gap month (2027-01) is rejected
      const resGap = canCreateRunForMonth({
        month: '2027-01',
        fiscalStartMonth: 4,
        runs,
        todayMonth: '2027-02'
      });
      expect(resGap.allowed).toBe(false);
      expect(resGap.reasonUrdu).toContain('درمیانی مہینوں کو چھوڑ کر پے رول نہیں بنایا جا سکتا');
    });

    it('starts fresh for a new fiscal year (e.g. 2027-04 for fiscal start 4)', () => {
      const runs = [
        { id: 'run-1', month: '2026-11-01', status: 'finalized' }
      ];
      // Month in the next fiscal year
      const res = canCreateRunForMonth({
        month: '2027-04',
        fiscalStartMonth: 4,
        runs,
        todayMonth: '2027-05'
      });
      expect(res.allowed).toBe(true);
      expect(res.reasonUrdu).toBe('');
    });
  });

  describe('itemToRow & Column Whitelist', () => {
    it('strictly outputs only allowed columns with numeric values and no engine extra keys', () => {
      const engineItem = {
        staff_id: 'teacher-1',
        staff_code: '101',
        staff_name: 'استاد احمد',
        base_salary: 35000,
        working_days_in_month: 26,
        payable_working_days: 26,
        day_rate: 1346.1538,
        shift_minutes: 360,
        minute_rate: 3.739316,
        present_days: 24,
        absent_days: 1,
        leave_days_taken: 1,
        paid_leave_days: 1,
        unpaid_leave_days: 0,
        leave_balance_after: 5.5,
        late_minutes_charged: 30,
        early_minutes_charged: 15,
        absence_deduction: 1346.15,
        unpaid_leave_deduction: 0,
        time_deduction: 168.27,
        leave_encashment_days: 0,
        leave_encashment_amount: 0,
        bonus: 1000,
        advance_deduction: 500,
        other_deduction: 200,
        net_salary: 33785.58,
        // Engine-only keys that MUST NOT be in row payload:
        calculable: true,
        is_complete: true,
        missing_dates: [],
        was_clamped: false,
        rounding_adjustment: 0.01,
        invalid_rows: [],
        warnings: []
      };

      const row = itemToRow(engineItem, 'run-123', 'madrasa-456', {}, 'نوٹ');

      // Verify every key in row is in PAYROLL_ITEM_COLUMNS
      for (const k of Object.keys(row)) {
        expect(PAYROLL_ITEM_COLUMNS).toContain(k);
      }

      // Verify engine keys are NOT present
      expect(row.calculable).toBeUndefined();
      expect(row.is_complete).toBeUndefined();
      expect(row.missing_dates).toBeUndefined();
      expect(row.was_clamped).toBeUndefined();
      expect(row.warnings).toBeUndefined();

      // Verify values
      expect(row.run_id).toBe('run-123');
      expect(row.madrasa_id).toBe('madrasa-456');
      expect(row.staff_id).toBe('teacher-1');
      expect(row.base_salary).toBe(35000);
      expect(row.notes).toBe('نوٹ');
      expect(row.payment_status).toBe('unpaid');
    });
  });

  describe('findDrift', () => {
    const stored = [
      {
        staff_id: 't-1',
        net_salary: 30000,
        absence_deduction: 0,
        unpaid_leave_deduction: 0,
        time_deduction: 0,
        paid_leave_days: 0,
        unpaid_leave_days: 0,
        present_days: 26,
        absent_days: 0,
        leave_encashment_amount: 0
      }
    ];

    it('returns no drift when stored and fresh items are identical', () => {
      const fresh = [
        {
          staff_id: 't-1',
          net_salary: 30000,
          absence_deduction: 0,
          unpaid_leave_deduction: 0,
          time_deduction: 0,
          paid_leave_days: 0,
          unpaid_leave_days: 0,
          present_days: 26,
          absent_days: 0,
          leave_encashment_amount: 0
        }
      ];
      const res = findDrift(stored, fresh);
      expect(res.hasDrift).toBe(false);
      expect(res.changedStaffIds).toHaveLength(0);
    });

    it('detects drift when attendance or salary numbers change beyond tolerance', () => {
      const fresh = [
        {
          staff_id: 't-1',
          net_salary: 28500, // Changed
          absence_deduction: 1500, // Changed
          unpaid_leave_deduction: 0,
          time_deduction: 0,
          paid_leave_days: 0,
          unpaid_leave_days: 0,
          present_days: 25,
          absent_days: 1,
          leave_encashment_amount: 0
        }
      ];
      const res = findDrift(stored, fresh);
      expect(res.hasDrift).toBe(true);
      expect(res.changedStaffIds).toContain('t-1');
    });

    it('detects drift when teacher is added or removed', () => {
      const fresh = [
        ...stored,
        {
          staff_id: 't-2',
          net_salary: 25000
        }
      ];
      const res = findDrift(stored, fresh);
      expect(res.hasDrift).toBe(true);
      expect(res.changedStaffIds).toContain('t-2');
    });
  });

  describe('getFinalizeBlockers', () => {
    it('blocks when zero items exist', () => {
      const blockers = getFinalizeBlockers({
        engineResult: { items: [], not_calculable: [] }
      });
      expect(blockers).toHaveLength(1);
      expect(blockers[0].code).toBe('NO_ITEMS');
      expect(blockers[0].message).toBe('پے رول میں کوئی استاد شامل نہیں ہے۔');
    });

    it('blocks when an item has incomplete attendance', () => {
      const engineResult = {
        items: [
          {
            staff_id: 't-1',
            staff_name: 'محمد عثمان',
            is_complete: false,
            missing_dates: ['2026-11-04', '2026-11-05']
          }
        ],
        not_calculable: []
      };
      const blockers = getFinalizeBlockers({ engineResult });
      expect(blockers).toHaveLength(1);
      expect(blockers[0].code).toBe('INCOMPLETE_ATTENDANCE');
      expect(blockers[0].message).toContain('محمد عثمان');
      expect(blockers[0].message).toContain('4 نومبر 2026');
      expect(blockers[0].message).toContain('5 نومبر 2026');
    });

    it('blocks for not_calculable teachers with no_salary or other critical errors', () => {
      const engineResult = {
        items: [{ staff_id: 't-1', is_complete: true }],
        not_calculable: [
          {
            staff_id: 't-2',
            staff_name: 'استاد بلال',
            reasons: ['no_salary']
          }
        ]
      };
      const blockers = getFinalizeBlockers({ engineResult });
      expect(blockers).toHaveLength(1);
      expect(blockers[0].code).toBe('NO_SALARY');
      expect(blockers[0].message).toContain('استاد بلال');
    });

    it('silently ignores teachers whose only reason is not_started', () => {
      const engineResult = {
        items: [{ staff_id: 't-1', is_complete: true }],
        not_calculable: [
          {
            staff_id: 't-3',
            staff_name: 'مستقبل کا استاد',
            reasons: ['not_started']
          }
        ]
      };
      const blockers = getFinalizeBlockers({ engineResult });
      expect(blockers).toHaveLength(0);
    });

    it('resolves teacher name from staffList for not_calculable teachers without staff_name', () => {
      const engineResult = {
        items: [{ staff_id: 't-1', is_complete: true }],
        not_calculable: [
          {
            staff_id: 't-2',
            reasons: ['no_salary']
          }
        ]
      };
      const staffList = [
        { id: 't-2', name: 'قاری احمد علی', staff_code: '102' }
      ];
      const blockers = getFinalizeBlockers({ engineResult, staffList });
      expect(blockers).toHaveLength(1);
      expect(blockers[0].code).toBe('NO_SALARY');
      expect(blockers[0].message).toContain('قاری احمد علی');
      expect(blockers[0].message).not.toContain('نامعلوم');
    });

    it('falls back to staff_code from staffList if teacher name is missing', () => {
      const engineResult = {
        items: [{ staff_id: 't-1', is_complete: true }],
        not_calculable: [
          {
            staff_id: 't-3',
            reasons: ['no_shift']
          }
        ]
      };
      const staffList = [
        { id: 't-3', name: '', staff_code: 'CODE-99' }
      ];
      const blockers = getFinalizeBlockers({ engineResult, staffList });
      expect(blockers).toHaveLength(1);
      expect(blockers[0].message).toContain('CODE-99');
      expect(blockers[0].message).not.toContain('نامعلوم');
    });
  });

  describe('totalsFromRows', () => {
    it('aggregates totals accurately', () => {
      const rows = [
        {
          net_salary: 30000,
          absence_deduction: 1000,
          unpaid_leave_deduction: 500,
          time_deduction: 200,
          advance_deduction: 300,
          other_deduction: 100,
          payment_status: 'paid'
        },
        {
          net_salary: 20000,
          absence_deduction: 0,
          unpaid_leave_deduction: 0,
          time_deduction: 0,
          advance_deduction: 0,
          other_deduction: 0,
          payment_status: 'unpaid'
        }
      ];

      const totals = totalsFromRows(rows);
      expect(totals.teachers_count).toBe(2);
      expect(totals.net_total).toBe(50000);
      expect(totals.deductions_total).toBe(2100);
      expect(totals.paid_total).toBe(30000);
      expect(totals.unpaid_total).toBe(20000);
      expect(totals.paid_count).toBe(1);
    });
  });

  describe('toUrduRunError', () => {
    const assertNoLatin = (text) => {
      expect(/[a-zA-Z]/.test(text)).toBe(false);
    };

    it('maps trigger and database errors to Urdu with zero Latin letters', () => {
      const testCases = [
        { err: { message: 'Finalized payroll runs cannot be deleted' }, expectedPart: 'فائنل شدہ' },
        { err: { message: 'Payroll items of a finalized run are locked' }, expectedPart: 'مقفل' },
        { err: { message: 'earlier month is still in draft' }, expectedPart: 'پچھلے مہینوں' },
        { err: { message: 'Cannot reopen finalized run with paid items' }, expectedPart: 'ادائیگی' },
        { err: { message: 'Only the latest finalized month can be reopened' }, expectedPart: 'سب سے آخری' },
        { err: { message: 'Payment can only be recorded for finalized payroll runs' }, expectedPart: 'ادائیگی' },
        { err: { code: '23505', message: 'duplicate key value violates unique constraint' }, expectedPart: 'پہلے سے موجود' },
        { err: new Error('Some random unknown internal db failure xyz'), expectedPart: 'مسئلہ' },
        { err: { message: 'Raw English exception with Latin letters' }, expectedPart: 'براہ کرم' }
      ];

      for (const tc of testCases) {
        const urdu = toUrduRunError(tc.err);
        expect(urdu).toContain(tc.expectedPart);
        assertNoLatin(urdu);
      }
    });
  });

  describe('validateAllAdjustments', () => {
    const staffMap = new Map([
      ['t-1', { id: 't-1', name: 'قاری بلال', staff_code: '101' }]
    ]);

    it('passes for valid numbers, 2 decimal places, zero, or empty values', () => {
      const validCases = [
        { 't-1': { bonus: '500', advance_deduction: '0', other_deduction: '' } },
        { 't-1': { bonus: '1250.50', advance_deduction: '25.75', other_deduction: '0.00' } },
        { 't-1': { bonus: '', advance_deduction: null, other_deduction: undefined } }
      ];
      for (const adj of validCases) {
        const res = validateAllAdjustments(adj, staffMap);
        expect(res.valid).toBe(true);
        expect(res.messageUrdu).toBe('');
      }
    });

    it('rejects non-numeric text like "abc"', () => {
      const res = validateAllAdjustments({ 't-1': { bonus: 'abc', advance_deduction: '0', other_deduction: '0' } }, staffMap);
      expect(res.valid).toBe(false);
      expect(res.messageUrdu).toContain('قاری بلال');
      expect(res.messageUrdu).toContain('بونس');
      expect(res.messageUrdu).toContain('رقم صرف مثبت اعداد یا دو اعشاریہ تک ہونی چاہیے۔');
    });

    it('rejects negative numbers', () => {
      const res = validateAllAdjustments({ 't-1': { bonus: '0', advance_deduction: '-500', other_deduction: '0' } }, staffMap);
      expect(res.valid).toBe(false);
      expect(res.messageUrdu).toContain('پیشگی رقم');
    });

    it('rejects numbers with more than 2 decimal places (3 decimals)', () => {
      const res = validateAllAdjustments({ 't-1': { bonus: '0', advance_deduction: '0', other_deduction: '10.123' } }, staffMap);
      expect(res.valid).toBe(false);
      expect(res.messageUrdu).toContain('دیگر کٹوتی');
      expect(res.messageUrdu).toContain('دو اعشاریہ');
    });
  });

  describe('hasUnsavedChanges', () => {
    const stored = [
      {
        staff_id: 't-1',
        bonus: 1000,
        advance_deduction: 500,
        other_deduction: 0,
        notes: 'اصل نوٹ'
      }
    ];

    it('returns false when typed values match stored row', () => {
      const adjs = { 't-1': { bonus: '1000', advance_deduction: '500', other_deduction: '0' } };
      const notes = { 't-1': 'اصل نوٹ' };
      expect(hasUnsavedChanges(stored, adjs, notes)).toBe(false);
    });

    it('returns true when bonus differs', () => {
      const adjs = { 't-1': { bonus: '1200', advance_deduction: '500', other_deduction: '0' } };
      const notes = { 't-1': 'اصل نوٹ' };
      expect(hasUnsavedChanges(stored, adjs, notes)).toBe(true);
    });

    it('returns true when note differs', () => {
      const adjs = { 't-1': { bonus: '1000', advance_deduction: '500', other_deduction: '0' } };
      const notes = { 't-1': 'نیا غیر محفوظ نوٹ' };
      expect(hasUnsavedChanges(stored, adjs, notes)).toBe(true);
    });
  });

  describe('canFinalizeMonth - Safety Rule for Month Finalization (Stage 6g)', () => {
    it('blocks finalization when today is mid-month', () => {
      const res = canFinalizeMonth({ month: '2026-11', todayIso: '2026-11-15' });
      expect(res.allowed).toBe(false);
      expect(res.lastDay).toBe('2026-11-30');
      expect(res.reasonUrdu).toContain('مہینہ مکمل ہونے سے پہلے فائنل نہیں ہو سکتا');
      expect(res.reasonUrdu).toContain('30 نومبر 2026');
      expect(/[a-zA-Z]/.test(res.reasonUrdu)).toBe(false);
    });

    it('blocks finalization on the day before the last day of the month', () => {
      const res = canFinalizeMonth({ month: '2026-11', todayIso: '2026-11-29' });
      expect(res.allowed).toBe(false);
      expect(res.lastDay).toBe('2026-11-30');
      expect(res.reasonUrdu).toContain('30 نومبر 2026');
    });

    it('allows finalization when today equals the last day of the month', () => {
      const res = canFinalizeMonth({ month: '2026-11', todayIso: '2026-11-30' });
      expect(res.allowed).toBe(true);
      expect(res.lastDay).toBe('2026-11-30');
      expect(res.reasonUrdu).toBe('');
    });

    it('allows finalization in a later month', () => {
      const res = canFinalizeMonth({ month: '2026-11', todayIso: '2026-12-05' });
      expect(res.allowed).toBe(true);
      expect(res.lastDay).toBe('2026-11-30');
      expect(res.reasonUrdu).toBe('');
    });

    it('blocks finalization when the requested month is in the future', () => {
      const res = canFinalizeMonth({ month: '2026-12', todayIso: '2026-11-30' });
      expect(res.allowed).toBe(false);
      expect(res.lastDay).toBe('2026-12-31');
      expect(res.reasonUrdu).toContain('31 دسمبر 2026');
    });

    it('correctly handles leap year February 2028 (last day 29)', () => {
      const beforeLeapEnd = canFinalizeMonth({ month: '2028-02', todayIso: '2028-02-28' });
      expect(beforeLeapEnd.allowed).toBe(false);
      expect(beforeLeapEnd.lastDay).toBe('2028-02-29');
      expect(beforeLeapEnd.reasonUrdu).toContain('29 فروری 2028');

      const onLeapEnd = canFinalizeMonth({ month: '2028-02', todayIso: '2028-02-29' });
      expect(onLeapEnd.allowed).toBe(true);
      expect(onLeapEnd.lastDay).toBe('2028-02-29');
      expect(onLeapEnd.reasonUrdu).toBe('');
    });

    it('correctly handles non-leap February 2027 (last day 28)', () => {
      const beforeNonLeapEnd = canFinalizeMonth({ month: '2027-02', todayIso: '2027-02-27' });
      expect(beforeNonLeapEnd.allowed).toBe(false);
      expect(beforeNonLeapEnd.lastDay).toBe('2027-02-28');
      expect(beforeNonLeapEnd.reasonUrdu).toContain('28 فروری 2027');

      const onNonLeapEnd = canFinalizeMonth({ month: '2027-02', todayIso: '2027-02-28' });
      expect(onNonLeapEnd.allowed).toBe(true);
      expect(onNonLeapEnd.lastDay).toBe('2027-02-28');
      expect(onNonLeapEnd.reasonUrdu).toBe('');
    });

    it('correctly handles 30-day and 31-day months', () => {
      // 30-day months: April (04), June (06), September (09), November (11)
      expect(canFinalizeMonth({ month: '2026-04', todayIso: '2026-04-30' }).allowed).toBe(true);
      expect(canFinalizeMonth({ month: '2026-04', todayIso: '2026-04-29' }).allowed).toBe(false);
      expect(canFinalizeMonth({ month: '2026-06', todayIso: '2026-06-30' }).lastDay).toBe('2026-06-30');
      expect(canFinalizeMonth({ month: '2026-09', todayIso: '2026-09-30' }).lastDay).toBe('2026-09-30');

      // 31-day months: January, March, May, July, August, October, December
      expect(canFinalizeMonth({ month: '2026-01', todayIso: '2026-01-31' }).allowed).toBe(true);
      expect(canFinalizeMonth({ month: '2026-01', todayIso: '2026-01-30' }).allowed).toBe(false);
      expect(canFinalizeMonth({ month: '2026-05', todayIso: '2026-05-31' }).lastDay).toBe('2026-05-31');
      expect(canFinalizeMonth({ month: '2026-07', todayIso: '2026-07-31' }).lastDay).toBe('2026-07-31');
      expect(canFinalizeMonth({ month: '2026-08', todayIso: '2026-08-31' }).lastDay).toBe('2026-08-31');
      expect(canFinalizeMonth({ month: '2026-10', todayIso: '2026-10-31' }).lastDay).toBe('2026-10-31');
      expect(canFinalizeMonth({ month: '2026-12', todayIso: '2026-12-31' }).lastDay).toBe('2026-12-31');
    });

    it('rejects invalid inputs safely', () => {
      expect(canFinalizeMonth(null).allowed).toBe(false);
      expect(canFinalizeMonth({}).allowed).toBe(false);
      expect(canFinalizeMonth({ month: 'invalid', todayIso: '2026-11-30' }).allowed).toBe(false);
      expect(canFinalizeMonth({ month: '2026-13', todayIso: '2026-11-30' }).allowed).toBe(false);
      expect(canFinalizeMonth({ month: '2026-11', todayIso: 'invalid' }).allowed).toBe(false);
      expect(canFinalizeMonth({ month: '2026-11', todayIso: null }).allowed).toBe(false);

      const invalidRes = canFinalizeMonth({ month: 'invalid', todayIso: 'invalid' });
      expect(invalidRes.allowed).toBe(false);
      expect(/[a-zA-Z]/.test(invalidRes.reasonUrdu)).toBe(false);
    });

    it('ensures reasonUrdu contains no Latin letters and mentions the last calendar day', () => {
      const res = canFinalizeMonth({ month: '2026-11', todayIso: '2026-11-10' });
      expect(res.allowed).toBe(false);
      expect(res.reasonUrdu).toBe('مہینہ مکمل ہونے سے پہلے فائنل نہیں ہو سکتا۔ فائنل کرنے کی پہلی تاریخ: 30 نومبر 2026');
      expect(/[a-zA-Z]/.test(res.reasonUrdu)).toBe(false);
    });
  });

});
