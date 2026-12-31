import { describe, it, expect } from 'vitest';
import {
  normalizeDigits,
  parseWholeNumber,
  parseYearInput,
  getGrade,
  evaluateRow,
  buildSavePayload,
  computeSummary,
  buildSheetRows,
  getActiveStudentsForClass,
  FIELD_RULES,
  SCORE_FIELDS,
  OTHER_CLASS_NOTE
} from './examSheetLogic';

const makeValues = (overrides = {}) => ({
  para: '',
  ruku: '',
  q1: '',
  q2: '',
  q3: '',
  q4: '',
  tajweed: '',
  duas_namaz: '',
  cleanliness: '',
  confidence: '',
  ...overrides
});

const completeValues = (overrides = {}) => makeValues({
  q1: '15',
  q2: '15',
  q3: '15',
  q4: '15',
  tajweed: '10',
  duas_namaz: '10',
  cleanliness: '5',
  confidence: '5',
  ...overrides
});

const makeRow = (overrides = {}) => ({
  studentId: 's1',
  name: 'طالب علم اول',
  father: 'والد اول',
  rollNo: '101',
  values: makeValues(),
  remarks: '',
  absent: false,
  touched: false,
  originallySaved: false,
  savedClassId: null,
  classNote: '',
  ...overrides
});

