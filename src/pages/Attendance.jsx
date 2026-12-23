import React, { useState, useEffect, useRef } from 'react';
import { useMadrasa } from '../context/MadrasaContext';
import { usePlanFeatureAccess, resolveFeatureTab } from '../hooks/usePlanFeatureAccess';
import PlanLockedPage from '../components/PlanLockedPage';
import PlanAccessLoading from '../components/PlanAccessLoading';
import { supabase, isValidUUID } from '../lib/supabaseClient';
import { fetchPayrollSettings, fetchHolidays } from '../lib/payrollApi';
import { DEFAULT_CLASSES } from '../constants/defaults';
import { mapSupabaseToUi as mapStudentToUi } from './Admissions';
import {
  normalizeStaffAttendanceStatus,
  formatTimeForUi,
  getMinutesDifference,
  calculateLateMinutes,
  calculateEarlyLeaveMinutes,
  mapStaffAttendanceRowToUi,
  mapStaffAttendanceRowsToDict,
  mapUiToStaffAttendancePayload,
  derivePendingDate,
  getStaffAttendanceStatusLabelUrdu,
  calculateStaffAttendanceCounts,
  checkStaffHolidayStatus,
  WEEKDAY_NAMES_URDU
} from '../utils/StaffAttendanceMappers';
import PrintPortal from '../components/PrintPortal';
import useA4PrintPortal from '../utils/useA4PrintPortal';
import './Entry.css';
import './AttendancePrint.css';

const ATTENDANCE_VIEWS = [
  { id: 'class', label: 'اندراج کلاس', featureKey: 'attendance' },
  { id: 'individual', label: 'اندراج انفرادی طالب علم', featureKey: 'attendance' },
  { id: 'studentreport', label: 'طالب علم کی رپورٹ', featureKey: 'attendance' },
  { id: 'classreport', label: 'کلاس رپورٹ', featureKey: 'attendance' },
  { id: 'summary', label: 'خلاصہ رپورٹ', featureKey: 'attendance.summary' },
  { id: 'staff', label: 'عملے کی حاضری', featureKey: 'attendance.staff' }
];

const UUID_VALUE_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sanitizePrintText = (val) => {
  if (val === null || val === undefined) return '—';
  const s = String(val).trim();
  if (!s || UUID_VALUE_REGEX.test(s)) return '—';
  return s;
};

const formatAttPrintDate = (val) => {
  const s = sanitizePrintText(val);
  if (s === '—') return '—';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  return s;
};

// --- Normalization and Helper Functions ---
export const normalizeAttendanceStatus = (status) => {
  if (!status) return 'present';
  const s = String(status).trim().toLowerCase();
  if (s === 'present' || s === 'p' || s === 'حاضر') return 'present';
  if (s === 'absent' || s === 'a' || s === 'غیر حاضر') return 'absent';
  if (s === 'leave' || s === 'l' || s === 'e' || s === 'رخصت' || s === 'معذور') return 'leave';
  if (s === 'late' || s === 'lt' || s === 'لیٹ') return 'late';
  return 'present';
};

export const getStatusLabelUrdu = (status) => {
  const norm = normalizeAttendanceStatus(status);
  switch (norm) {
    case 'present': return 'حاضر';
    case 'absent': return 'غیر حاضر';
    case 'leave': return 'رخصت';
    case 'late': return 'لیٹ';
    default: return 'حاضر';
  }
};

export const getStatusShortCode = (status) => {
  const norm = normalizeAttendanceStatus(status);
  switch (norm) {
    case 'present': return 'P';
    case 'absent': return 'A';
    case 'leave': return 'L';
    case 'late': return 'LT';
    default: return 'P';
  }
};

export const getStatusBadgeStyle = (status) => {
  const norm = normalizeAttendanceStatus(status);
  switch (norm) {
    case 'present': return { bg: '#f0fdf4', border: '#bbf7d0', color: '#15803d' };
    case 'absent': return { bg: '#fff5f5', border: '#fecaca', color: '#dc2626' };
    case 'leave': return { bg: '#f0f9ff', border: '#bae6fd', color: '#0284c7' };
    case 'late': return { bg: '#fefce8', border: '#fde68a', color: '#b45309' };
    default: return { bg: '#f0fdf4', border: '#bbf7d0', color: '#15803d' };
  }
};

export const mapSupabaseToUi = (row, studentLookup = {}) => {
  if (!row) return null;
  const student = row.students || (row.student_id ? studentLookup[row.student_id] : null) || {};
  const studentRollNo = student.roll_number || student.admRegNo || row.student_roll_no || '';
  const studentName = student.name || row.student_name || '';
  const studentFather = student.father_name || student.admFatherName || row.student_father || '';
  const classId = student.class_id || student.admClass || row.class_id || '';
  const status = normalizeAttendanceStatus(row.status);

  return {
    id: row.id,
    studentId: studentRollNo || row.student_id || '',
    studentUuid: row.student_id || '',
    studentName: studentName,
    studentFather: studentFather,
    classId: classId,
    date: row.date,
    status: status,
    statusUrdu: getStatusLabelUrdu(status),
    shortCode: getStatusShortCode(status),
    remarks: row.remarks || '',
    created_at: row.created_at,
    updated_at: row.updated_at
  };
};

export const mapUiToSupabase = (data, madrasaId) => {
  return {
    madrasa_id: madrasaId || data.madrasa_id || null,
    student_id: data.studentUuid || data.student_id || null,
    date: data.date,
    status: normalizeAttendanceStatus(data.status),
    remarks: data.remarks || null
  };
};

export {
  normalizeStaffAttendanceStatus,
  formatTimeForUi,
  calculateLateMinutes,
  calculateEarlyLeaveMinutes,
  mapStaffAttendanceRowToUi,
  mapStaffAttendanceRowsToDict,
  mapUiToStaffAttendancePayload,
  derivePendingDate,
  getStaffAttendanceStatusLabelUrdu,
  calculateStaffAttendanceCounts
};

