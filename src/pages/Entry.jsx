
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useMadrasa } from '../context/MadrasaContext';
import { usePlanFeatureAccess, resolveFeatureTab } from '../hooks/usePlanFeatureAccess';
import PlanLockedPage from '../components/PlanLockedPage';
import PlanAccessLoading from '../components/PlanAccessLoading';
import { getCurrentAcademicYearStart, formatAcademicYear, getAcademicYearOptions } from '../utils/academicYear';
import { DEFAULT_CLASSES } from '../constants/defaults';
import { isValidUUID } from '../lib/supabaseClient';
import { mapSupabaseToUi as mapStudentToUi } from './Admissions';
import SubjectAnalysisModal from '../components/SubjectAnalysisModal';
import PrintPortal from '../components/PrintPortal';
import useA4PrintPortal from '../utils/useA4PrintPortal';
import { calculateClassGrading, calculateInstituteGrading, getIndividualStudentGrade, getGradeBadgeClass } from '../utils/classGrading';
import './Entry.css';
import './EntryPrint.css';

const ENTRY_TABS = [
  { id: 'monthly', label: 'اندراج ماہانہ جائزہ', featureKey: 'entry' },
  { id: 'monthly_literacy', label: 'اندراج ماہانہ خواندگی', featureKey: 'entry' },
  { id: 'hifz', label: 'ششماہی و سالانہ خواندگی', featureKey: 'entry' },
  { id: 'classreport', label: 'کلاس کی انفرادی رپورٹ', featureKey: 'entry' },
  { id: 'studentreport', label: 'طالب علم کی انفرادی رپورٹ', featureKey: 'entry' },
  { id: 'instituteresult', label: 'نتیجہ ماہانہ جائزہ — پورا ادارہ', featureKey: 'entry.institutionResult' }
];

// Constants from edit.html
const ME_COLS = [
  { key: 'para', label: 'پارہ نمبر', max: null, icon: '', group: 'literacy', sub: true },
  { key: 'tarkoo', label: 'رکوع نمبر', max: null, icon: '', group: 'literacy', sub: true },
  { key: 'attendance', label: 'حاضری', max: 10, icon: '' },
  { key: 'manzil', label: 'منزل', max: 60, icon: '' },
  { key: 'tajweed', label: 'تجوید', max: 10, icon: '' },
  { key: 'islamiat', label: 'اسلامیات', max: 10, icon: '' },
  { key: 'itmaad', label: 'اعتماد', max: 10, icon: '' },
];
const ME_MAX_TOTAL = ME_COLS.filter(c => c.max).reduce((s, c) => s + c.max, 0);

const formatPrintGrade = (grade) => {
  if (!grade) return grade;
  return String(grade)
    .replace(/اعلیٰ\s*A/g, 'اعلیٰ (الف)')
    .replace(/اعلیٰ\s*B/g, 'اعلیٰ (ب)');
};

// Shared matcher for the student report: finds the student's own row inside one exam
// with the same rule the student report exam filter uses, so the on-screen table,
// the overall average and the print can never disagree.
const findStudentExamRow = (exam, id) => {
  if (!exam || !Array.isArray(exam.students)) return undefined;
  return exam.students.find(s => String(s.regNo).trim() === id || (s.student_id && String(s.student_id) === id));
};

// Helper for monthly evaluation attendance calculations
export function getPreviousMonthInfo(currentMonthName, academicStartYear) {
  const startY = parseInt(String(academicStartYear), 10) || getCurrentAcademicYearStart();
  const map = {
    'اپریل': { prevName: 'مارچ', y: startY, mNum: '03' },
    'مئی': { prevName: 'اپریل', y: startY, mNum: '04' },
    'جون': { prevName: 'مئی', y: startY, mNum: '05' },
    'جولائی': { prevName: 'جون', y: startY, mNum: '06' },
    'اگست': { prevName: 'جولائی', y: startY, mNum: '07' },
    'ستمبر': { prevName: 'اگست', y: startY, mNum: '08' },
    'اکتوبر': { prevName: 'ستمبر', y: startY, mNum: '09' },
    'نومبر': { prevName: 'اکتوبر', y: startY, mNum: '10' },
    'دسمبر': { prevName: 'نومبر', y: startY, mNum: '11' },
    'جنوری': { prevName: 'دسمبر', y: startY, mNum: '12' },
    'فروری': { prevName: 'جنوری', y: startY + 1, mNum: '01' },
    'مارچ': { prevName: 'فروری', y: startY + 1, mNum: '02' }
  };
  const info = map[currentMonthName] || { prevName: 'اپریل', y: startY, mNum: '04' };
  return {
    ...info,
    prefix: `${info.y}-${info.mNum}`
  };
}

export function calculateAttendanceMarks(absentDays) {
  const abs = Math.max(0, Number(absentDays) || 0);
  const deduction = Math.floor(abs / 4);
  return Math.max(0, 10 - deduction);
}

export function getStudentMonthlyAbsents(student, targetPrefix, allAttendance = [], records = [], prevMonthName = '') {
  const stdId = student?.id;
  const regNo = student?.admRegNo || student?.roll_number;

  let absentCount = 0;
  let foundInDaily = false;

  if (Array.isArray(allAttendance) && allAttendance.length > 0) {
    allAttendance.forEach(att => {
      if (att && att.date && String(att.date).startsWith(targetPrefix)) {
        const aSid = att.student_id || att.studentUuid;
        if ((stdId && aSid === stdId) || (regNo && aSid === regNo)) {
          foundInDaily = true;
          const st = String(att.status || '').trim();
          if (st === 'absent' || st === 'غائب' || st === 'A') {
            absentCount++;
          }
          // Note: leave, رخصت, L, half_leave are NOT counted as absent
        }
      }
    });
  }

  // If not found in daily records, check hf_records_v1 (monthly_attendance_details)
  if (!foundInDaily && prevMonthName && Array.isArray(records)) {
    const hfRec = records.find(r =>
      !r.isAdmissionProfile &&
      !r.isFeeRecord &&
      ((stdId && (r.student_id === stdId || r.id === stdId || r.studentUuid === stdId)) ||
       (student?.name && r.name === student.name))
    );
    const prevDetails = hfRec?.monthly_attendance_details?.[prevMonthName] || hfRec?.attendance?.monthlyDetails?.[prevMonthName];
    if (prevDetails && prevDetails.absent !== undefined) {
      absentCount = Number(prevDetails.absent || 0);
    }
  }

  return absentCount;
}

// Helpers for Monthly Literacy (اندراج ماہانہ خواندگی)
export function formatMiqdarJuzPages(totalPages) {
  const pages = Math.max(0, parseInt(totalPages, 10) || 0);
  if (pages === 0) return '0 صفحات';
  const juz = Math.floor(pages / 20);
  const rem = pages % 20;

  if (juz > 0 && rem > 0) {
    return `${juz} ${juz === 1 ? 'پارہ' : 'پارے'} / ${rem} صفحات`;
  }
  if (juz > 0 && rem === 0) {
    return `${juz} ${juz === 1 ? 'پارہ' : 'پارے'}`;
  }
  return `${rem} صفحات`;
}

export function calculateSuggestedPages(startPara, startPage, endPara, endPage) {
  const sp = parseInt(startPara, 10);
  const sg = parseInt(startPage, 10);
  const ep = parseInt(endPara, 10);
  const eg = parseInt(endPage, 10);

  if (!sp || !sg || !ep || !eg) return '';

  // Forward progression
  if (ep > sp || (ep === sp && eg >= sg)) {
    const startAbs = (sp - 1) * 20 + sg;
    const endAbs = (ep - 1) * 20 + eg;
    return Math.max(0, endAbs - startAbs + 1);
  }

  // Reverse progression (e.g. Para 30 down to 29)
  if (ep < sp || (ep === sp && eg < sg)) {
    const startAbs = (30 - sp) * 20 + sg;
    const endAbs = (30 - ep) * 20 + eg;
    return Math.max(0, endAbs - startAbs + 1);
  }

  return '';
}

export const PAGES_PER_PAO = 5;
export const PAGES_PER_JUZ = 20;

export const formatMonthlyHifzTarget = (monthlyPages) => {
  const paoCount = Math.round(monthlyPages / PAGES_PER_PAO);
  let miqdar = '';
  if (paoCount === 1) {
    miqdar = 'پاؤ';
  } else if (paoCount === 2) {
    miqdar = 'ادھا پارہ';
  } else if (paoCount === 3) {
    miqdar = 'تین پاؤ';
  } else if (paoCount === 4) {
    miqdar = 'ایک پارہ';
  } else if (paoCount > 4) {
    const paras = Math.floor(paoCount / 4);
    const remPao = paoCount % 4;
    if (remPao === 0) {
      miqdar = `${paras} پارے`;
    } else if (remPao === 1) {
      miqdar = `${paras} پارے، پاؤ`;
    } else if (remPao === 2) {
      miqdar = `${paras} پارے، ادھا پارہ`;
    } else {
      miqdar = `${paras} پارے، تین پاؤ`;
    }
  } else {
    miqdar = '0';
  }
  return `${monthlyPages} صفحات - ${miqdar}`;
};

// Correct yearTargets matching original edit.html
export const yearTargets = {
  1: [30, 29, 28],
  2: [27, 26, 25, 24, 23, 22],
  3: [21, 20, 19, 18, 17, 16, 15, 14, 13],
  4: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
};

export const scoreThresholds = [
  { pct: 100, score: 100 },
  { pct: 75, score: 75 },
  { pct: 50, score: 50 },
  { pct: 25, score: 25 }
];

/* ========== HOLIDAY & WORKING DAYS LOGIC (2025-2026) ========== */
const getDateRange = (start, end) => {
  let arr = [];
  let dt = new Date(start + 'T00:00:00');
  let endDt = new Date(end + 'T00:00:00');

  while (dt <= endDt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    arr.push(`${y}-${m}-${d}`);
    dt.setDate(dt.getDate() + 1);
  }
  return arr;
};

const specialHolidays = [
  ...getDateRange("2025-04-01", "2025-04-05"),
  ...getDateRange("2025-06-06", "2025-07-01"),
  "2025-07-05", "2025-07-06",
  "2025-08-14",
  "2025-09-06",
  "2026-02-05",
  ...getDateRange("2026-03-17", "2026-03-25")
];

export const calculateWorkingDays = (year, monthIndex) => {
  let date = new Date(year, monthIndex, 1);

  let days = 0;
  while (date.getMonth() === monthIndex) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const dateString = `${y}-${m}-${d}`;
    const dayOfWeek = date.getDay(); // 0 = Sunday

    if (dayOfWeek !== 0 && !specialHolidays.includes(dateString)) {
      days++;
    }
    date.setDate(date.getDate() + 1);
  }
  return days;
};

