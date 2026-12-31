/**
 * examSheetApi.js
 * Supabase data access for the exam sheet entry tab.
 * No offline queue: writes must be confirmed by the server.
 */

import { supabase, isValidUUID } from '../lib/supabaseClient';

const FETCH_ERROR_URDU = 'امتحانی شیٹ کا ڈیٹا حاصل نہیں ہو سکا۔ براہِ کرم دوبارہ کوشش کریں۔';
const SAVE_ERROR_URDU = 'امتحانی شیٹ محفوظ نہیں ہو سکی۔ براہِ کرم دوبارہ کوشش کریں۔';
const MISSING_INFO_URDU = 'ادارہ، کلاس یا امتحان کی معلومات مکمل نہیں ہیں۔';

function ensureValidMadrasa(madrasaId) {
  if (!madrasaId || !isValidUUID(madrasaId)) {
    throw new Error('ادارہ کی معلومات دستیاب نہیں ہیں۔');
  }
}

function mergeMarksByIdentity(lists) {
  const merged = [];
  const index = new Map();
  lists.forEach((list) => {
    (list || []).forEach((row) => {
      if (!row) return;
      const key = row.id || `${row.student_id}|${row.exam_type}|${row.year}`;
      if (index.has(key)) {
        merged[index.get(key)] = { ...merged[index.get(key)], ...row };
      } else {
        index.set(key, merged.length);
        merged.push(row);
      }
    });
  });
  return merged;
}

/**
 * Loads marks for the selected class (and active student ids, since marks are
 * unique per student + exam + year) plus the sheet-level fields.
 */
export async function fetchExamSheetData({ madrasaId, classId, examType, year, studentIds = [] } = {}) {
  ensureValidMadrasa(madrasaId);
  if (!classId || !examType || !year) {
    throw new Error(MISSING_INFO_URDU);
  }

  try {
    const yearNum = Number(year);
    const queries = [
      supabase
        .from('exam_sheet_marks')
        .select('*')
        .eq('madrasa_id', madrasaId)
        .eq('exam_type', examType)
        .eq('year', yearNum)
        .eq('class_id', classId),
      supabase
        .from('exam_sheets')
        .select('*')
        .eq('madrasa_id', madrasaId)
        .eq('class_id', classId)
        .eq('exam_type', examType)
        .eq('year', yearNum)
        .maybeSingle()
    ];

    const ids = (studentIds || []).filter(Boolean);
    if (ids.length > 0) {
      queries.push(
        supabase
          .from('exam_sheet_marks')
          .select('*')
          .eq('madrasa_id', madrasaId)
          .eq('exam_type', examType)
          .eq('year', yearNum)
          .in('student_id', ids)
      );
    }

    const results = await Promise.all(queries);
    const classMarksRes = results[0];
    const sheetRes = results[1];
    const studentMarksRes = results[2];

    if (classMarksRes.error) throw classMarksRes.error;
    if (sheetRes.error) throw sheetRes.error;
    if (studentMarksRes && studentMarksRes.error) throw studentMarksRes.error;

    const marks = mergeMarksByIdentity([
      classMarksRes.data || [],
      studentMarksRes ? (studentMarksRes.data || []) : []
    ]);

    return {
      marks,
      sheet: sheetRes.data || null
    };
  } catch (error) {
    console.error('[examSheetApi] fetchExamSheetData failed:', error);
    throw new Error(FETCH_ERROR_URDU);
  }
}

const MARK_DATA_COLUMNS = [
  'madrasa_id',
  'student_id',
  'class_id',
  'exam_type',
  'year',
  'para',
  'ruku',
  'q1',
  'q2',
  'q3',
  'q4',
  'tajweed',
  'duas_namaz',
  'cleanliness',
  'confidence',
  'is_absent',
  'remarks',
  'updated_at'
];

function pickMarkPayload(mark, { madrasaId, classId, examType, year, now }) {
  const source = {
    madrasa_id: madrasaId,
    student_id: mark.student_id,
    class_id: classId,
    exam_type: examType,
    year: Number(year),
    para: mark.para === undefined ? null : mark.para,
    ruku: mark.ruku === undefined ? null : mark.ruku,
    q1: mark.q1 === undefined ? null : mark.q1,
    q2: mark.q2 === undefined ? null : mark.q2,
    q3: mark.q3 === undefined ? null : mark.q3,
    q4: mark.q4 === undefined ? null : mark.q4,
    tajweed: mark.tajweed === undefined ? null : mark.tajweed,
    duas_namaz: mark.duas_namaz === undefined ? null : mark.duas_namaz,
    cleanliness: mark.cleanliness === undefined ? null : mark.cleanliness,
    confidence: mark.confidence === undefined ? null : mark.confidence,
    is_absent: Boolean(mark.is_absent),
    remarks: mark.remarks === undefined || mark.remarks === '' ? null : mark.remarks,
    updated_at: now
  };
  const picked = {};
  MARK_DATA_COLUMNS.forEach((key) => {
    picked[key] = source[key];
  });
  return picked;
}

/**
 * Upserts marks on (madrasa_id, student_id, exam_type, year) and sheet fields
 * on (madrasa_id, class_id, exam_type, year). Generated columns are never sent.
 * Resolves only after the server confirms the write.
 */
export async function saveExamSheetData({ madrasaId, classId, examType, year, marks = [], sheet } = {}) {
  ensureValidMadrasa(madrasaId);
  if (!classId || !examType || !year) {
    throw new Error(MISSING_INFO_URDU);
  }

  const now = new Date().toISOString();
  const marksPayload = (Array.isArray(marks) ? marks : []).map((mark) =>
    pickMarkPayload(mark, { madrasaId, classId, examType, year, now })
  );

  const sheetPayload = {
    madrasa_id: madrasaId,
    class_id: classId,
    exam_type: examType,
    year: Number(year),
    overall_report: sheet && sheet.overall_report !== undefined && sheet.overall_report !== '' ? sheet.overall_report : null,
    examiner_name: sheet && sheet.examiner_name !== undefined && sheet.examiner_name !== '' ? sheet.examiner_name : null,
    updated_at: now
  };

  try {
    let savedMarks = [];
    if (marksPayload.length > 0) {
      const marksRes = await supabase
        .from('exam_sheet_marks')
        .upsert(marksPayload, { onConflict: 'madrasa_id,student_id,exam_type,year' })
        .select();
      if (marksRes.error) throw marksRes.error;
      if (!Array.isArray(marksRes.data) || marksRes.data.length === 0) {
        throw new Error('server did not confirm marks');
      }
      savedMarks = marksRes.data;
    }

    const sheetRes = await supabase
      .from('exam_sheets')
      .upsert(sheetPayload, { onConflict: 'madrasa_id,class_id,exam_type,year' })
      .select()
      .single();
    if (sheetRes.error) throw sheetRes.error;
    if (!sheetRes.data) {
      throw new Error('server did not confirm sheet');
    }

    return {
      marks: savedMarks,
      sheet: sheetRes.data
    };
  } catch (error) {
    console.error('[examSheetApi] saveExamSheetData failed:', error);
    throw new Error(SAVE_ERROR_URDU);
  }
}
