/**
 * examSheetLogic.js
 * Pure logic for the exam sheet entry tab (اندراج امتحانی شیٹ).
 * No Supabase calls and no printing in this module.
 */

export const EXAM_OPTIONS = [
  { value: 'shashmahi', label: 'ششماہی' },
  { value: 'salana', label: 'سالانہ' }
];

export const SCORE_FIELDS = [
  'q1',
  'q2',
  'q3',
  'q4',
  'tajweed',
  'duas_namaz',
  'cleanliness',
  'confidence'
];

export const ALL_INPUT_FIELDS = ['para', 'ruku', ...SCORE_FIELDS];

export const FIELD_RULES = {
  para: { label: 'پارہ', min: 1, max: 30 },
  ruku: { label: 'رکوع', min: 0, max: null },
  q1: { label: 'سوال 1', min: 0, max: 15 },
  q2: { label: 'سوال 2', min: 0, max: 15 },
  q3: { label: 'سوال 3', min: 0, max: 15 },
  q4: { label: 'سوال 4', min: 0, max: 15 },
  tajweed: { label: 'تجوید', min: 0, max: 10 },
  duas_namaz: { label: 'مسنون دعائیں و نماز', min: 0, max: 10 },
  cleanliness: { label: 'صفائی', min: 0, max: 10 },
  confidence: { label: 'اعتماد', min: 0, max: 10 }
};

export const SUMMARY_GRADES = ['ممتاز', 'جید جداً', 'جید', 'مقبول', 'راسب'];

export const OTHER_CLASS_NOTE = 'نوٹ: اس طالب علم کے محفوظ شدہ نمبرات دوسری کلاس سے منسلک ہیں۔';

/**
 * Converts Urdu (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII digits.
 */
