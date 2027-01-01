import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMadrasa } from '../context/MadrasaContext';
import { detectClassKind, ExamBlankFormSheets } from './ExamBlankForm';
import { PRINT_SCALE_OPTIONS } from '../utils/examPrintLayout';
import PrintPortal from './PrintPortal';
import useA4PrintPortal from '../utils/useA4PrintPortal';
import { fetchExamSheetData, saveExamSheetData } from '../utils/examSheetApi';
import {
  EXAM_OPTIONS,
  FIELD_RULES,
  SUMMARY_GRADES,
  buildSheetRows,
  getActiveStudentsForClass,
  computeSummary,
  evaluateRow,
  buildSavePayload,
  parseYearInput,
  getGradeBadgeClass
} from '../utils/examSheetLogic';
import './ExamSheetEntry.css';

const EMPTY_SHEET = { overall_report: '', examiner_name: '' };

function buildFilledPrintRows(rows = []) {
  return rows.map((row, index) => {
    const name = (row.name || '').trim();
    const father = (row.father || '').trim();
    const fullName = name && father ? `${name} ولد ${father}` : name || father || '';
    const base = {
      key: row.studentId || `row-${index}`,
      num: index + 1,
      regNo: row.rollNo || '',
      fullName,
      para: '',
      ruku: '',
      q1: '',
      q2: '',
      q3: '',
      q4: '',
      totalHifz: '',
      tajweed: '',
      duasNamaz: '',
      cleanliness: '',
      confidence: '',
      totalMarks: '',
      grade: '',
      remarks: ''
    };
    const saved = Boolean(row.originallySaved) && !row.touched;
    if (!saved) return base;
    const remarks = row.remarks || '';
    if (row.absent) {
      return { ...base, grade: 'غیر حاضر', remarks };
    }
    const evaluation = evaluateRow(row);
    const parsed = evaluation.parsed || {};
    const val = (value) => (value === null || value === undefined ? '' : value);
    return {
      ...base,
      para: val(parsed.para),
      ruku: val(parsed.ruku),
      q1: val(parsed.q1),
      q2: val(parsed.q2),
      q3: val(parsed.q3),
      q4: val(parsed.q4),
      totalHifz: val(evaluation.totalHifz),
      tajweed: val(parsed.tajweed),
      duasNamaz: val(parsed.duas_namaz),
      cleanliness: val(parsed.cleanliness),
      confidence: val(parsed.confidence),
      totalMarks: val(evaluation.totalMarks),
      grade: evaluation.grade || '',
      remarks
    };
  });
}

