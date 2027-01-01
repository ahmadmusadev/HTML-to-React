import React, { useMemo, useState } from 'react';
import PrintPortal from './PrintPortal';
import useA4PrintPortal from '../utils/useA4PrintPortal';
import { PRINT_SCALE_OPTIONS, buildFilledExamPages } from '../utils/examPrintLayout';
import './ExamBlankFormPrint.css';

const EXAM_OPTIONS = [
  { value: 'shashmahi', label: 'ششماہی امتحان' },
  { value: 'salana', label: 'سالانہ امتحان' }
];

const KIND_OPTIONS = [
  { value: 'حفظ', label: 'حفظ' },
  { value: 'ناظرہ', label: 'ناظرہ' },
  { value: 'قاعدہ', label: 'قاعدہ' }
];

const ROWS_PER_PAGE = 20;

const SUMMARY_GRADE_KEYS = ['ممتاز', 'جید جداً', 'جید', 'مقبول', 'راسب'];

/**
 * کلاس کے نام سے قاعدہ، ناظرہ یا حفظ خودکار شناخت کرنے کے لیے ہیلپر فنکشن
 */
export function detectClassKind(classObj) {
  if (!classObj) return 'حفظ';
  const raw = String(
    classObj.name || classObj.className || classObj.class_name || classObj.category || ''
  ).toLowerCase();
  if (
    raw.includes('قاعدہ') ||
    raw.includes('قاعده') ||
    raw.includes('qaida') ||
    raw.includes('qaeda')
  ) {
    return 'قاعدہ';
  }
  if (raw.includes('ناظرہ') || raw.includes('nazra') || raw.includes('nazira')) {
    return 'ناظرہ';
  }
  return 'حفظ';
}

/**
 * سادہ فکس پیجنگ: ہر صفحے پر منتخب تعداد (ڈیفالٹ 20) کے مطابق قطاریں تقسیم کریں۔
 * خلاصہ جدول اور مجموعی رپورٹ/دستخط قدرتی بہاؤ سے آخری جدول کے فوراً بعد آئیں گے۔
 */
export function paginateExamRows(rows, perPage = 20) {
  const safePerPage = Math.max(1, Number(perPage) || 20);
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const chunks = [];
  for (let i = 0; i < rows.length; i += safePerPage) {
    chunks.push(rows.slice(i, i + safePerPage));
  }
  return chunks;
}