export function normalizeDigits(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

/**
 * Parses a whole-number input. Accepts Urdu/Arabic digits.
 * Returns { status: 'empty' } | { status: 'ok', value } | { status: 'error', message }.
 */
export function parseWholeNumber(raw, rule = {}) {
  if (raw === null || raw === undefined) return { status: 'empty' };
  const original = String(raw).trim();
  if (!original) return { status: 'empty' };

  const normalized = normalizeDigits(original).trim();
  if (!normalized) return { status: 'empty' };

  if (/[.٫,،]/.test(normalized)) {
    return { status: 'error', message: 'اعشاریہ نمبر درج نہیں ہو سکتا' };
  }
  if (!/^[0-9]+$/.test(normalized)) {
    return { status: 'error', message: 'صرف مکمل عدد درج کریں' };
  }

  const value = Number(normalized);
  if (!Number.isSafeInteger(value)) {
    return { status: 'error', message: 'درست مکمل عدد درج کریں' };
  }

  const min = rule.min;
  const max = rule.max;
  if (min !== null && min !== undefined && value < min) {
    if (max !== null && max !== undefined) {
      return { status: 'error', message: `${min} سے ${max} کے درمیان عدد درج کریں` };
    }
    return { status: 'error', message: `${min} یا اس سے بڑا عدد درج کریں` };
  }
  if (max !== null && max !== undefined && value > max) {
    if (min !== null && min !== undefined) {
      return { status: 'error', message: `${min} سے ${max} کے درمیان عدد درج کریں` };
    }
    return { status: 'error', message: `${max} یا اس سے کم عدد درج کریں` };
  }

  return { status: 'ok', value };
}

/**
 * Parses the year filter input. Accepts Urdu/Arabic digits.
 */
export function parseYearInput(raw) {
  const original = raw === null || raw === undefined ? '' : String(raw).trim();
  if (!original) {
    return { ok: false, message: 'سال درج کریں' };
  }
  const normalized = normalizeDigits(original).trim();
  if (/[.٫,،]/.test(normalized) || !/^[0-9]+$/.test(normalized)) {
    return { ok: false, message: 'سال درست عدد میں درج کریں' };
  }
  const value = Number(normalized);
  if (!Number.isSafeInteger(value) || value < 1900 || value > 2100) {
    return { ok: false, message: 'سال درست نہیں ہے' };
  }
  return { ok: true, value };
}

/**
 * Grade from total marks (out of 100).
 */
export function getGrade(total) {
  if (total === null || total === undefined || total === '') return '';
  const value = Number(total);
  if (Number.isNaN(value)) return '';
  if (value >= 90) return 'ممتاز';
  if (value >= 80) return 'جید جداً';
  if (value >= 70) return 'جید';
  if (value >= 60) return 'مقبول';
  return 'راسب';
}

export function getGradeBadgeClass(grade) {
  if (grade === 'ممتاز' || grade === 'جید جداً') return 'es-grade--high';
  if (grade === 'جید') return 'es-grade--good';
  if (grade === 'مقبول') return 'es-grade--pass';
  if (grade === 'راسب') return 'es-grade--fail';
  return '';
}

/**
 * Evaluates one grid row against all validation and state rules.
 * States: untouched | saved | absent | invalid | complete
 */
export function evaluateRow(row) {
  const values = row?.values || {};

  if (row?.absent) {
    return {
      state: 'absent',
      included: true,
      skipped: Boolean(row.originallySaved && !row.touched),
      cleared: false,
      fieldErrors: {},
      errors: [],
      missingScores: false,
      missingFields: [],
      values: null,
      totalHifz: null,
      totalMarks: null,
      grade: ''
    };
  }

  const fieldErrors = {};
  const parsed = {};
  let hasAnyField = false;

  ALL_INPUT_FIELDS.forEach((field) => {
    const raw = values[field];
    if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
      hasAnyField = true;
    }
    const result = parseWholeNumber(raw, FIELD_RULES[field]);
    if (result.status === 'error') {
      fieldErrors[field] = result.message;
    }
    parsed[field] = result.status === 'ok' ? result.value : null;
  });

  const remarksHas = Boolean(row?.remarks && String(row.remarks).trim() !== '');
  const anyInput = hasAnyField || remarksHas;
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  const qOk = ['q1', 'q2', 'q3', 'q4'].every((f) => parsed[f] !== null && !fieldErrors[f]);
  const scoresAllOk = SCORE_FIELDS.every((f) => parsed[f] !== null && !fieldErrors[f]);

  const totalHifz = qOk ? parsed.q1 + parsed.q2 + parsed.q3 + parsed.q4 : null;
  const totalMarks = scoresAllOk
    ? SCORE_FIELDS.reduce((sum, f) => sum + parsed[f], 0)
    : null;
  const grade = totalMarks !== null ? getGrade(totalMarks) : '';

  const missingFields = SCORE_FIELDS.filter((f) => !fieldErrors[f] && (values[f] === null || values[f] === undefined || String(values[f]).trim() === ''));

  const base = {
    fieldErrors,
    parsed,
    missingFields,
    values: parsed,
    totalHifz,
    totalMarks,
    grade
  };

  if (!row?.touched) {
    if (row?.originallySaved) {
      return {
        ...base,
        state: 'saved',
        included: true,
        skipped: true,
        cleared: false,
        errors: [],
        missingScores: false
      };
    }
    return {
      ...base,
      state: 'untouched',
      included: false,
      skipped: true,
      cleared: false,
      errors: [],
      missingScores: false
    };
  }

  if (!anyInput && !hasFieldErrors) {
    if (row?.originallySaved) {
      return {
        ...base,
        state: 'invalid',
        included: false,
        skipped: false,
        cleared: true,
        errors: ['پہلے سے محفوظ شدہ نمبرات خالی کر دیے گئے ہیں'],
        missingScores: true
      };
    }
    return {
      ...base,
      state: 'untouched',
      included: false,
      skipped: true,
      cleared: false,
      errors: [],
      missingScores: false
    };
  }

  const errors = [];
  Object.keys(fieldErrors).forEach((field) => {
    errors.push(`${FIELD_RULES[field].label}: ${fieldErrors[field]}`);
  });

  const missingScores = missingFields.length > 0;
  if (missingScores) {
    errors.push('تمام آٹھ نمبرات درج کریں');
  }

  if (hasFieldErrors || missingScores) {
    return {
      ...base,
      state: 'invalid',
      included: false,
      skipped: false,
      cleared: false,
      errors,
      missingScores
    };
  }

  return {
    ...base,
    state: 'complete',
    included: true,
    skipped: false,
    cleared: false,
    errors: [],
    missingScores: false
  };
}