export default function Attendance() {
  const {
    activeMadrasa,
    activeMadrasaId,
    loadMadrasaData,
    saveMadrasaData,
    fetchStudentsFromSupabase,
    fetchClassesFromSupabase,
    fetchStudentAttendanceFromSupabase,
    saveStudentAttendanceToSupabase,
    fetchStaffFromSupabase,
    fetchStaffAttendanceFromSupabase,
    upsertStaffAttendanceCheckIn,
    upsertStaffAttendanceCheckOut,
    fetchStaffAttendancePendingDate,
    classesList: contextClassesList,
    setClassesList: setContextClassesList
  } = useMadrasa();

  const [records, setRecords] = useState([]);
  const [classesList, setClassesList] = useState(() => (
    contextClassesList && contextClassesList.length > 0 ? contextClassesList : []
  ));
  
  const [dailyAttendance, setDailyAttendance] = useState({});
  const [attendance, setAttendance] = useState({});
  const [studentAttendanceList, setStudentAttendanceList] = useState([]);
  
  const [staffProfiles, setStaffProfiles] = useState([]);
  const [staffAttendance, setStaffAttendance] = useState({});
  const [staffPendingDate, setStaffPendingDate] = useState(null);

  const { loading: accessLoading, accessFor } = usePlanFeatureAccess();
  const [activeView, setActiveView] = useState('class'); 
  // views: class, individual, studentreport, classreport, summary, staff
  const visibleAttendanceViews = ATTENDANCE_VIEWS.filter((view) => accessFor(view.featureKey).status !== 'hidden');
  const currentView = resolveFeatureTab(ATTENDANCE_VIEWS, activeView, accessFor);
  const currentViewDef = ATTENDANCE_VIEWS.find((view) => view.id === currentView);
  const currentViewAccess = currentViewDef ? accessFor(currentViewDef.featureKey) : { status: 'hidden', message: '' };
  
  const [showHistory, setShowHistory] = useState(false);

  // Synchronize classes with central MadrasaContext
  useEffect(() => {
    if (contextClassesList && Array.isArray(contextClassesList) && contextClassesList.length > 0) {
      setClassesList(contextClassesList);
    }
  }, [contextClassesList]);

  // Initial load
  useEffect(() => {
    let isMounted = true;

    const loadInitialData = async () => {
      if (isMounted) {
        if (!isValidUUID(activeMadrasaId)) {
          const d = loadMadrasaData('hf_records_v1', activeMadrasaId) || {};
          const localClassesData = loadMadrasaData('hf_classes_v1', activeMadrasaId) || {};
          const localAttList = loadMadrasaData('hf_student_attendance_v1', activeMadrasaId) || [];
          const localStaffAtt = loadMadrasaData('hf_staff_attendance_v1', activeMadrasaId) || [];
          
          setRecords(d.records || []);
          const initialClasses = (contextClassesList && contextClassesList.length > 0)
            ? contextClassesList
            : (localClassesData.classes && localClassesData.classes.length > 0
              ? localClassesData.classes
              : (d.classes && d.classes.length > 0 ? d.classes : DEFAULT_CLASSES));
          setClassesList(initialClasses);
          setDailyAttendance(d.dailyAttendance || {});
          setAttendance(d.attendance || {});
          setStudentAttendanceList(localAttList);
          setStaffProfiles(d.staffProfiles || []);
          if (localStaffAtt.length > 0) {
            setStaffAttendance(mapStaffAttendanceRowsToDict(localStaffAtt, d.staffProfiles || []));
          } else {
            setStaffAttendance(d.staffAttendance || {});
          }
          if (d.staffAttendanceFlow?.checkInSaved && !d.staffAttendanceFlow?.checkOutSaved && d.staffAttendanceFlow?.pendingDate) {
            setStaffPendingDate(d.staffAttendanceFlow.pendingDate);
          }
        } else {
          setRecords([]);
          const cachedClasses = loadMadrasaData('hf_classes_v1', activeMadrasaId)?.classes || [];
          setClassesList(cachedClasses);
          setStaffProfiles([]);
          setStudentAttendanceList([]);
          setStaffAttendance({});
          setStaffPendingDate(null);
        }
      }

      try {
        const [stdData, clsData, attData, staffData, staffAttData, pendingDateData] = await Promise.all([
          fetchStudentsFromSupabase(activeMadrasaId).catch(() => null),
          fetchClassesFromSupabase(activeMadrasaId).catch(() => null),
          fetchStudentAttendanceFromSupabase({}, activeMadrasaId).catch(() => null),
          fetchStaffFromSupabase(activeMadrasaId).catch(() => null),
          fetchStaffAttendanceFromSupabase(activeMadrasaId).catch(() => null),
          fetchStaffAttendancePendingDate(activeMadrasaId).catch(() => null)
        ]);

        if (isMounted) {
          if (stdData && stdData.length > 0) {
            setRecords(stdData.map(s => mapStudentToUi(s)));
          }
          if (clsData && Array.isArray(clsData) && clsData.length > 0) {
            setClassesList(clsData);
            if (setContextClassesList) setContextClassesList(clsData);
          }
          if (attData && attData.length > 0) {
            setStudentAttendanceList(attData);
          }
          if (staffData && staffData.length > 0) {
            setStaffProfiles(staffData);
          }
          if (staffAttData && staffAttData.length > 0) {
            setStaffAttendance(mapStaffAttendanceRowsToDict(staffAttData, staffData || []));
          }
          if (pendingDateData) {
            setStaffPendingDate(pendingDateData);
          }
        }
      } catch (err) {
        console.warn('Initial data load warning:', err);
      }
    };

    loadInitialData();
    return () => { isMounted = false; };
  }, [activeMadrasaId]);

  // Refresh staff attendance and lock state when activeView switches to 'staff'
  useEffect(() => {
    let isMounted = true;
    if (currentView === 'staff' && currentViewAccess.status === 'open') {
      const loadStaffData = async () => {
        try {
          const [staffData, staffAttData, pendingDateData] = await Promise.all([
            fetchStaffFromSupabase(activeMadrasaId).catch(() => null),
            fetchStaffAttendanceFromSupabase(activeMadrasaId).catch(() => null),
            fetchStaffAttendancePendingDate(activeMadrasaId).catch(() => null)
          ]);

          if (!isMounted) return;

          if (staffData && staffData.length > 0) {
            setStaffProfiles(staffData);
          }
          if (staffAttData) {
            setStaffAttendance(mapStaffAttendanceRowsToDict(staffAttData, staffData || staffProfiles));
          }
          setStaffPendingDate(pendingDateData || null);
        } catch (e) {
          console.warn('Error refreshing staff attendance in view:', e);
        }
      };

      loadStaffData();
    }
    return () => { isMounted = false; };
  }, [currentView, currentViewAccess.status, activeMadrasaId]);

  const updateLocalStorage = (updates) => {
    const d = loadMadrasaData('hf_records_v1') || {};
    Object.assign(d, updates);
    saveMadrasaData('hf_records_v1', d);
    
    if (updates.dailyAttendance) setDailyAttendance(updates.dailyAttendance);
    if (updates.attendance) setAttendance(updates.attendance);
    if (updates.staffAttendance) setStaffAttendance(updates.staffAttendance);
  };

  // Switch View
  const [srFrom, setSrFrom] = useState('');
  const [srTo, setSrTo] = useState('');
  const [crMonth, setCrMonth] = useState('');
  const [sumMonth, setSumMonth] = useState('');

  const switchView = (view) => {
    if (accessLoading) return;
    const target = ATTENDANCE_VIEWS.find((item) => item.id === view);
    if (!target || accessFor(target.featureKey).status === 'hidden') return;
    setActiveView(view);
    setShowHistory(false);
    setSrPrintNotice(null);
    setCrPrintNotice(null);
    
    const now = new Date();
    if (view === 'studentreport') {
      if (!srFrom) setSrFrom(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
      if (!srTo) setSrTo(now.toISOString().slice(0, 10));
    }
    if (view === 'classreport' && !crMonth) setCrMonth(now.toISOString().slice(0, 7));
    if (view === 'summary' && !sumMonth) setSumMonth(now.toISOString().slice(0, 7));
  };

  // --- View: class (student bulk) ---
  const [studentAttDate, setStudentAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [studentAttClass, setStudentAttClass] = useState('');
  const [studentAttFormData, setStudentAttFormData] = useState(null);
  const [isSavingBulk, setIsSavingBulk] = useState(false);

  const selectedClsObj = classesList.find(c => c.id === studentAttClass || c.name === studentAttClass || c.class_name === studentAttClass);
  const studentsInClass = records.filter(r =>
    (r.isAdmissionProfile || r.roll_number) &&
    (r.admClass === studentAttClass || r.class_id === studentAttClass || r.classId === studentAttClass || (selectedClsObj && (r.admClass === selectedClsObj.name || r.admClass === selectedClsObj.class_name || r.admClass === selectedClsObj.id))) &&
    !r.isWithdrawn && r.status !== 'left' && r.status !== 'withdrawn'
  );

  useEffect(() => {
    let isMounted = true;
    if (currentView === 'class' && currentViewAccess.status === 'open' && studentAttDate && studentAttClass) {
      const fetchClassDayAtt = async () => {
        let dayRecords = [];
        try {
          dayRecords = await fetchStudentAttendanceFromSupabase({ date: studentAttDate }, activeMadrasaId);
        } catch (e) {
          dayRecords = studentAttendanceList.filter(a => a.date === studentAttDate);
        }

        if (!isMounted) return;

        const attMapByStudentId = {};
        (dayRecords || []).forEach(row => {
          if (row.student_id) {
            attMapByStudentId[row.student_id] = row;
          }
        });

        // Also check legacy dailyAttendance map
        const legacyData = (dailyAttendance[studentAttClass] && dailyAttendance[studentAttClass][studentAttDate]) || {};

        const initialForm = {};
        studentsInClass.forEach(s => {
          const sKey = s.id || s.admRegNo;
          const matchedSupabase = attMapByStudentId[s.id];
          const matchedLegacy = legacyData[s.admRegNo] || legacyData[s.id];

          let status = 'present';
          let remarks = '';

          if (matchedSupabase) {
            status = normalizeAttendanceStatus(matchedSupabase.status);
            remarks = matchedSupabase.remarks || '';
          } else if (matchedLegacy) {
            status = normalizeAttendanceStatus(matchedLegacy.status || matchedLegacy);
            remarks = matchedLegacy.remarks || '';
          }

          initialForm[sKey] = { status, remarks };
        });

        setStudentAttFormData(initialForm);
      };

      fetchClassDayAtt();
    } else {
      setStudentAttFormData(null);
    }

    return () => { isMounted = false; };
  }, [currentView, currentViewAccess.status, studentAttDate, studentAttClass, records, dailyAttendance]);

  const handleStudentAttChange = (studentKey, field, value) => {
    setStudentAttFormData(prev => ({
      ...prev,
      [studentKey]: { ...prev[studentKey], [field]: value }
    }));
  };

  const saveStudentAttendance = async () => {
    if (!studentAttDate || !studentAttClass) return;
    if (!studentAttFormData || studentsInClass.length === 0) return;

    setIsSavingBulk(true);
    try {
      const payloadToSave = studentsInClass.map(s => {
        const sKey = s.id || s.admRegNo;
        const form = studentAttFormData[sKey] || { status: 'present', remarks: '' };
        return {
          student_id: s.id,
          studentUuid: s.id,
          date: studentAttDate,
          status: normalizeAttendanceStatus(form.status),
          remarks: form.remarks || ''
        };
      });

      const savedRows = await saveStudentAttendanceToSupabase(payloadToSave, activeMadrasaId);

      // Update studentAttendanceList in state
      setStudentAttendanceList(prev => {
        const map = new Map();
        prev.forEach(item => map.set(`${item.student_id}_${item.date}`, item));
        (savedRows || []).forEach(item => map.set(`${item.student_id}_${item.date}`, item));
        return Array.from(map.values());
      });

      // Update legacy dailyAttendance & attendance map for compatibility
      const updatedDailyAtt = JSON.parse(JSON.stringify(dailyAttendance));
      if (!updatedDailyAtt[studentAttClass]) updatedDailyAtt[studentAttClass] = {};
      updatedDailyAtt[studentAttClass][studentAttDate] = studentAttFormData;

      const updatedAtt = JSON.parse(JSON.stringify(attendance));
      if (!updatedAtt[studentAttDate]) updatedAtt[studentAttDate] = {};
      studentsInClass.forEach(s => {
        const sKey = s.id || s.admRegNo;
        const st = studentAttFormData[sKey]?.status || 'present';
        updatedAtt[studentAttDate][s.admRegNo || s.id] = getStatusShortCode(st);
      });

      updateLocalStorage({ dailyAttendance: updatedDailyAtt, attendance: updatedAtt });

      alert("حاضری کامیابی سے محفوظ ہو گئی۔");
      setShowHistory(true);
    } catch (err) {
      console.error('Error saving student attendance:', err);
      alert('حاضری محفوظ کرتے ہوئے خرابی پیش آئی: ' + (err.message || 'سرور ایرر'));
    } finally {
      setIsSavingBulk(false);
    }
  };

  // --- View: individual ---
  const [indAttDate, setIndAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [indAttRegNo, setIndAttRegNo] = useState('');
  const [indAttStatus, setIndAttStatus] = useState('present');
  const [indAttRemarks, setIndAttRemarks] = useState('');
  const [indAttStudent, setIndAttStudent] = useState(null);
  const [indAttMsg, setIndAttMsg] = useState('');
  const [isSavingInd, setIsSavingInd] = useState(false);

  const searchIndividualStudent = () => {
    const id = indAttRegNo.trim();
    if (!id) { alert('رجسٹریشن نمبر درج کریں'); return; }
    
    const s = records.find(r =>
      (r.isAdmissionProfile || r.roll_number) &&
      (String(r.admRegNo).trim() === id || String(r.roll_number).trim() === id || String(r.id).trim() === id)
    );

    if (!s) {
      alert('کوئی طالب علم نہیں ملا');
      setIndAttStudent(null);
      return;
    }

    setIndAttStudent(s);
    setIndAttMsg('');
    if (!indAttDate) setIndAttDate(new Date().toISOString().slice(0, 10));

    // Check existing attendance on this date for this student
    const existing = studentAttendanceList.find(a => a.student_id === s.id && a.date === indAttDate) ||
      (attendance[indAttDate] ? { status: attendance[indAttDate][s.admRegNo || s.id] } : null);

    if (existing) {
      setIndAttStatus(normalizeAttendanceStatus(existing.status));
      setIndAttRemarks(existing.remarks || '');
    } else {
      setIndAttStatus('present');
      setIndAttRemarks('');
    }
  };

  const saveIndividualAttendance = async () => {
    if (!indAttStudent || !indAttDate) {
      alert('تاریخ اور طالب علم کا انتخاب ضروری ہے');
      return;
    }

    setIsSavingInd(true);
    try {
      const rec = {
        student_id: indAttStudent.id,
        studentUuid: indAttStudent.id,
        date: indAttDate,
        status: normalizeAttendanceStatus(indAttStatus),
        remarks: indAttRemarks || ''
      };

      const savedRows = await saveStudentAttendanceToSupabase([rec], activeMadrasaId);

      setStudentAttendanceList(prev => {
        const map = new Map();
        prev.forEach(item => map.set(`${item.student_id}_${item.date}`, item));
        (savedRows || []).forEach(item => map.set(`${item.student_id}_${item.date}`, item));
        return Array.from(map.values());
      });

      // Update legacy attendance map
      const updatedAtt = JSON.parse(JSON.stringify(attendance));
      if (!updatedAtt[indAttDate]) updatedAtt[indAttDate] = {};
      updatedAtt[indAttDate][indAttStudent.admRegNo || indAttStudent.id] = getStatusShortCode(indAttStatus);
      updateLocalStorage({ attendance: updatedAtt });

      const urduLabel = getStatusLabelUrdu(indAttStatus);
      setIndAttMsg(`محفوظ ہو گیا — ${indAttStudent.name} (${indAttStudent.admRegNo || indAttStudent.roll_number || indAttStudent.id}) کی حاضری ${indAttDate} کو "${urduLabel}" درج ہوئی۔`);
      setShowHistory(true);
    } catch (err) {
      console.error('Error saving individual attendance:', err);
      alert('حاضری محفوظ کرتے ہوئے خرابی پیش آئی: ' + (err.message || 'سرور ایرر'));
    } finally {
      setIsSavingInd(false);
    }
  };

  // --- View: studentreport ---
  const [srId, setSrId] = useState('');
  const [srResult, setSrResult] = useState(null);
  const [loadingSr, setLoadingSr] = useState(false);
  const [srPrintData, setSrPrintData] = useState(null);
  const [srPrintNotice, setSrPrintNotice] = useState(null);
  const {
    isPrinting: isPrintingStudentAtt,
    startPrint: startStudentAttPrint
  } = useA4PrintPortal('printing-attendance-student', 'portrait');
  
  const handleGenerateStudentAttReport = async (options = {}) => {
    const silent = Boolean(options && options.silent === true);
    const id = srId.trim();
    if (!id || !srFrom || !srTo) {
      if (!silent) alert('تمام فیلڈز بھریں (رجسٹریشن نمبر، شروع تاریخ، اختتام تاریخ)');
      return null;
    }

    const student = records.find(r =>
      (r.isAdmissionProfile || r.roll_number) &&
      (String(r.admRegNo).trim() === id || String(r.roll_number).trim() === id || String(r.id).trim() === id)
    );

    if (!student) {
      setSrResult(<div className="empty-dashboard-state">طالب علم نہیں ملا</div>);
      setSrPrintData(null);
      return null;
    }

    setLoadingSr(true);
    try {
      let attRows = [];
      try {
        attRows = await fetchStudentAttendanceFromSupabase({
          studentId: student.id,
          startDate: srFrom,
          endDate: srTo
        }, activeMadrasaId);
      } catch (e) {
        attRows = studentAttendanceList.filter(a =>
          a.student_id === student.id && a.date >= srFrom && a.date <= srTo
        );
      }

      // Build date mapping for quick lookup
      const attByDate = {};
      (attRows || []).forEach(row => {
        attByDate[row.date] = row;
      });

      // Also merge legacy attendance data
      const fromD = new Date(srFrom);
      const toD = new Date(srTo);
      let rows = [], P = 0, A = 0, L = 0, Late = 0;

      for (let d = new Date(fromD); d <= toD; d.setDate(d.getDate() + 1)) {
        const key = d.toISOString().slice(0, 10);
        let rowStatus = null;
        let remarks = '';

        if (attByDate[key]) {
          rowStatus = normalizeAttendanceStatus(attByDate[key].status);
          remarks = attByDate[key].remarks || '';
        } else if (attendance[key] && (attendance[key][student.admRegNo] || attendance[key][student.id])) {
          const raw = attendance[key][student.admRegNo] || attendance[key][student.id];
          rowStatus = normalizeAttendanceStatus(raw);
        }

        if (rowStatus) {
          rows.push({ date: key, status: rowStatus, remarks });
          if (rowStatus === 'present') P++;
          else if (rowStatus === 'absent') A++;
          else if (rowStatus === 'leave') L++;
          else if (rowStatus === 'late') Late++;
        }
      }

      const total = P + A + L + Late;
      const pct = total ? Math.round((P / total) * 100) : 0;

      setSrResult(
        <div id="studentAttReportArea">
          <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: "12px", padding: "20px", marginTop: "14px" }}>
            <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
              <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--accent)" }}>حاضری رپورٹ</div>
              <div style={{ fontWeight: 700, fontSize: "1.1rem" }}>{student.name}</div>
              <div style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                والد: {student.admFatherName || student.father_name || '—'} | رجسٹریشن نمبر: {student.admRegNo || student.roll_number || student.id}
              </div>
              <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "4px" }}>{srFrom} تا {srTo}</div>
            </div>
            
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px", justifyContent: "center" }}>
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "10px 16px", textAlign: "center", minWidth: "75px" }}>
                <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#15803d" }}>{P}</div>
                <div style={{ fontSize: "0.8rem", color: "#15803d", fontWeight: 700 }}>حاضر (P)</div>
              </div>
              <div style={{ background: "#fff5f5", border: "1px solid #fecaca", borderRadius: "8px", padding: "10px 16px", textAlign: "center", minWidth: "75px" }}>
                <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#dc2626" }}>{A}</div>
                <div style={{ fontSize: "0.8rem", color: "#dc2626", fontWeight: 700 }}>غیر حاضر (A)</div>
              </div>
              <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "8px", padding: "10px 16px", textAlign: "center", minWidth: "75px" }}>
                <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#0284c7" }}>{L}</div>
                <div style={{ fontSize: "0.8rem", color: "#0284c7", fontWeight: 700 }}>رخصت (L)</div>
              </div>
              <div style={{ background: "#fefce8", border: "1px solid #fde68a", borderRadius: "8px", padding: "10px 16px", textAlign: "center", minWidth: "75px" }}>
                <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#b45309" }}>{Late}</div>
                <div style={{ fontSize: "0.8rem", color: "#b45309", fontWeight: 700 }}>لیٹ (LT)</div>
              </div>
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px 16px", textAlign: "center", minWidth: "75px" }}>
                <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#334155" }}>{pct}%</div>
                <div style={{ fontSize: "0.8rem", color: "#334155", fontWeight: 700 }}>حاضری فیصد</div>
              </div>
            </div>

            {rows.length > 0 ? (
              <div className="table-responsive">
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                  <thead>
                    <tr style={{ background: "var(--accent)", color: "#fff" }}>
                      <th style={{ padding: "8px" }}>تاریخ</th>
                      <th style={{ padding: "8px" }}>کیفیت (حاضری)</th>
                      <th style={{ padding: "8px" }}>ریمارکس</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const badge = getStatusBadgeStyle(r.status);
                      const label = getStatusLabelUrdu(r.status);
                      return (
                        <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                          <td style={{ padding: "8px", textAlign: "center" }}>{r.date}</td>
                          <td style={{ padding: "8px", textAlign: "center" }}>
                            <span style={{
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                              borderRadius: "6px",
                              padding: "3px 10px",
                              fontWeight: 700,
                              fontSize: "0.85rem"
                            }}>
                              {label}
                            </span>
                          </td>
                          <td style={{ padding: "8px", textAlign: "center", color: "#666" }}>{r.remarks || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-dashboard-state">اس مدت میں کوئی ریکارڈ نہیں</div>
            )}
          </div>
        </div>
      );
      if (rows.length > 0) {
        const payload = {
          searchId: id,
          student,
          from: srFrom,
          to: srTo,
          rows,
          P,
          A,
          L,
          Late,
          pct
        };
        setSrPrintData(payload);
        setSrPrintNotice(null);
        return payload;
      }
      setSrPrintData(null);
      return null;
    } catch (err) {
      console.error('Error generating student attendance report:', err);
      setSrResult(<div className="empty-dashboard-state">رپورٹ لوڈ کرنے میں خرابی: {err.message}</div>);
      setSrPrintData(null);
      return null;
    } finally {
      setLoadingSr(false);
    }
  };

  const handlePrintStudentAttReport = async () => {
    setSrPrintNotice(null);
    const id = srId.trim();
    if (!id || !srFrom || !srTo) {
      setSrPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم رجسٹریشن نمبر، شروع تاریخ اور اختتام تاریخ درج کریں۔');
      return;
    }
    const targetData = await handleGenerateStudentAttReport({ silent: true });
    if (!targetData || !Array.isArray(targetData.rows) || targetData.rows.length === 0) {
      setSrPrintNotice('اس طالب علم کے لیے اس مدت میں حاضری کا کوئی ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    startStudentAttPrint();
  };

  // --- View: classreport ---
  const [crClass, setCrClass] = useState('');
  const [crResult, setCrResult] = useState(null);
  const [loadingCr, setLoadingCr] = useState(false);
  const [crPrintData, setCrPrintData] = useState(null);
  const [crPrintNotice, setCrPrintNotice] = useState(null);
  const {
    isPrinting: isPrintingClassAtt,
    startPrint: startClassAttPrint
  } = useA4PrintPortal('printing-attendance-class', 'portrait');

  const handleGenerateClassAttReport = async (options = {}) => {
    const silent = Boolean(options && options.silent === true);
    if (!crClass || !crMonth) {
      if (!silent) alert('کلاس اور مہینہ منتخب کریں');
      return null;
    }

    const cls = classesList.find(c => c.id === crClass);
    const students = records.filter(r =>
      (r.isAdmissionProfile || r.roll_number) &&
      (r.classId === crClass || r.class_id === crClass || r.admClass === crClass) &&
      r.status !== 'left' && !r.isWithdrawn
    );

    if (!students.length) {
      setCrResult(<div className="empty-dashboard-state">اس کلاس میں کوئی طالب علم نہیں</div>);
      setCrPrintData(null);
      return null;
    }

    setLoadingCr(true);
    try {
      const [yr, mo] = crMonth.split('-').map(Number);
      const daysInMonth = new Date(yr, mo, 0).getDate();

      let monthRecords = [];
      try {
        monthRecords = await fetchStudentAttendanceFromSupabase({ month: crMonth }, activeMadrasaId);
      } catch (e) {
        monthRecords = studentAttendanceList.filter(a => a.date && a.date.startsWith(crMonth));
      }

      // Map: `${student_id}_${date}` -> record
      const attMap = new Map();
      (monthRecords || []).forEach(row => {
        if (row.student_id && row.date) {
          attMap.set(`${row.student_id}_${row.date}`, row);
        }
      });

      const rows = students.map(s => {
        let P = 0, A = 0, L = 0, Late = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const dayStr = String(d).padStart(2, '0');
          const dateKey = `${yr}-${String(mo).padStart(2, '0')}-${dayStr}`;

          let st = null;
          const supRec = attMap.get(`${s.id}_${dateKey}`);
          if (supRec) {
            st = normalizeAttendanceStatus(supRec.status);
          } else if (attendance[dateKey] && (attendance[dateKey][s.admRegNo] || attendance[dateKey][s.id])) {
            const raw = attendance[dateKey][s.admRegNo] || attendance[dateKey][s.id];
            st = normalizeAttendanceStatus(raw);
          }

          if (st === 'present') P++;
          else if (st === 'absent') A++;
          else if (st === 'leave') L++;
          else if (st === 'late') Late++;
        }

        const total = P + A + L + Late;
        const pct = total ? Math.round((P / total) * 100) : 0;
        return { ...s, P, A, L, Late, pct };
      });

      setCrResult(
        <div id="classAttReportArea">
          <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: "12px", padding: "20px", marginTop: "14px" }}>
            <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
              <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--accent)" }}>کلاس حاضری رپورٹ</div>
              <div style={{ fontSize: "1rem", color: "var(--muted)" }}>{cls?.name || cls?.className || cls?.id || ''} — {crMonth}</div>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ background: "var(--accent)", color: "#fff" }}>
                    <th style={{ padding: "8px" }}>نام طالب علم</th>
                    <th style={{ padding: "8px" }}>رجسٹریشن / ID</th>
                    <th style={{ padding: "8px", color: "#86efac" }}>P (حاضر)</th>
                    <th style={{ padding: "8px", color: "#fca5a5" }}>A (غیر حاضر)</th>
                    <th style={{ padding: "8px", color: "#bae6fd" }}>L (رخصت)</th>
                    <th style={{ padding: "8px", color: "#fde68a" }}>LT (لیٹ)</th>
                    <th style={{ padding: "8px" }}>% حاضری</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id || r.admRegNo} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "8px", textAlign: "right", fontWeight: 700 }}>{r.name || '—'}</td>
                      <td style={{ padding: "8px", textAlign: "center" }}>{r.admRegNo || r.roll_number || r.id}</td>
                      <td style={{ padding: "8px", textAlign: "center", color: "#15803d", fontWeight: 700 }}>{r.P}</td>
                      <td style={{ padding: "8px", textAlign: "center", color: "#dc2626", fontWeight: 700 }}>{r.A}</td>
                      <td style={{ padding: "8px", textAlign: "center", color: "#0284c7", fontWeight: 700 }}>{r.L}</td>
                      <td style={{ padding: "8px", textAlign: "center", color: "#b45309", fontWeight: 700 }}>{r.Late}</td>
                      <td style={{
                        padding: "8px",
                        textAlign: "center",
                        fontWeight: 800,
                        color: r.pct >= 75 ? '#15803d' : r.pct >= 50 ? '#b45309' : '#dc2626'
                      }}>
                        {r.pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
      const classTitle = sanitizePrintText(cls?.name || cls?.class_name || cls?.className || cls?.id || '');
      const payload = {
        classId: crClass,
        classTitle,
        month: crMonth,
        rows
      };
      setCrPrintData(payload);
      setCrPrintNotice(null);
      return payload;
    } catch (err) {
      console.error('Error generating class report:', err);
      setCrResult(<div className="empty-dashboard-state">رپورٹ لوڈ کرنے میں خرابی: {err.message}</div>);
      setCrPrintData(null);
      return null;
    } finally {
      setLoadingCr(false);
    }
  };

  const handlePrintClassAttReport = async () => {
    setCrPrintNotice(null);
    if (!crClass || !crMonth) {
      setCrPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم کلاس اور مہینہ منتخب کریں۔');
      return;
    }
    const targetData = await handleGenerateClassAttReport({ silent: true });
    if (!targetData || !Array.isArray(targetData.rows) || targetData.rows.length === 0) {
      setCrPrintNotice('اس کلاس اور مہینے کے لیے حاضری کا کوئی ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    startClassAttPrint();
  };

  // --- View: summary ---
  const [sumResult, setSumResult] = useState(null);
  const [loadingSum, setLoadingSum] = useState(false);

  const handleGenerateAttSummary = async () => {
    if (!sumMonth) {
      alert('مہینہ منتخب کریں');
      return;
    }

    if (!classesList.length) {
      setSumResult(<div className="empty-dashboard-state">کوئی کلاس موجود نہیں</div>);
      return;
    }

    setLoadingSum(true);
    try {
      const [yr, mo] = sumMonth.split('-').map(Number);
      const days = new Date(yr, mo, 0).getDate();

      let monthRecords = [];
      try {
        monthRecords = await fetchStudentAttendanceFromSupabase({ month: sumMonth }, activeMadrasaId);
      } catch (e) {
        monthRecords = studentAttendanceList.filter(a => a.date && a.date.startsWith(sumMonth));
      }

      const attMap = new Map();
      (monthRecords || []).forEach(row => {
        if (row.student_id && row.date) {
          attMap.set(`${row.student_id}_${row.date}`, row);
        }
      });

      const rows = classesList.map(cls => {
        const students = records.filter(r =>
          (r.isAdmissionProfile || r.roll_number) &&
          (r.classId === cls.id || r.class_id === cls.id || r.admClass === cls.id) &&
          r.status !== 'left' && !r.isWithdrawn
        );

        let totalP = 0, totalA = 0, totalL = 0, totalLate = 0, totalDays = 0;

        students.forEach(s => {
          for (let d = 1; d <= days; d++) {
            const dayStr = String(d).padStart(2, '0');
            const dateKey = `${yr}-${String(mo).padStart(2, '0')}-${dayStr}`;

            let st = null;
            const supRec = attMap.get(`${s.id}_${dateKey}`);
            if (supRec) {
              st = normalizeAttendanceStatus(supRec.status);
            } else if (attendance[dateKey] && (attendance[dateKey][s.admRegNo] || attendance[dateKey][s.id])) {
              const raw = attendance[dateKey][s.admRegNo] || attendance[dateKey][s.id];
              st = normalizeAttendanceStatus(raw);
            }

            if (st) {
              totalDays++;
              if (st === 'present') totalP++;
              else if (st === 'absent') totalA++;
              else if (st === 'leave') totalL++;
              else if (st === 'late') totalLate++;
            }
          }
        });

        const pct = totalDays ? Math.round((totalP / totalDays) * 100) : 0;
        return { cls, count: students.length, totalP, totalA, totalL, totalLate, pct };
      });

      setSumResult(
        <div id="attSummaryArea">
          <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: "12px", padding: "20px", marginTop: "14px" }}>
            <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
              <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--accent)" }}>خلاصہ حاضری رپورٹ</div>
              <div style={{ fontSize: "1rem", color: "var(--muted)" }}>{sumMonth} — پورا ادارہ</div>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead>
                  <tr style={{ background: "var(--accent)", color: "#fff" }}>
                    <th style={{ padding: "10px 14px" }}>کلاس</th>
                    <th style={{ padding: "10px" }}>طلباء</th>
                    <th style={{ padding: "10px", color: "#86efac" }}>حاضر (P)</th>
                    <th style={{ padding: "10px", color: "#fca5a5" }}>غیر حاضر (A)</th>
                    <th style={{ padding: "10px", color: "#bae6fd" }}>رخصت (L)</th>
                    <th style={{ padding: "10px", color: "#fde68a" }}>لیٹ (LT)</th>
                    <th style={{ padding: "10px" }}>% حاضری</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.cls.id} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700 }}>{r.cls.name || r.cls.className || r.cls.id}</td>
                      <td style={{ padding: "10px", textAlign: "center" }}>{r.count}</td>
                      <td style={{ padding: "10px", textAlign: "center", color: "#15803d", fontWeight: 700 }}>{r.totalP}</td>
                      <td style={{ padding: "10px", textAlign: "center", color: "#dc2626", fontWeight: 700 }}>{r.totalA}</td>
                      <td style={{ padding: "10px", textAlign: "center", color: "#0284c7", fontWeight: 700 }}>{r.totalL}</td>
                      <td style={{ padding: "10px", textAlign: "center", color: "#b45309", fontWeight: 700 }}>{r.totalLate}</td>
                      <td style={{
                        padding: "10px",
                        textAlign: "center",
                        fontWeight: 800,
                        fontSize: "1.05rem",
                        color: r.pct >= 75 ? '#15803d' : r.pct >= 50 ? '#b45309' : '#dc2626'
                      }}>
                        {r.pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    } catch (err) {
      console.error('Error generating summary report:', err);
      setSumResult(<div className="empty-dashboard-state">رپورٹ لوڈ کرنے میں خرابی: {err.message}</div>);
    } finally {
      setLoadingSum(false);
    }
  };

  // --- View: staff ---
  const [staffAttDate, setStaffAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [staffSession, setStaffSession] = useState('checkin');
  const [staffAttFormData, setStaffAttFormData] = useState({});
  const [staffFlowMsg, setStaffFlowMsg] = useState('');
  const [weeklyOffDays, setWeeklyOffDays] = useState([5]);
  const [officialHolidays, setOfficialHolidays] = useState([]);
  const [allowHolidayOverride, setAllowHolidayOverride] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const cachedSettings = loadMadrasaData('hf_payroll_settings', activeMadrasaId);
    if (cachedSettings && Array.isArray(cachedSettings.weekly_off_days)) {
      setWeeklyOffDays(cachedSettings.weekly_off_days);
    }
    const cachedHolidays = loadMadrasaData('hf_holidays', activeMadrasaId);
    if (Array.isArray(cachedHolidays)) {
      setOfficialHolidays(cachedHolidays);
    }

    if (isValidUUID(activeMadrasaId)) {
      fetchPayrollSettings(supabase, activeMadrasaId)
        .then(row => {
          if (isMounted && row && Array.isArray(row.weekly_off_days)) {
            setWeeklyOffDays(row.weekly_off_days);
            if (saveMadrasaData) saveMadrasaData('hf_payroll_settings', activeMadrasaId, row);
          }
        })
        .catch(err => {
          console.warn('Could not load payroll settings for attendance:', err);
        });

      fetchHolidays(supabase, activeMadrasaId)
        .then(hols => {
          if (isMounted && Array.isArray(hols)) {
            setOfficialHolidays(hols);
            if (saveMadrasaData) saveMadrasaData('hf_holidays', activeMadrasaId, hols);
          }
        })
        .catch(err => {
          console.warn('Could not load holidays for attendance:', err);
        });
    }

    return () => { isMounted = false; };
  }, [activeMadrasaId]);

  const getStaffForAttendance = () => {
    if (staffProfiles && staffProfiles.length > 0) {
      return [...staffProfiles]
        .sort((a, b) => Number(a.staffCode || a.staff_code || 0) - Number(b.staffCode || b.staff_code || 0))
        .map(s => ({
          id: s.id,
          staffId: s.id,
          staffCode: s.staffCode || s.staff_code,
          teacherId: String(s.staffCode || s.staff_code || s.id),
          name: s.name || '-',
          shiftStart: formatTimeForUi(s.shiftStart || s.shift_start, '06:50'),
          shiftEnd: formatTimeForUi(s.shiftEnd || s.shift_end, '14:45')
        }));
    }
    if (!isValidUUID(activeMadrasaId)) {
      const teachers = new Set();
      classesList.forEach(c => {
        if (c.teacher) teachers.add(c.teacher.trim());
      });
      return Array.from(teachers).map((name, idx) => ({
        id: `teacher_${idx + 1}`,
        staffId: `teacher_${idx + 1}`,
        staffCode: 1001 + idx,
        teacherId: String(1001 + idx),
        name,
        shiftStart: '06:50',
        shiftEnd: '14:45'
      }));
    }
    return [];
  };
  const staffMembers = getStaffForAttendance();
  const savedStaffDataForDate = staffAttendance[staffAttDate] || {};
  const isStaffCheckInDone = Boolean(
    (savedStaffDataForDate && Object.keys(savedStaffDataForDate).length > 0) ||
    (staffPendingDate && staffPendingDate === staffAttDate)
  );
  const holidayStatus = checkStaffHolidayStatus(staffAttDate, weeklyOffDays, officialHolidays);
  const { isHoliday, isWeeklyOff, dayName, title: holidayTitle } = holidayStatus;
  const hasSavedStaffRecordsForDate = Boolean(
    savedStaffDataForDate && Object.keys(savedStaffDataForDate).length > 0
  );

  const prevStaffDateRef = useRef(staffAttDate);

  useEffect(() => {
    if (currentView === 'staff' && currentViewAccess.status === 'open') {
      const lockedDate = staffPendingDate || '';
      const hasPending = Boolean(lockedDate);

      let targetDate = staffAttDate;
      if (hasPending && staffAttDate !== lockedDate) {
        setStaffAttDate(lockedDate);
        targetDate = lockedDate;
        setStaffFlowMsg(`اس وقت ${lockedDate} کی حاضری زیرِ تکمیل ہے۔ پہلے چیک آؤٹ مکمل کریں۔`);
      } else {
        setStaffFlowMsg('');
      }

      const isDateChanged = prevStaffDateRef.current !== targetDate;
      prevStaffDateRef.current = targetDate;

      const savedData = staffAttendance[targetDate] || {};
      const isTargetCheckInDone = Boolean(
        (savedData && Object.keys(savedData).length > 0) ||
        (hasPending && targetDate === lockedDate)
      );

      if (!isTargetCheckInDone && staffSession !== 'checkin') {
        setStaffSession('checkin');
      }

      setStaffAttFormData(prev => {
        const next = {};
        staffMembers.forEach((staff) => {
          const rec = savedData[staff.teacherId] || savedData[staff.name] || savedData[staff.id] || null;
          const existing = (!isDateChanged && prev) ? prev[staff.teacherId] : null;

          if (existing) {
            next[staff.teacherId] = existing;
          } else {
            const initialStatus = rec?.status || 'present';
            next[staff.teacherId] = {
              status: initialStatus,
              checkIn: rec?.checkIn || (initialStatus === 'present' ? staff.shiftStart : ''),
              checkOut: rec?.checkOut || (initialStatus === 'present' ? staff.shiftEnd : ''),
              lateMinutes: rec?.lateMinutes !== undefined ? rec.lateMinutes : 0,
              earlyLeaveMinutes: rec?.earlyLeaveMinutes !== undefined ? rec.earlyLeaveMinutes : 0,
              remarks: rec?.remarks || ''
            };
          }
        });
        return next;
      });
    }
  }, [currentView, currentViewAccess.status, staffAttDate, staffSession, staffProfiles, staffAttendance, staffPendingDate, classesList]);

  const handleStaffAttChange = (teacherId, field, value) => {
    if (field === 'status' && staffSession === 'checkout') {
      const savedData = staffAttendance[staffAttDate] || {};
      const profile = staffMembers.find(s => s.teacherId === teacherId);
      const rec = savedData[teacherId] || (profile && (savedData[profile.name] || savedData[profile.id])) || null;
      if (rec && (rec.status === 'absent' || rec.status === 'leave')) {
        return;
      }
    }
    setStaffAttFormData(prev => {
      const st = prev[teacherId] || {};
      const newSt = { ...st, [field]: value };
      const profile = staffMembers.find(s => s.teacherId === teacherId);

      if (field === 'status') {
        if (value === 'absent' || value === 'leave') {
          newSt.checkIn = '';
          newSt.checkOut = '';
          newSt.lateMinutes = 0;
          newSt.earlyLeaveMinutes = 0;
        } else if (value === 'present') {
          newSt.checkIn = newSt.checkIn || profile?.shiftStart || '06:50';
          newSt.checkOut = newSt.checkOut || profile?.shiftEnd || '14:45';
          newSt.lateMinutes = calculateLateMinutes(newSt.checkIn, profile?.shiftStart || '06:50', 'present');
          newSt.earlyLeaveMinutes = calculateEarlyLeaveMinutes(newSt.checkOut, profile?.shiftEnd || '14:45', 'present');
        } else if (value === 'half_leave') {
          // check_in and check_out are optional; keep existing values, do NOT force minutes to 0
          if (newSt.checkIn) {
            newSt.lateMinutes = calculateLateMinutes(newSt.checkIn, profile?.shiftStart || '06:50', 'half_leave');
          }
          if (newSt.checkOut) {
            newSt.earlyLeaveMinutes = calculateEarlyLeaveMinutes(newSt.checkOut, profile?.shiftEnd || '14:45', 'half_leave');
          }
        }
      } else if (field === 'checkIn') {
        const curStatus = newSt.status || 'present';
        if (value && (curStatus === 'present' || curStatus === 'half_leave')) {
          newSt.lateMinutes = calculateLateMinutes(value, profile?.shiftStart || '06:50', curStatus);
        }
      } else if (field === 'checkOut') {
        const curStatus = newSt.status || 'present';
        if (value && (curStatus === 'present' || curStatus === 'half_leave')) {
          newSt.earlyLeaveMinutes = calculateEarlyLeaveMinutes(value, profile?.shiftEnd || '14:45', curStatus);
        }
      } else if (field === 'lateMinutes') {
        newSt.lateMinutes = value === '' ? '' : Number(value);
      } else if (field === 'earlyLeaveMinutes') {
        newSt.earlyLeaveMinutes = value === '' ? '' : Number(value);
      }
      return { ...prev, [teacherId]: newSt };
    });
  };

  const saveStaffAttendanceCheckIn = async () => {
    if (!staffAttDate) return;
    if (isHoliday && !hasSavedStaffRecordsForDate && !allowHolidayOverride) {
      alert(`منتخب کردہ تاریخ (${staffAttDate} بروز ${dayName}) ادارے کی مقرر کردہ ${isWeeklyOff ? 'ہفتہ وار چھٹی' : 'عام تعطیل'} ہے۔ چھٹی کے دن باقاعدہ حاضری محفوظ نہیں کی جا سکتی۔`);
      return;
    }

    const recordsToSave = [];
    const attRecord = { ...(staffAttendance[staffAttDate] || {}) };

    staffMembers.forEach(staff => {
      const form = staffAttFormData[staff.teacherId] || { status: 'present', checkIn: staff.shiftStart, checkOut: staff.shiftEnd, remarks: '', lateMinutes: 0, earlyLeaveMinutes: 0 };
      const prev = attRecord[staff.teacherId] || attRecord[staff.name] || attRecord[staff.id] || { status: 'present', checkIn: '', checkOut: '', remarks: '', lateMinutes: 0, earlyLeaveMinutes: 0 };
      
      const isPresentOrHalf = form.status === 'present' || form.status === 'half_leave';
      const checkIn = isPresentOrHalf ? (form.checkIn || '') : '';
      
      let lateMinutes = 0;
      if (isPresentOrHalf) {
        if (form.lateMinutes !== undefined && form.lateMinutes !== null && form.lateMinutes !== '') {
          lateMinutes = Number(form.lateMinutes);
        } else if (checkIn) {
          lateMinutes = calculateLateMinutes(checkIn, staff.shiftStart, form.status);
        } else if (prev.lateMinutes !== undefined) {
          lateMinutes = Number(prev.lateMinutes);
        }
      }
      const earlyLeaveMinutes = isPresentOrHalf ? Number(form.earlyLeaveMinutes ?? prev.earlyLeaveMinutes ?? 0) : 0;
      
      attRecord[staff.teacherId] = {
        teacherId: staff.teacherId,
        teacherName: staff.name,
        status: form.status,
        checkIn,
        checkOut: prev.checkOut || '',
        lateMinutes,
        earlyLeaveMinutes,
        remarks: form.remarks || ''
      };

      recordsToSave.push({
        staff_id: staff.id,
        staffId: staff.id,
        date: staffAttDate,
        status: form.status,
        check_in: checkIn || null,
        check_out: prev.checkOut || null,
        late_minutes: lateMinutes,
        early_leave_minutes: earlyLeaveMinutes,
        remarks: form.remarks || null
      });
    });

    try {
      await upsertStaffAttendanceCheckIn(activeMadrasaId, staffAttDate, recordsToSave);
      const updatedStaffAtt = {
        ...staffAttendance,
        [staffAttDate]: attRecord
      };
      setStaffAttendance(updatedStaffAtt);
      setStaffPendingDate(staffAttDate);
      alert("چیک اِن حاضری کامیابی سے محفوظ ہو گئی۔ اب دن کے اختتام پر اسی تاریخ میں چیک آؤٹ درج کریں۔");
      setShowHistory(true);
    } catch (err) {
      console.error('Save staff check-in error:', err);
      alert('چیک اِن محفوظ کرنے میں خرابی پیش آگئی: ' + (err.message || 'نامعلوم خرابی'));
    }
  };

  const saveStaffAttendanceCheckOut = async () => {
    if (!staffAttDate) return;
    if (isHoliday && !hasSavedStaffRecordsForDate && !allowHolidayOverride) {
      alert(`منتخب کردہ تاریخ (${staffAttDate} بروز ${dayName}) ادارے کی مقرر کردہ ${isWeeklyOff ? 'ہفتہ وار چھٹی' : 'عام تعطیل'} ہے۔ چھٹی کے دن باقاعدہ حاضری محفوظ نہیں کی جا سکتی۔`);
      return;
    }
    if (!isStaffCheckInDone) {
      alert("پہلے چیک اِن کی حاضری درج اور محفوظ کریں۔");
      return;
    }
    if (staffPendingDate && staffPendingDate !== staffAttDate) {
      alert(`پہلے ${staffPendingDate} کی چیک آؤٹ مکمل کریں۔`);
      setStaffAttDate(staffPendingDate);
      return;
    }

    const recordsToSave = [];
    const attRecord = { ...(staffAttendance[staffAttDate] || {}) };

    staffMembers.forEach(staff => {
      const form = staffAttFormData[staff.teacherId] || { status: 'present', checkIn: staff.shiftStart, checkOut: staff.shiftEnd, remarks: '', lateMinutes: 0, earlyLeaveMinutes: 0 };
      const prev = attRecord[staff.teacherId] || attRecord[staff.name] || attRecord[staff.id] || { status: 'present', checkIn: '', checkOut: '', remarks: '', lateMinutes: 0, earlyLeaveMinutes: 0 };
      
      const finalStatus = (prev.status === 'absent' || prev.status === 'leave') ? prev.status : form.status;
      const isPresentOrHalf = finalStatus === 'present' || finalStatus === 'half_leave';
      const checkIn = isPresentOrHalf ? (form.checkIn || prev.checkIn || '') : '';
      const checkOut = isPresentOrHalf ? (form.checkOut || '') : '';
      
      let lateMinutes = 0;
      if (isPresentOrHalf) {
        if (form.lateMinutes !== undefined && form.lateMinutes !== null && form.lateMinutes !== '') {
          lateMinutes = Number(form.lateMinutes);
        } else if (checkIn) {
          lateMinutes = calculateLateMinutes(checkIn, staff.shiftStart, finalStatus);
        } else if (prev.lateMinutes !== undefined) {
          lateMinutes = Number(prev.lateMinutes);
        }
      }
      let earlyLeaveMinutes = 0;
      if (isPresentOrHalf) {
        if (form.earlyLeaveMinutes !== undefined && form.earlyLeaveMinutes !== null && form.earlyLeaveMinutes !== '') {
          earlyLeaveMinutes = Number(form.earlyLeaveMinutes);
        } else if (checkOut) {
          earlyLeaveMinutes = calculateEarlyLeaveMinutes(checkOut, staff.shiftEnd, finalStatus);
        } else if (prev.earlyLeaveMinutes !== undefined) {
          earlyLeaveMinutes = Number(prev.earlyLeaveMinutes);
        }
      }
      
      attRecord[staff.teacherId] = {
        teacherId: staff.teacherId,
        teacherName: staff.name,
        status: finalStatus,
        checkIn,
        checkOut,
        lateMinutes,
        earlyLeaveMinutes,
        remarks: form.remarks || ''
      };

      recordsToSave.push({
        staff_id: staff.id,
        staffId: staff.id,
        date: staffAttDate,
        status: finalStatus,
        check_in: checkIn || null,
        check_out: checkOut || null,
        late_minutes: lateMinutes,
        early_leave_minutes: earlyLeaveMinutes,
        remarks: form.remarks || null
      });
    });

    try {
      await upsertStaffAttendanceCheckOut(activeMadrasaId, staffAttDate, recordsToSave);
      const updatedStaffAtt = {
        ...staffAttendance,
        [staffAttDate]: attRecord
      };
      setStaffAttendance(updatedStaffAtt);
      const nextPending = await fetchStaffAttendancePendingDate(activeMadrasaId).catch(() => null);
      setStaffPendingDate(nextPending || null);
      alert("چیک آؤٹ کامیابی سے محفوظ ہو گیا۔ اس تاریخ کی عملے کی حاضری مکمل ہو گئی۔");
      setShowHistory(true);
    } catch (err) {
      console.error('Save staff check-out error:', err);
      alert('چیک آؤٹ محفوظ کرنے میں خرابی پیش آگئی: ' + (err.message || 'نامعلوم خرابی'));
    }
  };

  // --- History Panel ---
  const renderHistoryPanel = () => {
    if (!showHistory) return null;
    const type = currentView === 'staff' ? 'staff' : 'student';

    if (type === 'student') {
      // Aggregate attendance history from Supabase list and dailyAttendance
      const dateMap = {};

      studentAttendanceList.forEach(item => {
        if (!item.date) return;
        const key = item.date;
        if (!dateMap[key]) {
          dateMap[key] = { date: key, present: 0, absent: 0, leave: 0, late: 0, total: 0, classNames: new Set() };
        }
        dateMap[key].total++;
        const st = normalizeAttendanceStatus(item.status);
        if (st === 'present') dateMap[key].present++;
        else if (st === 'absent') dateMap[key].absent++;
        else if (st === 'leave') dateMap[key].leave++;
        else if (st === 'late') dateMap[key].late++;

        const student = records.find(r => r.id === item.student_id);
        if (student) {
          const cls = classesList.find(c => c.id === (student.admClass || student.class_id || student.classId));
          if (cls) dateMap[key].classNames.add(cls.name || cls.className || cls.id);
        }
      });

      // Also merge legacy dailyAttendance
      Object.keys(dailyAttendance).forEach(classId => {
        const clsEntries = dailyAttendance[classId] || {};
        Object.keys(clsEntries).forEach(date => {
          const entries = clsEntries[date] || {};
          const regNos = Object.keys(entries);
          if (!dateMap[date]) {
            dateMap[date] = { date, present: 0, absent: 0, leave: 0, late: 0, total: 0, classNames: new Set() };
          }
          const cls = classesList.find(c => c.id === classId);
          if (cls) dateMap[date].classNames.add(cls.name || cls.className || classId);
        });
      });

      const rows = Object.values(dateMap).sort((a, b) => new Date(b.date) - new Date(a.date));
      if (rows.length === 0) return <div className="empty-dashboard-state">طلباء کی کوئی محفوظ حاضری موجود نہیں۔</div>;

      return (
        <div className="table-responsive" style={{ marginTop: "10px" }}>
          <table>
            <thead>
              <tr>
                <th>تاریخ</th>
                <th>کلاس</th>
                <th>کل ریکارڈز</th>
                <th>حاضر (P)</th>
                <th>غیر حاضر (A)</th>
                <th>رخصت (L)</th>
                <th>لیٹ (LT)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.date}</td>
                  <td>{r.classNames.size > 0 ? Array.from(r.classNames).join(', ') : 'عام'}</td>
                  <td>{r.total}</td>
                  <td style={{ color: "#2e7d32", fontWeight: "bold" }}>{r.present}</td>
                  <td style={{ color: "#c62828", fontWeight: "bold" }}>{r.absent}</td>
                  <td style={{ color: "#0284c7", fontWeight: "bold" }}>{r.leave}</td>
                  <td style={{ color: "#b45309", fontWeight: "bold" }}>{r.late}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } else {
      const detailedRows = [];
      Object.keys(staffAttendance).forEach(date => {
        const dateEntries = staffAttendance[date] || {};
        Object.keys(dateEntries).forEach(teacherKey => {
          const rec = dateEntries[teacherKey] || {};
          detailedRows.push({
            date,
            teacherId: rec.teacherId || teacherKey,
            teacherName: rec.teacherName || teacherKey,
            status: rec.status || 'present',
            checkIn: rec.checkIn || '-',
            checkOut: rec.checkOut || '-',
            lateMinutes: Number(rec.lateMinutes || 0),
            earlyLeaveMinutes: Number(rec.earlyLeaveMinutes || 0)
          });
        });
      });
      detailedRows.sort((a, b) => new Date(b.date) - new Date(a.date) || a.teacherName.localeCompare(b.teacherName, 'ur'));

      if (detailedRows.length === 0) return <div className="empty-dashboard-state">عملے کی کوئی محفوظ حاضری موجود نہیں۔</div>;

      const monthlyMap = {};
      detailedRows.forEach(r => {
        const month = r.date.slice(0, 7);
        const key = `${month}|${r.teacherId}`;
        if (!monthlyMap[key]) {
          monthlyMap[key] = { month, teacherId: r.teacherId, teacherName: r.teacherName, present: 0, absent: 0, leave: 0, halfLeave: 0, totalLateMinutes: 0, totalEarlyLeaveMinutes: 0 };
        }
        if (r.status === 'present') monthlyMap[key].present++;
        else if (r.status === 'absent') monthlyMap[key].absent++;
        else if (r.status === 'leave') monthlyMap[key].leave++;
        else if (r.status === 'half_leave') {
          monthlyMap[key].halfLeave = (monthlyMap[key].halfLeave || 0) + 1;
          monthlyMap[key].present += 0.5;
          monthlyMap[key].leave += 0.5;
        }
        monthlyMap[key].totalLateMinutes += r.lateMinutes;
        monthlyMap[key].totalEarlyLeaveMinutes += r.earlyLeaveMinutes;
      });
      const monthlyRows = Object.values(monthlyMap).sort((a, b) => b.month.localeCompare(a.month) || Number(a.teacherId) - Number(b.teacherId));

      return (
        <>
          <div className="table-responsive" style={{ marginTop: "10px" }}>
            <table>
              <thead>
                <tr>
                  <th>تاریخ</th>
                  <th>ٹیچر ID</th>
                  <th>نام استاد</th>
                  <th>حیثیت</th>
                  <th>آمد</th>
                  <th>روانگی</th>
                  <th>دیر (منٹ)</th>
                  <th>جلد روانگی (منٹ)</th>
                </tr>
              </thead>
              <tbody>
                {detailedRows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.date}</td>
                    <td>{r.teacherId}</td>
                    <td>{r.teacherName}</td>
                    <td>
                      <span
                        className={`staff-status-badge status-${r.status}`}
                      >
                        {getStaffAttendanceStatusLabelUrdu(r.status)}
                      </span>
                    </td>
                    <td>{r.checkIn}</td>
                    <td>{r.checkOut}</td>
                    <td style={{ color: r.lateMinutes > 0 ? '#c62828' : '#2e7d32', fontWeight: "bold" }}>{r.lateMinutes}</td>
                    <td style={{ color: r.earlyLeaveMinutes > 0 ? '#f57c00' : '#2e7d32', fontWeight: "bold" }}>{r.earlyLeaveMinutes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ margin: "18px 0 10px 0", color: "var(--accent)" }}>ماہانہ تنخواہ کیلکولیشن خلاصہ</h3>
          <div className="table-responsive" style={{ marginTop: "10px" }}>
            <table>
              <thead>
                <tr>
                  <th>ماہ</th>
                  <th>ٹیچر ID</th>
                  <th>نام استاد</th>
                  <th>حاضر دن</th>
                  <th>غیر حاضر</th>
                  <th>رخصت</th>
                  <th>آدھی چھٹی</th>
                  <th>کل دیر (منٹ)</th>
                  <th>کل جلد روانگی (منٹ)</th>
                </tr>
              </thead>
              <tbody>
                {monthlyRows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.month}</td>
                    <td>{r.teacherId}</td>
                    <td>{r.teacherName}</td>
                    <td>{r.present}</td>
                    <td>{r.absent}</td>
                    <td>{r.leave}</td>
                    <td>{r.halfLeave || 0}</td>
                    <td>{r.totalLateMinutes}</td>
                    <td>{r.totalEarlyLeaveMinutes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }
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
      
      {/* ===== حاضری بٹن گرڈ ===== */}
      <div className="adm-type-grid" style={{ marginBottom: "20px" }}>
        {visibleAttendanceViews.map((view) => (
          <button key={view.id} className={`adm-type-btn ${currentView === view.id ? 'active' : ''}`} onClick={() => switchView(view.id)}>
            {view.label}
          </button>
        ))}
      </div>

      {currentViewAccess.status === 'locked' && (
        <PlanLockedPage message={currentViewAccess.message} />
      )}

      {/* ریکارڈ پینل */}
      <div className="att-history-panel">
        <div className="att-history-btns">
          <button className="att-view-btn" onClick={() => setShowHistory(true)}>
            حاضری ریکارڈ دیکھیں
          </button>
          <button className="att-clear-btn" onClick={() => setShowHistory(false)}>
            ریکارڈ بند کریں
          </button>
        </div>
        <div id="attendanceHistoryArea" style={{ marginTop: "14px" }}>
          {renderHistoryPanel()}
        </div>
      </div>

      {/* Student Attendance Container */}
      {currentView === 'class' && currentViewAccess.status === 'open' && (
      <div id="studentAttendanceContainer">
        <h2>طلباء کی حاضری</h2>
        <div className="grid-row" style={{ marginBottom: "20px" }}>
          <div>
            <label>تاریخ</label>
            <input type="date" value={studentAttDate} onChange={(e) => setStudentAttDate(e.target.value)} />
          </div>
          <div>
            <label>کلاس</label>
            <select value={studentAttClass} onChange={(e) => setStudentAttClass(e.target.value)}>
              <option value="">کلاس منتخب کریں...</option>
              {classesList.map(c => (
                <option key={c.id} value={c.id}>{c.name || c.class_name || c.className || c.id}</option>
              ))}
            </select>
          </div>
        </div>
        <div id="studentAttendanceListArea">
          {!studentAttDate || !studentAttClass ? (
            <p style={{ textAlign: "center", color: "var(--muted)" }}>تاریخ اور کلاس منتخب کریں۔</p>
          ) : studentsInClass.length === 0 ? (
            <p style={{ textAlign: "center", color: "var(--muted)" }}>اس کلاس میں کوئی طالب علم موجود نہیں۔</p>
          ) : studentAttFormData && (
            <div className="table-responsive" style={{ marginTop: "20px" }}>
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>نام طالب علم</th>
                    <th>حاضری کی حیثیت</th>
                    <th>ریمارکس (اگر کوئی ہوں)</th>
                  </tr>
                </thead>
                <tbody>
                  {studentsInClass.map(s => {
                    const sKey = s.id || s.admRegNo;
                    const formData = studentAttFormData[sKey] || { status: 'present', remarks: '' };
                    return (
                      <tr key={sKey}>
                        <td>{s.admRegNo || s.roll_number || s.id}</td>
                        <td>
                          <strong>{s.name}</strong><br />
                          <span style={{ fontSize: "0.8rem", color: "#666" }}>{s.admFatherName || s.father_name}</span>
                        </td>
                        <td>
                          <select
                            style={{ width: "auto", minWidth: "160px", padding: "6px" }}
                            value={formData.status}
                            onChange={e => handleStudentAttChange(sKey, 'status', e.target.value)}
                          >
                            <option value="present">حاضر (Present / P)</option>
                            <option value="absent">غیر حاضر (Absent / A)</option>
                            <option value="leave">رخصت (Leave / L)</option>
                            <option value="late">لیٹ (Late / LT)</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="text"
                            placeholder="ریمارکس..."
                            style={{ width: "100%", padding: "5px" }}
                            value={formData.remarks}
                            onChange={e => handleStudentAttChange(sKey, 'remarks', e.target.value)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        
        {studentAttFormData && studentsInClass.length > 0 && (
          <div className="btn-container" style={{ marginTop: "20px" }}>
            <button
              onClick={saveStudentAttendance}
              disabled={isSavingBulk}
              style={{
                background: "linear-gradient(135deg,#1b5e20,#2e7d32)",
                fontSize: "1.1rem",
                padding: "13px 44px",
                borderRadius: "10px",
                boxShadow: "0 4px 14px rgba(27,94,32,0.28)",
                opacity: isSavingBulk ? 0.7 : 1
              }}
            >
              {isSavingBulk ? 'محفوظ ہو رہا ہے...' : 'حاضری محفوظ کریں'}
            </button>
          </div>
        )}
      </div>
      )}

      {/* اندراج انفرادی طالب علم */}
      {currentView === 'individual' && currentViewAccess.status === 'open' && (
      <div id="attSection-individual">
        <div className="form-section-card">
          <div className="form-section-header" style={{ marginBottom: "16px" }}>
            <div className="form-section-icon icon-amber"></div>
            <div>
              <div className="form-section-title">اندراج انفرادی طالب علم</div>
              <div className="form-section-subtitle">کسی طالب علم کی حاضری بعد میں لگائیں یا درست کریں</div>
            </div>
          </div>
          <div className="grid-row" style={{ marginBottom: "14px" }}>
            <div>
              <label>تاریخ</label>
              <input type="date" value={indAttDate} onChange={e => setIndAttDate(e.target.value)} />
            </div>
            <div>
              <label>رجسٹریشن نمبر</label>
              <input type="text" value={indAttRegNo} onChange={e => setIndAttRegNo(e.target.value)} placeholder="رجسٹریشن نمبر..." />
            </div>
          </div>
          {indAttStudent && (
          <div id="indAttStudentInfo" className="fee-student-badge" style={{ display: 'flex', marginBottom: '14px' }}>
            <div className="fee-student-avatar">{(indAttStudent.name?.trim()?.charAt(0) || 'ط')}</div>
            <div>
              <div className="fee-student-name">{indAttStudent.name || '—'}</div>
              <div className="fee-student-father">والد: <span>{indAttStudent.admFatherName || indAttStudent.father_name || '—'}</span></div>
            </div>
          </div>
          )}
          <div className="grid-row" style={{ marginTop: "12px" }}>
            <div>
              <label>حاضری کی کیفیت</label>
              <select value={indAttStatus} onChange={e => setIndAttStatus(e.target.value)}>
                <option value="present">حاضر (Present / P)</option>
                <option value="absent">غیر حاضر (Absent / A)</option>
                <option value="leave">رخصت (Leave / L)</option>
                <option value="late">لیٹ (Late / LT)</option>
              </select>
            </div>
            <div>
              <label>ریمارکس</label>
              <input
                type="text"
                value={indAttRemarks}
                onChange={e => setIndAttRemarks(e.target.value)}
                placeholder="ریمارکس (اگر کوئی ہوں)..."
              />
            </div>
          </div>
          <div className="grid-row" style={{ marginTop: "14px" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: "8px" }}>
              <button onClick={searchIndividualStudent} style={{ background: "var(--accent)", flex: 1 }}>تلاش کریں</button>
              {indAttStudent && (
                <button
                  onClick={saveIndividualAttendance}
                  disabled={isSavingInd}
                  style={{ background: "var(--accent-2)", flex: 1, opacity: isSavingInd ? 0.7 : 1 }}
                >
                  {isSavingInd ? 'محفوظ ہو رہا ہے...' : 'محفوظ کریں'}
                </button>
              )}
            </div>
          </div>
          {indAttMsg && <div id="indAttMsg" style={{ marginTop: "14px", fontSize: "0.95rem", whiteSpace: "pre-line", color: "var(--accent)", fontWeight: 700 }}>{indAttMsg}</div>}
        </div>
      </div>
      )}

      {/* طالب علم کی انفرادی رپورٹ */}
      {currentView === 'studentreport' && currentViewAccess.status === 'open' && (
      <div id="attSection-studentreport">
        <div className="form-section-card no-print">
          <div className="form-section-header" style={{ marginBottom: "16px" }}>
            <div className="form-section-icon icon-blue"></div>
            <div>
              <div className="form-section-title">طالب علم کی حاضری رپورٹ</div>
              <div className="form-section-subtitle">کسی بھی تاریخ سے کسی بھی تاریخ تک حاضری دیکھیں</div>
            </div>
          </div>
          <div className="grid-row">
            <div>
              <label>رجسٹریشن نمبر</label>
              <input type="text" value={srId} onChange={e => setSrId(e.target.value)} placeholder="رجسٹریشن نمبر..." />
            </div>
            <div>
              <label>شروع تاریخ</label>
              <input type="date" value={srFrom} onChange={e => setSrFrom(e.target.value)} />
            </div>
            <div>
              <label>اختتام تاریخ</label>
              <input type="date" value={srTo} onChange={e => setSrTo(e.target.value)} />
            </div>
          </div>
          <div className="btn-container" style={{ marginTop: "12px" }}>
            <button onClick={handleGenerateStudentAttReport} disabled={loadingSr} style={{ background: "var(--accent)" }}>
              {loadingSr ? 'رپورٹ لوڈ ہو رہی ہے...' : 'رپورٹ دیکھیں'}
            </button>
            <button onClick={handlePrintStudentAttReport} disabled={loadingSr} style={{ background: "var(--accent-2)" }}>
              پرنٹ
            </button>
          </div>
          {srPrintNotice && (
            <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "var(--danger, #b91c1c)" }}>
              {srPrintNotice}
            </div>
          )}
        </div>
        {srResult}
        {isPrintingStudentAtt && srPrintData && Array.isArray(srPrintData.rows) && srPrintData.rows.length > 0 && (
          <PrintPortal>
            <div className="print-a4-sheet print-a4-sheet--portrait attendance-print-sheet" dir="rtl">
              <div className="attendance-print-header">
                <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                <div className="print-a4-heading">طالب علم کی ماہانہ حاضری رپورٹ</div>
                <div className="print-a4-meta">
                  طالب علم: {srPrintData.student.name || '—'} | والد: {srPrintData.student.admFatherName || srPrintData.student.father_name || '—'}
                </div>
                <div className="print-a4-meta">
                  رجسٹریشن نمبر: <span className="print-a4-num">{sanitizePrintText(srPrintData.student.admRegNo || srPrintData.student.roll_number || srPrintData.student.id)}</span> | مدت: <span className="print-a4-num attendance-print-date" dir="ltr">{formatAttPrintDate(srPrintData.from)}</span> تا <span className="print-a4-num attendance-print-date" dir="ltr">{formatAttPrintDate(srPrintData.to)}</span>
                </div>
                <div className="attendance-print-summary-row">
                  <span className="attendance-print-chip">حاضر: <span className="print-a4-num">{srPrintData.P}</span></span>
                  <span className="attendance-print-chip">غیر حاضر: <span className="print-a4-num">{srPrintData.A}</span></span>
                  <span className="attendance-print-chip">رخصت: <span className="print-a4-num">{srPrintData.L}</span></span>
                  <span className="attendance-print-chip">لیٹ: <span className="print-a4-num">{srPrintData.Late}</span></span>
                  <span className="attendance-print-chip">حاضری فیصد: <span className="print-a4-num">{srPrintData.pct}%</span></span>
                </div>
              </div>
              <table
                className={`print-a4-table ${srPrintData.rows.length >= 25 ? 'print-a4-table--dense attendance-print-table--student-dense' : 'attendance-print-table--student-normal'}`}
                dir="rtl"
              >
                <colgroup>
                  <col style={{ width: '32mm' }} />
                  <col style={{ width: '38mm' }} />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <th>تاریخ</th>
                    <th>کیفیت (حاضری)</th>
                    <th>ریمارکس</th>
                  </tr>
                </thead>
                <tbody>
                  {srPrintData.rows.map((r, i) => (
                    <tr key={r.date || i}>
                      <td className="print-a4-num attendance-print-nowrap"><span className="attendance-print-date" dir="ltr">{formatAttPrintDate(r.date)}</span></td>
                      <td className="attendance-print-status-cell">{getStatusLabelUrdu(r.status)}</td>
                      <td className="attendance-print-remarks-cell">{r.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PrintPortal>
        )}
      </div>
      )}

      {/* کلاس رپورٹ */}
      {currentView === 'classreport' && currentViewAccess.status === 'open' && (
      <div id="attSection-classreport">
        <div className="form-section-card no-print">
          <div className="form-section-header" style={{ marginBottom: "16px" }}>
            <div className="form-section-icon icon-green"></div>
            <div>
              <div className="form-section-title">کلاس حاضری رپورٹ</div>
              <div className="form-section-subtitle">پوری ایک کلاس کی حاضری کسی بھی مہینے کے لیے دیکھیں</div>
            </div>
          </div>
          <div className="grid-row">
            <div>
              <label>کلاس منتخب کریں</label>
              <select value={crClass} onChange={e => setCrClass(e.target.value)}>
                <option value="">کلاس منتخب کریں...</option>
                {classesList.map(c => (
                  <option key={c.id} value={c.id}>{c.name || c.class_name || c.className || c.id}</option>
                ))}
              </select>
            </div>
            <div>
              <label>مہینہ</label>
              <input type="month" value={crMonth} onChange={e => setCrMonth(e.target.value)} />
            </div>
          </div>
          <div className="btn-container" style={{ marginTop: "12px" }}>
            <button onClick={handleGenerateClassAttReport} disabled={loadingCr} style={{ background: "var(--accent)" }}>
              {loadingCr ? 'رپورٹ لوڈ ہو رہی ہے...' : 'رپورٹ دیکھیں'}
            </button>
            <button onClick={handlePrintClassAttReport} disabled={loadingCr} style={{ background: "var(--accent-2)" }}>
              پرنٹ
            </button>
          </div>
          {crPrintNotice && (
            <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "var(--danger, #b91c1c)" }}>
              {crPrintNotice}
            </div>
          )}
        </div>
        {crResult}
        {isPrintingClassAtt && crPrintData && Array.isArray(crPrintData.rows) && crPrintData.rows.length > 0 && (
          <PrintPortal>
            <div className="print-a4-sheet print-a4-sheet--portrait attendance-print-sheet" dir="rtl">
              <div className="attendance-print-header">
                <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                <div className="print-a4-heading">کلاس حاضری رپورٹ</div>
                <div className="print-a4-meta">
                  کلاس: {crPrintData.classTitle || '—'} | مہینہ: <span className="print-a4-num">{crPrintData.month}</span> | کل طلباء: <span className="print-a4-num">{crPrintData.rows.length}</span> | تاریخ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK')}</span>
                </div>
              </div>
              <table className="print-a4-table print-a4-table--dense attendance-print-table--class" dir="rtl">
                <colgroup>
                  <col />
                  <col style={{ width: '28mm' }} />
                  <col style={{ width: '14mm' }} />
                  <col style={{ width: '21mm' }} />
                  <col style={{ width: '15mm' }} />
                  <col style={{ width: '13mm' }} />
                  <col style={{ width: '19mm' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>نام طالب علم</th>
                    <th>رجسٹریشن نمبر</th>
                    <th>حاضر</th>
                    <th>غیر حاضر</th>
                    <th>رخصت</th>
                    <th>لیٹ</th>
                    <th>% حاضری</th>
                  </tr>
                </thead>
                <tbody>
                  {crPrintData.rows.map((r, i) => (
                    <tr key={r.id || r.admRegNo || i}>
                      <td className="attendance-print-name-cell">{r.name || '—'}</td>
                      <td className="print-a4-num attendance-print-nowrap">{sanitizePrintText(r.admRegNo || r.roll_number || r.id)}</td>
                      <td className="print-a4-num attendance-print-nowrap">{r.P}</td>
                      <td className="print-a4-num attendance-print-nowrap">{r.A}</td>
                      <td className="print-a4-num attendance-print-nowrap">{r.L}</td>
                      <td className="print-a4-num attendance-print-nowrap">{r.Late}</td>
                      <td className="print-a4-num attendance-print-nowrap">{r.pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PrintPortal>
        )}
      </div>
      )}

      {/* خلاصہ رپورٹ */}
      {currentView === 'summary' && currentViewAccess.status === 'open' && (
      <div id="attSection-summary">
        <div className="form-section-card">
          <div className="form-section-header" style={{ marginBottom: "16px" }}>
            <div className="form-section-icon icon-blue"></div>
            <div>
              <div className="form-section-title">خلاصہ رپورٹ</div>
              <div className="form-section-subtitle">پورے ادارے کی ماہانہ حاضری کا خلاصہ</div>
            </div>
          </div>
          <div className="grid-row">
            <div>
              <label>مہینہ منتخب کریں</label>
              <input type="month" value={sumMonth} onChange={e => setSumMonth(e.target.value)} />
            </div>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <button onClick={handleGenerateAttSummary} disabled={loadingSum} style={{ background: "var(--accent)", width: "100%" }}>
                {loadingSum ? 'رپورٹ تیار ہو رہی ہے...' : 'خلاصہ رپورٹ دیکھیں'}
              </button>
            </div>
          </div>
        </div>
        {sumResult}
      </div>
      )}

      {/* Staff Attendance Container */}
      {currentView === 'staff' && currentViewAccess.status === 'open' && (
      <div id="staffAttendanceContainer">
        <h2>عملے کی حاضری</h2>
        <div className="grid-row" style={{ marginBottom: "20px" }}>
          <div>
            <label htmlFor="staffAttDate">تاریخ</label>
            <input
              id="staffAttDate"
              type="date"
              value={staffAttDate}
              onChange={e => {
                setStaffAttDate(e.target.value);
                setAllowHolidayOverride(false);
              }}
            />
          </div>
          <div>
            <label>اندراج مرحلہ</label>
            <div className="session-toggle-wrap">
              <button
                type="button"
                className={`session-btn checkin-btn ${staffSession === 'checkin' ? 'active' : ''}`}
                onClick={() => setStaffSession('checkin')}
              >
                چیک اِن
              </button>
              <button
                type="button"
                className={`session-btn checkout-btn ${staffSession === 'checkout' ? 'active' : ''}`}
                onClick={() => {
                  if (isStaffCheckInDone) {
                    setStaffSession('checkout');
                  }
                }}
                disabled={!isStaffCheckInDone}
                title={!isStaffCheckInDone ? "پہلے چیک اِن کی حاضری درج اور محفوظ کریں" : "چیک آؤٹ"}
              >
                چیک آؤٹ
              </button>
            </div>
          </div>
        </div>

        {/* تعطیل کا انتباہی بینر */}
        {isHoliday && !allowHolidayOverride && (
          <div id="staffHolidayWarningBanner" className="att-lock-banner staff-holiday-warning-banner">
            توجہ فرمائیں: منتخب کردہ تاریخ ({staffAttDate} بروز {dayName}) ادارے کی مقرر کردہ {isWeeklyOff ? 'ہفتہ وار چھٹی' : 'عام تعطیل'} ({holidayTitle}) کا دن ہے۔ اس دن باقاعدہ حاضری مطلوب نہیں ہے۔
          </div>
        )}

        {isHoliday && allowHolidayOverride && (
          <div id="staffHolidayOverrideBanner" className="att-lock-banner staff-holiday-override-banner">
            <span>
              استثنائی موڈ فعال ہے: منتخب کردہ تاریخ ({staffAttDate} بروز {dayName}) اگرچہ {isWeeklyOff ? 'ہفتہ وار چھٹی' : 'عام تعطیل'} ({holidayTitle}) ہے، لیکن آپ کو خصوصی حاضری درج کرنے کی اجازت دی گئی ہے۔
            </span>
            <button
              type="button"
              className="staff-holiday-btn-override"
              onClick={() => setAllowHolidayOverride(false)}
            >
              واپس تعطیل پر لاک کریں
            </button>
          </div>
        )}

        {/* لاک انفو وارننگ بینر */}
        {staffFlowMsg && (
          <div id="staffAttendanceLockInfo" className="att-lock-banner" style={{ display: 'block' }}>{staffFlowMsg}</div>
        )}

        {/* روزانہ عملہ حاضری خلاصہ */}
        {(!isHoliday || hasSavedStaffRecordsForDate || allowHolidayOverride) && staffMembers.length > 0 && (() => {
          const dailyStaffCounts = calculateStaffAttendanceCounts(Object.values(staffAttFormData));
          return (
            <div className="mini-stat-grid" style={{ marginTop: "14px", marginBottom: "14px" }}>
              <div className="mini-stat">
                <div className="mini-stat-label">کل عملہ</div>
                <div className="mini-stat-value">{staffMembers.length}</div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-label">حاضر (معادل)</div>
                <div className="mini-stat-value" style={{ color: "#15803d" }}>{dailyStaffCounts.present}</div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-label">غیر حاضر</div>
                <div className="mini-stat-value" style={{ color: "#dc2626" }}>{dailyStaffCounts.absent}</div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-label">رخصت (معادل)</div>
                <div className="mini-stat-value" style={{ color: "#0284c7" }}>{dailyStaffCounts.leave}</div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-label">آدھی چھٹی</div>
                <div className="mini-stat-value" style={{ color: "#7c3aed" }}>{dailyStaffCounts.halfLeave}</div>
              </div>
            </div>
          );
        })()}

        <div id="staffAttendanceListArea">
          {!staffAttDate ? (
            <p style={{ textAlign: "center", color: "var(--muted)" }}>پہلے تاریخ منتخب کریں۔</p>
          ) : isHoliday && !hasSavedStaffRecordsForDate && !allowHolidayOverride ? (
            <div id="staffHolidayBlockedArea" className="staff-holiday-block-card">
              <div className="staff-holiday-block-title">
                تعطیل کا دن — باقاعدہ حاضری کا اندراج معطل ہے
              </div>
              <p className="staff-holiday-block-text">
                منتخب کردہ تاریخ (<strong>{staffAttDate}</strong> بروز <strong>{dayName}</strong>) ادارے کی طرف سے مقرر کردہ <strong>{isWeeklyOff ? 'ہفتہ وار چھٹی' : 'عام تعطیل'}</strong> ({holidayTitle}) کا دن ہے۔
                <br />
                اس دن عملے کی باقاعدہ حاضری کے اختیارات بند رکھے گئے ہیں تاکہ غلط اندراج نہ ہو۔
              </p>
              <button
                type="button"
                id="staffHolidayOverrideBtn"
                className="staff-holiday-btn-override"
                onClick={() => setAllowHolidayOverride(true)}
              >
                اگر ادارہ کھلا تھا تو استثنائی طور پر حاضری درج کریں
              </button>
            </div>
          ) : staffMembers.length === 0 ? (
            <p style={{ textAlign: "center", color: "var(--muted)" }}>سسٹم میں کوئی استاد موجود نہیں ہے۔ کلاسز والے حصے میں جا کر کلاس اور استاد شامل کریں۔</p>
          ) : (
            <div className="table-responsive" style={{ marginTop: "20px" }}>
              <table>
                <thead>
                  <tr>
                    <th>ٹیچر ID</th>
                    <th>نام استاد</th>
                    <th>معیاری وقت</th>
                    <th>حیثیت</th>
                    <th>آمد کا وقت</th>
                    <th>دیر (منٹ)</th>
                    <th>روانگی کا وقت</th>
                    <th>جلد روانگی (منٹ)</th>
                    <th>ریمارکس</th>
                  </tr>
                </thead>
                <tbody>
                  {staffMembers.map(staff => {
                    const formData = staffAttFormData[staff.teacherId] || { status: 'present', checkIn: staff.shiftStart, checkOut: staff.shiftEnd, remarks: '', lateMinutes: 0, earlyLeaveMinutes: 0 };
                    const savedRec = (staffAttendance[staffAttDate] && (
                      staffAttendance[staffAttDate][staff.teacherId] ||
                      staffAttendance[staffAttDate][staff.name] ||
                      staffAttendance[staffAttDate][staff.id]
                    )) || null;
                    const checkInStatus = savedRec?.status;
                    const isLockedAbsentOrLeave = staffSession === 'checkout' && (checkInStatus === 'absent' || checkInStatus === 'leave');
                    const effectiveStatus = isLockedAbsentOrLeave ? checkInStatus : (formData.status || 'present');
                    const isPresentOrHalf = effectiveStatus === 'present' || effectiveStatus === 'half_leave';
                    const disable = !isPresentOrHalf;
                    return (
                      <tr key={staff.teacherId}>
                        <td><strong>{staff.teacherId}</strong></td>
                        <td><strong>{staff.name}</strong></td>
                        <td><span style={{ fontSize: "0.85rem", color: "#555" }}>{staff.shiftStart} تا {staff.shiftEnd}</span></td>
                        <td>
                          <select
                            style={{ width: "auto", minWidth: "120px", padding: "5px" }}
                            value={effectiveStatus}
                            onChange={e => {
                              if (!isLockedAbsentOrLeave) {
                                handleStaffAttChange(staff.teacherId, 'status', e.target.value);
                              }
                            }}
                            disabled={isLockedAbsentOrLeave}
                            title={isLockedAbsentOrLeave ? `چیک اِن میں ${checkInStatus === 'absent' ? 'غیر حاضر' : 'رخصت'} درج ہے، چیک آؤٹ میں تبدیل نہیں ہو سکتا` : ""}
                          >
                            <option value="present" disabled={isLockedAbsentOrLeave}>حاضر</option>
                            <option value="absent" disabled={isLockedAbsentOrLeave && checkInStatus !== 'absent'}>غیر حاضر</option>
                            <option value="leave" disabled={isLockedAbsentOrLeave && checkInStatus !== 'leave'}>رخصت</option>
                            <option value="half_leave" disabled={isLockedAbsentOrLeave}>آدھی چھٹی</option>
                          </select>
                          {isLockedAbsentOrLeave && (
                            <div className="staff-locked-status-hint">
                              چیک اِن سے مقفل ({checkInStatus === 'absent' ? 'غیر حاضر' : 'رخصت'})
                            </div>
                          )}
                        </td>
                        <td>
                          <input
                            type="time"
                            value={formData.checkIn || ''}
                            onChange={e => handleStaffAttChange(staff.teacherId, 'checkIn', e.target.value)}
                            disabled={disable || staffSession === 'checkout'}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            style={{ width: "70px", padding: "5px" }}
                            value={formData.lateMinutes !== undefined && formData.lateMinutes !== null ? formData.lateMinutes : ''}
                            onChange={e => handleStaffAttChange(staff.teacherId, 'lateMinutes', e.target.value)}
                            disabled={disable || staffSession === 'checkout'}
                          />
                          {formData.status === 'half_leave' && (
                            <div className="half-leave-helper">
                              آدھی چھٹی والے دن صرف وہ منٹ لکھیں جو آدھی چھٹی کے علاوہ ہوں۔
                            </div>
                          )}
                        </td>
                        <td>
                          <input
                            type="time"
                            value={formData.checkOut || ''}
                            onChange={e => handleStaffAttChange(staff.teacherId, 'checkOut', e.target.value)}
                            disabled={disable || staffSession === 'checkin'}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            style={{ width: "70px", padding: "5px" }}
                            value={formData.earlyLeaveMinutes !== undefined && formData.earlyLeaveMinutes !== null ? formData.earlyLeaveMinutes : ''}
                            onChange={e => handleStaffAttChange(staff.teacherId, 'earlyLeaveMinutes', e.target.value)}
                            disabled={disable || staffSession === 'checkin'}
                          />
                          {formData.status === 'half_leave' && (
                            <div className="half-leave-helper">
                              آدھی چھٹی والے دن صرف وہ منٹ لکھیں جو آدھی چھٹی کے علاوہ ہوں۔
                            </div>
                          )}
                        </td>
                        <td>
                          <input
                            type="text"
                            placeholder="ریمارکس..."
                            style={{ width: "100%", padding: "5px" }}
                            value={formData.remarks || ''}
                            onChange={e => handleStaffAttChange(staff.teacherId, 'remarks', e.target.value)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {(!isHoliday || hasSavedStaffRecordsForDate || allowHolidayOverride) && staffAttDate && staffMembers.length > 0 && (
          <div className="btn-container" style={{ marginTop: "20px", gap: "14px", justifyContent: "center" }}>
            {staffSession === 'checkin' && (
              <button onClick={saveStaffAttendanceCheckIn} className="checkin-save-btn" style={{ display: "inline-block" }}>
                چیک اِن محفوظ کریں
              </button>
            )}
            {staffSession === 'checkout' && (
              <button onClick={saveStaffAttendanceCheckOut} className="checkout-save-btn" style={{ display: "inline-block" }}>
                چیک آؤٹ محفوظ کریں
              </button>
            )}
          </div>
        )}
      </div>
      )}
    
    </div>
  );
}