export function ExamBlankFormSheets({
  madrasaName,
  examLabel,
  classKind,
  classNameLabel,
  year,
  examinerName,
  examDate,
  chunks = [],
  perPage = ROWS_PER_PAGE,
  printScale = 100,
  filled = null
}) {
  const scaleFactor = Number(printScale) / 100;
  const isFilled = Boolean(filled);
  const filledPages = isFilled
    ? buildFilledExamPages({
        rows: filled.rows || [],
        perPage,
        printScale,
        overallReport: filled.overallReport || '',
        examinerName: examinerName || filled.examinerName || '',
        classNameLabel,
        madrasaName
      })
    : null;
  const pageEntries = isFilled
    ? filledPages.map((page, pageIndex) => {
        const isFirst = pageIndex === 0;
        const hasRows = page.rows.length > 0;
        const isFullPage = hasRows && page.rows.length >= perPage;
        const sheetClasses = [
          'ebf-sheet',
          isFullPage ? (isFirst ? 'ebf-sheet--full-first' : 'ebf-sheet--full-next') : 'ebf-sheet--partial',
          !hasRows ? 'ebf-sheet--footer' : ''
        ].filter(Boolean).join(' ');
        return {
          key: `ebf-page-${pageIndex}`,
          chunk: page.rows,
          isFirst,
          isLast: pageIndex === filledPages.length - 1,
          hasTable: hasRows,
          footerPart: page.footer,
          sheetClasses
        };
      })
    : chunks.map((chunk, pageIndex) => {
        const isFirst = pageIndex === 0;
        const isFullPage = chunk.length >= perPage;
        const sheetClasses = [
          'ebf-sheet',
          isFullPage ? (isFirst ? 'ebf-sheet--full-first' : 'ebf-sheet--full-next') : 'ebf-sheet--partial'
        ].join(' ');
        return {
          key: `ebf-page-${pageIndex}`,
          chunk,
          isFirst,
          isLast: pageIndex === chunks.length - 1,
          hasTable: true,
          footerPart: pageIndex === chunks.length - 1
            ? { summary: true, reportText: '', reportEmpty: true, signatures: true }
            : null,
          sheetClasses
        };
      });
  const formatCell = (value) => {
    if (!isFilled || value === null || value === undefined) return '';
    return String(value);
  };
  const filledSummary = isFilled ? (filled.summary || null) : null;
  return (
    <div
      className={`ebf-print-root ebf-rows-${perPage}${isFilled ? ' ebf-filled' : ''}`}
      dir="rtl"
      style={{ '--ebf-scale': String(scaleFactor) }}
    >
      {pageEntries.map(({ key, chunk, isFirst, isLast, hasTable, footerPart, sheetClasses }) => {
        const showFooter = isFilled ? Boolean(footerPart) : isLast;
        const showSummary = !isFilled || (footerPart && footerPart.summary);
        const showSign = !isFilled || (footerPart && footerPart.signatures);
        return (
          <div className={sheetClasses} key={key}>
            {isFirst && (
              <div className="ebf-header">
                <div className="ebf-madrasa-name">{madrasaName}</div>
                <div className="ebf-title">امتحانی فارم — {examLabel}</div>
                <div className="ebf-meta-row">
                  <span className="ebf-meta-item">
                    درجہ / کلاس:{' '}
                    <span className="ebf-meta-value ebf-meta-value--long">
                      {classNameLabel || ''}
                    </span>
                  </span>
                  <span className="ebf-meta-item">
                    تعلیمی سال:{' '}
                    <span className="ebf-meta-value">{year || ''}</span>
                  </span>
                  <span className="ebf-meta-item">
                    استاذ / ممتحن:{' '}
                    <span className="ebf-meta-value ebf-meta-value--long">
                      {examinerName || ''}
                    </span>
                  </span>
                  <span className="ebf-meta-item">
                    تاریخ:{' '}
                    <span className="ebf-meta-value">{isFilled ? '' : (examDate || '')}</span>
                  </span>
                </div>
              </div>
            )}

            {hasTable && (
            <div className="ebf-table-wrap">
              <table className="ebf-table" dir="rtl">
                <colgroup>
                  <col style={{ width: '3.5%' }} />
                  <col style={{ width: '7%' }} />
                  <col style={{ width: '13.5%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '4.5%' }} />
                  <col style={{ width: '4.5%' }} />
                  <col style={{ width: '6.5%' }} />
                  <col style={{ width: '4.5%' }} />
                  <col style={{ width: '4.5%' }} />
                  <col style={{ width: '5%' }} />
                  <col style={{ width: '6%' }} />
                  <col style={{ width: '16.5%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th rowSpan={2}>نمبر<br />شمار</th>
                    <th rowSpan={2}>رجسٹریشن<br />نمبر</th>
                    <th rowSpan={2}>نام مع ولدیت</th>
                    <th colSpan={2}>مقدار خواندگی</th>
                    <th colSpan={4}>{classKind} نمبرات (60)</th>
                    <th rowSpan={2}>کل {classKind}<br />(60)</th>
                    <th rowSpan={2}>تجوید<br />(10)</th>
                    <th rowSpan={2}>مسنون دعائیں<br />و نماز (10)</th>
                    <th rowSpan={2}>صفائی<br />(10)</th>
                    <th rowSpan={2}>اعتماد<br />(10)</th>
                    <th rowSpan={2}>کل نمبر<br />(100)</th>
                    <th rowSpan={2}>درجہ<br />کامیابی</th>
                    <th rowSpan={2}>کیفیت</th>
                  </tr>
                  <tr className="ebf-sub-head">
                    <th>پارہ</th>
                    <th>رکوع</th>
                    <th>سوال 1<br />(15)</th>
                    <th>سوال 2<br />(15)</th>
                    <th>سوال 3<br />(15)</th>
                    <th>سوال 4<br />(15)</th>
                  </tr>
                </thead>
                <tbody>
                  {chunk.map((row) => (
                    <tr key={`ebf-row-${row.key ?? row.num}`}>
                      <td>{row.num}</td>
                      <td>{row.regNo}</td>
                      <td className="ebf-name-cell">{row.fullName}</td>
                      <td>{formatCell(row.para)}</td>
                      <td>{formatCell(row.ruku)}</td>
                      <td>{formatCell(row.q1)}</td>
                      <td>{formatCell(row.q2)}</td>
                      <td>{formatCell(row.q3)}</td>
                      <td>{formatCell(row.q4)}</td>
                      <td>{formatCell(row.totalHifz)}</td>
                      <td>{formatCell(row.tajweed)}</td>
                      <td>{formatCell(row.duasNamaz)}</td>
                      <td>{formatCell(row.cleanliness)}</td>
                      <td>{formatCell(row.confidence)}</td>
                      <td>{formatCell(row.totalMarks)}</td>
                      <td>{formatCell(row.grade)}</td>
                      <td className={isFilled ? 'ebf-remarks-cell' : undefined}>
                        {formatCell(row.remarks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}

            {showFooter && (
              <div className={`ebf-footer${isFilled && !hasTable ? ' ebf-footer--standalone' : ''}`}>
                {showSummary && (
                <table className="ebf-summary-table" dir="rtl">
                  <colgroup>
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '15%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>درجہ کامیابی</th>
                      <th>ممتاز</th>
                      <th>جید جداً</th>
                      <th>جید</th>
                      <th>مقبول</th>
                      <th>راسب</th>
                      <th>غیر حاضر</th>
                      <th>مجموعی تعداد</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="ebf-row-label">تعداد</td>
                      {SUMMARY_GRADE_KEYS.map((grade) => (
                        <td key={grade}>
                          {isFilled && filledSummary ? (filledSummary.counts?.[grade] ?? 0) : ''}
                        </td>
                      ))}
                      {isFilled ? (
                        <>
                          <td rowSpan={2} className="ebf-tall-cell">
                            {filledSummary ? (filledSummary.absent ?? 0) : ''}
                          </td>
                          <td rowSpan={2} className="ebf-tall-cell ebf-total-filled-cell">
                            {filledSummary && (
                              <div className="ebf-total-filled">
                                <span className="ebf-total-line">
                                  شریک: {filledSummary.participants}
                                </span>
                                <span className="ebf-total-line">
                                  کل: {filledSummary.total}
                                </span>
                              </div>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td rowSpan={2} className="ebf-tall-cell" />
                          <td rowSpan={2} className="ebf-tall-cell ebf-slash-cell">
                            <div className="ebf-slash-box">
                              <svg
                                className="ebf-slash-svg"
                                viewBox="0 0 100 100"
                                preserveAspectRatio="none"
                                aria-hidden="true"
                              >
                                <line
                                  x1="0"
                                  y1="100"
                                  x2="100"
                                  y2="0"
                                  stroke="#000000"
                                  strokeWidth="1"
                                />
                              </svg>
                              <span className="ebf-slash-top" />
                              <span className="ebf-slash-bottom" />
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                    <tr>
                      <td className="ebf-row-label">فیصد</td>
                      {SUMMARY_GRADE_KEYS.map((grade) => {
                        const pct = isFilled && filledSummary
                          ? filledSummary.percentages?.[grade]
                          : null;
                        return (
                          <td key={grade}>
                            {isFilled && filledSummary
                              ? (pct !== null && pct !== undefined ? `${pct}%` : '—')
                              : ''}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
                )}

                {isFilled && footerPart && !footerPart.reportEmpty ? (
                  <div className="ebf-report-lines">
                    <div className="ebf-report-line-row ebf-report-line-row--text">
                      <span className="ebf-report-label">مجموعی رپورٹ:</span>
                      <span className="ebf-report-text">{footerPart.reportText}</span>
                    </div>
                  </div>
                ) : (
                  <div className="ebf-report-lines">
                    <div className="ebf-report-line-row">
                      <span className="ebf-report-label">مجموعی رپورٹ:</span>
                      <span className="ebf-report-rule" />
                    </div>
                    <div className="ebf-report-line-row">
                      <span className="ebf-report-rule" />
                    </div>
                    <div className="ebf-report-line-row">
                      <span className="ebf-report-rule" />
                    </div>
                  </div>
                )}

                {showSign && (
                <div className="ebf-sign-row">
                  <div className="ebf-sign-item">
                    <span className="ebf-sign-label">نام ممتحن:</span>
                    {isFilled ? (
                      <span className="ebf-sign-value">{examinerName || ''}</span>
                    ) : (
                      <span className="ebf-sign-line" />
                    )}
                  </div>
                  <div className="ebf-sign-item">
                    <span className="ebf-sign-label">دستخط ممتحن:</span>
                    <span className="ebf-sign-line" />
                  </div>
                </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function ExamBlankForm({
  activeMadrasa,
  classesList = [],
  records = [],
  defaultYear = String(new Date().getFullYear())
}) {
  const [examType, setExamType] = useState('shashmahi');
  const [classKind, setClassKind] = useState('حفظ');
  const [printScale, setPrintScale] = useState(100);
  const rowsPerPage = ROWS_PER_PAGE;
  const [fillMode, setFillMode] = useState('blank');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [year, setYear] = useState(defaultYear);
  const [examinerName, setExaminerName] = useState('');
  const [examDate, setExamDate] = useState('');
  const [notice, setNotice] = useState('');

  const { isPrinting, startPrint } = useA4PrintPortal(
    'printing-exam-blank-form',
    'landscape',
    { pageMargin: '6mm 6mm' }
  );

  const selectedClassObj = useMemo(
    () =>
      classesList.find(
        (c) =>
          c.id === selectedClassId ||
          c.name === selectedClassId ||
          c.class_name === selectedClassId
      ) || null,
    [classesList, selectedClassId]
  );

  const handleClassChange = (clsId) => {
    setSelectedClassId(clsId);
    setNotice('');
    const found = classesList.find(
      (c) => c.id === clsId || c.name === clsId || c.class_name === clsId
    );
    if (found) {
      setClassKind(detectClassKind(found));
    }
  };

  const activeStudents = useMemo(() => {
    if (!selectedClassId) return [];
    return records.filter(
      (r) =>
        r.isAdmissionProfile &&
        (r.admClass === selectedClassId ||
          r.classId === selectedClassId ||
          r.class_id === selectedClassId ||
          (selectedClassObj &&
            (r.admClass === selectedClassObj.name ||
              r.admClass === selectedClassObj.class_name ||
              r.admClass === selectedClassObj.id))) &&
        !r.isWithdrawn &&
        r.status !== 'left' &&
        r.status !== 'withdrawn'
    );
  }, [records, selectedClassId, selectedClassObj]);

  const rowsData = useMemo(() => {
    if (fillMode === 'students') {
      return activeStudents.map((s, idx) => {
        const name = (s.name || s.admName || '').trim();
        const father = (s.admFatherName || s.father_name || '').trim();
        const fullName = name && father ? `${name} ولد ${father}` : name || father || '';
        return {
          num: idx + 1,
          regNo: s.admRegNo || s.roll_number || '',
          fullName
        };
      });
    }
    return Array.from({ length: rowsPerPage }, (_, idx) => ({
      num: idx + 1,
      regNo: '',
      fullName: ''
    }));
  }, [fillMode, activeStudents, rowsPerPage]);

  const chunks = useMemo(
    () => paginateExamRows(rowsData, rowsPerPage),
    [rowsData, rowsPerPage]
  );

  const examLabel =
    EXAM_OPTIONS.find((opt) => opt.value === examType)?.label || 'ششماہی امتحان';
  const classNameLabel = selectedClassObj
    ? selectedClassObj.class_name || selectedClassObj.name || selectedClassObj.className || ''
    : '';
  const madrasaName = activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم';

  const handlePrint = () => {
    setNotice('');
    if (fillMode === 'students') {
      if (!selectedClassId) {
        setNotice('طلبہ کے ناموں سمیت پرنٹ کرنے کے لیے پہلے کلاس منتخب کریں۔');
        return;
      }
      if (activeStudents.length === 0) {
        setNotice('منتخب کلاس میں کوئی فعال طالب علم موجود نہیں ہے۔');
        return;
      }
    }
    startPrint();
  };

  return (
    <div id="examSection-blank-form">
      <div className="form-section-card no-print">
        <div className="form-section-header" style={{ marginBottom: '16px' }}>
          <div className="form-section-icon icon-blue" />
          <div>
            <div className="form-section-title">خالی امتحانی فارم</div>
            <div className="form-section-subtitle">
              ششماہی اور سالانہ امتحان کے لیے A4 لینڈ اسکیپ (سیاہ و سفید) پرنٹ ایبل فارم
            </div>
          </div>
        </div>

        <div className="exam-blank-grid">
          <div>
            <label htmlFor="ebfExamType">امتحان</label>
            <select
              id="ebfExamType"
              value={examType}
              onChange={(e) => setExamType(e.target.value)}
            >
              {EXAM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ebfClassKind">کلاس کی قسم</label>
            <select
              id="ebfClassKind"
              value={classKind}
              onChange={(e) => setClassKind(e.target.value)}
            >
              {KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ebfPrintScale">پرنٹ اسکیل</label>
            <select
              id="ebfPrintScale"
              value={printScale}
              onChange={(e) => setPrintScale(Number(e.target.value))}
            >
              {PRINT_SCALE_OPTIONS.map((pct) => (
                <option key={pct} value={pct}>
                  {pct}%
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ebfFillMode">موڈ</label>
            <select
              id="ebfFillMode"
              value={fillMode}
              onChange={(e) => {
                setFillMode(e.target.value);
                setNotice('');
              }}
            >
              <option value="blank">مکمل خالی فارم</option>
              <option value="students">کلاس کے طلبہ کے ناموں سمیت</option>
            </select>
          </div>
        </div>

        <div className="exam-blank-grid">
          <div>
            <label htmlFor="ebfClassSelect">
              درجہ / کلاس {fillMode === 'students' ? '(لازمی)' : '(اختیاری)'}
            </label>
            <select
              id="ebfClassSelect"
              value={selectedClassId}
              onChange={(e) => handleClassChange(e.target.value)}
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
            <label htmlFor="ebfYear">تعلیمی سال (اختیاری)</label>
            <input
              id="ebfYear"
              type="text"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="مثلاً 2026"
            />
          </div>

          <div>
            <label htmlFor="ebfExaminer">استاذ / ممتحن (اختیاری)</label>
            <input
              id="ebfExaminer"
              type="text"
              value={examinerName}
              onChange={(e) => setExaminerName(e.target.value)}
              placeholder="نام لکھیں..."
            />
          </div>

          <div>
            <label htmlFor="ebfDate">تاریخ (اختیاری)</label>
            <input
              id="ebfDate"
              type="text"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              placeholder="مثلاً 30/12/2026"
            />
          </div>
        </div>

        <div className="btn-container" style={{ marginTop: '6px' }}>
          <button
            type="button"
            onClick={handlePrint}
            style={{ background: 'var(--accent-2)' }}
          >
            امتحانی فارم پرنٹ کریں
          </button>
        </div>

        {notice && (
          <div className="exam-blank-notice" role="alert">
            {notice}
          </div>
        )}

        <div className="exam-blank-hint">
          نوٹ: ہر صفحے پر 20 قطاریں پرنٹ ہوں گی اور چاروں اطراف برابر مارجن (6mm) رہے گا۔ اگر صرف چند لائنیں اگلے صفحے پر جا رہی ہوں تو اوپر والے پرنٹ اسکیل ڈراپ ڈاؤن (90% تا 100%) سے آسانی سے ایڈجسٹ کریں۔ خلاصہ جدول میں ہر درجے کا فیصد شریک طلبہ کے حساب سے نکالا جائے گا، نہ کہ کل تعداد کے حساب سے۔
        </div>
      </div>

      {/* Live On-screen Preview */}
      {chunks.length > 0 && (
        <div className="exam-blank-preview-scroll no-print">
          <div className="exam-blank-preview-label">
            پیش نظارہ ({chunks.length} {chunks.length === 1 ? 'صفحہ' : 'صفحات'} — A4 لینڈ اسکیپ)
          </div>
          <ExamBlankFormSheets
            madrasaName={madrasaName}
            examLabel={examLabel}
            classKind={classKind}
            classNameLabel={classNameLabel}
            year={year}
            examinerName={examinerName}
            examDate={examDate}
            chunks={chunks}
            perPage={rowsPerPage}
            printScale={printScale}
          />
        </div>
      )}

      {/* Print Portal */}
      {isPrinting && chunks.length > 0 && (
        <PrintPortal>
          <ExamBlankFormSheets
            madrasaName={madrasaName}
            examLabel={examLabel}
            classKind={classKind}
            classNameLabel={classNameLabel}
            year={year}
            examinerName={examinerName}
            examDate={examDate}
            chunks={chunks}
            perPage={rowsPerPage}
            printScale={printScale}
          />
        </PrintPortal>
      )}
    </div>
  );
}