export default function ExamSheetEntry({
  records = [],
  classesList = [],
  defaultYear = String(new Date().getFullYear())
}) {
  const { activeMadrasaId, activeMadrasa } = useMadrasa() || {};

  const [examType, setExamType] = useState('shashmahi');
  const [classId, setClassId] = useState('');
  const [year, setYear] = useState(String(defaultYear));

  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadedContext, setLoadedContext] = useState(null);
  const [overallReport, setOverallReport] = useState('');
  const [examinerName, setExaminerName] = useState('');
  const [savedSheet, setSavedSheet] = useState(EMPTY_SHEET);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [alertState, setAlertState] = useState(null);
  const [pendingChange, setPendingChange] = useState(null);
  const [printScale, setPrintScale] = useState(100);
  const [printJob, setPrintJob] = useState(null);

  const loadRequestIdRef = useRef(0);
  const savingRef = useRef(false);

  const { isPrinting, startPrint } = useA4PrintPortal(
    'printing-exam-blank-form',
    'landscape',
    { pageMargin: '6mm 6mm' }
  );

  useEffect(() => {
    if (!alertState || alertState.type !== 'success') return undefined;
    const timer = setTimeout(() => {
      setAlertState((prev) => (prev && prev.type === 'success' ? null : prev));
    }, 4000);
    return () => clearTimeout(timer);
  }, [alertState]);

  const dismissAlert = () => setAlertState(null);

  const selectedClassObj = useMemo(
    () => classesList.find(
      (c) => c.id === classId || c.name === classId || c.class_name === classId
    ) || null,
    [classesList, classId]
  );

  const classNameLabel = selectedClassObj
    ? (selectedClassObj.class_name || selectedClassObj.name || selectedClassObj.className || '')
    : '';
  const classKind = detectClassKind(selectedClassObj);
  const examLabel = EXAM_OPTIONS.find((opt) => opt.value === examType)?.label || 'ششماہی';
  const displayClassName = loadedContext ? loadedContext.classNameLabel : classNameLabel;
  const displayClassKind = loadedContext ? loadedContext.classKind : classKind;
  const displayExamLabel = loadedContext
    ? (EXAM_OPTIONS.find((opt) => opt.value === loadedContext.examType)?.label || 'ششماہی')
    : examLabel;
  const displayYear = loadedContext ? loadedContext.year : year;

  const evaluations = useMemo(() => rows.map((row) => evaluateRow(row)), [rows]);
  const summary = useMemo(() => computeSummary(rows), [rows]);

  const rowsDirty = rows.some((row) => row.touched);
  const sheetDirty =
    overallReport !== savedSheet.overall_report ||
    examinerName !== savedSheet.examiner_name;
  const hasUnsavedInput = rowsDirty || sheetDirty;
  const hasSavedData = useMemo(
    () =>
      rows.some((row) => row.originallySaved) ||
      Boolean((savedSheet.overall_report || '').trim()) ||
      Boolean((savedSheet.examiner_name || '').trim()),
    [rows, savedSheet]
  );

  const resetLoadedData = () => {
    loadRequestIdRef.current += 1;
    setLoading(false);
    setRows([]);
    setLoaded(false);
    setLoadedContext(null);
    setOverallReport('');
    setExaminerName('');
    setSavedSheet(EMPTY_SHEET);
    setAlertState(null);
    setPrintJob(null);
  };

  const applyFilterChange = (field, value) => {
    setPendingChange(null);
    if (field === 'examType') setExamType(value);
    else if (field === 'classId') setClassId(value);
    else if (field === 'year') setYear(value);
    resetLoadedData();
  };

  const requestFilterChange = (field, value) => {
    if (savingRef.current) return;
    const current = field === 'examType' ? examType : field === 'classId' ? classId : year;
    if (value === current) return;
    if (hasUnsavedInput) {
      setPendingChange({ field, value });
      return;
    }
    applyFilterChange(field, value);
  };

  const confirmPendingChange = () => {
    if (!pendingChange) return;
    applyFilterChange(pendingChange.field, pendingChange.value);
  };

  const cancelPendingChange = () => setPendingChange(null);

  const handleLoad = async () => {
    if (loading || savingRef.current) return;
    setAlertState(null);
    if (!classId) {
      setAlertState({ type: 'error', text: 'کلاس منتخب کریں' });
      return;
    }
    const parsedYear = parseYearInput(year);
    if (!parsedYear.ok) {
      setAlertState({ type: 'error', text: parsedYear.message });
      return;
    }
    if (!activeMadrasaId) {
      setAlertState({ type: 'error', text: 'ادارہ کی معلومات دستیاب نہیں ہیں۔' });
      return;
    }

    const requestId = loadRequestIdRef.current + 1;
    loadRequestIdRef.current = requestId;
    const requestSelection = {
      examType,
      classId,
      year: parsedYear.value,
      classKind: detectClassKind(selectedClassObj),
      classNameLabel: selectedClassObj
        ? (selectedClassObj.class_name || selectedClassObj.name || selectedClassObj.className || '')
        : ''
    };
    const activeStudents = getActiveStudentsForClass(records, classId, selectedClassObj);
    const activeIds = activeStudents.map((s) => s.id).filter(Boolean);

    setLoading(true);
    setRows([]);
    setLoaded(false);
    setLoadedContext(null);
    setOverallReport('');
    setExaminerName('');
    setSavedSheet(EMPTY_SHEET);
    setPrintJob(null);

    try {
      const data = await fetchExamSheetData({
        madrasaId: activeMadrasaId,
        classId: requestSelection.classId,
        examType: requestSelection.examType,
        year: requestSelection.year,
        studentIds: activeIds
      });
      if (loadRequestIdRef.current !== requestId) return;

      const builtRows = buildSheetRows({
        activeStudents,
        marks: (data && data.marks) || [],
        allRecords: records,
        classId: requestSelection.classId
      });
      const sheet = (data && data.sheet) || {};
      const loadedReport = sheet.overall_report || '';
      const loadedExaminer = sheet.examiner_name || '';

      setRows(builtRows);
      setLoaded(true);
      setLoadedContext(requestSelection);
      setOverallReport(loadedReport);
      setExaminerName(loadedExaminer);
      setSavedSheet({ overall_report: loadedReport, examiner_name: loadedExaminer });
      setYear(String(requestSelection.year));
    } catch (error) {
      if (loadRequestIdRef.current !== requestId) return;
      setRows([]);
      setLoaded(false);
      setLoadedContext(null);
      setAlertState({
        type: 'error',
        text: (error && error.message) || 'امتحانی شیٹ کا ڈیٹا حاصل نہیں ہو سکا۔ براہِ کرم دوبارہ کوشش کریں۔'
      });
    } finally {
      if (loadRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  };

  const updateRowValue = (index, field, value) => {
    if (savingRef.current) return;
    setAlertState(null);
    setRows((prev) => prev.map((row, i) => (
      i === index
        ? { ...row, touched: true, values: { ...row.values, [field]: value } }
        : row
    )));
  };

  const updateRowRemarks = (index, value) => {
    if (savingRef.current) return;
    setAlertState(null);
    setRows((prev) => prev.map((row, i) => (
      i === index ? { ...row, touched: true, remarks: value } : row
    )));
  };

  const toggleAbsent = (index, checked) => {
    if (savingRef.current) return;
    setAlertState(null);
    setRows((prev) => prev.map((row, i) => (
      i === index ? { ...row, touched: true, absent: checked } : row
    )));
  };

  const handleSheetFieldChange = (field, value) => {
    if (savingRef.current) return;
    setAlertState(null);
    if (field === 'overall_report') setOverallReport(value);
    else setExaminerName(value);
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    setAlertState(null);

    if (loading) return;
    if (!loaded || !loadedContext) {
      setAlertState({ type: 'error', text: 'پہلے طلباء لوڈ کریں' });
      return;
    }
    if (!activeMadrasaId) {
      setAlertState({ type: 'error', text: 'ادارہ کی معلومات دستیاب نہیں ہیں۔' });
      return;
    }

    const savedSelection = loadedContext;
    const payloadResult = buildSavePayload({
      rows,
      madrasaId: activeMadrasaId,
      classId: savedSelection.classId,
      examType: savedSelection.examType,
      year: savedSelection.year
    });

    if (!payloadResult.ok) {
      setAlertState({
        type: 'error',
        text: payloadResult.errorMessage || payloadResult.message
      });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      await saveExamSheetData({
        madrasaId: activeMadrasaId,
        classId: savedSelection.classId,
        examType: savedSelection.examType,
        year: savedSelection.year,
        marks: payloadResult.marks,
        sheet: {
          overall_report: overallReport,
          examiner_name: examinerName
        }
      });

      setRows((prev) => prev.map((row) => {
        const result = evaluateRow(row);
        if (result.state === 'complete' || result.state === 'absent') {
          if (!row.touched) return row;
          return {
            ...row,
            touched: false,
            originallySaved: true,
            savedClassId: savedSelection.classId,
            classNote: ''
          };
        }
        return row;
      }));
      setSavedSheet({ overall_report: overallReport, examiner_name: examinerName });
      setAlertState({ type: 'success', text: 'امتحانی شیٹ کامیابی سے محفوظ ہو گئی' });
    } catch (error) {
      setAlertState({
        type: 'error',
        text: (error && error.message) || 'امتحانی شیٹ محفوظ نہیں ہو سکی۔ براہِ کرم دوبارہ کوشش کریں۔'
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handlePrint = () => {
    if (savingRef.current) return;
    setAlertState(null);
    if (loading) {
      setAlertState({ type: 'error', text: 'ڈیٹا لوڈ ہو رہا ہے، انتظار کریں۔' });
      return;
    }
    if (!loaded || !loadedContext) {
      setAlertState({ type: 'error', text: 'پہلے طلباء لوڈ کریں' });
      return;
    }
    if (hasUnsavedInput) {
      setAlertState({
        type: 'error',
        text: 'پرنٹ کرنے سے پہلے غیر محفوظ تبدیلیاں محفوظ کریں۔'
      });
      return;
    }
    if (!hasSavedData) {
      setAlertState({
        type: 'error',
        text: 'ابھی تک کوئی ڈیٹا محفوظ نہیں ہے۔ پہلے امتحانی شیٹ محفوظ کریں۔'
      });
      return;
    }
    setPrintJob({
      madrasaName: activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم',
      examLabel: loadedContext.examType === 'salana' ? 'سالانہ امتحان' : 'ششماہی امتحان',
      classKind: loadedContext.classKind,
      classNameLabel: loadedContext.classNameLabel,
      year: loadedContext.year,
      examinerName: savedSheet.examiner_name || '',
      overallReport: savedSheet.overall_report || '',
      rows: buildFilledPrintRows(rows),
      summary: computeSummary(rows),
      printScale
    });
    startPrint();
  };

  const renderNumberInput = (row, index, field, evaluation) => {
    const error = evaluation.fieldErrors[field];
    const isMissing = row.touched && !row.absent && evaluation.missingFields.includes(field);
    const inputClass = [
      'es-cell-input',
      error ? 'es-input-invalid' : '',
      isMissing ? 'es-input-missing' : ''
    ].filter(Boolean).join(' ');

    return (
      <div className="es-input-wrap">
        <input
          type="text"
          inputMode="numeric"
          className={inputClass}
          value={row.values[field] ?? ''}
          onChange={(e) => updateRowValue(index, field, e.target.value)}
          disabled={row.absent || saving}
          aria-label={`${row.name || row.rollNo || 'طالب علم'} ${FIELD_RULES[field].label}`}
          data-field={field}
        />
        {error && <div className="es-field-error">{error}</div>}
      </div>
    );
  };

  return (
    <div id="examSection-sheet-entry" className="exam-sheet-entry" dir="rtl">
      <div className="form-section-card es-filter-card">
        <div className="form-section-header es-header">
          <div>
            <div className="form-section-title">اندراج امتحانی شیٹ</div>
            <div className="form-section-subtitle">ششماہی اور سالانہ امتحان کے نمبرات درج کریں</div>
          </div>
        </div>

        <div className="es-filter-grid">
          <div>
            <label htmlFor="esExamType">امتحان</label>
            <select
              id="esExamType"
              value={examType}
              onChange={(e) => requestFilterChange('examType', e.target.value)}
              disabled={saving}
            >
              {EXAM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="esClassSelect">کلاس</label>
            <select
              id="esClassSelect"
              value={classId}
              onChange={(e) => requestFilterChange('classId', e.target.value)}
              disabled={saving}
            >
              <option value="">کلاس منتخب کریں...</option>
              {classesList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.className || c.class_name || c.id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="esYear">سال</label>
            <input
              id="esYear"
              type="text"
              inputMode="numeric"
              value={year}
              onChange={(e) => requestFilterChange('year', e.target.value)}
              placeholder="2026"
              disabled={saving}
            />
          </div>
        </div>

        <div className="btn-container es-filter-actions">
          <button
            type="button"
            className="es-btn es-btn-primary"
            onClick={handleLoad}
            disabled={loading || saving}
          >
            {loading ? 'لوڈ ہو رہا ہے...' : 'طلباء لوڈ کریں'}
          </button>
        </div>
      </div>

      {pendingChange && (
        <div className="es-confirm-overlay">
          <div
            className="es-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="esConfirmTitle"
          >
            <div className="es-confirm-title" id="esConfirmTitle">غیر محفوظ تبدیلیاں</div>
            <p className="es-confirm-text">
              امتحان، کلاس یا سال تبدیل کرنے سے آپ کے درج کردہ غیر محفوظ نمبرات ضائع ہو جائیں گے۔
              کیا آپ تبدیلی کرنا چاہتے ہیں؟
            </p>
            <div className="es-confirm-actions">
              <button
                type="button"
                className="es-btn es-btn-danger"
                onClick={confirmPendingChange}
              >
                ہاں، تبدیلی کریں
              </button>
              <button
                type="button"
                className="es-btn es-btn-secondary"
                onClick={cancelPendingChange}
              >
                منسوخ کریں
              </button>
            </div>
          </div>
        </div>
      )}

      {alertState && (
        <div className="es-confirm-overlay es-notice-overlay">
          <div
            className={`es-confirm-dialog es-notice-dialog es-notice-dialog--${alertState.type}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="esNoticeTitle"
            aria-describedby="esNoticeText"
            data-testid="es-notice-dialog"
          >
            <div className="es-notice-title" id="esNoticeTitle">
              {alertState.type === 'success' ? 'کامیابی' : 'خرابی'}
            </div>
            <p className="es-notice-text" id="esNoticeText">{alertState.text}</p>
            <div className="es-confirm-actions">
              <button
                type="button"
                className="es-btn es-btn-primary"
                onClick={dismissAlert}
              >
                ٹھیک ہے
              </button>
            </div>
          </div>
        </div>
      )}

      {loaded && rows.length === 0 && (
        <div className="form-section-card es-empty-note">
          اس کلاس میں کوئی فعال طالب علم موجود نہیں ہے۔
        </div>
      )}

      {loaded && rows.length > 0 && (
        <div className="form-section-card es-sheet-card">
          <div className="es-sheet-heading">
            <h3 className="es-sheet-title">
              {displayClassName} — {displayExamLabel} امتحان {displayYear}
            </h3>
            <div className="es-sheet-subtitle">کلاس کی قسم: {displayClassKind}</div>
          </div>

          <div className="es-table-scroll">
            <table className="es-table" dir="rtl">
              <thead>
                <tr>
                  <th rowSpan={2}>رول نمبر</th>
                  <th rowSpan={2}>نام</th>
                  <th rowSpan={2}>والد کا نام</th>
                  <th colSpan={2}>مقدار خواندگی</th>
                  <th colSpan={4}>{displayClassKind} نمبرات (60)</th>
                  <th rowSpan={2}>کل {displayClassKind}<br />(60)</th>
                  <th rowSpan={2}>تجوید<br />(10)</th>
                  <th rowSpan={2}>مسنون دعائیں<br />و نماز (10)</th>
                  <th rowSpan={2}>صفائی<br />(10)</th>
                  <th rowSpan={2}>اعتماد<br />(10)</th>
                  <th rowSpan={2}>کل نمبر<br />(100)</th>
                  <th rowSpan={2}>درجہ</th>
                  <th rowSpan={2}>ریمارکس</th>
                  <th rowSpan={2}>غیر حاضر</th>
                </tr>
                <tr className="es-sub-head">
                  <th>پارہ</th>
                  <th>رکوع</th>
                  <th>سوال 1<br />(15)</th>
                  <th>سوال 2<br />(15)</th>
                  <th>سوال 3<br />(15)</th>
                  <th>سوال 4<br />(15)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const evaluation = evaluations[index];
                  const showRowErrors = row.touched && evaluation.errors.length > 0;
                  return (
                    <tr
                      key={row.studentId}
                      className={row.absent ? 'es-row-absent' : ''}
                      data-student-id={row.studentId}
                    >
                      <td className="es-cell-roll">{row.rollNo || '—'}</td>
                      <td className="es-cell-name">
                        <div className="es-student-name">{row.name || '—'}</div>
                        {row.classNote && (
                          <div className="es-class-note">{row.classNote}</div>
                        )}
                        {showRowErrors && (
                          <div className="es-row-error">{evaluation.errors.join(' | ')}</div>
                        )}
                      </td>
                      <td className="es-cell-father">{row.father || '—'}</td>
                      <td>{renderNumberInput(row, index, 'para', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'ruku', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'q1', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'q2', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'q3', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'q4', evaluation)}</td>
                      <td className="es-cell-total">{evaluation.totalHifz !== null ? evaluation.totalHifz : '—'}</td>
                      <td>{renderNumberInput(row, index, 'tajweed', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'duas_namaz', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'cleanliness', evaluation)}</td>
                      <td>{renderNumberInput(row, index, 'confidence', evaluation)}</td>
                      <td className="es-cell-total">{evaluation.totalMarks !== null ? evaluation.totalMarks : '—'}</td>
                      <td className="es-cell-grade">
                        {evaluation.grade ? (
                          <span className={`es-grade ${getGradeBadgeClass(evaluation.grade)}`}>
                            {evaluation.grade}
                          </span>
                        ) : row.absent ? 'غیر حاضر' : '—'}
                      </td>
                      <td>
                        <input
                          type="text"
                          className="es-remarks-input"
                          value={row.remarks}
                          onChange={(e) => updateRowRemarks(index, e.target.value)}
                          disabled={saving}
                          aria-label={`ریمارکس ${row.name || row.rollNo || 'طالب علم'}`}
                        />
                      </td>
                      <td className="es-cell-absent">
                        <input
                          type="checkbox"
                          checked={row.absent}
                          onChange={(e) => toggleAbsent(index, e.target.checked)}
                          disabled={saving}
                          aria-label={`غیر حاضر ${row.name || row.rollNo || 'طالب علم'}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="es-summary-wrap">
            <h4 className="es-section-title">خلاصہ</h4>
            <div className="es-summary-scroll">
              <table className="es-summary-table" dir="rtl">
                <thead>
                  <tr>
                    <th>درجہ کامیابی</th>
                    {SUMMARY_GRADES.map((grade) => <th key={grade}>{grade}</th>)}
                    <th>غیر حاضر</th>
                    <th>مجموعی تعداد</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="es-summary-label">تعداد</td>
                    {SUMMARY_GRADES.map((grade) => (
                      <td key={grade} data-testid={`summary-count-${grade}`}>
                        {summary.counts[grade]}
                      </td>
                    ))}
                    <td data-testid="summary-absent">{summary.absent}</td>
                    <td rowSpan={2} className="es-summary-total" data-testid="summary-total">
                      <div className="es-total-fraction">{summary.participants} / {summary.total}</div>
                      <div className="es-total-caption">شریک / کل</div>
                    </td>
                  </tr>
                  <tr>
                    <td className="es-summary-label">فیصد</td>
                    {SUMMARY_GRADES.map((grade) => (
                      <td key={grade} data-testid={`summary-pct-${grade}`}>
                        {summary.percentages[grade] !== null ? `${summary.percentages[grade]}%` : '—'}
                      </td>
                    ))}
                    <td data-testid="summary-pct-absent">—</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="es-sheet-fields">
            <div>
              <label htmlFor="esOverallReport">مجموعی رپورٹ</label>
              <textarea
                id="esOverallReport"
                rows={3}
                value={overallReport}
                onChange={(e) => handleSheetFieldChange('overall_report', e.target.value)}
                placeholder="مجموعی رپورٹ لکھیں..."
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="esExaminerName">نام ممتحن</label>
              <input
                id="esExaminerName"
                type="text"
                value={examinerName}
                onChange={(e) => handleSheetFieldChange('examiner_name', e.target.value)}
                placeholder="نام ممتحن..."
                disabled={saving}
              />
            </div>
          </div>

          <div className="btn-container es-save-actions">
            <button
              type="button"
              className="es-btn es-btn-primary"
              onClick={handleSave}
              disabled={saving || loading || !loaded || !loadedContext}
            >
              {saving ? 'محفوظ ہو رہا ہے...' : 'محفوظ کریں'}
            </button>
            <div className="es-print-scale">
              <label htmlFor="esPrintScale">پرنٹ اسکیل</label>
              <select
                id="esPrintScale"
                value={printScale}
                onChange={(e) => setPrintScale(Number(e.target.value))}
                disabled={saving}
              >
                {PRINT_SCALE_OPTIONS.map((pct) => (
                  <option key={pct} value={pct}>{pct}%</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="es-btn es-btn-secondary"
              onClick={handlePrint}
              disabled={saving || loading || !loaded || !loadedContext}
            >
              پرنٹ کریں
            </button>
          </div>
        </div>
      )}

      {isPrinting && printJob && (
        <PrintPortal>
          <ExamBlankFormSheets
            madrasaName={printJob.madrasaName}
            examLabel={printJob.examLabel}
            classKind={printJob.classKind}
            classNameLabel={printJob.classNameLabel}
            year={printJob.year}
            examinerName={printJob.examinerName}
            examDate=""
            perPage={20}
            printScale={printJob.printScale}
            filled={{
              rows: printJob.rows,
              summary: printJob.summary,
              overallReport: printJob.overallReport,
              examinerName: printJob.examinerName
            }}
          />
        </PrintPortal>
      )}
    </div>
  );
}
