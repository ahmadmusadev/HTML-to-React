const PAID_PLANS = new Set([
  'standard_madrasa',
  'large_jamia',
  'custom_unlimited',
]);

const LOCKED_MESSAGE = 'یہ سہولت معیاری پلان یا اس سے اوپر دستیاب ہے';

const FEATURES = {
  dashboard: { free: true, teacher: 'view' },
  'admissions.view': { free: true, teacher: 'view' },
  'admissions.manage': { free: true, teacher: 'hidden' },
  'admissions.bulkImport': { free: false, teacher: 'hidden' },
  'admissions.export': { free: true, teacher: 'hidden' },
  fees: { free: true, teacher: 'hidden' },
  'fees.reports': { free: false, teacher: 'hidden' },
  entry: { free: true, teacher: 'edit' },
  'entry.institutionResult': { free: false, teacher: 'view' },
  attendance: { free: true, teacher: 'edit' },
  'attendance.summary': { free: false, teacher: 'view' },
  'attendance.staff': { free: true, teacher: 'hidden' },
  'exams.entry': { free: true, teacher: 'edit' },
  'exams.classResult': { free: false, teacher: 'view' },
  'exams.individualResult': { free: false, teacher: 'view' },
  'records.dailyPerformance': { free: true, teacher: 'edit' },
  'records.paraRecords': { free: false, teacher: 'view' },
  'records.halfYear': { free: false, teacher: 'view' },
  'records.cumulativeForm': { free: false, teacher: 'view' },
  staff: { free: true, teacher: 'hidden' },
  payroll: { free: false, teacher: 'hidden' },
  tasks: { free: false, teacher: 'hidden' },
  chatbot: { free: false, teacher: 'view' },
};

function hiddenResult() {
  return {
    status: 'hidden',
    canEdit: false,
    canDelete: false,
    message: '',
  };
}

function lockedResult() {
  return {
    status: 'locked',
    canEdit: false,
    canDelete: false,
    message: LOCKED_MESSAGE,
  };
}

function openResult(canEdit, canDelete) {
  return {
    status: 'open',
    canEdit,
    canDelete,
    message: '',
  };
}

function isPaidPlan(planName) {
  return PAID_PLANS.has(planName);
}

export function getAccess(featureKey, options = {}) {
  const { role, planName } = options || {};

  if (role === 'super_admin') {
    return openResult(true, true);
  }

  if (role !== 'admin' && role !== 'teacher') {
    return hiddenResult();
  }

  if (!Object.prototype.hasOwnProperty.call(FEATURES, featureKey)) {
    return hiddenResult();
  }

  const feature = FEATURES[featureKey];

  if (role === 'teacher' && feature.teacher === 'hidden') {
    return hiddenResult();
  }

  if (!isPaidPlan(planName) && !feature.free) {
    return lockedResult();
  }

  if (role === 'admin') {
    return openResult(true, true);
  }

  return openResult(feature.teacher === 'edit', false);
}
