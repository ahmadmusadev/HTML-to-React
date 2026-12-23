import { describe, expect, it } from 'vitest';
import { getAccess } from './planAccess';

const LOCKED_MESSAGE = 'یہ سہولت معیاری پلان یا اس سے اوپر دستیاب ہے';
const PAID_PLANS = ['standard_madrasa', 'large_jamia', 'custom_unlimited'];

const FEATURES = [
  { key: 'dashboard', free: true, teacher: 'view' },
  { key: 'admissions.view', free: true, teacher: 'view' },
  { key: 'admissions.manage', free: true, teacher: 'hidden' },
  { key: 'admissions.bulkImport', free: false, teacher: 'hidden' },
  { key: 'admissions.export', free: true, teacher: 'hidden' },
  { key: 'fees', free: true, teacher: 'hidden' },
  { key: 'fees.reports', free: false, teacher: 'hidden' },
  { key: 'entry', free: true, teacher: 'edit' },
  { key: 'entry.institutionResult', free: false, teacher: 'view' },
  { key: 'attendance', free: true, teacher: 'edit' },
  { key: 'attendance.summary', free: false, teacher: 'view' },
  { key: 'attendance.staff', free: true, teacher: 'hidden' },
  { key: 'exams.entry', free: true, teacher: 'edit' },
  { key: 'exams.classResult', free: false, teacher: 'view' },
  { key: 'exams.individualResult', free: false, teacher: 'view' },
  { key: 'records.dailyPerformance', free: true, teacher: 'edit' },
  { key: 'records.paraRecords', free: false, teacher: 'view' },
  { key: 'records.halfYear', free: false, teacher: 'view' },
  { key: 'records.cumulativeForm', free: false, teacher: 'view' },
  { key: 'staff', free: true, teacher: 'hidden' },
  { key: 'payroll', free: false, teacher: 'hidden' },
  { key: 'tasks', free: false, teacher: 'hidden' },
  { key: 'chatbot', free: false, teacher: 'view' },
];

const HIDDEN = {
  status: 'hidden',
  canEdit: false,
  canDelete: false,
  message: '',
};

const LOCKED = {
  status: 'locked',
  canEdit: false,
  canDelete: false,
  message: LOCKED_MESSAGE,
};

function open(canEdit, canDelete) {
  return {
    status: 'open',
    canEdit,
    canDelete,
    message: '',
  };
}

function expectedAccess(feature, role, paid) {
  if (role === 'teacher' && feature.teacher === 'hidden') {
    return HIDDEN;
  }

  if (!paid && !feature.free) {
    return LOCKED;
  }

  if (role === 'admin') {
    return open(true, true);
  }

  return open(feature.teacher === 'edit', false);
}

describe('planAccess feature matrix', () => {
  for (const feature of FEATURES) {
    it(`admin on free plan: ${feature.key}`, () => {
      expect(getAccess(feature.key, { role: 'admin', planName: 'free_maktab' }))
        .toEqual(expectedAccess(feature, 'admin', false));
    });

    it(`admin on paid plans: ${feature.key}`, () => {
      for (const planName of PAID_PLANS) {
        expect(getAccess(feature.key, { role: 'admin', planName }))
          .toEqual(expectedAccess(feature, 'admin', true));
      }
    });

    it(`teacher on free plan: ${feature.key}`, () => {
      expect(getAccess(feature.key, { role: 'teacher', planName: 'free_maktab' }))
        .toEqual(expectedAccess(feature, 'teacher', false));
    });

    it(`teacher on paid plans: ${feature.key}`, () => {
      for (const planName of PAID_PLANS) {
        expect(getAccess(feature.key, { role: 'teacher', planName }))
          .toEqual(expectedAccess(feature, 'teacher', true));
      }
    });
  }
});

describe('planAccess special cases', () => {
  it('super_admin gets full access to every feature regardless of plan', () => {
    for (const feature of FEATURES) {
      expect(getAccess(feature.key, { role: 'super_admin', planName: 'free_maktab' }))
        .toEqual(open(true, true));
      expect(getAccess(feature.key, { role: 'super_admin', planName: 'unknown_plan' }))
        .toEqual(open(true, true));
    }
  });

  it('super_admin gets open access even for an unknown feature key', () => {
    expect(getAccess('unknown.feature', { role: 'super_admin', planName: 'free_maktab' }))
      .toEqual(open(true, true));
  });

  it('unknown or missing roles are hidden', () => {
    for (const role of ['visitor', 'parent', 'student', '', undefined, null]) {
      expect(getAccess('dashboard', { role, planName: 'standard_madrasa' }))
        .toEqual(HIDDEN);
      expect(getAccess('fees.reports', { role, planName: 'standard_madrasa' }))
        .toEqual(HIDDEN);
    }
  });

  it('unknown plan names are treated as free', () => {
    const freePlanNames = ['unknown_plan', '', undefined, null];

    for (const planName of freePlanNames) {
      expect(getAccess('dashboard', { role: 'admin', planName }))
        .toEqual(open(true, true));
      expect(getAccess('fees.reports', { role: 'admin', planName }))
        .toEqual(LOCKED);
      expect(getAccess('entry', { role: 'teacher', planName }))
        .toEqual(open(true, false));
      expect(getAccess('chatbot', { role: 'teacher', planName }))
        .toEqual(LOCKED);
      expect(getAccess('admissions.manage', { role: 'teacher', planName }))
        .toEqual(HIDDEN);
    }
  });

  it('unknown feature keys are hidden for admin and teacher', () => {
    expect(getAccess('unknown.feature', { role: 'admin', planName: 'standard_madrasa' }))
      .toEqual(HIDDEN);
    expect(getAccess('unknown.feature', { role: 'teacher', planName: 'custom_unlimited' }))
      .toEqual(HIDDEN);
    expect(getAccess('', { role: 'admin', planName: 'free_maktab' }))
      .toEqual(HIDDEN);
    expect(getAccess(undefined, { role: 'teacher', planName: 'free_maktab' }))
      .toEqual(HIDDEN);
  });
});