function markBase(row, madrasaId, classId, examType, year) {
  return {
    madrasa_id: madrasaId,
    student_id: row.studentId,
    class_id: classId,
    exam_type: examType,
    year: Number(year)
  };
}

function remarksOrNull(row) {
  const value = row?.remarks === null || row?.remarks === undefined ? '' : String(row.remarks).trim();
  return value || null;
}

/**
 * Validates all rows and builds the upsert payload for exam_sheet_marks.
 * Skips untouched rows, blocks invalid/incomplete/cleared rows and names students.
 * Never includes generated columns (total_hifz, total_marks, grade).
 */
export function buildSavePayload({ rows = [], madrasaId, classId, examType, year } = {}) {
  const marks = [];
  const invalidRows = [];

  rows.forEach((row) => {
    const result = evaluateRow(row);
    if (result.skipped) return;

    if (result.state === 'invalid') {
      invalidRows.push({
        studentId: row.studentId,
        name: row.name || '',
        errors: result.errors,
        cleared: result.cleared
      });
      return;
    }

    if (result.state === 'absent') {
      marks.push({
        ...markBase(row, madrasaId, classId, examType, year),
        para: null,
        ruku: null,
        q1: null,
        q2: null,
        q3: null,
        q4: null,
        tajweed: null,
        duas_namaz: null,
        cleanliness: null,
        confidence: null,
        is_absent: true,
        remarks: remarksOrNull(row)
      });
      return;
    }

    if (result.state === 'complete') {
      const v = result.parsed;
      marks.push({
        ...markBase(row, madrasaId, classId, examType, year),
        para: v.para === null || v.para === undefined ? null : v.para,
        ruku: v.ruku === null || v.ruku === undefined ? null : v.ruku,
        q1: v.q1,
        q2: v.q2,
        q3: v.q3,
        q4: v.q4,
        tajweed: v.tajweed,
        duas_namaz: v.duas_namaz,
        cleanliness: v.cleanliness,
        confidence: v.confidence,
        is_absent: false,
        remarks: remarksOrNull(row)
      });
    }
  });

  if (invalidRows.length > 0) {
    const names = invalidRows.map((r) => r.name || 'طالب علم').join('، ');
    return {
      ok: false,
      invalidRows,
      marks: [],
      message: `درج ذیل طلباء کے نمبرات مکمل یا درست نہیں: ${names}`,
      errorMessage: `محفوظ نہیں ہو سکا۔ ${names} کے نمبرات مکمل یا درست نہیں ہیں۔`
    };
  }

  return {
    ok: true,
    invalidRows: [],
    marks,
    message: '',
    errorMessage: ''
  };
}

/**
 * Live summary. Percentages use participants (present graded students) only.
 * Absent rows have no percentage.
 */
export function computeSummary(rows = []) {
  const counts = {};
  SUMMARY_GRADES.forEach((g) => { counts[g] = 0; });
  let absent = 0;
  let participants = 0;

  rows.forEach((row) => {
    const result = evaluateRow(row);
    if (result.state === 'absent') {
      absent += 1;
      return;
    }
    if (result.state === 'complete' || result.state === 'saved') {
      if (result.totalMarks !== null) {
        const grade = result.grade || getGrade(result.totalMarks);
        if (Object.prototype.hasOwnProperty.call(counts, grade)) {
          counts[grade] += 1;
        }
        participants += 1;
      }
    }
  });

  const percentages = {};
  SUMMARY_GRADES.forEach((g) => {
    percentages[g] = participants > 0
      ? Number(((counts[g] / participants) * 100).toFixed(1))
      : null;
  });

  return {
    counts,
    percentages,
    absent,
    absentPercentage: null,
    participants,
    total: rows.length
  };
}