export default function Entry({ initialTab = null }) {
  const {
    activeMadrasa,
    activeMadrasaId,
    activeLogo,
    loadMadrasaData,
    saveMadrasaData,
    fetchStudentsFromSupabase,
    fetchClassesFromSupabase,
    fetchMonthlyEvaluationsFromSupabase,
    saveMonthlyEvaluationToSupabase,
    deleteMonthlyEvaluationFromSupabase,
    fetchMonthlyLiteracyFromSupabase,
    saveMonthlyLiteracyToSupabase,
    deleteMonthlyLiteracyFromSupabase,
    classesList: contextClassesList,
    setClassesList: setContextClassesList,
    fetchHifzHalfYearRecordsFromSupabase,
    saveHifzHalfYearRecordToSupabase,
    updateStudentHifzStartDate,
    fetchStudentAttendanceFromSupabase
  } = useMadrasa();

  const { loading: accessLoading, accessFor } = usePlanFeatureAccess();
  const [activeTab, setActiveTab] = useState(() => {
    if (initialTab) return initialTab;
    try {
      if (typeof window !== 'undefined' && window.location) {
        const p = new URLSearchParams(window.location.search).get('tab');
        if (p) return p;
      }
    } catch (_) {}
    return null;
  });
  const visibleEntryTabs = ENTRY_TABS.filter((tab) => accessFor(tab.featureKey).status !== 'hidden');
  const currentTab = resolveFeatureTab(ENTRY_TABS, activeTab, accessFor);
  const currentTabDef = ENTRY_TABS.find((tab) => tab.id === currentTab);
  const currentTabAccess = currentTabDef ? accessFor(currentTabDef.featureKey) : { status: 'hidden', message: '' };
  
  const [records, setRecords] = useState([]);
  const [studentsList, setStudentsList] = useState([]);
  const [classesList, setClassesList] = useState(() => (
    contextClassesList && contextClassesList.length > 0 ? contextClassesList : []
  ));
  const [monthlyExams, setMonthlyExams] = useState([]);
  const [monthlyLiteracyList, setMonthlyLiteracyList] = useState([]);

  // Monthly Evaluation input validation error state
  const [meInputError, setMeInputError] = useState(null);

  // Printable Monthly Evaluation Sheet state ('blank' | 'filled')
  const [printMeConfig, setPrintMeConfig] = useState(null);

  // Manzil & Tajweed Analytical Report Modal State
  const [analysisModalConfig, setAnalysisModalConfig] = useState({
    isOpen: false,
    subjectKey: 'manzil'
  });

  const openAnalysisModal = (subjectKey) => {
    // Check if any student has invalid marks for this subject
    const colDef = ME_COLS.find(c => c.key === subjectKey);
    const max = colDef ? colDef.max : (subjectKey === 'manzil' ? 60 : 10);
    for (let i = 0; i < (meStudents?.data || []).length; i++) {
      const item = meStudents.data[i];
      const val = Number(item[subjectKey]);
      if (item[subjectKey] !== '' && item[subjectKey] !== null && item[subjectKey] !== undefined && (val > max || val < 0)) {
        alert(`رپورٹ نہیں بن سکتی: طالب علم "${item.student?.name || `نمبر ${i+1}`}" کے ${colDef?.label || subjectKey} کے نمبرات (${val}) کل نمبر (${max}) سے زیادہ ہیں۔ براہ کرم پہلے درست اندراج فرمائیں۔`);
        const targetInput = document.querySelector(`input[data-row="${i}"][data-col="${subjectKey}"]`);
        if (targetInput) {
          targetInput.focus();
          targetInput.select();
        }
        return;
      }
    }

    setAnalysisModalConfig({
      isOpen: true,
      subjectKey
    });
  };

  const closeAnalysisModal = () => {
    setAnalysisModalConfig(prev => ({
      ...prev,
      isOpen: false
    }));
  };

  // Keep classes synchronized with central MadrasaContext
  useEffect(() => {
    if (contextClassesList && Array.isArray(contextClassesList) && contextClassesList.length > 0) {
      setClassesList(contextClassesList);
    }
  }, [contextClassesList]);

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      const storedData = loadMadrasaData('hf_records_v1', activeMadrasaId) || {};
      const storedMonthly = loadMadrasaData('hf_monthly_exams_v1', activeMadrasaId);
      const storedLiteracy = loadMadrasaData('hf_monthly_literacy_v1', activeMadrasaId);
      const storedClasses = loadMadrasaData('hf_classes_v1', activeMadrasaId) || {};

      setRecords(storedData.records || []);
      const initialMonthly = (Array.isArray(storedMonthly) && storedMonthly.length > 0)
        ? storedMonthly
        : (storedData.monthlyExams || []);
      setMonthlyExams(initialMonthly);

      const initialLiteracy = (Array.isArray(storedLiteracy) && storedLiteracy.length > 0)
        ? storedLiteracy
        : (storedData.monthlyLiteracy || []);
      setMonthlyLiteracyList(initialLiteracy);

      const initialClasses = (contextClassesList && contextClassesList.length > 0)
        ? contextClassesList
        : ((storedClasses.classes && storedClasses.classes.length > 0)
          ? storedClasses.classes
          : ((storedData.classes && storedData.classes.length > 0)
            ? storedData.classes
            : (isValidUUID(activeMadrasaId) ? [] : DEFAULT_CLASSES)));
      setClassesList(initialClasses);

      try {
        const [stds, clsData, monthlyData, hifzData, litData] = await Promise.all([
          fetchStudentsFromSupabase(activeMadrasaId).catch(err => {
            console.warn('Could not fetch students in Entry:', err);
            return null;
          }),
          fetchClassesFromSupabase(activeMadrasaId).catch(err => {
            console.warn('Could not fetch classes in Entry:', err);
            return null;
          }),
          fetchMonthlyEvaluationsFromSupabase ? fetchMonthlyEvaluationsFromSupabase({}, activeMadrasaId).catch(err => {
            console.warn('Could not fetch monthly evaluations in Entry:', err);
            return null;
          }) : null,
          fetchHifzHalfYearRecordsFromSupabase ? fetchHifzHalfYearRecordsFromSupabase(activeMadrasaId).catch(err => {
            console.warn('Could not fetch Hifz half-year records in Entry:', err);
            return null;
          }) : null,
          fetchMonthlyLiteracyFromSupabase ? fetchMonthlyLiteracyFromSupabase({}, activeMadrasaId).catch(err => {
            console.warn('Could not fetch monthly literacy in Entry:', err);
            return null;
          }) : null
        ]);

        if (isMounted) {
          let mergedRecs = [];
          if (stds && Array.isArray(stds)) {
            setStudentsList(stds);
            mergedRecs = stds.map(mapStudentToUi).filter(Boolean);
          } else {
            mergedRecs = (storedData.records || []).filter(r => r.isAdmissionProfile);
          }

          if (hifzData && Array.isArray(hifzData) && hifzData.length > 0) {
            mergedRecs = [...mergedRecs, ...hifzData];
          } else {
            const localHifz = (storedData.records || []).filter(r => !r.isAdmissionProfile && !r.isFeeRecord);
            mergedRecs = [...mergedRecs, ...localHifz];
          }
          setRecords(mergedRecs);

          if (clsData && Array.isArray(clsData) && clsData.length > 0) {
            setClassesList(clsData);
            if (setContextClassesList) setContextClassesList(clsData);
          }
          if (monthlyData && Array.isArray(monthlyData)) {
            setMonthlyExams(monthlyData);
          }
          if (litData && Array.isArray(litData)) {
            setMonthlyLiteracyList(litData);
          }
        }
      } catch (err) {
        console.warn('Could not fetch data in Entry:', err);
      }
    };
    loadData();
    return () => { isMounted = false; };
  }, [activeMadrasaId]);

  const saveToLocal = (newMonthlyExams) => {
    saveMadrasaData('hf_monthly_exams_v1', newMonthlyExams, activeMadrasaId);
    let storedData = loadMadrasaData('hf_records_v1', activeMadrasaId) || {};
    storedData.monthlyExams = newMonthlyExams;
    saveMadrasaData('hf_records_v1', storedData, activeMadrasaId);
    setMonthlyExams(newMonthlyExams);
  };

  const meGrade = (pct, rowItem) => {
    if (rowItem) {
      const hasInvalid = ME_COLS.some(c => c.max && rowItem[c.key] !== '' && rowItem[c.key] !== null && rowItem[c.key] !== undefined && (Number(rowItem[c.key]) > c.max || Number(rowItem[c.key]) < 0));
      if (hasInvalid || (rowItem.total !== undefined && rowItem.total > ME_MAX_TOTAL)) {
        return { g: 'غلط', cls: 'me-total-invalid', color: '#dc2626' };
      }
    }
    if (pct > 100 || pct < 0) return { g: 'غلط', cls: 'me-total-invalid', color: '#dc2626' };
    const res = getIndividualStudentGrade(pct);
    let cls = 'me-total-d';
    if (pct >= 80) cls = 'me-total-a';
    else if (pct >= 70) cls = 'me-total-b';
    else if (pct >= 60) cls = 'me-total-c';
    return { g: res.grade, cls, color: res.color };
  };

  const switchTab = (tab) => {
    if (accessLoading) return;
    const target = ENTRY_TABS.find((item) => item.id === tab);
    if (!target || accessFor(target.featureKey).status === 'hidden') return;
    setActiveTab(tab);
    setMeStudents(null);
    setMlStudents(null);
    setCrResultsData(null);
    setCrPrintNotice(null);
    setSrResultsData(null);
    setSrPrintNotice(null);
    setIrResultsData(null);
    setIrPrintNotice(null);
  };

  const defaultYear = String(getCurrentAcademicYearStart());

  // --- 1. Monthly Entry (ماہانہ جائزہ) ---
  const [meClassSelect, setMeClassSelect] = useState('');
  const [meMonth, setMeMonth] = useState('اپریل');
  const [meYear, setMeYear] = useState(defaultYear);
  const [meStudents, setMeStudents] = useState(null);

  const [meHistoryClassFilter, setMeHistoryClassFilter] = useState('');
  const [meHistoryMonthFilter, setMeHistoryMonthFilter] = useState('');

  const meLoadStudents = async (overrideExams) => {
    if (!meClassSelect) { alert('براہ کرم پہلے کلاس منتخب کریں۔'); return; }
    
    const cls = classesList.find(c => c.id === meClassSelect || c.name === meClassSelect || c.class_name === meClassSelect);
    const students = records.filter(r => 
      r.isAdmissionProfile && 
      (r.admClass === meClassSelect || r.class_id === meClassSelect || r.classId === meClassSelect || (cls && (r.admClass === cls.name || r.admClass === cls.class_name || r.admClass === cls.id))) && 
      !r.isWithdrawn &&
      r.status !== 'left' &&
      r.status !== 'withdrawn'
    ).sort((a,b) => Number(a.admRegNo || 0) - Number(b.admRegNo || 0));

    if (students.length === 0) {
      setMeStudents('empty');
      return;
    }

    const examList = Array.isArray(overrideExams) ? overrideExams : monthlyExams;
    const existing = examList.find(r => 
      (r.classId === meClassSelect || (cls && (r.className === cls.name || r.className === cls.class_name))) && 
      r.month === meMonth && 
      String(r.year) === String(meYear)
    );

    const prevMonthInfo = getPreviousMonthInfo(meMonth, meYear);
    let allAttendance = loadMadrasaData('hf_student_attendance_v1', activeMadrasaId) || [];

    if (fetchStudentAttendanceFromSupabase && isValidUUID(activeMadrasaId)) {
      try {
        const remoteAtt = await fetchStudentAttendanceFromSupabase({ month: prevMonthInfo.prefix }, activeMadrasaId);
        if (Array.isArray(remoteAtt) && remoteAtt.length > 0) {
          const map = new Map();
          allAttendance.forEach(a => {
            if (a && a.date && (a.student_id || a.studentUuid)) {
              map.set(`${a.student_id || a.studentUuid}_${a.date}`, a);
            }
          });
          remoteAtt.forEach(a => {
            if (a && a.date && (a.student_id || a.studentUuid)) {
              map.set(`${a.student_id || a.studentUuid}_${a.date}`, a);
            }
          });
          allAttendance = Array.from(map.values());
        }
      } catch (err) {
        console.warn('Could not fetch remote attendance for monthly exam:', err);
      }
    }
    
    const loadedStudents = students.map(s => {
      const prev = existing?.students?.find(r => 
        (r.student_id && s.id && String(r.student_id) === String(s.id)) || 
        String(r.regNo) === String(s.admRegNo)
      ) || {};
      let item = { student: s };
      ME_COLS.forEach(c => { 
        item[c.key] = (prev[c.key] !== undefined && prev[c.key] !== null) ? prev[c.key] : (c.key === 'tarkoo' && prev.ruku !== undefined && prev.ruku !== null ? prev.ruku : ''); 
      });
      item.remarks = (prev.remarks !== undefined && prev.remarks !== null) ? String(prev.remarks) : (prev.kaifiyat ? String(prev.kaifiyat) : '');

      // Automatically calculate attendance marks from previous month's attendance if not already saved
      if (item.attendance === '' || item.attendance === undefined || item.attendance === null) {
        const absCount = getStudentMonthlyAbsents(s, prevMonthInfo.prefix, allAttendance, records, prevMonthInfo.prevName);
        item.attendance = calculateAttendanceMarks(absCount);
      }
      
      // Compute total (actual sum of marks entered)
      item.total = ME_COLS.filter(c => c.max).reduce((sum, c) => sum + Number(item[c.key] || 0), 0);
      const pct = ME_MAX_TOTAL > 0 ? (item.total / ME_MAX_TOTAL) * 100 : 0;
      item.pct = +pct.toFixed(1);
      item.gradeObj = meGrade(pct, item);
      
      return item;
    });
    
    setMeStudents({
      clsName: cls ? (cls.name || cls.className || cls.class_name || meClassSelect) : meClassSelect,
      clsTeacher: cls ? (cls.teacher || cls.teacher_name || cls.teacherName || '') : '',
      data: loadedStudents,
      existing: !!existing,
      prevMonthName: prevMonthInfo.prevName
    });
  };

  const meRecalcAttendanceMarks = () => {
    if (!meStudents || !Array.isArray(meStudents.data)) return;
    const prevMonthInfo = getPreviousMonthInfo(meMonth, meYear);
    const allAttendance = loadMadrasaData('hf_student_attendance_v1', activeMadrasaId) || [];

    const updated = meStudents.data.map(item => {
      const absCount = getStudentMonthlyAbsents(item.student, prevMonthInfo.prefix, allAttendance, records, prevMonthInfo.prevName);
      const marks = calculateAttendanceMarks(absCount);
      const newItem = { ...item, attendance: marks };

      newItem.total = ME_COLS.filter(c => c.max).reduce((sum, c) => sum + Number(newItem[c.key] || 0), 0);
      const pct = ME_MAX_TOTAL > 0 ? (newItem.total / ME_MAX_TOTAL) * 100 : 0;
      newItem.pct = +pct.toFixed(1);
      newItem.gradeObj = meGrade(pct, newItem);
      return newItem;
    });

    setMeStudents({ ...meStudents, data: updated, prevMonthName: prevMonthInfo.prevName });
  };

  const meCalcRow = (index, key, value, isSub) => {
    const list = [...meStudents.data];
    list[index][key] = value;
    
    if (!isSub) {
      list[index].total = ME_COLS.filter(c => c.max).reduce((sum, c) => sum + Number(list[index][c.key] || 0), 0);
      const pct = ME_MAX_TOTAL > 0 ? (list[index].total / ME_MAX_TOTAL) * 100 : 0;
      list[index].pct = +pct.toFixed(1);
      list[index].gradeObj = meGrade(pct, list[index]);
    }

    const colDef = ME_COLS.find(c => c.key === key);
    if (colDef && colDef.max) {
      const num = Number(value);
      if (value === '' || (num <= colDef.max && num >= 0)) {
        if (meInputError && meInputError.rowIdx === index && meInputError.colKey === key) {
          setMeInputError(null);
        }
      } else {
        const msg = `غلط اندراج: طالب علم "${list[index]?.student?.name || ''}" کے ${colDef.label} کے نمبرات (${value}) کل نمبر (${colDef.max}) سے زیادہ ہیں۔ جب تک اسے درست نہ کیا جائے آگے نہیں بڑھا جا سکتا۔`;
        setMeInputError({ rowIdx: index, colKey: key, message: msg });
      }
    }

    setMeStudents({ ...meStudents, data: list });
  };

  const handleInputKeyDown = (e, rowIdx, col) => {
    if (['Tab', 'Enter', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) {
      const val = e.target.value;
      if (val !== '' && !isNaN(val)) {
        const num = Number(val);
        if (num > col.max || num < 0) {
          e.preventDefault();
          e.stopPropagation();
          const msg = `غلط اندراج: طالب علم "${meStudents?.data?.[rowIdx]?.student?.name || ''}" کے ${col.label} کے نمبرات (${val}) کل نمبر (${col.max}) سے زیادہ ہیں۔ جب تک اسے درست نہ کیا جائے آگے نہیں بڑھا جا سکتا۔`;
          setMeInputError({ rowIdx, colKey: col.key, message: msg });
          e.target.focus();
          e.target.select();
          return false;
        }
      }
    }
  };

  const handleInputBlur = (e, rowIdx, col) => {
    const val = e.target.value;
    if (val !== '' && !isNaN(val)) {
      const num = Number(val);
      if (num > col.max || num < 0) {
        const msg = `غلط اندراج: طالب علم "${meStudents?.data?.[rowIdx]?.student?.name || ''}" کے ${col.label} کے نمبرات (${val}) کل نمبر (${col.max}) سے زیادہ ہیں۔ جب تک اسے درست نہ کیا جائے آگے نہیں بڑھا جا سکتا۔`;
        setMeInputError({ rowIdx, colKey: col.key, message: msg });
        const target = e.target;
        setTimeout(() => {
          if (target && document.body.contains(target)) {
            target.focus();
            target.select();
          }
        }, 10);
        return;
      }
    }
    if (meInputError && meInputError.rowIdx === rowIdx && meInputError.colKey === col.key) {
      setMeInputError(null);
    }
  };

  const handleInputFocus = (e, rowIdx, col) => {
    if (meStudents?.data) {
      for (let r = 0; r < meStudents.data.length; r++) {
        const item = meStudents.data[r];
        for (const c of ME_COLS) {
          if (c.max && item[c.key] !== '' && item[c.key] !== null && item[c.key] !== undefined) {
            const num = Number(item[c.key]);
            if (num > c.max || num < 0) {
              if (r !== rowIdx || c.key !== col.key) {
                e.preventDefault();
                e.target.blur();
                const invalidInput = document.querySelector(`input[data-row="${r}"][data-col="${c.key}"]`);
                if (invalidInput) {
                  setTimeout(() => {
                    invalidInput.focus();
                    invalidInput.select();
                  }, 10);
                }
                const msg = `غلط اندراج: طالب علم "${item.student?.name || ''}" کے ${c.label} کے نمبرات (${num}) کل نمبر (${c.max}) سے زیادہ ہیں۔ جب تک اسے درست نہ کیا جائے کسی اور خانے میں نہیں جایا جا سکتا۔`;
                setMeInputError({ rowIdx: r, colKey: c.key, message: msg });
                return;
              }
            }
          }
        }
      }
    }
  };

  const [isSavingExam, setIsSavingExam] = useState(false);

  const handlePrintMonthlyEntryForm = (mode = 'blank') => {
    if (!meStudents || meStudents === 'empty' || !Array.isArray(meStudents.data) || meStudents.data.length === 0) {
      alert('پرنٹ نکالنے کے لیے پہلے کلاس کے طلباء لوڈ کریں۔');
      return;
    }

    if (mode === 'filled') {
      for (let i = 0; i < meStudents.data.length; i++) {
        const item = meStudents.data[i];
        for (const c of ME_COLS) {
          if (c.max && item[c.key] !== '' && item[c.key] !== null && item[c.key] !== undefined) {
            const val = Number(item[c.key]);
            if (val > c.max || val < 0) {
              alert(`پرنٹ نہیں ہو سکتا: طالب علم "${item.student?.name || `نمبر ${i + 1}`}" کے "${c.label}" کے نمبرات (${val}) کل نمبر (${c.max}) سے زیادہ ہیں۔ براہ کرم پہلے درست اندراج فرمائیں۔`);
              const targetInput = document.querySelector(`input[data-row="${i}"][data-col="${c.key}"]`);
              if (targetInput) {
                targetInput.focus();
                targetInput.select();
              }
              return;
            }
          }
        }
      }
    }

    setPrintMeConfig({
      mode,
      clsName: meStudents.clsName,
      clsTeacher: meStudents.clsTeacher || '',
      month: meMonth,
      year: formatAcademicYear(meYear),
      students: meStudents.data
    });

    if (typeof document !== 'undefined') {
      document.body.classList.add('printing-monthly-eval');
      const cleanup = () => {
        document.body.classList.remove('printing-monthly-eval');
        setPrintMeConfig(null);
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      setTimeout(cleanup, 3000);
    }

    setTimeout(() => {
      window.print();
    }, 150);
  };

  const meSaveExam = async () => {
    if (!meStudents || meStudents === 'empty') { alert('کوئی طالب علم نہیں۔'); return; }
    
    // Strict Validation: ensure all entered marks are <= max and >= 0
    for (let i = 0; i < meStudents.data.length; i++) {
      const item = meStudents.data[i];
      for (const c of ME_COLS) {
        if (c.max && item[c.key] !== '' && item[c.key] !== null && item[c.key] !== undefined) {
          const val = Number(item[c.key]);
          if (val > c.max || val < 0) {
            alert(`محفوظ نہیں کیا جا سکتا: طالب علم "${item.student?.name || `نمبر ${i+1}`}" کے "${c.label}" کے نمبرات (${val}) کل نمبر (${c.max}) سے زیادہ ہیں۔ براہ کرم پہلے اسے درست فرمائیں۔`);
            const targetInput = document.querySelector(`input[data-row="${i}"][data-col="${c.key}"]`);
            if (targetInput) {
              targetInput.focus();
              targetInput.select();
            }
            return;
          }
        }
      }
    }
    
    setIsSavingExam(true);
    try {
      const studentData = meStudents.data.map(item => {
        const row = {
          student_id: item.student?.id || null,
          regNo: item.student?.admRegNo || '',
          name: item.student?.name || '',
          fatherName: item.student?.admFatherName || item.student?.fatherName || item.student?.father_name || ''
        };
        ME_COLS.forEach(c => { row[c.key] = c.max ? Number(item[c.key] || 0) : (item[c.key] || ''); });
        row.remarks = (item.remarks || '').trim();
        const pct = (item.pct !== null && item.pct !== undefined) ? Number(item.pct) : (ME_MAX_TOTAL > 0 ? (Number(item.total || 0) / ME_MAX_TOTAL) * 100 : 0);
        const gradeObj = item.gradeObj || meGrade(pct);
        row.total = Number(item.total) || 0;
        row.pct = Number(pct.toFixed(1));
        row.grade = gradeObj?.g || 'فیل';
        return row;
      });

      const record = {
        classId: meClassSelect,
        className: meStudents.clsName,
        month: meMonth,
        year: String(meYear),
        students: studentData,
        savedAt: new Date().toISOString()
      };

      // 1. Save to Supabase (and its local cache)
      if (saveMonthlyEvaluationToSupabase) {
        try {
          const remoteRes = await saveMonthlyEvaluationToSupabase(record, activeMadrasaId);
          if (remoteRes?.id) {
            record.id = remoteRes.id;
          }
        } catch (supaErr) {
          console.warn('Could not save monthly evaluation to Supabase, continuing locally:', supaErr);
        }
      }

      // 2. Save locally
      let newExams = [...monthlyExams];
      const idx = newExams.findIndex(r =>
        (r.classId === meClassSelect || r.className === meStudents.clsName) &&
        r.month === meMonth &&
        String(r.year) === String(meYear)
      );
      if (idx > -1) newExams[idx] = { ...newExams[idx], ...record };
      else newExams.push(record);

      saveToLocal(newExams);
      const avg = studentData.reduce((s, r) => s + r.pct, 0) / (studentData.length || 1);
      alert(`${meStudents.clsName} — ${meMonth} ${formatAcademicYear(meYear)}\n${studentData.length} طلباء کا ریکارڈ محفوظ ہو گیا!\nکلاسی اوسط: ${avg.toFixed(1)}%`);
      
      // Reload table with newly saved data
      meLoadStudents(newExams);
    } catch (err) {
      console.error('Error saving exam:', err);
      alert('ریکارڈ محفوظ کرنے میں خرابی پیش آئی۔');
    } finally {
      setIsSavingExam(false);
    }
  };

  const meDeleteExam = async (targetExam) => {
    if (currentTabAccess.canDelete === false) return;
    if (!window.confirm('کیا آپ یہ ریکارڈ حذف کرنا چاہتے ہیں؟')) return;
    const examToDelete = (typeof targetExam === 'number') ? monthlyExams[targetExam] : targetExam;
    if (!examToDelete) return;

    try {
      if (deleteMonthlyEvaluationFromSupabase) {
        await deleteMonthlyEvaluationFromSupabase(examToDelete, activeMadrasaId);
      }
    } catch (supaErr) {
      console.warn('Could not delete monthly evaluation from Supabase:', supaErr);
    }

    const newExams = monthlyExams.filter(r => r !== examToDelete && (examToDelete.id ? r.id !== examToDelete.id : true));
    saveToLocal(newExams);
  };

  // --- 2. Monthly Literacy (اندراج ماہانہ خواندگی) ---
  const [mlClassSelect, setMlClassSelect] = useState('');
  const [mlMonth, setMlMonth] = useState('اپریل');
  const [mlYear, setMlYear] = useState(defaultYear);
  const [mlStudents, setMlStudents] = useState(null);
  const [mlHistoryClassFilter, setMlHistoryClassFilter] = useState('');
  const [mlHistoryMonthFilter, setMlHistoryMonthFilter] = useState('');
  const [isSavingLiteracy, setIsSavingLiteracy] = useState(false);
  const [litSyncedFromMonthly, setLitSyncedFromMonthly] = useState(false);

  const mlLoadStudents = async (overrideList) => {
    if (!mlClassSelect) { alert('براہ کرم پہلے کلاس منتخب کریں۔'); return; }

    const cls = classesList.find(c => c.id === mlClassSelect || c.name === mlClassSelect || c.class_name === mlClassSelect);
    const students = records.filter(r =>
      r.isAdmissionProfile &&
      (r.admClass === mlClassSelect || r.class_id === mlClassSelect || r.classId === mlClassSelect || (cls && (r.admClass === cls.name || r.admClass === cls.class_name || r.admClass === cls.id))) &&
      !r.isWithdrawn &&
      r.status !== 'left' &&
      r.status !== 'withdrawn'
    ).sort((a, b) => Number(a.admRegNo || 0) - Number(b.admRegNo || 0));

    if (students.length === 0) {
      setMlStudents('empty');
      return;
    }

    const list = Array.isArray(overrideList) ? overrideList : monthlyLiteracyList;
    const existing = list.find(r =>
      (r.classId === mlClassSelect || (cls && (r.className === cls.name || r.className === cls.class_name))) &&
      r.month === mlMonth &&
      String(r.year) === String(mlYear)
    );

    const loadedStudents = students.map(s => {
      const prev = existing?.students?.find(r =>
        (r.student_id && s.id && String(r.student_id) === String(s.id)) ||
        String(r.regNo) === String(s.admRegNo)
      ) || {};

      const pagesVal = prev.pages !== undefined && prev.pages !== null ? prev.pages : '';
      return {
        student: s,
        start_para: prev.start_para !== undefined && prev.start_para !== null ? prev.start_para : '',
        start_page: prev.start_page !== undefined && prev.start_page !== null ? prev.start_page : '',
        end_para: prev.end_para !== undefined && prev.end_para !== null ? prev.end_para : '',
        end_page: prev.end_page !== undefined && prev.end_page !== null ? prev.end_page : '',
        pages: pagesVal,
        juz_text: prev.juz_text || (pagesVal !== '' ? formatMiqdarJuzPages(pagesVal) : '0 صفحات'),
        isAutoPages: false
      };
    });

    setMlStudents({
      clsName: cls ? (cls.name || cls.className || mlClassSelect) : mlClassSelect,
      data: loadedStudents,
      existing: !!existing
    });
  };

  const mlCalcRow = (index, key, value) => {
    const list = [...mlStudents.data];
    list[index][key] = value;

    if (key === 'start_para' || key === 'start_page' || key === 'end_para' || key === 'end_page') {
      const suggested = calculateSuggestedPages(
        list[index].start_para,
        list[index].start_page,
        list[index].end_para,
        list[index].end_page
      );
      if (suggested !== '' && (list[index].pages === '' || list[index].isAutoPages)) {
        list[index].pages = suggested;
        list[index].isAutoPages = true;
      }
    } else if (key === 'pages') {
      list[index].isAutoPages = false;
    }

    list[index].juz_text = formatMiqdarJuzPages(list[index].pages);
    setMlStudents({ ...mlStudents, data: list });
  };

  const mlSaveLiteracy = async () => {
    if (!mlStudents || mlStudents === 'empty') { alert('کوئی طالب علم نہیں۔'); return; }

    setIsSavingLiteracy(true);
    try {
      const studentData = mlStudents.data.map(item => ({
        student_id: item.student?.id || null,
        regNo: item.student?.admRegNo || '',
        name: item.student?.name || '',
        start_para: item.start_para !== '' ? Number(item.start_para) : '',
        start_page: item.start_page !== '' ? Number(item.start_page) : '',
        end_para: item.end_para !== '' ? Number(item.end_para) : '',
        end_page: item.end_page !== '' ? Number(item.end_page) : '',
        pages: item.pages !== '' ? Number(item.pages) : '',
        juz_text: item.juz_text || (item.pages !== '' ? formatMiqdarJuzPages(item.pages) : '0 صفحات')
      }));

      const record = {
        classId: mlClassSelect,
        className: mlStudents.clsName,
        month: mlMonth,
        year: String(mlYear),
        students: studentData,
        savedAt: new Date().toISOString()
      };

      if (saveMonthlyLiteracyToSupabase) {
        try {
          const remoteRes = await saveMonthlyLiteracyToSupabase(record, activeMadrasaId);
          if (remoteRes?.id) {
            record.id = remoteRes.id;
          }
        } catch (supaErr) {
          console.warn('Could not save monthly literacy to Supabase, continuing locally:', supaErr);
        }
      }

      let newLiteracy = [...monthlyLiteracyList];
      const idx = newLiteracy.findIndex(r =>
        (r.classId === mlClassSelect || r.className === mlStudents.clsName) &&
        r.month === mlMonth &&
        String(r.year) === String(mlYear)
      );
      if (idx > -1) newLiteracy[idx] = { ...newLiteracy[idx], ...record };
      else newLiteracy.push(record);

      setMonthlyLiteracyList(newLiteracy);
      saveMadrasaData('hf_monthly_literacy_v1', newLiteracy, activeMadrasaId);

      const totalPgs = studentData.reduce((s, r) => s + (Number(r.pages) || 0), 0);
      alert(`${mlStudents.clsName} — ${mlMonth} ${formatAcademicYear(mlYear)}\nماہانہ خواندگی کامیابی سے محفوظ ہو گئی!\nطلباء: ${studentData.length} | کل صفحات: ${totalPgs}`);

      mlLoadStudents(newLiteracy);
    } catch (err) {
      console.error('Error saving monthly literacy:', err);
      alert('ماہانہ خواندگی محفوظ کرنے میں خرابی پیش آئی۔');
    } finally {
      setIsSavingLiteracy(false);
    }
  };

  const mlDeleteLiteracy = async (targetRecord) => {
    if (currentTabAccess.canDelete === false) return;
    if (!window.confirm('کیا آپ یہ ماہانہ خواندگی ریکارڈ حذف کرنا چاہتے ہیں؟')) return;
    try {
      if (deleteMonthlyLiteracyFromSupabase) {
        await deleteMonthlyLiteracyFromSupabase(targetRecord, activeMadrasaId);
      }
      const updated = monthlyLiteracyList.filter(r => r !== targetRecord && r.id !== targetRecord?.id);
      setMonthlyLiteracyList(updated);
      saveMadrasaData('hf_monthly_literacy_v1', updated, activeMadrasaId);
      if (mlStudents && mlStudents.clsName === targetRecord.className && mlMonth === targetRecord.month && String(mlYear) === String(targetRecord.year)) {
        mlLoadStudents(updated);
      }
      alert('ریکارڈ کامیابی سے حذف کر دیا گیا۔');
    } catch (err) {
      console.error('Error deleting monthly literacy:', err);
      alert('ریکارڈ حذف کرنے میں خرابی پیش آئی۔');
    }
  };

  // --- 3. Hifz Logic (ششماہی و سالانہ) ---
  const [selectYear, setSelectYear] = useState('1');
  const [selectHalfYear, setSelectHalfYear] = useState('1');
  const [hifzStudentId, setHifzStudentId] = useState('');
  const [hifzStudentName, setHifzStudentName] = useState('');
  const [hifzStartDate, setHifzStartDate] = useState('');
  const [hifzSaving, setHifzSaving] = useState(false);

  // Dynamic base start year for academic calculations
  const baseStartYear = useMemo(() => {
    if (hifzStartDate) {
      const d = new Date(hifzStartDate);
      if (!isNaN(d.getTime())) {
        const base = getCurrentAcademicYearStart(d);
        return base + (Number(selectYear) - 1);
      }
    }
    return getCurrentAcademicYearStart() + (Number(selectYear) - 1);
  }, [hifzStartDate, selectYear]);

  // Month configs for Half Year 1 and 2
  const monthsConfig = useMemo(() => {
    return selectHalfYear === '1' ? [
      { name: 'اپریل', mIdx: 3, y: baseStartYear },
      { name: 'مئی', mIdx: 4, y: baseStartYear },
      { name: 'جون', mIdx: 5, y: baseStartYear },
      { name: 'جولائی', mIdx: 6, y: baseStartYear },
      { name: 'اگست', mIdx: 7, y: baseStartYear },
      { name: 'ستمبر', mIdx: 8, y: baseStartYear }
    ] : [
      { name: 'اکتوبر', mIdx: 9, y: baseStartYear },
      { name: 'نومبر', mIdx: 10, y: baseStartYear },
      { name: 'دسمبر', mIdx: 11, y: baseStartYear },
      { name: 'جنوری', mIdx: 0, y: baseStartYear + 1 },
      { name: 'فروری', mIdx: 1, y: baseStartYear + 1 },
      { name: 'مارچ', mIdx: 2, y: baseStartYear + 1 }
    ];
  }, [selectHalfYear, baseStartYear]);

  // Attendance rows state (initialized to 0 working days instead of full-month assumption)
  const [attendanceRows, setAttendanceRows] = useState(() => {
    const curYear = getCurrentAcademicYearStart();
    return [
      { name: 'اپریل', y: curYear, working: 0, absent: 0, leave: 0 },
      { name: 'مئی', y: curYear, working: 0, absent: 0, leave: 0 },
      { name: 'جون', y: curYear, working: 0, absent: 0, leave: 0 },
      { name: 'جولائی', y: curYear, working: 0, absent: 0, leave: 0 },
      { name: 'اگست', y: curYear, working: 0, absent: 0, leave: 0 },
      { name: 'ستمبر', y: curYear, working: 0, absent: 0, leave: 0 }
    ];
  });

  // Pages input state: { [monthName]: pagesRead }
  const [monthlyPages, setMonthlyPages] = useState({});
  const [attSyncedFromDaily, setAttSyncedFromDaily] = useState(false);
  const [isLoadingDailyAtt, setIsLoadingDailyAtt] = useState(false);

  // Synchronize monthly attendance and academic details from Daily Attendance & records
  const populateAttendanceAndAcademic = useCallback(async (studentId, yearVal, halfYearVal, overrideStartDate) => {
    if (!studentId) return;

    const std = studentsList.find(s => s.id === studentId || s.roll_number === studentId) ||
                records.find(r => r.id === studentId || r.admRegNo === studentId || r.name === studentId);
    const targetUuid = std?.id || studentId;
    const targetRegNo = std?.admRegNo || std?.roll_number || '';
    const startDateToUse = overrideStartDate !== undefined ? overrideStartDate : (std?.hifz_start_date || std?.admission_date || std?.admDate || hifzStartDate || '');

    let bYear = getCurrentAcademicYearStart();
    if (startDateToUse) {
      const d = new Date(startDateToUse);
      if (!isNaN(d.getTime())) {
        bYear = getCurrentAcademicYearStart(d) + (Number(yearVal) - 1);
      }
    }

    const currentMonths = String(halfYearVal) === '1' ? [
      { name: 'اپریل', mIdx: 3, y: bYear },
      { name: 'مئی', mIdx: 4, y: bYear },
      { name: 'جون', mIdx: 5, y: bYear },
      { name: 'جولائی', mIdx: 6, y: bYear },
      { name: 'اگست', mIdx: 7, y: bYear },
      { name: 'ستمبر', mIdx: 8, y: bYear }
    ] : [
      { name: 'اکتوبر', mIdx: 9, y: bYear },
      { name: 'نومبر', mIdx: 10, y: bYear },
      { name: 'دسمبر', mIdx: 11, y: bYear },
      { name: 'جنوری', mIdx: 0, y: bYear + 1 },
      { name: 'فروری', mIdx: 1, y: bYear + 1 },
      { name: 'مارچ', mIdx: 2, y: bYear + 1 }
    ];

    setIsLoadingDailyAtt(true);
    let dailyMap = {};
    let hasDailyRecords = false;

    try {
      // 1. Check local storage dailyAttendance
      const localHfData = loadMadrasaData('hf_records_v1', activeMadrasaId) || {};
      const localDaily = localHfData.dailyAttendance || {};
      Object.keys(localDaily).forEach(clsId => {
        const dateEntries = localDaily[clsId] || {};
        Object.keys(dateEntries).forEach(dStr => {
          const studentEntries = dateEntries[dStr] || {};
          const matched = studentEntries[targetUuid] || (targetRegNo && studentEntries[targetRegNo]);
          if (matched) {
            const st = typeof matched === 'string' ? matched : matched.status;
            if (st) {
              dailyMap[dStr] = st;
              hasDailyRecords = true;
            }
          }
        });
      });

      // 2. Check local storage hf_student_attendance_v1
      const localAttList = loadMadrasaData('hf_student_attendance_v1', activeMadrasaId) || [];
      if (Array.isArray(localAttList)) {
        localAttList.forEach(item => {
          if (item && (item.student_id === targetUuid || (targetRegNo && item.student_id === targetRegNo))) {
            if (item.date && item.status) {
              dailyMap[item.date] = item.status;
              hasDailyRecords = true;
            }
          }
        });
      }

      // 3. Fetch from Supabase student_attendance
      if (fetchStudentAttendanceFromSupabase && isValidUUID(activeMadrasaId)) {
        try {
          const remoteAtt = await fetchStudentAttendanceFromSupabase({ studentId: targetUuid }, activeMadrasaId);
          if (Array.isArray(remoteAtt) && remoteAtt.length > 0) {
            remoteAtt.forEach(item => {
              if (item.date && item.status) {
                dailyMap[item.date] = item.status;
                hasDailyRecords = true;
              }
            });
          }
        } catch (remoteErr) {
          console.warn('Could not fetch student attendance from Supabase, using local cache:', remoteErr);
        }
      }
    } catch (e) {
      console.warn('Error reading daily attendance:', e);
    } finally {
      setIsLoadingDailyAtt(false);
    }

    // Check if an existing half-year record exists in records
    const existingRec = records.find(r =>
      !r.isAdmissionProfile &&
      !r.isFeeRecord &&
      Number(r.year || r.hifz_year) === Number(yearVal) &&
      Number(r.halfYear || r.half_year) === Number(halfYearVal) &&
      ((targetUuid && (r.student_id === targetUuid || r.id === targetUuid)) ||
       (std?.name && r.name === std.name))
    );

    // If existing pages read exist, populate them
    let pagesMap = {};
    if (existingRec?.monthly_academic_details || existingRec?.monthlyAcademicDetails) {
      pagesMap = { ...(existingRec.monthly_academic_details || existingRec.monthlyAcademicDetails || {}) };
    }

    // Auto-populate from monthlyLiteracyList if records exist for this student
    let foundInLiteracy = false;
    currentMonths.forEach(m => {
      const litRec = (monthlyLiteracyList || []).find(r =>
        r.month === m.name &&
        String(r.year) === String(m.y)
      );
      if (litRec && Array.isArray(litRec.students)) {
        const litSt = litRec.students.find(s =>
          (targetUuid && (s.student_id === targetUuid || s.id === targetUuid)) ||
          (targetRegNo && s.regNo === targetRegNo)
        );
        if (litSt && litSt.pages !== undefined && litSt.pages !== null && litSt.pages !== '') {
          pagesMap[m.name] = Number(litSt.pages);
          foundInLiteracy = true;
        }
      }
    });

    setMonthlyPages(pagesMap);
    setLitSyncedFromMonthly(foundInLiteracy);

    // Build the 6 attendance rows
    const savedMonthlyAtt = existingRec?.monthly_attendance_details || existingRec?.attendance?.monthlyDetails || {};

    const computedRows = currentMonths.map(m => {
      const mNum = String(m.mIdx + 1).padStart(2, '0');
      const prefix = `${m.y}-${mNum}`;

      let monthAbsent = 0;
      let monthLeave = 0;
      let monthRecordedDays = 0;

      // Count from dailyMap: working days = actual attendance days marked so far
      Object.keys(dailyMap).forEach(dStr => {
        if (dStr.startsWith(prefix)) {
          const st = dailyMap[dStr];
          monthRecordedDays++;
          if (st === 'absent' || st === 'غائب' || st === 'A') {
            monthAbsent++;
          } else if (st === 'leave' || st === 'رخصت' || st === 'L') {
            monthLeave++;
          } else if (st === 'half_leave') {
            monthLeave += 0.5;
          }
        }
      });

      if (monthRecordedDays > 0) {
        return {
          name: m.name,
          y: m.y,
          working: monthRecordedDays, // Actual attendance days marked so far
          absent: monthAbsent,
          leave: monthLeave
        };
      }

      // If not found in daily attendance, check if previously saved in existing record
      const prevSaved = savedMonthlyAtt[m.name];
      if (prevSaved && (prevSaved.working !== undefined || prevSaved.absent !== undefined)) {
        return {
          name: m.name,
          y: m.y,
          working: Number(prevSaved.working || 0),
          absent: Number(prevSaved.absent || 0),
          leave: Number(prevSaved.leave || 0)
        };
      }

      // Default: 0 working days if no attendance marked yet
      return {
        name: m.name,
        y: m.y,
        working: 0,
        absent: 0,
        leave: 0
      };
    });

    setAttendanceRows(computedRows);
    setAttSyncedFromDaily(hasDailyRecords);
  }, [studentsList, records, activeMadrasaId, fetchStudentAttendanceFromSupabase, loadMadrasaData, hifzStartDate, monthlyLiteracyList]);

  // Re-run attendance calculation when student, year, or half-year changes
  useEffect(() => {
    if (hifzStudentId) {
      populateAttendanceAndAcademic(hifzStudentId, selectYear, selectHalfYear);
    } else {
      setAttendanceRows(monthsConfig.map(m => ({
        name: m.name,
        y: m.y,
        working: 0,
        absent: 0,
        leave: 0
      })));
      setMonthlyPages({});
      setAttSyncedFromDaily(false);
      setLitSyncedFromMonthly(false);
    }
  }, [hifzStudentId, selectYear, selectHalfYear, populateAttendanceAndAcademic, monthsConfig]);

  // Expected completion calculation (+3 years)
  const calculateExpectedEnd = (start) => {
    if (!start) return '';
    try {
      const d = new Date(start);
      if (isNaN(d.getTime())) return '';
      d.setFullYear(d.getFullYear() + 3);
      return d.toISOString().split('T')[0];
    } catch (e) {
      return '';
    }
  };

  const expectedEnd = calculateExpectedEnd(hifzStartDate);

  // Student selection helper
  const handleStudentSelect = (selectedId) => {
    setHifzStudentId(selectedId);
    if (!selectedId) {
      setHifzStudentName('');
      setHifzStartDate('');
      setAttSyncedFromDaily(false);
      return;
    }

    const std = studentsList.find(s => s.id === selectedId || s.roll_number === selectedId) ||
                records.find(r => r.id === selectedId || r.admRegNo === selectedId || r.name === selectedId);

    if (std) {
      setHifzStudentName(std.name || std.admName || '');
      const sDate = std.hifz_start_date || std.admission_date || std.admDate || '';
      const cleanDate = sDate ? sDate.split('T')[0] : '';
      setHifzStartDate(cleanDate);
      populateAttendanceAndAcademic(selectedId, selectYear, selectHalfYear, cleanDate);
    }
  };

  const handleAttendanceChange = (index, field, value) => {
    const next = [...attendanceRows];
    next[index] = {
      ...next[index],
      [field]: Math.max(0, Number(value) || 0)
    };
    setAttendanceRows(next);
  };

  const handlePagesChange = (monthName, value) => {
    setMonthlyPages(prev => ({
      ...prev,
      [monthName]: Math.max(0, Number(value) || 0)
    }));
  };

  // Calculations for Attendance and Academic targets
  const yearVal = Number(selectYear);
  const totalJuz = (yearTargets[yearVal] || []).length;
  const totalPagesOfYear = totalJuz * PAGES_PER_JUZ;
  const standardTargetHalf = totalPagesOfYear / 2;

  // Attendance summary totals
  let totalWorking = 0;
  let totalAbsent = 0;
  let totalLeave = 0;
  let totalPresent = 0;
  const attendanceMonthlyDetails = {};

  attendanceRows.forEach(row => {
    const w = Number(row.working) || 0;
    const a = Number(row.absent) || 0;
    const l = Number(row.leave) || 0;
    const p = Math.max(0, w - (a + l));
    totalWorking += w;
    totalAbsent += a;
    totalLeave += l;
    totalPresent += p;
    attendanceMonthlyDetails[row.name] = { working: w, absent: a, leave: l, present: p };
  });

  const totalAbsentLeave = totalAbsent + totalLeave;
  const attPct = totalWorking ? +((totalPresent / totalWorking) * 100).toFixed(2) : 0;

  // Proportional target calculation (from edit.html)
  let targetHalf = standardTargetHalf;
  if (totalWorking > 0) {
    targetHalf = +(standardTargetHalf * (totalPresent / totalWorking)).toFixed(1);
  }

  // Academic pages totals
  let totalPages = 0;
  const academicMonthlyDetails = {};
  monthsConfig.forEach(m => {
    const val = Number(monthlyPages[m.name] || 0);
    totalPages += val;
    academicMonthlyDetails[m.name] = val;
  });

  const eduPct = targetHalf > 0 ? +((totalPages / targetHalf) * 100).toFixed(2) : 0;
  const pao = +(totalPages / PAGES_PER_PAO).toFixed(2);
  const juz = +(totalPages / PAGES_PER_JUZ).toFixed(2);

  let score = 0;
  for (const t of scoreThresholds) {
    if (eduPct >= t.pct) {
      score = t.score;
      break;
    }
  }

  // Save Hifz Record
  const handleSaveHifzRecord = async () => {
    const name = hifzStudentName.trim();
    const start = hifzStartDate;

    if (!name || !start) {
      alert('براہِ کرم بچے کا نام اور آغازِ تاریخ درج کریں۔');
      return;
    }

    if (totalPages === 0 && totalPresent === 0) {
      alert('براہِ کرم کوئی تعلیمی یا حاضری کا ریکارڈ درج کریں۔');
      return;
    }

    // Resolve student ID
    const matchedStudent = studentsList.find(s => s.id === hifzStudentId || s.name === name || s.roll_number === hifzStudentId) ||
                           records.find(r => r.id === hifzStudentId || r.name === name);
    const resolvedStudentId = matchedStudent?.id || (hifzStudentId || null);

    // Duplicate check matching original edit.html confirmation behavior
    const existingRecord = records.find(r =>
      !r.isAdmissionProfile &&
      Number(r.year || r.hifz_year) === yearVal &&
      Number(r.halfYear || r.half_year) === Number(selectHalfYear) &&
      ((resolvedStudentId && (r.student_id === resolvedStudentId || r.id === resolvedStudentId || r.studentUuid === resolvedStudentId)) ||
       (name && r.name === name))
    );

    if (existingRecord) {
      const confirmOverwrite = window.confirm(`سال ${yearVal} ششماہی ${selectHalfYear} کا ریکارڈ موجود ہے۔ کیا آپ تبدیل کرنا چاہتے ہیں؟`);
      if (!confirmOverwrite) return;
    }

    const payload = {
      student_id: resolvedStudentId,
      student_name: name,
      hifz_year: yearVal,
      half_year: Number(selectHalfYear),
      total_pages: totalPages,
      pao: pao,
      juz: juz,
      pct: eduPct,
      score: score,
      total_working: totalWorking,
      total_present: totalPresent,
      total_absent: totalAbsent,
      total_leave: totalLeave,
      attendance_pct: attPct,
      monthly_academic_details: academicMonthlyDetails,
      monthly_attendance_details: attendanceMonthlyDetails
    };

    try {
      setHifzSaving(true);
      await saveHifzHalfYearRecordToSupabase(payload, activeMadrasaId);

      if (resolvedStudentId && start) {
        await updateStudentHifzStartDate(resolvedStudentId, start, activeMadrasaId);
      }

      alert(`سال ${yearVal} ششماہی ${selectHalfYear} کا ریکارڈ کامیابی سے محفوظ ہو گیا!\nطالب علم: ${name}\nکل صفحات: ${totalPages} (${eduPct}%)\nحاضری: ${attPct}%`);

      // Update in-memory records so existing record is immediately present
      setRecords(prev => {
        const next = [...prev];
        const idx = next.findIndex(r =>
          !r.isAdmissionProfile &&
          Number(r.year || r.hifz_year) === yearVal &&
          Number(r.halfYear || r.half_year) === Number(selectHalfYear) &&
          ((resolvedStudentId && (r.student_id === resolvedStudentId || r.id === resolvedStudentId)) ||
           (name && r.name === name))
        );
        const newRec = {
          ...payload,
          id: existingRecord?.id || `rec_${Date.now()}`,
          name: name,
          year: yearVal,
          halfYear: Number(selectHalfYear),
          pages: totalPages,
          attendance: {
            working: totalWorking,
            present: totalPresent,
            absent: totalAbsent,
            leave: totalLeave,
            pct: attPct,
            monthlyDetails: attendanceMonthlyDetails
          },
          monthlyAcademicDetails: academicMonthlyDetails
        };
        if (idx > -1) next[idx] = newRec;
        else next.unshift(newRec);
        return next;
      });
    } catch (err) {
      console.error('Error saving Hifz record:', err);
      alert('ریکارڈ محفوظ کرنے میں خرابی پیش آئی: ' + (err.message || err));
    } finally {
      setHifzSaving(false);
    }
  };

  // Enrolled students for dropdown autocomplete
  const enrolledStudents = studentsList.length > 0
    ? studentsList
    : records.filter(r => r.isAdmissionProfile && !r.isWithdrawn);

  // --- 3. Class Report ---
  const [crClassSelect, setCrClassSelect] = useState('');
  const [crMonth, setCrMonth] = useState('اپریل');
  const [crYear, setCrYear] = useState(defaultYear);
  const [crResultsData, setCrResultsData] = useState(null);
  const [crPrintData, setCrPrintData] = useState(null);
  const [crPrintNotice, setCrPrintNotice] = useState(null);
  const {
    isPrinting: isPrintingClassReport,
    startPrint: startClassReportPrint
  } = useA4PrintPortal('printing-entry-class', 'landscape');
  const {
    isPrinting: isPrintingStudentReport,
    startPrint: startStudentReportPrint
  } = useA4PrintPortal('printing-entry-student', 'landscape');
  const {
    isPrinting: isPrintingInstituteResult,
    startPrint: startInstituteResultPrint
  } = useA4PrintPortal('printing-entry-institute', 'landscape');

  const renderClassReport = (options) => {
    const silent = Boolean(options && options.silent === true);
    if (!crClassSelect) {
      if (!silent) alert('کلاس منتخب کریں');
      return null;
    }
    const cls = classesList.find(c => c.id === crClassSelect || c.name === crClassSelect || c.class_name === crClassSelect);
    const exam = monthlyExams.find(r => 
      (r.classId === crClassSelect || (cls && (r.className === cls.name || r.className === cls.class_name || r.classId === cls.id || r.classId === cls.name))) && 
      r.month === crMonth && 
      String(r.year) === String(crYear)
    );
    
    if (!exam) { setCrResultsData('empty'); return null; }
    const avg = exam.students.reduce((s, r) => s + (r.pct || 0), 0) / exam.students.length;
    const classGrading = calculateClassGrading(exam.students);
    const payload = { clsName: cls ? (cls.name || cls.className || crClassSelect) : '', month: crMonth, year: crYear, exam, avg, classGrading };
    setCrResultsData(payload);
    return payload;
  };

  const handlePrintClassReport = () => {
    setCrPrintNotice(null);
    if (!crClassSelect) {
      setCrPrintData(null);
      setCrPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم کلاس منتخب کریں۔');
      return;
    }
    const payload = renderClassReport({ silent: true });
    if (!payload || !payload.exam || !Array.isArray(payload.exam.students) || payload.exam.students.length === 0) {
      setCrPrintData(null);
      setCrPrintNotice('اس کلاس اور مہینے کا کوئی ماہانہ جائزہ ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    setCrPrintData(payload);
    startClassReportPrint();
  };

  // --- 4. Student Report ---
  const [srStudentId, setSrStudentId] = useState('');
  const [srResultsData, setSrResultsData] = useState(null);
  const [srPrintData, setSrPrintData] = useState(null);
  const [srPrintNotice, setSrPrintNotice] = useState(null);

  const renderStudentReport = (options) => {
    const silent = Boolean(options && options.silent === true);
    const id = srStudentId.trim();
    if (!id) {
      if (!silent) alert('رجسٹریشن نمبر درج کریں');
      return null;
    }
    const student = records.find(r => r.isAdmissionProfile && r.admRegNo === id) ||
                    studentsList.find(s => s.roll_number === id || s.id === id);
    if (!student) { setSrResultsData('notfound'); return null; }
    
    const exams = monthlyExams.filter(exam => exam.students && exam.students.some(s => String(s.regNo) === id || (s.student_id && String(s.student_id) === id)))
                              .sort((a,b) => Number(a.year) - Number(b.year) || 0);
    
    if (!exams.length) { setSrResultsData({ empty: true, student }); return null; }
    const avgAll = exams.reduce((s, e) => { const st = findStudentExamRow(e, id); return s + (st?.pct || 0); }, 0) / exams.length;
    const payload = { student, exams, avgAll };
    setSrResultsData(payload);
    return payload;
  };

  const handlePrintStudentReport = () => {
    setSrPrintNotice(null);
    if (!srStudentId.trim()) {
      setSrPrintData(null);
      setSrPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم طالب علم منتخب کریں۔');
      return;
    }
    const payload = renderStudentReport({ silent: true });
    if (!payload || !Array.isArray(payload.exams) || payload.exams.length === 0) {
      setSrPrintData(null);
      setSrPrintNotice('اس طالب علم کا کوئی ماہانہ جائزہ ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    setSrPrintData(payload);
    startStudentReportPrint();
  };

  // --- 5. Institute Result ---
  const [irMonth, setIrMonth] = useState('اپریل');
  const [irYear, setIrYear] = useState(defaultYear);
  const [irResultsData, setIrResultsData] = useState(null);
  const [irPrintData, setIrPrintData] = useState(null);
  const [irPrintNotice, setIrPrintNotice] = useState(null);

  const renderInstituteResult = (options) => {
    const silent = Boolean(options && options.silent === true);
    if (!irMonth || !irYear) {
      if (!silent) alert('براہِ کرم مہینہ اور سال منتخب کریں');
      return null;
    }
    const exams = monthlyExams.filter(r => r.month === irMonth && String(r.year) === String(irYear));
    if (!exams.length) { setIrResultsData('empty'); return null; }
    
    const totalStudents = exams.reduce((s, e) => s + (e.students ? e.students.length : 0), 0);
    const overallAvg = totalStudents > 0
      ? exams.reduce((s, e) => s + (e.students || []).reduce((ss, st) => ss + (st.pct || 0), 0), 0) / totalStudents
      : 0;
    
    // Evaluate each class first
    const evaluatedExams = exams.map(exam => ({
      ...exam,
      classGrading: calculateClassGrading(exam.students || [])
    }));

    // Evaluate whole institution based on all classes
    const instituteGrading = calculateInstituteGrading(evaluatedExams);

    const payload = {
      month: irMonth,
      year: irYear,
      exams: evaluatedExams,
      totalStudents,
      overallAvg,
      instituteGrading
    };
    setIrResultsData(payload);
    return payload;
  };

  const handlePrintInstituteResult = () => {
    setIrPrintNotice(null);
    if (!irMonth || !irYear) {
      setIrPrintData(null);
      setIrPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم مہینہ اور سال منتخب کریں۔');
      return;
    }
    const payload = renderInstituteResult({ silent: true });
    if (!payload || !Array.isArray(payload.exams) || payload.exams.length === 0) {
      setIrPrintData(null);
      setIrPrintNotice('اس مہینے کا کوئی ماہانہ جائزہ ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    setIrPrintData(payload);
    startInstituteResultPrint();
  };

  if (accessLoading) {
    return (
      <div className="tab-content">
        <PlanAccessLoading />
      </div>
    );
  }

  return (
    <div className="tab-content">
      <div className="adm-type-grid no-print" style={{ marginBottom: "20px" }}>
        {visibleEntryTabs.map(t => (
          <button key={t.id} className={`adm-type-btn ${currentTab === t.id ? 'active' : ''}`} onClick={() => switchTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {currentTabAccess.status === 'locked' && (
        <PlanLockedPage message={currentTabAccess.message} />
      )}

      {/* 1. Monthly Exam Entry */}
      {currentTab === 'monthly' && currentTabAccess.status === 'open' && (
        <div id="entrySection-monthly" className="no-print">
          <div className="me-control-card">
            <div className="form-section-header" style={{ marginBottom: "18px" }}>
              <div className="form-section-icon icon-amber"></div>
              <div>
                <div className="form-section-title">ماہانہ جائزہ نمبرات اندراج</div>
                <div className="form-section-subtitle">کلاس اور مہینہ منتخب کر کے نمبرات درج کریں</div>
              </div>
            </div>
            <div className="me-control-row">
              <div>
                <label htmlFor="meClassSelect">کلاس منتخب کریں</label>
                <select id="meClassSelect" value={meClassSelect} onChange={e => setMeClassSelect(e.target.value)}>
                  <option value="">کلاس منتخب کریں...</option>
                  {classesList.map(c => <option key={c.id} value={c.id}>{c.name || c.class_name || c.className || c.id}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="meMonthSelect">ماہ</label>
                <select id="meMonthSelect" value={meMonth} onChange={e => setMeMonth(e.target.value)}>
                  {['اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر','جنوری','فروری','مارچ'].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="meYearSelect">سال</label>
                <select id="meYearSelect" value={meYear} onChange={e => setMeYear(e.target.value)}>
                  {getAcademicYearOptions().map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <button className="me-load-btn" onClick={meLoadStudents}>طلباء لوڈ کریں</button>
            </div>
          </div>

          <div id="meTableArea">
            {meStudents === 'empty' ? <div className="empty-dashboard-state">اس کلاس میں کوئی طالب علم موجود نہیں۔</div> :
             meStudents && (
              <>
                <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", justifyContent: "space-between" }}>
                  <div className="hifz-instruction-text" style={{ margin: "0" }}>
                    حاضری کے 10 نمبرات پچھلے ماہ ({meStudents.prevMonthName || getPreviousMonthInfo(meMonth, meYear).prevName}) کی روزانہ حاضری سے خودکار درج ہوئے ہیں (ہر 4 غیر حاضریوں پر 1 نمبر منہا، رخصت پر کوئی کٹوتی نہیں)۔ ضرورت پڑنے پر دستی تبدیلی ممکن ہے۔
                  </div>
                  <button 
                    type="button" 
                    onClick={meRecalcAttendanceMarks}
                    className="btn-secondary"
                    style={{ padding: "4px 12px", fontSize: "0.82rem", cursor: "pointer", background: "var(--card-bg)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: "4px" }}
                    title="پچھلے ماہ کی حاضری سے دوبارہ نمبرات لگائیں"
                  >
                    حاضری نمبرات ریفریش کریں
                  </button>
                </div>
                {meInputError && (
                  <div className="me-validation-error-banner" role="alert">
                    <span>{meInputError.message}</span>
                    <button
                      type="button"
                      className="btn-link"
                      style={{ color: "inherit", fontWeight: "800", cursor: "pointer", background: "none", border: "none", textDecoration: "underline", fontFamily: "inherit" }}
                      onClick={() => {
                        const targetInput = document.querySelector(`input[data-row="${meInputError.rowIdx}"][data-col="${meInputError.colKey}"]`);
                        if (targetInput) {
                          targetInput.focus();
                          targetInput.select();
                        }
                      }}
                    >
                      درست کریں
                    </button>
                  </div>
                )}
                <div className="me-table-wrap">
                  <table className="me-table">
                    <thead>
                      <tr>
                        <th rowSpan="2" className="me-th-compact">نمبر</th>
                        <th rowSpan="2" className="me-th-compact">طالب علم</th>
                        <th rowSpan="2" className="me-th-compact">ولدیت</th>
                        <th colSpan="2" className="me-literacy-group">خواندگی</th>
                        {ME_COLS.filter(c => !c.sub).map(c => <th rowSpan="2" className="me-th-score" key={c.key}>{c.label}<br/><span className="me-max-label">/ {c.max}</span></th>)}
                        <th rowSpan="2" className="me-th-score" style={{ minWidth: "72px" }}>کل<br/><span className="me-max-label">/ {ME_MAX_TOTAL}</span></th>
                        <th rowSpan="2" className="me-th-remarks">کیفیت</th>
                      </tr>
                      <tr className="me-subhead">
                        {ME_COLS.filter(c => c.sub).map(c => <th className="me-literacy-sub me-th-score" key={c.key}>{c.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {meStudents.data.map((item, idx) => {
                        const fatherName = item.student.admFatherName || item.student.fatherName || item.student.father_name || '—';
                        return (
                          <tr key={item.student.admRegNo || idx}>
                            <td className="me-td-compact"><span className="me-reg">{item.student.admRegNo || '-'}</span></td>
                            <td className="me-td-info"><span className="me-name">{item.student.name || '-'}</span></td>
                            <td className="me-td-info"><span className="me-father">{fatherName}</span></td>
                            {ME_COLS.map(c => {
                              const isInvalid = c.max && item[c.key] !== '' && item[c.key] !== null && item[c.key] !== undefined && (Number(item[c.key]) > c.max || Number(item[c.key]) < 0);
                              return (
                                <td key={c.key} className="me-td-score">
                                    {c.sub ? (
                                        <input
                                          type="text"
                                          className="me-input me-score-input"
                                          value={item[c.key]}
                                          placeholder={c.label.charAt(0)}
                                          data-row={idx}
                                          data-col={c.key}
                                          onChange={e => meCalcRow(idx, c.key, e.target.value, true)}
                                        />
                                    ) : (
                                        <input
                                          type="number"
                                          className={`me-input me-score-input ${isInvalid ? 'me-invalid' : ''}`}
                                          min="0"
                                          max={c.max}
                                          value={item[c.key]}
                                          placeholder="0"
                                          data-row={idx}
                                          data-col={c.key}
                                          onChange={e => meCalcRow(idx, c.key, e.target.value, false)}
                                          onKeyDown={e => handleInputKeyDown(e, idx, c)}
                                          onBlur={e => handleInputBlur(e, idx, c)}
                                          onFocus={e => handleInputFocus(e, idx, c)}
                                          title={isInvalid ? `غلط اندراج: ${c.label} کے نمبرات ${c.max} سے زیادہ نہیں ہو سکتے` : `${c.label} (کل: ${c.max})`}
                                        />
                                    )}
                                </td>
                              );
                            })}
                            <td className="me-td-score">
                              <span
                                className={`me-total-cell ${item.gradeObj.cls}`}
                                title={item.total > ME_MAX_TOTAL ? `مجموعہ 100 سے زیادہ ہے (${item.total}) — غلط اندراج` : `${item.pct.toFixed(1)}% — ${item.gradeObj.g}`}
                              >
                                {item.total}
                              </span>
                            </td>
                            <td className="me-td-remarks">
                              <input
                                type="text"
                                className="me-input me-remarks-input"
                                value={item.remarks || ''}
                                placeholder="کیفیت درج کریں..."
                                data-row={idx}
                                data-col="remarks"
                                onChange={e => meCalcRow(idx, 'remarks', e.target.value, true)}
                                dir="rtl"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="me-report-actions-bar">
                  <button
                    type="button"
                    className="me-report-btn"
                    onClick={() => handlePrintMonthlyEntryForm('blank')}
                  >
                    خالی فارم پرنٹ کریں
                  </button>
                  <button
                    type="button"
                    className="me-report-btn"
                    onClick={() => handlePrintMonthlyEntryForm('filled')}
                  >
                    اندراج شدہ فارم پرنٹ کریں
                  </button>
                  <button
                    type="button"
                    className="me-report-btn"
                    onClick={() => openAnalysisModal('manzil')}
                  >
                    منزل کی رپورٹ
                  </button>
                  <button
                    type="button"
                    className="me-report-btn"
                    onClick={() => openAnalysisModal('tajweed')}
                  >
                    تجوید کی رپورٹ
                  </button>
                </div>
                <div className="me-save-bar" style={{ marginTop: "18px" }}>
                  <button className="me-save-btn" onClick={meSaveExam} disabled={isSavingExam}>
                    {isSavingExam ? 'محفوظ ہو رہا ہے...' : `${meStudents.clsName} — ${meMonth} ${formatAcademicYear(meYear)} محفوظ کریں`}
                  </button>
                  <div className="me-summary-chips">
                    <span className="me-chip me-chip-green">طلباء: {meStudents.data.length}</span>
                    <span className="me-chip me-chip-blue">کل نمبر: {ME_MAX_TOTAL}</span>
                  </div>
                  {meStudents.existing && <span style={{ color: "#16a34a", fontSize: "0.88rem", fontWeight: "700" }}>پہلے سے ریکارڈ موجود — اپ ڈیٹ ہو گا</span>}
                </div>
              </>
            )}
          </div>

          <div className="me-history-section">
            <div className="form-section-card">
              <div className="form-section-header">
                <div className="form-section-icon icon-green"></div>
                <div>
                  <div className="form-section-title">ماہانہ جائزہ — سابقہ ریکارڈ</div>
                  <div className="form-section-subtitle">Monthly Exam History</div>
                </div>
              </div>
              <div className="me-history-controls">
                <select value={meHistoryClassFilter} onChange={e => setMeHistoryClassFilter(e.target.value)} style={{ maxWidth: "220px" }}>
                  <option value="">تمام کلاسز</option>
                  {classesList.map(c => <option key={c.id} value={c.id}>{c.name || c.class_name || c.className || c.id}</option>)}
                </select>
                <select value={meHistoryMonthFilter} onChange={e => setMeHistoryMonthFilter(e.target.value)} style={{ maxWidth: "160px" }}>
                  <option value="">تمام مہینے</option>
                  {['اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر','جنوری','فروری','مارچ'].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div id="meHistoryArea">
                {(()=>{
                    const filtered = monthlyExams.filter(r => (!meHistoryClassFilter || r.classId === meHistoryClassFilter || (classesList.find(c => c.id === meHistoryClassFilter)?.name === r.className)) && (!meHistoryMonthFilter || r.month === meHistoryMonthFilter))
                                                 .sort((a,b) => new Date(b.savedAt) - new Date(a.savedAt));
                    if (!filtered.length) return <div className="empty-dashboard-state">کوئی ریکارڈ موجود نہیں۔</div>;
                    return filtered.map((exam, ei) => {
                        const avg = exam.students.reduce((s, r) => s + (r.pct || 0), 0) / exam.students.length;
                        const gd = meGrade(avg);
                        return (
                            <div className="me-history-card" key={ei}>
                                <div className="me-history-header">
                                  <div><span className="me-history-title">{exam.className}</span><span className="me-history-badge" style={{ marginRight: "8px" }}>{exam.month} {exam.year}</span></div>
                                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                    <span className="me-chip me-chip-green">اوسط: {avg.toFixed(1)}% {gd.g}</span>
                                    <span className="me-chip me-chip-blue">طلباء: {exam.students.length}</span>
                                    {currentTabAccess.canDelete !== false && (
                                      <button className="me-del-btn" onClick={() => meDeleteExam(exam)}>حذف</button>
                                    )}
                                  </div>
                                </div>
                                <div className="me-table-wrap" style={{ marginBottom: "0" }}>
                                  <table className="me-table" style={{ minWidth: "820px" }}>
                                    <thead>
                                      <tr>
                                        <th>نمبر</th><th>نام</th><th>ولدیت</th>
                                        <th>پارہ</th><th>رکوع</th>
                                        {ME_COLS.filter(c => !c.sub && c.max).map(c => <th key={c.key}>{c.label}</th>)}
                                        <th>کل</th><th>فیصد</th><th>کیفیت</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {exam.students.map((s, i) => {
                                          const sg = meGrade(s.pct || 0);
                                          const matchedStd = records.find(r => r.isAdmissionProfile && ((s.student_id && String(r.id) === String(s.student_id)) || (s.regNo && String(r.admRegNo) === String(s.regNo))));
                                          const fName = s.fatherName || matchedStd?.admFatherName || matchedStd?.fatherName || '—';
                                          return (
                                              <tr key={i}>
                                                  <td><span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>{s.regNo || '-'}</span></td>
                                                  <td style={{ textAlign: "right", fontWeight: "700", paddingRight: "10px" }}>{s.name || '-'}</td>
                                                  <td style={{ textAlign: "right", paddingRight: "10px", color: "var(--muted)" }}>{fName}</td>
                                                  <td style={{ textAlign: "center" }}>{s.para || '—'}</td>
                                                  <td style={{ textAlign: "center" }}>{s.tarkoo || s.ruku || '—'}</td>
                                                  {ME_COLS.filter(c => !c.sub && c.max).map(c => <td key={c.key} style={{ textAlign: "center" }}>{s[c.key] ?? 0}/{c.max}</td>)}
                                                  <td style={{ textAlign: "center" }}><span className={`me-total-cell ${sg.cls}`} style={{ fontSize: "0.88rem" }}>{s.total}</span></td>
                                                  <td style={{ textAlign: "center" }}><span style={{ fontSize: "0.8rem", fontWeight: "700", color: sg.color }}>{s.pct}% ({s.grade})</span></td>
                                                  <td style={{ textAlign: "right", paddingRight: "10px", minWidth: "160px" }}>{s.remarks || s.kaifiyat || '—'}</td>
                                              </tr>
                                          );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                            </div>
                        );
                    });
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Monthly Literacy Entry (اندراج ماہانہ خواندگی) */}
      {currentTab === 'monthly_literacy' && currentTabAccess.status === 'open' && (
        <div id="entrySection-monthly-literacy" className="no-print">
          <div className="me-control-card">
            <div className="form-section-header" style={{ marginBottom: "18px" }}>
              <div className="form-section-icon icon-amber"></div>
              <div>
                <div className="form-section-title">اندراج ماہانہ خواندگی</div>
                <div className="form-section-subtitle">کلاس اور مہینہ منتخب کر کے ماہانہ آغاز و اختتام اور مقدارِ خواندگی درج کریں</div>
              </div>
            </div>
            <div className="me-control-row">
              <div>
                <label htmlFor="mlClassSelect">کلاس منتخب کریں</label>
                <select id="mlClassSelect" value={mlClassSelect} onChange={e => setMlClassSelect(e.target.value)}>
                  <option value="">کلاس منتخب کریں...</option>
                  {classesList.map(c => <option key={c.id} value={c.id}>{c.name || c.class_name || c.className || c.id}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="mlMonthSelect">ماہ</label>
                <select id="mlMonthSelect" value={mlMonth} onChange={e => setMlMonth(e.target.value)}>
                  {['اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر','جنوری','فروری','مارچ'].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="mlYearSelect">سال</label>
                <select id="mlYearSelect" value={mlYear} onChange={e => setMlYear(e.target.value)}>
                  {getAcademicYearOptions().map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <button className="me-load-btn" onClick={() => mlLoadStudents()}>طلباء لوڈ کریں</button>
            </div>
          </div>

          <div id="mlTableArea">
            {mlStudents === 'empty' ? <div className="empty-dashboard-state">اس کلاس میں کوئی طالب علم موجود نہیں۔</div> :
             mlStudents && (
              <>
                <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", justifyContent: "space-between" }}>
                  <div className="hifz-instruction-text" style={{ margin: "0" }}>
                    مہینے کے آغاز میں صرف پہلا کالم (سبق آغازِ ماہ) درج کریں، مہینہ مکمل ہونے پر اختتام اور کل صفحات درج کریں۔ یہ صفحات خودکار ششماہی خواندگی میں بھی اپڈیٹ ہوں گے۔
                  </div>
                </div>

                <div className="me-table-wrap">
                  <table className="me-table">
                    <thead>
                      <tr>
                        <th style={{ minWidth: "48px" }}>نمبر</th>
                        <th style={{ minWidth: "160px", textAlign: "right", paddingRight: "12px" }}>طالب علم</th>
                        <th style={{ minWidth: "160px" }}>سبق آغازِ ماہ<br/><span className="me-max-label">(پارہ — صفحہ)</span></th>
                        <th style={{ minWidth: "160px" }}>سبق اختتامِ ماہ<br/><span className="me-max-label">(پارہ — صفحہ)</span></th>
                        <th style={{ minWidth: "110px" }}>اس ماہ کی خواندگی<br/><span className="me-max-label">(کل صفحات)</span></th>
                        <th style={{ minWidth: "140px" }}>کل مقدارِ خواندگی<br/><span className="me-max-label">(پارہ / صفحات)</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {mlStudents.data.map((item, idx) => (
                        <tr key={item.student.id || item.student.admRegNo || idx}>
                          <td><span className="me-reg">{item.student.admRegNo || idx + 1}</span></td>
                          <td className="me-td-info"><span className="me-name">{item.student.name || '-'}</span></td>
                          {/* 1. سبق آغاز ماہ (پارہ ---- صفحہ) */}
                          <td>
                            <div style={{ display: "flex", gap: "6px", justifyContent: "center", alignItems: "center" }}>
                              <input 
                                type="number" 
                                min="1" 
                                max="30" 
                                className="me-input ml-start-para" 
                                style={{ width: "65px", textAlign: "center" }} 
                                value={item.start_para} 
                                placeholder="پارہ" 
                                title="آغاز پارہ نمبر (1 تا 30)"
                                onChange={e => mlCalcRow(idx, 'start_para', e.target.value)} 
                              />
                              <span style={{ color: "var(--muted)" }}>—</span>
                              <input 
                                type="number" 
                                min="1" 
                                max="20" 
                                className="me-input ml-start-page" 
                                style={{ width: "65px", textAlign: "center" }} 
                                value={item.start_page} 
                                placeholder="صفحہ" 
                                title="آغاز صفحہ نمبر (1 تا 20)"
                                onChange={e => mlCalcRow(idx, 'start_page', e.target.value)} 
                              />
                            </div>
                          </td>
                          {/* 2. سبق اختتام ماہ (پارہ ---- صفحہ) */}
                          <td>
                            <div style={{ display: "flex", gap: "6px", justifyContent: "center", alignItems: "center" }}>
                              <input 
                                type="number" 
                                min="1" 
                                max="30" 
                                className="me-input ml-end-para" 
                                style={{ width: "65px", textAlign: "center" }} 
                                value={item.end_para} 
                                placeholder="پارہ" 
                                title="اختتام پارہ نمبر (1 تا 30)"
                                onChange={e => mlCalcRow(idx, 'end_para', e.target.value)} 
                              />
                              <span style={{ color: "var(--muted)" }}>—</span>
                              <input 
                                type="number" 
                                min="1" 
                                max="20" 
                                className="me-input ml-end-page" 
                                style={{ width: "65px", textAlign: "center" }} 
                                value={item.end_page} 
                                placeholder="صفحہ" 
                                title="اختتام صفحہ نمبر (1 تا 20)"
                                onChange={e => mlCalcRow(idx, 'end_page', e.target.value)} 
                              />
                            </div>
                          </td>
                          {/* 3. اس ماہ کی خواندگی (کل صفحات) */}
                          <td>
                            <input 
                              type="number" 
                              min="0" 
                              className="me-input ml-pages" 
                              style={{ width: "85px", textAlign: "center", fontWeight: "700" }} 
                              value={item.pages} 
                              placeholder="0" 
                              title="اس ماہ میں پڑھے گئے کل صفحات"
                              onChange={e => mlCalcRow(idx, 'pages', e.target.value)} 
                            />
                          </td>
                          {/* 4. کل مقدار خواندگی (پارہ / صفحات کا حساب) */}
                          <td style={{ textAlign: "center" }}>
                            <span 
                              className="me-chip me-chip-green ml-juz-text" 
                              style={{ fontSize: "0.84rem", fontWeight: "700", display: "inline-block", minWidth: "90px" }}
                            >
                              {item.juz_text || '0 صفحات'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="me-save-bar" style={{ marginTop: "18px" }}>
                  <button className="me-save-btn" onClick={mlSaveLiteracy} disabled={isSavingLiteracy}>
                    {isSavingLiteracy ? 'محفوظ ہو رہا ہے...' : `${mlStudents.clsName} — ${mlMonth} ${formatAcademicYear(mlYear)} محفوظ کریں`}
                  </button>
                  <div className="me-summary-chips">
                    <span className="me-chip me-chip-green">طلباء: {mlStudents.data.length}</span>
                    <span className="me-chip me-chip-blue">
                      کل صفحات: {mlStudents.data.reduce((s, it) => s + (Number(it.pages) || 0), 0)}
                    </span>
                  </div>
                  {mlStudents.existing && (
                    <span style={{ color: "#16a34a", fontSize: "0.88rem", fontWeight: "700" }}>
                      پہلے سے ریکارڈ موجود — اپ ڈیٹ ہو گا
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* سابقہ ریکارڈ */}
          <div className="me-history-section">
            <div className="form-section-card">
              <div className="form-section-header" style={{ marginBottom: "16px" }}>
                <div className="form-section-icon icon-blue"></div>
                <div>
                  <div className="form-section-title">ماہانہ خواندگی — سابقہ ریکارڈ</div>
                  <div className="form-section-subtitle">محفوظ شدہ ماہانہ خواندگی کا ریکارڈ دیکھیں یا حذف کریں</div>
                </div>
              </div>
              <div className="me-filter-row">
                <div>
                  <label htmlFor="mlHistClass">کلاس کے ذریعے فلٹر</label>
                  <select id="mlHistClass" value={mlHistoryClassFilter} onChange={e => setMlHistoryClassFilter(e.target.value)}>
                    <option value="">تمام کلاسیں</option>
                    {classesList.map(c => <option key={c.id} value={c.name || c.class_name || c.className || c.id}>{c.name || c.class_name || c.className || c.id}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="mlHistMonth">ماہ کے ذریعے فلٹر</label>
                  <select id="mlHistMonth" value={mlHistoryMonthFilter} onChange={e => setMlHistoryMonthFilter(e.target.value)}>
                    <option value="">تمام مہینے</option>
                    {['اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر','جنوری','فروری','مارچ'].map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>

              <div id="mlHistoryArea" style={{ marginTop: "14px" }}>
                {(() => {
                  const filtered = monthlyLiteracyList.filter(r => {
                    if (mlHistoryClassFilter && r.className !== mlHistoryClassFilter) return false;
                    if (mlHistoryMonthFilter && r.month !== mlHistoryMonthFilter) return false;
                    return true;
                  });

                  if (filtered.length === 0) {
                    return <div className="empty-dashboard-state">کوئی سابقہ ماہانہ خواندگی ریکارڈ موجود نہیں۔</div>;
                  }

                  return filtered.map((r, i) => {
                    const totalPages = (r.students || []).reduce((s, it) => s + (Number(it.pages) || 0), 0);
                    return (
                      <div key={r.id || i} className="me-history-card">
                        <div className="me-history-card-header">
                          <div>
                            <span className="me-history-title">{r.className} — {r.month} {formatAcademicYear(r.year)}</span>
                            <span className="me-chip me-chip-green" style={{ marginRight: "10px" }}>طلباء: {r.students?.length || 0}</span>
                            <span className="me-chip me-chip-blue">کل صفحات: {totalPages} ({formatMiqdarJuzPages(totalPages)})</span>
                          </div>
                          {currentTabAccess.canDelete !== false && (
                            <div>
                              <button className="btn-secondary" style={{ padding: "4px 10px", fontSize: "0.8rem", color: "#dc2626", border: "1px solid #dc2626", borderRadius: "4px", cursor: "pointer" }} onClick={() => mlDeleteLiteracy(r)}>
                                حذف کریں
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Hifz Entry */}
      {currentTab === 'hifz' && currentTabAccess.status === 'open' && (
        <div id="entrySection-hifz" className="no-print">
            <div className="grid-row" style={{ marginTop: "20px" }}>
              <div>
                <label htmlFor="hifzStudentSelect">طالب علم منتخب کریں</label>
                <select 
                  id="hifzStudentSelect"
                  value={hifzStudentId} 
                  onChange={e => handleStudentSelect(e.target.value)}
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid var(--border)" }}
                >
                  <option value="">طالب علم کا انتخاب کریں...</option>
                  {enrolledStudents.map(s => (
                    <option key={s.id || s.roll_number} value={s.id || s.roll_number}>
                      {s.name || s.admName} ({s.roll_number || s.admRegNo || '—'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>بچے کا نام (دستی)</label>
                <input 
                  type="text" 
                  id="studentName" 
                  value={hifzStudentName} 
                  onChange={e => setHifzStudentName(e.target.value)} 
                  placeholder="بچے کا نام لکھیں..."
                />
              </div>
              <div>
                <label>آغازِ حفظ کی تاریخ</label>
                <input 
                  type="date" 
                  id="startDate" 
                  value={hifzStartDate} 
                  onChange={e => setHifzStartDate(e.target.value)} 
                />
              </div>
              <div>
                <label>متوقع تکمیل (خودکار)</label>
                <input 
                  type="text" 
                  id="expectedEnd" 
                  value={expectedEnd} 
                  readOnly 
                  className="expected-end-input"
                />
              </div>
            </div>

            <div id="targetsArea" style={{ marginTop: "20px", overflowX: "auto" }}>
              <h3>پارہ تقسیم — سالانہ حقائق پارے</h3>
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>سال</th>
                      <th>پارے</th>
                      <th>کل پارے</th>
                      <th>ماہانہ ہدف</th>
                      <th>سالانہ کل صفحات</th>
                      <th>ششماہی ہدف صفحات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[1, 2, 3, 4].map(y => {
                        const arr = yearTargets[y] || [];
                        const total = arr.length * PAGES_PER_JUZ;
                        const halfYearPages = total / 2;
                        const monthlyPages = halfYearPages / 6;
                        return (
                          <tr key={y} className={Number(selectYear) === y ? 'selected-target-row' : ''}>
                            <td>سال {y}</td>
                            <td style={{ fontSize: "0.9rem" }}>{arr.join(', ')}</td>
                            <td>{arr.length}</td>
                            <td style={{ fontWeight: 600 }}>{formatMonthlyHifzTarget(monthlyPages)}</td>
                            <td>{total}</td>
                            <td>{halfYearPages}</td>
                          </tr>
                        );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="hifz-selection-card" style={{ padding: "15px", borderRadius: "8px", marginTop: "20px" }}>
              <h3 style={{ marginTop: "0", textAlign: "center", color: "var(--accent)" }}>سال اور ششماہی کا انتخاب</h3>
              <div className="grid-row">
                <div>
                  <label>حفظ کا سال</label>
                  <select value={selectYear} onChange={e => setSelectYear(e.target.value)}>
                    {[1, 2, 3, 4].map(y => <option key={y} value={y}>سال {y} ({(yearTargets[y] || []).length} پارے)</option>)}
                  </select>
                </div>
                <div>
                  <label>ششماہی (تعلیمی سال: اپریل تا مارچ)</label>
                  <select value={selectHalfYear} onChange={e => setSelectHalfYear(e.target.value)}>
                    <option value="1">ششماہی اول (اپریل تا ستمبر)</option>
                    <option value="2">ششماہی دوم (اکتوبر تا مارچ)</option>
                  </select>
                </div>
              </div>
            </div>

            <h2>1. حاضری کا ریکارڈ (ایامِ کار)</h2>
            <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "10px", flexWrap: "wrap" }}>
              <div className="hifz-instruction-text" style={{ margin: "0" }}>
                ایامِ کار اور حاضری اب تک لگنے والی روزانہ حاضری سے خودکار اپڈیٹ ہوتے ہیں، ضرورت پڑنے پر دستی تبدیلی بھی ممکن ہے۔
              </div>
              {attSyncedFromDaily && (
                <span className="me-chip me-chip-green" style={{ fontSize: "0.82rem", fontWeight: "700" }}>
                  روزانہ حاضری سے خودکار ہم آہنگ
                </span>
              )}
              {isLoadingDailyAtt && (
                <span style={{ fontSize: "0.82rem", color: "var(--muted)" }}>حاضری لوڈ ہو رہی ہے...</span>
              )}
            </div>

            <div id="attendanceInputArea">
              <div className="attendance-header">
                <div>مہینہ</div>
                <div>ایامِ کار (W)</div>
                <div>غیر حاضری (A)</div>
                <div>رخصت (L)</div>
                <div>کل حاضری (P) اور %</div>
              </div>
              {attendanceRows.map((row, index) => {
                const w = Number(row.working) || 0;
                const a = Number(row.absent) || 0;
                const l = Number(row.leave) || 0;
                const p = Math.max(0, w - (a + l));
                const rowPct = w ? ((p / w) * 100).toFixed(2) : '0.00';

                return (
                  <div className="attendance-row" key={index}>
                    <div>{row.name} {row.y}</div>
                    <div>
                      <input 
                        type="number" 
                        min="0" 
                        value={row.working} 
                        onChange={e => handleAttendanceChange(index, 'working', e.target.value)}
                        className="working-days" 
                        style={{ width: "90px", textAlign: "center" }} 
                      />
                      <br/>
                      <label style={{ fontSize: "0.75rem" }}>(ایامِ کار)</label>
                    </div>
                    <div>
                      <input 
                        type="number" 
                        min="0" 
                        value={row.absent} 
                        onChange={e => handleAttendanceChange(index, 'absent', e.target.value)}
                        className="absent-days" 
                        style={{ width: "90px", textAlign: "center" }} 
                      />
                      <br/>
                      <label style={{ fontSize: "0.75rem" }}>(غیر حاضری)</label>
                    </div>
                    <div>
                      <input 
                        type="number" 
                        min="0" 
                        value={row.leave} 
                        onChange={e => handleAttendanceChange(index, 'leave', e.target.value)}
                        className="leave-days" 
                        style={{ width: "90px", textAlign: "center" }} 
                      />
                      <br/>
                      <label style={{ fontSize: "0.75rem" }}>(رخصت)</label>
                    </div>
                    <div className="result-cell">
                      <span className="present-days-display" style={{ fontWeight: "700" }}>{p}</span>
                      <span className="days-label"> ایام</span>
                      <br/>
                      (<span className="monthly-pct-display" style={{ fontWeight: "700" }}>{rowPct}%</span>)
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid-row hifz-summary-card hifz-summary-att" style={{ padding: "15px", borderRadius: "8px", marginTop: "15px" }}>
                <div>
                  <label>ششماہی کل ایامِ کار</label>
                  <input type="text" value={totalWorking} readOnly />
                </div>
                <div>
                  <label>کل غیر حاضری + رخصت</label>
                  <input type="text" value={totalAbsentLeave} readOnly />
                </div>
                <div>
                  <label>ششماہی کل حاضر ایام</label>
                  <input type="text" value={totalPresent} readOnly style={{ fontWeight: 'bold' }} />
                </div>
                <div>
                  <label>حاضری فیصد</label>
                  <input 
                    type="text" 
                    value={`${attPct}%`} 
                    readOnly 
                    style={{ fontWeight: 'bold', color: attPct >= 80 ? 'var(--accent)' : 'var(--danger)' }} 
                  />
                </div>
            </div>

            <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "10px", flexWrap: "wrap" }}>
              <h2 style={{ margin: "0" }}>2. مقدارِ خواندگی (تعلیمی ریکارڈ)</h2>
              {litSyncedFromMonthly && (
                <span className="me-chip me-chip-green" style={{ fontSize: "0.82rem", fontWeight: "700" }}>
                  ماہانہ خواندگی سے خودکار ہم آہنگ
                </span>
              )}
            </div>
            <div className="grid-row">
                <div>
                  <label>ششماہی ہدف (صفحات — حاضری کے تناسب سے)</label>
                  <input type="text" value={targetHalf} readOnly style={{ fontWeight: 'bold', color: 'var(--accent)' }} />
                </div>
                <div>
                  <label>معیاری ششماہی ہدف (مکمل ایام)</label>
                  <input type="text" value={standardTargetHalf} readOnly />
                </div>
            </div>
            
            <h3>ماہانہ صفحات کا اندراج</h3>
            <div id="monthlyInputArea" className="months-grid">
               {monthsConfig.map((m, index) => (
                  <div key={index}>
                    <label>{m.name} ({m.y})</label>
                    <input 
                      type="number" 
                      min="0" 
                      className="month-pages" 
                      placeholder="0" 
                      value={monthlyPages[m.name] ?? ''}
                      onChange={e => handlePagesChange(m.name, e.target.value)}
                    />
                  </div>
              ))}
            </div>

            <div className="grid-row hifz-summary-card hifz-summary-edu" style={{ padding: "15px", borderRadius: "8px", marginTop: "15px" }}>
              <div>
                <label>کل پڑھے گئے صفحات</label>
                <input type="text" value={totalPages} readOnly style={{ fontWeight: 'bold' }} />
              </div>
              <div>
                <label>پاؤ / پارہ</label>
                <input type="text" value={`${pao} پاؤ / ${juz} پارہ`} readOnly />
              </div>
              <div>
                <label>تعلیمی فیصد</label>
                <input 
                  type="text" 
                  value={`${eduPct}%`} 
                  readOnly 
                  style={{ fontWeight: 'bold', color: eduPct >= 75 ? 'var(--accent)' : 'var(--danger)' }} 
                />
              </div>
              <div>
                <label>اسکور</label>
                <input type="text" value={score} readOnly style={{ fontWeight: 'bold' }} />
              </div>
            </div>

            <div className="btn-container" style={{ marginTop: "20px" }}>
              <button 
                onClick={handleSaveHifzRecord} 
                disabled={hifzSaving}
                className="hifz-save-btn"
              >
                {hifzSaving ? 'محفوظ ہو رہا ہے...' : 'مکمل ریکارڈ (تعلیمی + حاضری) محفوظ کریں'}
              </button>
            </div>
        </div>
      )}

      {/* 3. Class Report */}
      {currentTab === 'classreport' && currentTabAccess.status === 'open' && (
        <div id="entrySection-classreport">
          <div className="form-section-card no-print">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-blue"></div>
              <div>
                <div className="form-section-title">کلاس کی انفرادی رپورٹ</div>
                <div className="form-section-subtitle">کلاس اور مہینہ منتخب کر کے رپورٹ پرنٹ کریں</div>
              </div>
            </div>
            <div className="grid-row">
              <div>
                <label>کلاس منتخب کریں</label>
                <select value={crClassSelect} onChange={e => setCrClassSelect(e.target.value)}>
                  <option value="">کلاس منتخب کریں...</option>
                  {classesList.map(c => <option key={c.id} value={c.id}>{c.name || c.class_name || c.className || c.id}</option>)}
                </select>
              </div>
              <div>
                <label>مہینہ</label>
                <select value={crMonth} onChange={e => setCrMonth(e.target.value)}>
                  {['اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر','جنوری','فروری','مارچ'].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label>سال</label>
                <select value={crYear} onChange={e => setCrYear(e.target.value)}>
                  <option value="2024">2024</option><option value="2025">2025</option><option value="2026">2026</option><option value="2027">2027</option>
                </select>
              </div>
            </div>
            <div className="btn-container" style={{ marginTop: "14px" }}>
              <button onClick={renderClassReport} style={{ background: "var(--accent)" }}>رپورٹ دیکھیں</button>
              <button onClick={handlePrintClassReport} style={{ background: "var(--accent-2)" }}>پرنٹ کریں</button>
            </div>
            {crPrintNotice && (
              <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "var(--danger, #b91c1c)" }}>
                {crPrintNotice}
              </div>
            )}
          </div>
          <div className="printable-area">
            {crResultsData === 'empty' ? <div className="empty-dashboard-state">{crClassSelect} — {crMonth} {crYear} کا کوئی ریکارڈ موجود نہیں</div> :
             crResultsData && (
                <div className="report-result-card" style={{ padding: "20px", marginTop: "14px" }}>
                  <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
                    <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "var(--accent)" }}>ماہانہ جائزہ رپورٹ</div>
                    <div style={{ fontSize: "1rem", color: "var(--muted)" }}>{crResultsData.exam.className} — {crResultsData.month} {crResultsData.year}</div>
                    <div style={{ display: "flex", justifyContent: "center", gap: "16px", alignItems: "center", flexWrap: "wrap", marginTop: "6px" }}>
                      <span style={{ fontSize: "0.95rem", color: "var(--accent-2)", fontWeight: "700" }}>اوسط: {crResultsData.avg.toFixed(1)}%</span>
                      {crResultsData.classGrading && crResultsData.classGrading.classGrade !== '—' && (
                        <span className={`class-grade-badge ${getGradeBadgeClass(crResultsData.classGrading.classGrade)}`}>
                          درجہ کلاس: {crResultsData.classGrading.classGrade}
                        </span>
                      )}
                      <span style={{ fontSize: "0.88rem", color: "var(--muted)" }}>طلباء: {crResultsData.exam.students.length}</span>
                    </div>
                    {crResultsData.classGrading && crResultsData.classGrading.total > 0 && (
                      <div className="ir-summary-card-chips" style={{ display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap", marginTop: "10px", fontSize: "0.85rem" }}>
                        <span className="grade-chip grade-chip-high">
                          اعلیٰ: {crResultsData.classGrading.aCount} ({crResultsData.classGrading.aPct}%)
                        </span>
                        <span className="grade-chip grade-chip-mid">
                          اوسط: {crResultsData.classGrading.mCount} ({crResultsData.classGrading.mPct}%)
                        </span>
                        <span className="grade-chip grade-chip-low">
                          کمزور: {crResultsData.classGrading.wCount} ({crResultsData.classGrading.wPct}%)
                        </span>
                      </div>
                    )}
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                      <thead>
                        <tr className="report-table-header">
                          <th style={{ padding: "8px" }}>نمبر</th><th style={{ padding: "8px" }}>ID</th><th style={{ padding: "8px" }}>نام</th>
                          {ME_COLS.filter(c => !c.sub && c.max).map(c => <th key={c.key} style={{ padding: "8px" }}>{c.label}</th>)}
                          <th style={{ padding: "8px" }}>پارہ</th><th style={{ padding: "8px" }}>رکوع</th><th style={{ padding: "8px" }}>کل</th><th style={{ padding: "8px" }}>فیصد</th>
                        </tr>
                      </thead>
                      <tbody>
                        {crResultsData.exam.students.map((s, i) => {
                          const sg = meGrade(s.pct || 0);
                          return (
                            <tr key={i}>
                              <td style={{ textAlign: "center" }}>{i + 1}</td>
                              <td style={{ textAlign: "center", fontSize: "0.78rem", color: "var(--muted)" }}>{s.regNo || '-'}</td>
                              <td style={{ textAlign: "right", fontWeight: "700", paddingRight: "10px" }}>{s.name || '-'}</td>
                              {ME_COLS.filter(c => !c.sub && c.max).map(c => <td key={c.key} style={{ textAlign: "center" }}>{s[c.key] ?? 0}/{c.max}</td>)}
                              <td style={{ textAlign: "center" }}>{s.para || '—'}</td>
                              <td style={{ textAlign: "center" }}>{s.tarkoo || s.ruku || '—'}</td>
                              <td style={{ textAlign: "center", fontWeight: "700" }}>{s.total}</td>
                              <td style={{ textAlign: "center", fontWeight: "700", color: sg.color }}>{s.pct}% ({sg.g})</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
             )}
          </div>
          {isPrintingClassReport && crPrintData && crPrintData.exam && Array.isArray(crPrintData.exam.students) && crPrintData.exam.students.length > 0 && (
            <PrintPortal>
              <div className="print-a4-sheet print-a4-sheet--landscape entry-print-sheet" dir="rtl">
                <div className="entry-print-header">
                  <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <div className="print-a4-heading">ماہانہ جائزہ رپورٹ</div>
                  <div className="print-a4-meta">
                    کلاس: {crPrintData.clsName || crPrintData.exam.className || '—'} | <span className="print-a4-num">{crPrintData.month} {crPrintData.year}</span> | طلباء: <span className="print-a4-num">{crPrintData.exam.students.length}</span> | تاریخ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK')}</span>
                  </div>
                  <div className="entry-print-summary-row">
                    <span className="entry-print-chip">اوسط: <span className="print-a4-num">{crPrintData.avg.toFixed(1)}%</span></span>
                    {crPrintData.classGrading && crPrintData.classGrading.classGrade !== '—' && (
                      <span className="entry-print-chip">درجہ کلاس: {formatPrintGrade(crPrintData.classGrading.classGrade)}</span>
                    )}
                    {crPrintData.classGrading && crPrintData.classGrading.total > 0 && (
                      <>
                        <span className="entry-print-chip">اعلیٰ: <span className="print-a4-num">{crPrintData.classGrading.aCount} ({crPrintData.classGrading.aPct}%)</span></span>
                        <span className="entry-print-chip">اوسط: <span className="print-a4-num">{crPrintData.classGrading.mCount} ({crPrintData.classGrading.mPct}%)</span></span>
                        <span className="entry-print-chip">کمزور: <span className="print-a4-num">{crPrintData.classGrading.wCount} ({crPrintData.classGrading.wPct}%)</span></span>
                      </>
                    )}
                  </div>
                </div>
                <table className="print-a4-table print-a4-table--dense entry-print-table--class" dir="rtl">
                  <colgroup>
                    <col style={{ width: '12mm' }} />
                    <col style={{ width: '22mm' }} />
                    <col />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '22mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '16mm' }} />
                    <col style={{ width: '16mm' }} />
                    <col style={{ width: '14mm' }} />
                    <col style={{ width: '30mm' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>نمبر</th>
                      <th>رجسٹریشن نمبر</th>
                      <th>نام</th>
                      {ME_COLS.filter(c => !c.sub && c.max).map(c => <th key={c.key}>{c.label}</th>)}
                      <th>پارہ</th>
                      <th>رکوع</th>
                      <th>کل</th>
                      <th>فیصد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {crPrintData.exam.students.map((s, i) => {
                      const sg = meGrade(s.pct || 0);
                      return (
                        <tr key={i}>
                          <td className="print-a4-num">{i + 1}</td>
                          <td className="print-a4-num">{s.regNo || '-'}</td>
                          <td className="entry-print-name-cell">{s.name || '-'}</td>
                          {ME_COLS.filter(c => !c.sub && c.max).map(c => <td key={c.key} className="print-a4-num">{s[c.key] ?? 0}/{c.max}</td>)}
                          <td className="print-a4-num">{s.para || '—'}</td>
                          <td className="print-a4-num">{s.tarkoo || s.ruku || '—'}</td>
                          <td className="print-a4-num">{s.total}</td>
                          <td className="print-a4-num">{s.pct}% ({formatPrintGrade(sg.g)})</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </PrintPortal>
          )}
        </div>
      )}

      {/* 4. Student Report */}
      {currentTab === 'studentreport' && currentTabAccess.status === 'open' && (
        <div id="entrySection-studentreport">
          <div className="form-section-card no-print">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-amber"></div>
              <div>
                <div className="form-section-title">طالب علم کی انفرادی رپورٹ</div>
                <div className="form-section-subtitle">رجسٹریشن نمبر سے کسی بھی طالب علم کی رپورٹ دیکھیں</div>
              </div>
            </div>
            <div className="search-container">
              <input type="text" value={srStudentId} onChange={e => setSrStudentId(e.target.value)} placeholder="رجسٹریشن نمبر..." />
              <button onClick={renderStudentReport}>رپورٹ دیکھیں</button>
            </div>
            {srPrintNotice && (
              <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "var(--danger, #b91c1c)" }}>
                {srPrintNotice}
              </div>
            )}
          </div>
          <div className="printable-area">
            {srResultsData === 'notfound' ? <div className="empty-dashboard-state">کوئی طالب علم نہیں ملا</div> :
             srResultsData && srResultsData.empty ? <div className="empty-dashboard-state">{srResultsData.student.name} کا کوئی جائزہ ریکارڈ موجود نہیں</div> :
             srResultsData && (
                <div className="report-result-card" style={{ padding: "20px", marginTop: "14px" }}>
                  <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
                    <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "var(--accent)" }}>انفرادی رپورٹ</div>
                    <div style={{ fontSize: "1.1rem", fontWeight: "700" }}>{srResultsData.student.name}</div>
                    <div style={{ fontSize: "0.9rem", color: "var(--muted)" }}>والد: {srResultsData.student.admFatherName || '—'} | ID: {srStudentId}</div>
                    <div style={{ fontSize: "0.9rem", color: "var(--accent-2)", marginTop: "4px" }}>مجموعی اوسط: {srResultsData.avgAll.toFixed(1)}% ({meGrade(srResultsData.avgAll).g})</div>
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                      <thead>
                        <tr className="report-table-header">
                          <th style={{ padding: "8px" }}>مہینہ</th><th style={{ padding: "8px" }}>کلاس</th>
                          {ME_COLS.filter(c => !c.sub && c.max).map(c => <th key={c.key} style={{ padding: "8px" }}>{c.label}</th>)}
                          <th style={{ padding: "8px" }}>پارہ</th><th style={{ padding: "8px" }}>رکوع</th><th style={{ padding: "8px" }}>کل</th><th style={{ padding: "8px" }}>فیصد</th>
                        </tr>
                      </thead>
                      <tbody>
                        {srResultsData.exams.map((exam, i) => {
                          const s = findStudentExamRow(exam, srStudentId.trim());
                          const sg = meGrade(s?.pct || 0);
                          return (
                            <tr key={i}>
                              <td style={{ textAlign: "center" }}>{exam.month} {exam.year}</td>
                              <td style={{ textAlign: "right", paddingRight: "10px" }}>{exam.className}</td>
                              {ME_COLS.filter(c => !c.sub && c.max).map(c => <td key={c.key} style={{ textAlign: "center" }}>{s?.[c.key] ?? 0}/{c.max}</td>)}
                              <td style={{ textAlign: "center" }}>{s?.para || '—'}</td>
                              <td style={{ textAlign: "center" }}>{s?.tarkoo || s?.ruku || '—'}</td>
                              <td style={{ textAlign: "center", fontWeight: "700" }}>{s?.total ?? 0}</td>
                              <td style={{ textAlign: "center", fontWeight: "700", color: sg.color }}>{s?.pct ?? 0}% ({sg.g})</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ textAlign: "center", marginTop: "14px" }} className="no-print">
                    <button onClick={handlePrintStudentReport} style={{ background: "var(--accent-2)", color: "#fff", border: "none", padding: "10px 28px", borderRadius: "8px", cursor: "pointer", fontWeight: "700" }}>پرنٹ کریں</button>
                  </div>
                </div>
             )}
          </div>
          {isPrintingStudentReport && srPrintData && Array.isArray(srPrintData.exams) && srPrintData.exams.length > 0 && (
            <PrintPortal>
              <div className="print-a4-sheet print-a4-sheet--landscape entry-print-sheet" dir="rtl">
                <div className="entry-print-header">
                  <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <div className="print-a4-heading">انفرادی رپورٹ</div>
                  <div className="print-a4-meta">
                    نام: {srPrintData.student.name || '—'} | رجسٹریشن نمبر: <span className="print-a4-num">{srPrintData.student.admRegNo || srPrintData.student.roll_number || '—'}</span> | کلاس: {srPrintData.exams[0]?.className || '—'} | تاریخ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK')}</span>
                  </div>
                  <div className="entry-print-summary-row">
                    <span className="entry-print-chip">مجموعی اوسط: <span className="print-a4-num">{srPrintData.avgAll.toFixed(1)}%</span> ({formatPrintGrade(meGrade(srPrintData.avgAll).g)})</span>
                  </div>
                </div>
                <table className="print-a4-table entry-print-table--student" dir="rtl">
                  <colgroup>
                    <col style={{ width: '30mm' }} />
                    <col style={{ width: '45mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '22mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '20mm' }} />
                    <col style={{ width: '18mm' }} />
                    <col style={{ width: '18mm' }} />
                    <col style={{ width: '16mm' }} />
                    <col style={{ width: '35mm' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>مہینہ</th>
                      <th>کلاس</th>
                      {ME_COLS.filter(c => !c.sub && c.max).map(c => <th key={c.key}>{c.label}</th>)}
                      <th>پارہ</th>
                      <th>رکوع</th>
                      <th>کل</th>
                      <th>فیصد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {srPrintData.exams.map((exam, i) => {
                      const s = findStudentExamRow(exam, srStudentId.trim());
                      const sg = meGrade(s?.pct || 0);
                      return (
                        <tr key={i}>
                          <td className="print-a4-num">{exam.month} {exam.year}</td>
                          <td>{exam.className}</td>
                          {ME_COLS.filter(c => !c.sub && c.max).map(c => <td key={c.key} className="print-a4-num">{s?.[c.key] ?? 0}/{c.max}</td>)}
                          <td className="print-a4-num">{s?.para || '—'}</td>
                          <td className="print-a4-num">{s?.tarkoo || s?.ruku || '—'}</td>
                          <td className="print-a4-num">{s?.total ?? 0}</td>
                          <td className="print-a4-num">{s?.pct ?? 0}% ({formatPrintGrade(sg.g)})</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </PrintPortal>
          )}
        </div>
      )}

      {/* 5. Institute Result */}
      {currentTab === 'instituteresult' && currentTabAccess.status === 'open' && (
        <div id="entrySection-instituteresult">
          <div className="form-section-card no-print">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-green"></div>
              <div>
                <div className="form-section-title">نتیجہ ماہانہ جائزہ — پورا ادارہ</div>
                <div className="form-section-subtitle">مہینہ اور سال منتخب کر کے ادارے کا مکمل خلاصہ دیکھیں</div>
              </div>
            </div>
            <div className="grid-row">
              <div>
                <label>مہینہ</label>
                <select value={irMonth} onChange={e => setIrMonth(e.target.value)}>
                  {['اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر','جنوری','فروری','مارچ'].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label>سال</label>
                <select value={irYear} onChange={e => setIrYear(e.target.value)}>
                  <option value="2024">2024</option><option value="2025">2025</option><option value="2026">2026</option><option value="2027">2027</option>
                </select>
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: "8px" }}>
                <button onClick={renderInstituteResult} style={{ background: "var(--accent)", flex: "1" }}>خلاصہ دیکھیں</button>
                <button onClick={handlePrintInstituteResult} style={{ background: "var(--accent-2)", flex: "1" }}>پرنٹ</button>
              </div>
            </div>
            {irPrintNotice && (
              <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "var(--danger, #b91c1c)" }}>
                {irPrintNotice}
              </div>
            )}
          </div>
          <div className="printable-area">
            {irResultsData === 'empty' ? <div className="empty-dashboard-state">{irMonth} {irYear} کا کوئی ریکارڈ موجود نہیں</div> :
             irResultsData && (
              <div className="report-result-card" style={{ padding: "20px", marginTop: "14px" }}>
                <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
                  <div style={{ fontSize: "1.5rem", fontWeight: "800", color: "var(--accent)" }}>نتیجہ ماہانہ جائزہ</div>
                  <div style={{ fontSize: "1rem", color: "var(--muted)" }}>{irResultsData.month} {irResultsData.year} — پورا ادارہ</div>
                </div>

                <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", marginBottom: "20px" }}>
                  <div className="ir-stat-card ir-stat-green" style={{ flex: "1", minWidth: "140px" }}>
                    <div style={{ fontSize: "0.85rem", color: "#15803d" }}>کل کلاسز</div>
                    <div style={{ fontSize: "2rem", fontWeight: "800", color: "#15803d" }}>{irResultsData.exams.length}</div>
                  </div>
                  <div className="ir-stat-card ir-stat-blue" style={{ flex: "1", minWidth: "140px" }}>
                    <div style={{ fontSize: "0.85rem", color: "#1d4ed8" }}>کل طلباء</div>
                    <div style={{ fontSize: "2rem", fontWeight: "800", color: "#1d4ed8" }}>{irResultsData.totalStudents}</div>
                  </div>
                  <div className="ir-stat-card ir-stat-amber" style={{ flex: "1", minWidth: "140px" }}>
                    <div style={{ fontSize: "0.85rem", color: "#b45309" }}>مجموعی اوسط</div>
                    <div style={{ fontSize: "2rem", fontWeight: "800", color: "#b45309" }}>{irResultsData.overallAvg.toFixed(1)}%</div>
                  </div>
                  <div className="ir-stat-card ir-stat-grade" style={{ flex: "1", minWidth: "160px" }}>
                    <div style={{ fontSize: "0.85rem", color: "var(--muted)" }}>ادارے کا مجموعی درجہ</div>
                    <div style={{ fontSize: "1.8rem", fontWeight: "800", color: irResultsData.instituteGrading?.instituteGradeColor || "var(--accent)" }}>
                      {irResultsData.instituteGrading?.instituteGrade || '—'}
                    </div>
                  </div>
                </div>

                {/* ادارہ جاتی درجہ بندی کا خلاصہ (تمام کلاسوں کے تناسب سے) */}
                {irResultsData.instituteGrading && irResultsData.instituteGrading.totalClasses > 0 && (
                  <div className="ir-summary-card">
                    <div className="ir-summary-card-title">
                      کلاسوں کی بنیاد پر پورے ادارے کی درجہ بندی کا خلاصہ:
                    </div>
                    <div className="ir-summary-card-chips">
                      <span className="grade-chip grade-chip-high">
                        اعلیٰ کلاسیں (اعلیٰ A اور B): {irResultsData.instituteGrading.aClassCount} ({irResultsData.instituteGrading.aClassPct}%)
                      </span>
                      <span className="grade-chip grade-chip-mid">
                        اوسط کلاسیں: {irResultsData.instituteGrading.mClassCount} ({irResultsData.instituteGrading.mClassPct}%)
                      </span>
                      <span className="grade-chip grade-chip-low">
                        کمزور کلاسیں: {irResultsData.instituteGrading.wClassCount} ({irResultsData.instituteGrading.wClassPct}%)
                      </span>
                    </div>
                  </div>
                )}

                <h4 style={{ color: "var(--accent)", margin: "0 0 10px 0" }}>کلاس وار نتیجہ و تجزیہ</h4>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                    <thead>
                      <tr className="report-table-header">
                        <th style={{ padding: "10px 12px" }}>کلاس</th>
                        <th style={{ padding: "10px" }}>طلباء</th>
                        <th style={{ padding: "10px" }}>اوسط</th>
                        <th style={{ padding: "10px" }}>درجہ کلاس</th>
                        <th style={{ padding: "10px" }}>اعلیٰ طلبہ (80٪+)</th>
                        <th style={{ padding: "10px" }}>اوسط طلبہ (60-79٪)</th>
                        <th style={{ padding: "10px" }}>کمزور طلبہ (60٪ سے کم)</th>
                        <th style={{ padding: "10px" }}>نمایاں طالب علم</th>
                      </tr>
                    </thead>
                    <tbody>
                      {irResultsData.exams.map((exam, i) => {
                        const avg = exam.students && exam.students.length > 0
                          ? exam.students.reduce((s, r) => s + (r.pct || 0), 0) / exam.students.length
                          : 0;
                        const clsGrading = exam.classGrading || calculateClassGrading(exam.students || []);
                        const best = exam.students && exam.students.length > 0
                          ? exam.students.reduce((a, b) => (a.pct || 0) >= (b.pct || 0) ? a : b, exam.students[0])
                          : null;
                        return (
                          <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                            <td style={{ textAlign: "right", fontWeight: "700", padding: "10px 12px" }}>{exam.className}</td>
                            <td style={{ textAlign: "center", padding: "10px" }}>{exam.students ? exam.students.length : 0}</td>
                            <td style={{ textAlign: "center", padding: "10px", fontWeight: "700" }}>{avg.toFixed(1)}%</td>
                            <td style={{ textAlign: "center", padding: "10px", fontWeight: "800" }}>
                              <span className={`class-grade-badge ${getGradeBadgeClass(clsGrading.classGrade)}`}>
                                {clsGrading.classGrade}
                              </span>
                            </td>
                            <td style={{ textAlign: "center", padding: "10px", color: "#15803d", fontWeight: "600" }}>
                              {clsGrading.aCount} ({clsGrading.aPct}%)
                            </td>
                            <td style={{ textAlign: "center", padding: "10px", color: "#b45309", fontWeight: "600" }}>
                              {clsGrading.mCount} ({clsGrading.mPct}%)
                            </td>
                            <td style={{ textAlign: "center", padding: "10px", color: "#dc2626", fontWeight: "600" }}>
                              {clsGrading.wCount} ({clsGrading.wPct}%)
                            </td>
                            <td style={{ textAlign: "right", padding: "10px" }}>{best ? `${best.name || '—'} (${best.pct || 0}%)` : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
             )}
          </div>
          {isPrintingInstituteResult && irPrintData && Array.isArray(irPrintData.exams) && irPrintData.exams.length > 0 && (
            <PrintPortal>
              <div className="print-a4-sheet print-a4-sheet--landscape entry-print-sheet" dir="rtl">
                <div className="entry-print-header">
                  <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <div className="print-a4-heading">نتیجہ ماہانہ جائزہ</div>
                  <div className="print-a4-meta">
                    مہینہ: <span className="print-a4-num">{irPrintData.month} {irPrintData.year} — پورا ادارہ</span> | کل کلاسز: <span className="print-a4-num">{irPrintData.exams.length}</span> | تاریخ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK')}</span>
                  </div>
                  <div className="entry-print-summary-row">
                    <span className="entry-print-chip">کل کلاسز: <span className="print-a4-num">{irPrintData.exams.length}</span></span>
                    <span className="entry-print-chip">کل طلباء: <span className="print-a4-num">{irPrintData.totalStudents}</span></span>
                    <span className="entry-print-chip">مجموعی اوسط: <span className="print-a4-num">{irPrintData.overallAvg.toFixed(1)}%</span></span>
                    <span className="entry-print-chip">ادارے کا مجموعی درجہ: {formatPrintGrade(irPrintData.instituteGrading?.instituteGrade || '—')}</span>
                    {irPrintData.instituteGrading && irPrintData.instituteGrading.totalClasses > 0 && (
                      <>
                        <span className="entry-print-chip">{formatPrintGrade('اعلیٰ کلاسیں (اعلیٰ A اور اعلیٰ B)')}: <span className="print-a4-num">{irPrintData.instituteGrading.aClassCount} ({irPrintData.instituteGrading.aClassPct}%)</span></span>
                        <span className="entry-print-chip">اوسط کلاسیں: <span className="print-a4-num">{irPrintData.instituteGrading.mClassCount} ({irPrintData.instituteGrading.mClassPct}%)</span></span>
                        <span className="entry-print-chip">کمزور کلاسیں: <span className="print-a4-num">{irPrintData.instituteGrading.wClassCount} ({irPrintData.instituteGrading.wClassPct}%)</span></span>
                      </>
                    )}
                  </div>
                </div>
                <table className="print-a4-table entry-print-table--institute" dir="rtl">
                  <colgroup>
                    <col />
                    <col style={{ width: '18mm' }} />
                    <col style={{ width: '22mm' }} />
                    <col style={{ width: '32mm' }} />
                    <col style={{ width: '32mm' }} />
                    <col style={{ width: '34mm' }} />
                    <col style={{ width: '36mm' }} />
                    <col style={{ width: '52mm' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>کلاس</th>
                      <th>طلباء</th>
                      <th>اوسط</th>
                      <th>درجہ کلاس</th>
                      <th>اعلیٰ طلبہ (80٪+)</th>
                      <th>اوسط طلبہ (60-79٪)</th>
                      <th>کمزور طلبہ (60٪ سے کم)</th>
                      <th>نمایاں طالب علم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {irPrintData.exams.map((exam, i) => {
                      const avg = exam.students && exam.students.length > 0
                        ? exam.students.reduce((s, r) => s + (r.pct || 0), 0) / exam.students.length
                        : 0;
                      const clsGrading = exam.classGrading || calculateClassGrading(exam.students || []);
                      const best = exam.students && exam.students.length > 0
                        ? exam.students.reduce((a, b) => (a.pct || 0) >= (b.pct || 0) ? a : b, exam.students[0])
                        : null;
                      return (
                        <tr key={i}>
                          <td className="entry-print-class-cell">{exam.className}</td>
                          <td className="print-a4-num">{exam.students ? exam.students.length : 0}</td>
                          <td className="print-a4-num">{avg.toFixed(1)}%</td>
                          <td className="print-a4-num">{formatPrintGrade(clsGrading.classGrade)}</td>
                          <td className="print-a4-num">{clsGrading.aCount} ({clsGrading.aPct}%)</td>
                          <td className="print-a4-num">{clsGrading.mCount} ({clsGrading.mPct}%)</td>
                          <td className="print-a4-num">{clsGrading.wCount} ({clsGrading.wPct}%)</td>
                          <td className="entry-print-best-cell">{best ? `${best.name || '—'} (${best.pct || 0}%)` : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </PrintPortal>
          )}
        </div>
      )}

      {/* Manzil & Tajweed Analytical Mizan Report Modal */}
      <SubjectAnalysisModal
        isOpen={analysisModalConfig.isOpen}
        onClose={closeAnalysisModal}
        subjectKey={analysisModalConfig.subjectKey}
        students={meStudents?.data || []}
        className={meStudents?.clsName || ''}
        month={meMonth}
        year={meYear}
        madrasaName={activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}
      />

      {/* Printable Monthly Evaluation Entry Form (Blank or Filled) */}
      {printMeConfig && (
        <PrintPortal>
          <div className="monthly-eval-print-sheet" dir="rtl">
            <style>{`
              @page {
                size: A4 portrait;
                margin: 7mm 8mm;
              }
            `}</style>
            <div className="me-print-header">
              <div className="me-print-brand">
                {activeLogo ? (
                  <img src={activeLogo} alt={activeMadrasa?.name || ''} className="me-print-logo" />
                ) : null}
                <div className="me-print-title-block">
                  <h1>{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <p>ماہانہ جائزہ — نمبرات و مقدارِ خواندگی اندراج فارم</p>
                </div>
              </div>
              <div className="me-print-meta-right">
                <div className="me-print-badge">
                  {printMeConfig.mode === 'blank' ? 'خالی امتحانی فارم' : 'اندراج شدہ ریکارڈ'}
                </div>
                <div className="me-print-date">
                  تاریخ: {new Date().toLocaleDateString('ur-PK', { year: 'numeric', month: 'long', day: 'numeric' })}
                </div>
              </div>
            </div>

            <div className="me-print-info-grid">
              <div className="me-print-info-item">
                <span className="me-print-info-label">کلاس / شعبہ:</span>
                <span className="me-print-info-val">{printMeConfig.clsName}</span>
              </div>
              <div className="me-print-info-item">
                <span className="me-print-info-label">نگران استاد:</span>
                <span className="me-print-info-val">{printMeConfig.clsTeacher || '—'}</span>
              </div>
              <div className="me-print-info-item">
                <span className="me-print-info-label">ماہ و تعلیمی سال:</span>
                <span className="me-print-info-val">{printMeConfig.month} {printMeConfig.year}</span>
              </div>
              <div className="me-print-info-item">
                <span className="me-print-info-label">کل طلباء:</span>
                <span className="me-print-info-val">{printMeConfig.students.length}</span>
              </div>
            </div>

            <table className="me-print-table">
              <thead>
                <tr>
                  <th rowSpan="2" style={{ width: '4.5%' }}>نمبر</th>
                  <th rowSpan="2" style={{ width: '13.5%' }}>طالب علم</th>
                  <th rowSpan="2" style={{ width: '12.5%' }}>ولدیت</th>
                  <th colSpan="2" style={{ width: '11.5%' }}>خواندگی</th>
                  <th rowSpan="2" style={{ width: '5.5%' }}>حاضری<br/><span className="me-print-max">/ 10</span></th>
                  <th rowSpan="2" style={{ width: '5.5%' }}>منزل<br/><span className="me-print-max">/ 60</span></th>
                  <th rowSpan="2" style={{ width: '5.5%' }}>تجوید<br/><span className="me-print-max">/ 10</span></th>
                  <th rowSpan="2" style={{ width: '6%' }}>اسلامیات<br/><span className="me-print-max">/ 10</span></th>
                  <th rowSpan="2" style={{ width: '5.5%' }}>اعتماد<br/><span className="me-print-max">/ 10</span></th>
                  <th rowSpan="2" style={{ width: '6%' }}>کل<br/><span className="me-print-max">/ {ME_MAX_TOTAL}</span></th>
                  <th rowSpan="2" style={{ width: '24%' }}>کیفیت</th>
                </tr>
                <tr>
                  <th style={{ width: '5.75%' }}>پارہ نمبر</th>
                  <th style={{ width: '5.75%' }}>رکوع نمبر</th>
                </tr>
              </thead>
              <tbody>
                {printMeConfig.students.map((item, idx) => {
                  const isBlank = printMeConfig.mode === 'blank';
                  const fatherName = item.student?.admFatherName || item.student?.fatherName || item.student?.father_name || '—';
                  const showVal = (v) => (!isBlank && v !== '' && v !== null && v !== undefined) ? v : '';
                  return (
                    <tr key={item.student?.admRegNo || idx}>
                      <td>{item.student?.admRegNo || (idx + 1)}</td>
                      <td className="me-print-text-cell"><strong>{item.student?.name || '—'}</strong></td>
                      <td className="me-print-text-cell">{fatherName}</td>
                      <td>{showVal(item.para)}</td>
                      <td>{showVal(item.tarkoo)}</td>
                      <td>{showVal(item.attendance)}</td>
                      <td>{showVal(item.manzil)}</td>
                      <td>{showVal(item.tajweed)}</td>
                      <td>{showVal(item.islamiat)}</td>
                      <td>{showVal(item.itmaad)}</td>
                      <td><strong>{isBlank ? '' : item.total}</strong></td>
                      <td className="me-print-remarks-cell">{isBlank ? '' : (item.remarks || '')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="me-print-overall-report">
              <div className="me-print-overall-row me-print-overall-row-first">
                <span className="me-print-overall-title">مجموعی جائزہ رپورٹ:</span>
                <span className="me-print-overall-line"></span>
              </div>
              <div className="me-print-overall-row">
                <span className="me-print-overall-line"></span>
              </div>
              <div className="me-print-overall-row">
                <span className="me-print-overall-line"></span>
              </div>
              <div className="me-print-overall-row">
                <span className="me-print-overall-line"></span>
              </div>
            </div>

            <div className="me-print-signatures">
              <div className="me-print-sig-col">
                <div className="me-print-sig-line"></div>
                <div className="me-print-sig-title">نگران استاد</div>
              </div>
              <div className="me-print-sig-col">
                <div className="me-print-sig-line"></div>
                <div className="me-print-sig-title">ممتحن / ناظمِ تعلیمات</div>
              </div>
              <div className="me-print-sig-col">
                <div className="me-print-sig-line"></div>
                <div className="me-print-sig-title">مہتمم</div>
              </div>
            </div>
          </div>
        </PrintPortal>
      )}

    </div>
  );
}