describe('examSheetLogic - inputs and grades', () => {
  it('normalizes Urdu and Arabic-Indic digits to ASCII', () => {
    expect(normalizeDigits('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(normalizeDigits('سوال ۱۲')).toBe('سوال 12');
    expect(normalizeDigits(null)).toBe('');
  });

  it('parses whole numbers and rejects decimals and out-of-range values', () => {
    expect(parseWholeNumber('۱۵', FIELD_RULES.q1)).toEqual({ status: 'ok', value: 15 });
    expect(parseWholeNumber('٠', FIELD_RULES.q1)).toEqual({ status: 'ok', value: 0 });
    expect(parseWholeNumber('', FIELD_RULES.q1)).toEqual({ status: 'empty' });
    expect(parseWholeNumber('1.5', FIELD_RULES.q1).status).toBe('error');
    expect(parseWholeNumber('1.5', FIELD_RULES.q1).message).toContain('اعشاریہ');
    expect(parseWholeNumber('١٦', FIELD_RULES.q1).status).toBe('error');
    expect(parseWholeNumber('0', FIELD_RULES.para).status).toBe('error');
    expect(parseWholeNumber('31', FIELD_RULES.para).status).toBe('error');
    expect(parseWholeNumber('0', FIELD_RULES.ruku)).toEqual({ status: 'ok', value: 0 });
    expect(parseWholeNumber('11', FIELD_RULES.confidence).status).toBe('error');
    expect(parseWholeNumber('abc', FIELD_RULES.q1).status).toBe('error');
  });

  it('parses the year input with Urdu digits', () => {
    expect(parseYearInput('۲۰۲۶')).toEqual({ ok: true, value: 2026 });
    expect(parseYearInput('2026.5').ok).toBe(false);
    expect(parseYearInput('').ok).toBe(false);
  });

  it('returns grades at the exact thresholds', () => {
    expect(getGrade(100)).toBe('ممتاز');
    expect(getGrade(90)).toBe('ممتاز');
    expect(getGrade(89)).toBe('جید جداً');
    expect(getGrade(80)).toBe('جید جداً');
    expect(getGrade(79)).toBe('جید');
    expect(getGrade(70)).toBe('جید');
    expect(getGrade(69)).toBe('مقبول');
    expect(getGrade(60)).toBe('مقبول');
    expect(getGrade(59)).toBe('راسب');
    expect(getGrade(null)).toBe('');
  });
});

describe('examSheetLogic - row states and payloads', () => {
  it('skips untouched rows', () => {
    const res = evaluateRow(makeRow());
    expect(res.state).toBe('untouched');
    expect(res.skipped).toBe(true);
  });

  it('treats an absent row as included and saves eight scores as null', () => {
    const row = makeRow({ absent: true, touched: true });
    const res = evaluateRow(row);
    expect(res.state).toBe('absent');
    expect(res.included).toBe(true);

    const payload = buildSavePayload({
      rows: [row],
      madrasaId: 'm1',
      classId: 'c1',
      examType: 'shashmahi',
      year: 2026
    });
    expect(payload.ok).toBe(true);
    expect(payload.marks).toHaveLength(1);
    const mark = payload.marks[0];
    expect(mark.is_absent).toBe(true);
    expect(mark.para).toBeNull();
    expect(mark.ruku).toBeNull();
    SCORE_FIELDS.forEach((field) => expect(mark[field]).toBeNull());
    expect(mark).not.toHaveProperty('total_hifz');
    expect(mark).not.toHaveProperty('total_marks');
    expect(mark).not.toHaveProperty('grade');
  });

  it('blocks a present row with missing scores and names the students', () => {
    const row = makeRow({ values: makeValues({ q1: '10' }), touched: true });
    const res = evaluateRow(row);
    expect(res.state).toBe('invalid');
    expect(res.missingScores).toBe(true);

    const payload = buildSavePayload({
      rows: [row],
      madrasaId: 'm1',
      classId: 'c1',
      examType: 'salana',
      year: 2026
    });
    expect(payload.ok).toBe(false);
    expect(payload.marks).toEqual([]);
    expect(payload.message).toContain('طالب علم اول');
    expect(payload.errorMessage).toContain('طالب علم اول');
  });

  it('blocks a previously saved row that is emptied', () => {
    const row = makeRow({ originallySaved: true, touched: true, values: makeValues() });
    const res = evaluateRow(row);
    expect(res.state).toBe('invalid');
    expect(res.cleared).toBe(true);
    expect(res.errors.join(' ')).toContain('خالی');
  });

  it('shows errors and blocks for decimal and out-of-range values', () => {
    const decimalRow = makeRow({
      touched: true,
      values: completeValues({ q1: '12.5' })
    });
    const decimalRes = evaluateRow(decimalRow);
    expect(decimalRes.state).toBe('invalid');
    expect(decimalRes.fieldErrors.q1).toContain('اعشاریہ');

    const rangeRow = makeRow({
      touched: true,
      values: completeValues({ tajweed: '11' })
    });
    const rangeRes = evaluateRow(rangeRow);
    expect(rangeRes.state).toBe('invalid');
    expect(rangeRes.fieldErrors.tajweed).toBeTruthy();
  });

  it('computes total hifz, total marks and grade for a complete row', () => {
    const row = makeRow({
      touched: true,
      values: completeValues({ para: '۳۰', ruku: '۲' })
    });
    const res = evaluateRow(row);
    expect(res.state).toBe('complete');
    expect(res.totalHifz).toBe(60);
    expect(res.totalMarks).toBe(90);
    expect(res.grade).toBe('ممتاز');

    const payload = buildSavePayload({
      rows: [row],
      madrasaId: 'm1',
      classId: 'c1',
      examType: 'salana',
      year: 2026
    });
    expect(payload.ok).toBe(true);
    const mark = payload.marks[0];
    expect(mark).toMatchObject({
      madrasa_id: 'm1',
      student_id: 's1',
      class_id: 'c1',
      exam_type: 'salana',
      year: 2026,
      para: 30,
      ruku: 2,
      q1: 15,
      q2: 15,
      q3: 15,
      q4: 15,
      tajweed: 10,
      duas_namaz: 10,
      cleanliness: 5,
      confidence: 5,
      is_absent: false
    });
    expect(mark).not.toHaveProperty('total_hifz');
    expect(mark).not.toHaveProperty('total_marks');
    expect(mark).not.toHaveProperty('grade');
  });
});

describe('examSheetLogic - summary', () => {
  it('counts grades and absent, and uses participants only for percentages', () => {
    const rows = [
      makeRow({ studentId: 's1', touched: true, values: completeValues() }), // 90 ممتاز
      makeRow({
        studentId: 's2',
        touched: true,
        values: completeValues({
          q1: '10', q2: '10', q3: '10', q4: '10',
          tajweed: '10', duas_namaz: '10', cleanliness: '5', confidence: '5'
        })
      }), // 70 جید
      makeRow({ studentId: 's3', absent: true, touched: true }),
      makeRow({ studentId: 's4' }), // untouched
      makeRow({ studentId: 's5', touched: true, values: makeValues({ q1: '5' }) }) // invalid
    ];

    const summary = computeSummary(rows);
    expect(summary.participants).toBe(2);
    expect(summary.total).toBe(5);
    expect(summary.absent).toBe(1);
    expect(summary.counts['ممتاز']).toBe(1);
    expect(summary.counts['جید']).toBe(1);
    expect(summary.counts['جید جداً']).toBe(0);
    expect(summary.percentages['ممتاز']).toBe(50);
    expect(summary.percentages['جید']).toBe(50);
    expect(summary.percentages['راسب']).toBe(0);
    expect(summary.absentPercentage).toBeNull();
  });

  it('returns null percentages when there are no participants', () => {
    const summary = computeSummary([makeRow({ absent: true, touched: true })]);
    expect(summary.participants).toBe(0);
    expect(summary.absent).toBe(1);
    expect(summary.percentages['ممتاز']).toBeNull();
  });
});

describe('examSheetLogic - building rows', () => {
  const records = [
    { id: 's1', isAdmissionProfile: true, name: 'فعال ایک', admFatherName: 'والد ایک', admRegNo: '101', admClass: 'c1', status: 'active' },
    { id: 's2', isAdmissionProfile: true, name: 'فعال دو', admFatherName: 'والد دو', admRegNo: '102', admClass: 'c1', status: 'active' },
    { id: 's3', isAdmissionProfile: true, name: 'پرانا ایک', admFatherName: 'والد تین', admRegNo: '103', admClass: 'c1', status: 'left' },
    { id: 's4', isAdmissionProfile: true, name: 'دوسری کلاس', admFatherName: 'والد چار', admRegNo: '104', admClass: 'c2', status: 'active' }
  ];

  it('filters active students of the selected class', () => {
    const active = getActiveStudentsForClass(records, 'c1', { id: 'c1', name: 'کلاس ایک' });
    expect(active.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('combines active students with saved marks of this class and notes other-class marks', () => {
    const marks = [
      {
        id: 'm1', student_id: 's1', class_id: 'c2', exam_type: 'shashmahi', year: 2026,
        para: 1, ruku: 2, q1: 10, q2: 10, q3: 10, q4: 10,
        tajweed: 5, duas_namaz: 5, cleanliness: 5, confidence: 5,
        is_absent: false, remarks: ''
      },
      {
        id: 'm2', student_id: 's3', class_id: 'c1', exam_type: 'shashmahi', year: 2026,
        para: 2, ruku: 3, q1: 15, q2: 15, q3: 15, q4: 15,
        tajweed: 10, duas_namaz: 10, cleanliness: 10, confidence: 10,
        is_absent: false, remarks: 'محفوظ'
      },
      {
        id: 'm3', student_id: 's4', class_id: 'c2', exam_type: 'shashmahi', year: 2026,
        is_absent: false
      }
    ];

    const rows = buildSheetRows({
      activeStudents: getActiveStudentsForClass(records, 'c1', null),
      marks,
      allRecords: records,
      classId: 'c1'
    });

    expect(rows.map((r) => r.studentId)).toEqual(['s1', 's2', 's3']);
    expect(rows[0].classNote).toBe(OTHER_CLASS_NOTE);
    expect(rows[1].classNote).toBe('');
    expect(rows[1].originallySaved).toBe(false);
    expect(rows[2].originallySaved).toBe(true);
    expect(rows[2].name).toBe('پرانا ایک');
    expect(rows[2].values.q1).toBe('15');
    expect(rows[2].remarks).toBe('محفوظ');
  });
});