/**
 * Filters active students of a class from the student records list.
 */
export function getActiveStudentsForClass(records = [], classId, classObj = null) {
  if (!classId) return [];
  return (Array.isArray(records) ? records : []).filter((r) => {
    if (!r || !r.isAdmissionProfile) return false;
    const classMatch =
      r.admClass === classId ||
      r.classId === classId ||
      r.class_id === classId ||
      (classObj && (
        r.admClass === classObj.name ||
        r.admClass === classObj.class_name ||
        r.admClass === classObj.id
      ));
    return (
      classMatch &&
      !r.isWithdrawn &&
      r.status !== 'left' &&
      r.status !== 'withdrawn'
    );
  });
}

function valueFromMark(v) {
  return v === null || v === undefined ? '' : String(v);
}

function valuesFromMark(mark) {
  const values = {};
  ALL_INPUT_FIELDS.forEach((field) => {
    values[field] = mark ? valueFromMark(mark[field]) : '';
  });
  return values;
}

/**
 * Builds the editable grid rows: active students of the class plus students
 * who already have saved marks for this class. Marks are matched by student id
 * too, and a row notes when its saved marks belong to another class.
 */
export function buildSheetRows({ activeStudents = [], marks = [], allRecords = [], classId } = {}) {
  const recordById = new Map();
  (Array.isArray(allRecords) ? allRecords : []).forEach((r) => {
    if (r && r.id) recordById.set(r.id, r);
  });

  const marksByStudent = new Map();
  (Array.isArray(marks) ? marks : []).forEach((m) => {
    if (m && m.student_id) marksByStudent.set(m.student_id, m);
  });

  const activeIds = new Set();
  const rows = [];

  const makeRow = (student, mark) => ({
    studentId: student.id,
    name: student.name || student.admName || (mark && mark.students && mark.students.name) || '',
    father:
      student.admFatherName ||
      student.father_name ||
      student.fatherName ||
      (mark && mark.students && mark.students.father_name) ||
      '',
    rollNo:
      student.admRegNo ||
      student.roll_number ||
      (mark && mark.students && mark.students.roll_number) ||
      '',
    values: valuesFromMark(mark),
    remarks: mark && mark.remarks ? mark.remarks : '',
    absent: Boolean(mark && mark.is_absent),
    touched: false,
    originallySaved: Boolean(mark),
    savedClassId: mark && mark.class_id ? mark.class_id : null,
    classNote: mark && mark.class_id && mark.class_id !== classId ? OTHER_CLASS_NOTE : ''
  });

  (Array.isArray(activeStudents) ? activeStudents : []).forEach((student) => {
    if (!student || !student.id) return;
    activeIds.add(student.id);
    rows.push(makeRow(student, marksByStudent.get(student.id)));
  });

  (Array.isArray(marks) ? marks : []).forEach((mark) => {
    if (!mark || !mark.student_id) return;
    if (activeIds.has(mark.student_id)) return;
    if (mark.class_id !== classId) return;
    const record = recordById.get(mark.student_id);
    const student = record || {
      id: mark.student_id,
      name: (mark.students && mark.students.name) || '',
      admFatherName: (mark.students && mark.students.father_name) || '',
      admRegNo: (mark.students && mark.students.roll_number) || ''
    };
    rows.push(makeRow(student, mark));
  });

  return rows;
}

/**
 * Dirty check used for the in-page filter change confirmation.
 */
export function isRowDirty(row) {
  return Boolean(row && row.touched);
}
