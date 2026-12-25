import React, { useState, useEffect, useRef } from 'react';
import { useMadrasa } from '../context/MadrasaContext';
import { usePlanFeatureAccess, resolveFeatureTab } from '../hooks/usePlanFeatureAccess';
import { countOccupiedStudentSeats } from '../utils/studentSeatQuota';
import PlanLockedPage from '../components/PlanLockedPage';
import PlanAccessLoading from '../components/PlanAccessLoading';
import { DEFAULT_CLASSES } from '../constants/defaults';
import { isValidUUID } from '../lib/supabaseClient';
import PrintPortal from '../components/PrintPortal';
import BulkStudentImportExport from '../components/BulkStudentImportExport';
import { initializeDepartmentStartDates } from '../utils/hifzCompletionFormLogic';
import { applyPrintPage } from '../utils/printPage';
import './Admissions.css';
import '../styles/LegacyPrintShell.css';
import './AdmissionFormPrint.css';
import './BulkStudentImportExport.css';

const ADMISSION_TABS = [
  { id: 'new', label: 'نیا داخلہ', featureKey: 'admissions.manage' },
  { id: 'search', label: 'طالب علم تلاش', featureKey: 'admissions.view' },
  { id: 'all', label: 'تمام طلباء', featureKey: 'admissions.view' },
  { id: 'classes', label: 'تمام کلاسز', featureKey: 'admissions.manage' },
  { id: 'withdraw', label: 'اخراج / روانگی', featureKey: 'admissions.manage' },
  { id: 'withdrawn_list', label: 'خارج شدہ طلباء', featureKey: 'admissions.view' },
  { id: 'printform', label: 'پرنٹیبل داخلہ فارم', featureKey: 'admissions.view' },
  { id: 'bulk_io', label: 'بلک امپورٹ و ایکسپورٹ', featureKeys: ['admissions.bulkImport', 'admissions.export'] }
];

export const calculateAge = (dVal, mVal, yVal, admVal) => {
  dVal = parseInt(dVal, 10); mVal = parseInt(mVal, 10); yVal = parseInt(yVal, 10);
  if (!dVal || !mVal || !yVal || !admVal || isNaN(dVal) || isNaN(mVal) || isNaN(yVal)) return '';
  if (mVal < 1 || mVal > 12 || dVal < 1 || dVal > 31 || yVal < 1900) return 'غلط تاریخ';
  const dob = new Date(yVal, mVal - 1, dVal);
  if (dob.getDate() !== dVal || dob.getMonth() !== (mVal - 1)) return 'غلط تاریخ';
  const adm = new Date(admVal);
  if (adm < dob) return 'غلط تاریخ';

  let years = adm.getFullYear() - dob.getFullYear();
  let months = adm.getMonth() - dob.getMonth();
  let days = adm.getDate() - dob.getDate();

  if (days < 0) { months--; const prevMonth = new Date(adm.getFullYear(), adm.getMonth(), 0); days += prevMonth.getDate(); }
  if (months < 0) { years--; months += 12; }

  let ageStr = [];
  if (years > 0) ageStr.push(`${years} سال`);
  if (months > 0) ageStr.push(`${months} ماہ`);
  if (days > 0) ageStr.push(`${days} دن`);
  return ageStr.length > 0 ? ageStr.join('، ') : '0 دن';
};

export const parseDobString = (dobStr) => {
  if (!dobStr || typeof dobStr !== 'string') return null;
  const trimmed = dobStr.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/[-/.\s]+/);
  if (parts.length !== 3) return null;

  let y = '', m = '', d = '';
  if (parts[0].length === 4 && !isNaN(parts[0])) {
    y = parts[0];
    m = parts[1].padStart(2, '0');
    d = parts[2].padStart(2, '0');
  } else if (parts[2].length === 4 && !isNaN(parts[2])) {
    d = parts[0].padStart(2, '0');
    m = parts[1].padStart(2, '0');
    y = parts[2];
  } else {
    return null;
  }

  const yNum = parseInt(y, 10);
  const mNum = parseInt(m, 10);
  const dNum = parseInt(d, 10);

  if (yNum >= 1900 && yNum <= 2100 && mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
    return { year: y, month: m, day: d, formatted: `${y}-${m}-${d}` };
  }
  return null;
};

// Robust helper to check if a student belongs to a given class
export const isStudentInClass = (student, cls) => {
  if (!student || !cls) return false;
  // Exclude withdrawn / left students
  if (student.isWithdrawn === true || student.status === 'left' || student.status === 'withdrawn') {
    return false;
  }
  if (student.isFeeRecord || student.isExamRecord) return false;

  const targetClassId = String(cls.id || '').trim();
  const targetClassName = String(cls.name || cls.class_name || cls.className || '').trim();

  const stdClassId = String(student.admClass || student.class_id || student.classId || '').trim();
  const stdClassName = String(student.className || student.class_name || '').trim();

  // 1. Direct ID match
  if (targetClassId && stdClassId && targetClassId === stdClassId) return true;

  // 2. Direct Name match
  if (targetClassName && (stdClassId === targetClassName || stdClassName === targetClassName)) return true;

  // 3. Fallback matching
  if (targetClassName && student.admClass && String(student.admClass).trim() === targetClassName) return true;

  return false;
};

export const mapSupabaseToUi = (row) => {
  if (!row) return null;
  if (row.isAdmissionProfile) return row;

  let dobYear = '', dobMonth = '', dobDay = '';
  if (row.date_of_birth) {
    const parts = row.date_of_birth.split('-');
    if (parts.length === 3) {
      dobYear = parts[0];
      dobMonth = parts[1];
      dobDay = parts[2];
    }
  }
  const fatherNameVal = row.father_name || '';
  const computedAge = (dobDay && dobMonth && dobYear && row.admission_date)
    ? calculateAge(dobDay, dobMonth, dobYear, row.admission_date)
    : '';

  const nameEng = (row.name_english || row.nameEnglish || '').toUpperCase();
  const fatherEng = (row.father_name_english || row.fatherNameEnglish || '').toUpperCase();

  return {
    id: row.id,
    isAdmissionProfile: true,
    admRegNo: row.roll_number || '',
    admDate: row.admission_date || '',
    name: row.name || '',
    admName: row.name || '',
    nameEnglish: nameEng,
    admNameEnglish: nameEng,
    admFatherName: fatherNameVal,
    fatherName: fatherNameVal,
    fatherNameEnglish: fatherEng,
    admFatherNameEnglish: fatherEng,
    admDepartment: row.department || row.section || '',
    initialDepartment: row.initial_department || row.department || row.section || '',
    qaidaStartDate: row.qaida_start_date || '',
    qaidaCompletionDate: row.qaida_completion_date || '',
    naziraStartDate: row.nazira_start_date || '',
    naziraCompletionDate: row.nazira_completion_date || '',
    hifzStartDate: row.hifz_start_date || '',
    hifzCompletionDate: row.hifz_completion_date || '',
    admClass: row.class_id || '',
    admGender: row.gender || 'لڑکا',
    admDobFull: row.date_of_birth || '',
    admDobDay: dobDay,
    admDobMonth: dobMonth,
    admDobYear: dobYear,
    admAge: computedAge,
    admBForm: row.b_form_number || '',
    admAddress: row.address || '',
    admPrevMadrasa: row.previous_madrasa || '',
    admPrevEducation: row.previous_education || '',
    admPrevLeavingReason: row.previous_leaving_reason || '',
    fatherCnic: row.father_cnic || '',
    fatherEdu: row.father_education || '',
    fatherOcc: row.father_occupation || '',
    fatherMobile: row.father_mobile || '',
    fatherWhatsapp: row.father_whatsapp || '',
    fatherEmail: row.father_email || '',
    fatherIncome: row.father_income || '',
    isFatherGuardian: row.is_father_guardian === false ? 'no' : 'yes',
    motherName: row.mother_name || '',
    motherCnic: row.mother_cnic || '',
    motherEdu: row.mother_education || '',
    motherOcc: row.mother_occupation || '',
    motherMobile: row.mother_mobile || '',
    motherWhatsapp: row.mother_whatsapp || '',
    motherIncome: row.mother_income || '',
    guardianName: row.guardian_name || '',
    guardianRel: row.guardian_relation || '',
    guardianCnic: row.guardian_cnic || '',
    guardianEdu: row.guardian_education || '',
    guardianOcc: row.guardian_occupation || '',
    guardianIncome: row.guardian_income || '',
    guardianMobile: row.guardian_mobile || '',
    guardianWhatsapp: row.guardian_whatsapp || '',
    isWithdrawn: row.status === 'left',
    status: row.status || 'active',
    withdrawDate: row.withdrawal_date || '',
    withdrawReason: row.withdrawal_reason || ''
  };
};

export const mapUiToSupabase = (data) => {
  let date_of_birth = null;

  if (data.admDobFull && typeof data.admDobFull === 'string' && data.admDobFull.trim()) {
    const parsed = parseDobString(data.admDobFull);
    if (parsed) date_of_birth = parsed.formatted;
  }

  if (!date_of_birth && data.admDobYear && data.admDobMonth && data.admDobDay) {
    const y = String(data.admDobYear).padStart(4, '0');
    const m = String(data.admDobMonth).padStart(2, '0');
    const d = String(data.admDobDay).padStart(2, '0');
    date_of_birth = `${y}-${m}-${d}`;
  }

  const father_name = (data.admFatherName || data.fatherName || '').trim();
  const name_english = (data.admNameEnglish || data.nameEnglish || '').trim().toUpperCase();
  const father_name_english = (data.admFatherNameEnglish || data.fatherNameEnglish || '').trim().toUpperCase();

  const dept = data.admDepartment || data.department || null;
  const milestones = initializeDepartmentStartDates(data.admDate, dept, {
    initial_department: data.initialDepartment || data.initial_department,
    qaida_start_date: data.qaidaStartDate || data.qaida_start_date,
    qaida_completion_date: data.qaidaCompletionDate || data.qaida_completion_date,
    nazira_start_date: data.naziraStartDate || data.nazira_start_date,
    nazira_completion_date: data.naziraCompletionDate || data.nazira_completion_date,
    hifz_start_date: data.hifzStartDate || data.hifz_start_date,
    hifz_completion_date: data.hifzCompletionDate || data.hifz_completion_date
  });

  return {
    roll_number: data.admRegNo || null,
    admission_date: data.admDate || null,
    name: (data.admName || data.name || '').trim(),
    name_english: name_english || null,
    father_name: father_name,
    father_name_english: father_name_english || null,
    department: dept,
    initial_department: milestones.initial_department || null,
    qaida_start_date: milestones.qaida_start_date || null,
    qaida_completion_date: milestones.qaida_completion_date || null,
    nazira_start_date: milestones.nazira_start_date || null,
    nazira_completion_date: milestones.nazira_completion_date || null,
    hifz_start_date: milestones.hifz_start_date || null,
    hifz_completion_date: milestones.hifz_completion_date || null,
    class_id: data.admClass || data.class_id || null,
    gender: data.admGender || 'لڑکا',
    date_of_birth: date_of_birth,
    b_form_number: data.admBForm || null,
    address: data.admAddress || null,
    previous_madrasa: (data.admPrevMadrasa || data.previous_madrasa || '').trim() || null,
    previous_education: (data.admPrevEducation || data.previous_education || '').trim() || null,
    previous_leaving_reason: (data.admPrevLeavingReason || data.previous_leaving_reason || '').trim() || null,
    father_cnic: data.fatherCnic || null,
    father_education: data.fatherEdu || null,
    father_occupation: data.fatherOcc || null,
    father_mobile: data.fatherMobile || null,
    father_whatsapp: data.fatherWhatsapp || null,
    father_email: data.fatherEmail || null,
    father_income: data.fatherIncome || null,
    is_father_guardian: data.isFatherGuardian === 'yes',
    mother_name: data.motherName || null,
    mother_cnic: data.motherCnic || null,
    mother_education: data.motherEdu || null,
    mother_occupation: data.motherOcc || null,
    mother_mobile: data.motherMobile || null,
    mother_whatsapp: data.motherWhatsapp || null,
    mother_income: data.motherIncome || null,
    guardian_name: data.guardianName || null,
    guardian_relation: data.guardianRel || null,
    guardian_cnic: data.guardianCnic || null,
    guardian_education: data.guardianEdu || null,
    guardian_occupation: data.guardianOcc || null,
    guardian_income: data.guardianIncome || null,
    guardian_mobile: data.guardianMobile || null,
    guardian_whatsapp: data.guardianWhatsapp || null,
    guardian_phone: data.fatherMobile || data.guardianMobile || null,
    status: data.isWithdrawn ? 'left' : (data.status || 'active'),
    withdrawal_date: data.withdrawDate || null,
    withdrawal_reason: data.withdrawReason || null
  };
};

export default function Admissions() {
  const {
    activeMadrasaId,
    activeMadrasa,
    activeLogo,
    maxStudents,
    planName,
    planDetails,
    activeStudentsCount,
    fetchActiveStudentsCount,
    checkStudentQuota,
    fetchClassesFromSupabase,
    classesList: contextClassesList,
    setClassesList: setContextClassesList,
    seedDefaultClassesForMadrasa,
    addClassToSupabase,
    updateClassInSupabase,
    deleteClassFromSupabase,
    deleteStudentFromSupabase,
    fetchStudentsFromSupabase,
    addStudentToSupabase,
    addBulkStudentsToSupabase,
    updateStudentInSupabase,
    withdrawStudentInSupabase
  } = useMadrasa();
  const [activeTab, setActiveTab] = useState('new');
  const { loading: accessLoading, accessFor } = usePlanFeatureAccess();
  const visibleAdmissionTabs = ADMISSION_TABS.filter((tab) => {
    const keys = tab.featureKeys || [tab.featureKey];
    return keys.some((key) => accessFor(key).status !== 'hidden');
  });
  const currentTab = resolveFeatureTab(ADMISSION_TABS, activeTab, accessFor);
  const getTabAccess = (tabId) => {
    const tab = ADMISSION_TABS.find((t) => t.id === tabId);
    if (!tab) return { status: 'hidden', message: '' };
    if (tab.featureKeys) {
      const accesses = tab.featureKeys.map((key) => accessFor(key));
      const open = accesses.find((a) => a.status === 'open');
      if (open) return open;
      const locked = accesses.find((a) => a.status === 'locked');
      return locked || { status: 'hidden', message: '' };
    }
    return accessFor(tab.featureKey);
  };
  const currentTabAccess = currentTab ? getTabAccess(currentTab) : { status: 'hidden', message: '' };
  const canEditCurrentTab = currentTabAccess.canEdit !== false;
  const canDeleteCurrentTab = currentTabAccess.canDelete !== false;
  const [bulkIoClassId, setBulkIoClassId] = useState('');
  const [records, setRecords] = useState([]);
  const [quotaErrorMsg, setQuotaErrorMsg] = useState('');
  const [classesList, setClassesList] = useState(() => (
    contextClassesList && contextClassesList.length > 0 ? contextClassesList : []
  ));

  // Sync classes with central MadrasaContext
  useEffect(() => {
    if (contextClassesList && Array.isArray(contextClassesList) && contextClassesList.length > 0) {
      setClassesList(contextClassesList);
    }
  }, [contextClassesList]);
  const [loading, setLoading] = useState(true);
  const [wizardStep, setWizardStep] = useState(1);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(1);
  const [editingStudentId, setEditingStudentId] = useState(null);

  // Class Management State
  const [classSearchQuery, setClassSearchQuery] = useState('');
  const [expandedClassId, setExpandedClassId] = useState(null);
  const [classActionLoading, setClassActionLoading] = useState(false);
  const [printClassData, setPrintClassData] = useState(null);
  const classPageCleanupRef = useRef(null);
  const classFallbackTimerRef = useRef(null);
  const [isPrintingAdmissionForm, setIsPrintingAdmissionForm] = useState(false);
  const admissionPageCleanupRef = useRef(null);
  const admissionPrintedRef = useRef(false);

  const clearClassFallbackTimer = () => {
    if (classFallbackTimerRef.current !== null) {
      clearTimeout(classFallbackTimerRef.current);
      classFallbackTimerRef.current = null;
    }
  };

  const cleanupClassPageStyle = () => {
    if (typeof classPageCleanupRef.current === 'function') {
      classPageCleanupRef.current();
      classPageCleanupRef.current = null;
    }
  };

  const cleanupAdmissionPageStyle = () => {
    if (typeof admissionPageCleanupRef.current === 'function') {
      admissionPageCleanupRef.current();
      admissionPageCleanupRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearClassFallbackTimer();
      if (typeof document !== 'undefined') {
        document.body.classList.remove('printing-class-sheet');
        document.body.classList.remove('printing-admission-form');
      }
      cleanupClassPageStyle();
      cleanupAdmissionPageStyle();
    };
  }, []);

  useEffect(() => {
    if (!isPrintingAdmissionForm) return undefined;

    let cancelled = false;
    let frameId = null;
    let readyTimeoutId = null;
    let cancelWatermarkWait = null;

    const clearReadyWait = () => {
      if (readyTimeoutId !== null) {
        clearTimeout(readyTimeoutId);
        readyTimeoutId = null;
      }
      if (cancelWatermarkWait) {
        cancelWatermarkWait();
        cancelWatermarkWait = null;
      }
    };

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        cleanup();
      }
    };

    const cleanup = () => {
      cancelled = true;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      clearReadyWait();
      if (typeof document !== 'undefined') {
        document.body.classList.remove('printing-admission-form');
      }
      cleanupAdmissionPageStyle();
      window.removeEventListener('afterprint', cleanup);
      window.removeEventListener('keydown', handleEscape);
      setIsPrintingAdmissionForm(false);
      admissionPrintedRef.current = false;
    };

    window.addEventListener('afterprint', cleanup);
    window.addEventListener('keydown', handleEscape);

    const invokePrint = () => {
      if (cancelled) return;
      cleanupAdmissionPageStyle();
      admissionPageCleanupRef.current = applyPrintPage('portrait');
      if (typeof document !== 'undefined') {
        document.body.classList.add('printing-admission-form');
      }
      window.print();
    };

    const decodeAndPrint = (img) => {
      let decodePromise;
      try {
        decodePromise = typeof img.decode === 'function' ? img.decode() : Promise.resolve();
      } catch {
        invokePrint();
        return;
      }
      Promise.resolve(decodePromise)
        .catch(() => {})
        .then(() => {
          if (!cancelled) invokePrint();
        });
    };

    const waitForWatermarkImage = (img, deadline) => {
      if (cancelled) return;

      if (img.complete) {
        decodeAndPrint(img);
        return;
      }

      if (Date.now() >= deadline) {
        invokePrint();
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onError);
        if (readyTimeoutId !== null) {
          clearTimeout(readyTimeoutId);
          readyTimeoutId = null;
        }
        if (cancelled) return;
        if (img.complete && img.naturalWidth > 0) {
          decodeAndPrint(img);
        } else {
          invokePrint();
        }
      };
      const onLoad = () => finish();
      const onError = () => finish();

      img.addEventListener('load', onLoad);
      img.addEventListener('error', onError);
      cancelWatermarkWait = () => {
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onError);
      };
      readyTimeoutId = setTimeout(finish, Math.max(0, deadline - Date.now()));
    };

    const waitForWatermarkAndPrint = (deadline) => {
      if (cancelled) return;
      const img = document.querySelector('#print-portal-root .admission-print-portal-sheet .a4-watermark');
      if (!img) {
        if (Date.now() >= deadline) {
          invokePrint();
          return;
        }
        frameId = requestAnimationFrame(() => {
          frameId = null;
          waitForWatermarkAndPrint(deadline);
        });
        return;
      }
      waitForWatermarkImage(img, deadline);
    };

    frameId = requestAnimationFrame(() => {
      frameId = null;
      if (cancelled || admissionPrintedRef.current) return;
      admissionPrintedRef.current = true;

      if (activeLogo) {
        waitForWatermarkAndPrint(Date.now() + 2500);
      } else {
        invokePrint();
      }
    });

    return () => {
      cancelled = true;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      clearReadyWait();
      if (typeof document !== 'undefined') {
        document.body.classList.remove('printing-admission-form');
      }
      cleanupAdmissionPageStyle();
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('afterprint', cleanup);
      admissionPrintedRef.current = false;
    };
  }, [isPrintingAdmissionForm, activeLogo]);

  const triggerAdmissionFormPrint = () => {
    admissionPrintedRef.current = false;
    setIsPrintingAdmissionForm(true);
  };

  const triggerClassPrint = (cls, studentsList = null) => {
    const listToPrint = (studentsList && Array.isArray(studentsList))
      ? studentsList
      : records.filter(r => isStudentInClass(r, cls));

    setPrintClassData({
      ...cls,
      students: listToPrint
    });

    requestAnimationFrame(() => {
      cleanupClassPageStyle();
      classPageCleanupRef.current = applyPrintPage('portrait');

      if (typeof document !== 'undefined') {
        document.body.classList.add('printing-class-sheet');

        const cleanup = () => {
          clearClassFallbackTimer();
          document.body.classList.remove('printing-class-sheet');
          cleanupClassPageStyle();
          setPrintClassData(null);
          window.removeEventListener('afterprint', cleanup);
        };

        clearClassFallbackTimer();
        window.addEventListener('afterprint', cleanup);
        classFallbackTimerRef.current = setTimeout(cleanup, 3000);
      }

      window.print();
    });
  };

  // Class Add/Edit Modal State
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [classModalMode, setClassModalMode] = useState('add');
  const [modalClassId, setModalClassId] = useState(null);
  const [modalClassName, setModalClassName] = useState('');
  const [modalTeacherName, setModalTeacherName] = useState('');

  // Quick Add Student to Class State
  const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
  const [addStudentClassId, setAddStudentClassId] = useState('');
  const [addStudentName, setAddStudentName] = useState('');
  const [addStudentFatherName, setAddStudentFatherName] = useState('');
  const [addStudentRegNo, setAddStudentRegNo] = useState('');
  const [addStudentPhone, setAddStudentPhone] = useState('');
  const [addStudentGender, setAddStudentGender] = useState('لڑکا');

  // Quick Edit Student State
  const [isEditStudentModalOpen, setIsEditStudentModalOpen] = useState(false);
  const [editStudentId, setEditStudentId] = useState(null);
  const [editStudentName, setEditStudentName] = useState('');
  const [editStudentFatherName, setEditStudentFatherName] = useState('');
  const [editStudentRegNo, setEditStudentRegNo] = useState('');
  const [editStudentClassId, setEditStudentClassId] = useState('');

  const initialFormData = {
    admRegNo: '', admDate: '', admName: '', admNameEnglish: '', admFatherName: '', admFatherNameEnglish: '', admDepartment: '', admClass: '', admGender: 'لڑکا',
    initialDepartment: '', qaidaStartDate: '', qaidaCompletionDate: '', naziraStartDate: '', naziraCompletionDate: '', hifzStartDate: '', hifzCompletionDate: '',
    admDobDay: '', admDobMonth: '', admDobYear: '', admAge: '', admBForm: '', admAddress: '',
    admPrevMadrasa: '', admPrevEducation: '', admPrevLeavingReason: '',
    fatherName: '', fatherCnic: '', fatherEdu: '', fatherOcc: '', fatherMobile: '', fatherWhatsapp: '', fatherEmail: '', fatherIncome: '', isFatherGuardian: 'yes',
    motherName: '', motherCnic: '', motherEdu: '', motherOcc: '', motherMobile: '', motherWhatsapp: '', motherIncome: '',
    guardianName: '', guardianRel: '', guardianCnic: '', guardianEdu: '', guardianOcc: '', guardianIncome: '', guardianMobile: '', guardianWhatsapp: ''
  };
  const [formData, setFormData] = useState(initialFormData);

  const [searchId, setSearchId] = useState('');
  const [searchName, setSearchName] = useState('');

  const [withdrawSearchId, setWithdrawSearchId] = useState('');
  const [withdrawStudent, setWithdrawStudent] = useState(null);
  const [withdrawDate, setWithdrawDate] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');

  const [profileModal, setProfileModal] = useState(null);
  const [printStudentId, setPrintStudentId] = useState('');

  const selectedPrintStudent = records.find(r => r.isAdmissionProfile && r.admRegNo === printStudentId) || null;

  const getClassDetails = (clsId) => {
    if (!clsId) return { name: 'غیر معین کلاس', teacher: 'استاد مقرر نہیں' };
    const cls = classesList.find(c => c.id === clsId || String(c.id) === String(clsId) || c.name === clsId || c.class_name === clsId);
    if (cls) {
      return {
        name: cls.name || cls.class_name || cls.className || 'غیر معین کلاس',
        teacher: cls.teacher || cls.teacher_name || cls.teacherName || 'استاد مقرر نہیں'
      };
    }
    return { name: clsId, teacher: 'استاد مقرر نہیں' };
  };

  const getClassName = (clsId) => getClassDetails(clsId).name;

  const getAgeParts = (student) => {
    if (!student || !student.admAge) return { day: '', month: '', year: '' };
    const ageStr = student.admAge;
    const yearMatch = ageStr.match(/(\d+)\s*سال/);
    const monthMatch = ageStr.match(/(\d+)\s*ماہ/);
    const dayMatch = ageStr.match(/(\d+)\s*دن/);
    return {
      year: yearMatch ? yearMatch[1] : '',
      month: monthMatch ? monthMatch[1] : '',
      day: dayMatch ? dayMatch[1] : ''
    };
  };

  const printAgeParts = getAgeParts(selectedPrintStudent);

  const generateNewAdmissionId = (currentRecords = records) => {
    let maxId = 0;
    currentRecords.forEach(r => {
      if (r.admRegNo && !isNaN(r.admRegNo)) maxId = Math.max(maxId, parseInt(r.admRegNo, 10));
    });
    const nextRegNo = (maxId + 1).toString().padStart(2, '0');
    setFormData(prev => ({ ...prev, admRegNo: nextRegNo }));
  };

  const [fetchError, setFetchError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      setLoading(true);
      setFetchError(null);
      try {
        let hasError = false;
        const [clsData, stdData] = await Promise.all([
          fetchClassesFromSupabase(activeMadrasaId).catch(err => {
            console.error('Classes fetch error:', err);
            hasError = true;
            return null;
          }),
          fetchStudentsFromSupabase(activeMadrasaId).catch(err => {
            console.error('Students fetch error:', err);
            hasError = true;
            return null;
          })
        ]);

        if (!isMounted) return;

        if (clsData && clsData.length > 0) {
          setClassesList(clsData);
          if (setContextClassesList) setContextClassesList(clsData);
        } else {
          // If no classes exist yet in database/storage for this madrasa, auto-seed the 5 default classes!
          try {
            const seeded = await seedDefaultClassesForMadrasa(activeMadrasaId);
            if (isMounted && seeded && seeded.length > 0) {
              setClassesList(seeded);
              if (setContextClassesList) setContextClassesList(seeded);
            } else if (isMounted) {
              setClassesList(DEFAULT_CLASSES);
              if (setContextClassesList) setContextClassesList(DEFAULT_CLASSES);
            }
          } catch (seedErr) {
            console.warn('Auto-seed classes warning:', seedErr);
            if (isMounted) {
              setClassesList(DEFAULT_CLASSES);
              if (setContextClassesList) setContextClassesList(DEFAULT_CLASSES);
            }
          }
        }

        if (stdData) {
          const mapped = stdData.map(mapSupabaseToUi).filter(Boolean);
          setRecords(mapped);
          generateNewAdmissionId(mapped);
        }

        if (hasError) {
          setFetchError('سرور سے ڈیٹا حاصل کرنے میں دشواری پیش آئی ہے۔ براہ کرم صفحہ ریفریش کریں یا اپنا انٹرنیٹ کنکشن چیک کریں۔');
        }
      } catch (err) {
        console.error('Data loading error:', err);
        if (isMounted) {
          setFetchError('سرور سے ڈیٹا حاصل کرنے میں دشواری پیش آئی ہے۔ براہ کرم صفحہ ریفریش کریں۔');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadData();
    const today = new Date().toISOString().split('T')[0];
    setFormData(prev => ({ ...prev, admDate: prev.admDate || today }));

    return () => { isMounted = false; };
  }, [activeMadrasaId]);

  const formatBForm = (val) => {
    let clean = (val || '').replace(/\D/g, ''); 
    if (clean.length > 13) clean = clean.substring(0, 13);
    let formatted = clean;
    if (clean.length > 5 && clean.length <= 12) formatted = clean.substring(0, 5) + '-' + clean.substring(5);
    else if (clean.length > 12) formatted = clean.substring(0, 5) + '-' + clean.substring(5, 12) + '-' + clean.substring(12, 13);
    return formatted;
  };

  const formatPhoneNumber = (val) => {
    let clean = (val || '').replace(/\D/g, '');
    if (clean.length > 11) clean = clean.substring(0, 11);
    let formatted = clean;
    if (clean.length > 4) formatted = clean.substring(0, 4) + '-' + clean.substring(4);
    return formatted;
  };

  const handleInputChange = (e) => {
    const { id, name, value, type } = e.target;
    const field = type === 'radio' ? name : (id || name);
    let val = value;

    if (['admBForm', 'fatherCnic', 'motherCnic', 'guardianCnic'].includes(field)) val = formatBForm(value);
    else if (['fatherMobile', 'fatherWhatsapp', 'motherMobile', 'motherWhatsapp', 'guardianMobile', 'guardianWhatsapp'].includes(field)) val = formatPhoneNumber(value);
    else if (['admNameEnglish', 'admFatherNameEnglish'].includes(field)) val = value.toUpperCase();

    setFormData(prev => {
      const next = { ...prev, [field]: val };
      if (['admDobDay', 'admDobMonth', 'admDobYear', 'admDate'].includes(field)) {
        next.admAge = calculateAge(next.admDobDay, next.admDobMonth, next.admDobYear, next.admDate);
      }
      if (field === 'admDepartment' || field === 'admDate') {
        const d = next.admDepartment;
        const date = next.admDate;
        if (d && date) {
          if (d === 'قاعدہ' && !next.qaidaStartDate) next.qaidaStartDate = date;
          else if (d === 'ناظرہ' && !next.naziraStartDate) next.naziraStartDate = date;
          else if (d === 'حفظ' && !next.hifzStartDate) next.hifzStartDate = date;
          if (!next.initialDepartment) next.initialDepartment = d;
        }
      }
      return next;
    });
  };

  const handleTabChange = (tab) => {
    if (accessLoading) return;
    if (resolveFeatureTab(ADMISSION_TABS, tab, accessFor) !== tab) return;
    setActiveTab(tab);
    if (tab === 'new') {
      setWizardStep(1);
      setMaxUnlockedStep(1);
      generateNewAdmissionId(records);
      const today = new Date().toISOString().split('T')[0];
      setFormData(prev => ({ ...prev, admDate: prev.admDate || today }));
    } else if (tab === 'withdraw') {
      setWithdrawSearchId('');
      setWithdrawStudent(null);
    } else if (tab === 'search' || tab === 'all') {
      setSearchId('');
      setSearchName('');
    } else if (tab === 'classes') {
      setClassSearchQuery('');
    }
  };

  // Class Management Handlers
  const openAddClassModal = () => {
    if (!canEditCurrentTab) return;
    setClassModalMode('add');
    setModalClassId(null);
    setModalClassName('');
    setModalTeacherName('');
    setIsClassModalOpen(true);
  };

  const openEditClassModal = (cls) => {
    if (!canEditCurrentTab) return;
    setClassModalMode('edit');
    setModalClassId(cls.id);
    setModalClassName(cls.name || cls.class_name || '');
    setModalTeacherName(cls.teacher || cls.teacher_name || '');
    setIsClassModalOpen(true);
  };

  const handleSaveClass = async (e) => {
    if (e) e.preventDefault();
    if (!canEditCurrentTab) return;
    if (!modalClassName.trim()) {
      alert('براہ کرم کلاس کا نام درج کریں۔');
      return;
    }
    setClassActionLoading(true);
    try {
      if (classModalMode === 'add') {
        const newCls = await addClassToSupabase({
          class_name: modalClassName.trim(),
          teacher_name: modalTeacherName.trim()
        }, activeMadrasaId);
        setClassesList(prev => [...(prev || []).filter(c => c.id !== newCls.id), newCls]);
        if (setContextClassesList) {
          setContextClassesList(prev => [...(prev || []).filter(c => c.id !== newCls.id), newCls]);
        }
        alert('کلاس کامیابی سے شامل ہو گئی ہے۔');
      } else {
        const updated = await updateClassInSupabase(modalClassId, {
          class_name: modalClassName.trim(),
          teacher_name: modalTeacherName.trim()
        }, activeMadrasaId);
        setClassesList(prev => (prev || []).map(c => (c.id === modalClassId || c.id === updated?.id) ? { ...c, ...updated } : c));
        if (setContextClassesList) {
          setContextClassesList(prev => (prev || []).map(c => (c.id === modalClassId || c.id === updated?.id) ? { ...c, ...updated } : c));
        }
        if (updated?.id && updated.id !== modalClassId) {
          setRecords(prev => prev.map(r => (r.admClass === modalClassId || r.class_id === modalClassId) ? { ...r, admClass: updated.id, class_id: updated.id } : r));
        }
        alert('کلاس کی تفصیلات کامیابی سے اپ ڈیٹ ہو گئی ہیں۔');
      }
      setIsClassModalOpen(false);
    } catch (err) {
      console.error('Save class error:', err);
      alert(err.message || 'کلاس محفوظ کرنے میں خرابی پیش آئی۔');
    } finally {
      setClassActionLoading(false);
    }
  };

  const handleDeleteClass = async (classId, className) => {
    if (!canEditCurrentTab || !canDeleteCurrentTab) return;
    const enrolledStudents = records.filter(r => r.isAdmissionProfile && !r.isWithdrawn && (r.admClass === classId || r.class_id === classId));
    let confirmMsg = `کیا آپ واقعی "${className}" کو حذف کرنا چاہتے ہیں؟`;
    if (enrolledStudents.length > 0) {
      confirmMsg += `\nاس کلاس میں ${enrolledStudents.length} طلباء داخل ہیں۔ حذف کرنے پر ان طلباء کی تفویض کردہ کلاس خالی کر دی جائے گی۔`;
    }
    if (!window.confirm(confirmMsg)) return;

    setClassActionLoading(true);
    try {
      await deleteClassFromSupabase(classId, activeMadrasaId);
      setClassesList(prev => (prev || []).filter(c => c.id !== classId));
      if (setContextClassesList) {
        setContextClassesList(prev => (prev || []).filter(c => c.id !== classId));
      }
      setRecords(prev => prev.map(r => (r.admClass === classId || r.class_id === classId) ? { ...r, admClass: '', class_id: null } : r));
      if (expandedClassId === classId) setExpandedClassId(null);
      alert('کلاس کامیابی سے حذف کر دی گئی ہے۔');
    } catch (err) {
      console.error('Delete class error:', err);
      alert(err.message || 'کلاس حذف کرنے میں خرابی پیش آئی۔');
    } finally {
      setClassActionLoading(false);
    }
  };

  const openAddStudentToClass = (classId) => {
    if (!canEditCurrentTab) return;
    // Check quota before opening modal
    const currentActiveCount = countOccupiedStudentSeats(records);
    const limit = Number(maxStudents || activeMadrasa?.max_students || 50);
    if (currentActiveCount >= limit) {
      const err = `آپ کے ادارے کی منظور شدہ حد (${limit} طلباء) مکمل ہو چکی ہے۔ مزید طلباء کے اندراج کے لیے برائے کرم اپنا پلان اپ گریڈ فرمائیں۔`;
      setQuotaErrorMsg(err);
      alert(err);
      return;
    }

    setAddStudentClassId(classId);
    setAddStudentName('');
    setAddStudentFatherName('');
    setAddStudentPhone('');
    setAddStudentGender('لڑکا');

    let maxId = 0;
    records.forEach(r => {
      if (r.admRegNo && !isNaN(r.admRegNo)) maxId = Math.max(maxId, parseInt(r.admRegNo, 10));
    });
    setAddStudentRegNo((maxId + 1).toString().padStart(2, '0'));
    setIsAddStudentModalOpen(true);
  };

  const handleSaveNewStudentToClass = async (e) => {
    if (e) e.preventDefault();
    if (!canEditCurrentTab) return;
    if (!addStudentName.trim()) {
      alert('طالب علم کا نام درج کرنا لازمی ہے۔');
      return;
    }

    // Verify quota
    if (checkStudentQuota) {
      const quota = await checkStudentQuota(1, activeMadrasaId);
      if (!quota.allowed) {
        const err = `آپ کے ادارے کی منظور شدہ حد (${quota.maxStudents} طلباء) مکمل ہو چکی ہے۔ مزید طلباء کے اندراج کے لیے برائے کرم اپنا پلان اپ گریڈ فرمائیں۔`;
        setQuotaErrorMsg(err);
        alert(err);
        return;
      }
    }

    setClassActionLoading(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const payload = mapUiToSupabase({
        admRegNo: addStudentRegNo,
        admDate: today,
        admName: addStudentName.trim(),
        admFatherName: addStudentFatherName.trim(),
        admClass: addStudentClassId,
        admGender: addStudentGender,
        fatherMobile: addStudentPhone.trim()
      });
      const inserted = await addStudentToSupabase(payload, activeMadrasaId);
      const newUi = mapSupabaseToUi(inserted);
      setRecords(prev => [...prev, newUi]);
      setIsAddStudentModalOpen(false);
      setExpandedClassId(addStudentClassId);
      setQuotaErrorMsg('');
      alert('طالب علم کامیابی سے کلاس میں شامل کر دیا گیا ہے۔');
    } catch (err) {
      console.error('Add student to class error:', err);
      if (err.message && err.message.includes('منظور شدہ حد')) {
        setQuotaErrorMsg(err.message);
      }
      alert(err.message || 'طالب علم شامل کرنے میں خرابی پیش آئی۔');
    } finally {
      setClassActionLoading(false);
    }
  };

  const openEditStudentNameModal = (student) => {
    if (!canEditCurrentTab) return;
    setEditStudentId(student.id);
    setEditStudentName(student.name || '');
    setEditStudentFatherName(student.admFatherName || student.fatherName || '');
    setEditStudentRegNo(student.admRegNo || '');
    setEditStudentClassId(student.admClass || student.class_id || '');
    setIsEditStudentModalOpen(true);
  };

  const handleSaveEditStudent = async (e) => {
    if (e) e.preventDefault();
    if (!canEditCurrentTab) return;
    if (!editStudentName.trim()) {
      alert('طالب علم کا نام درج کرنا لازمی ہے۔');
      return;
    }
    setClassActionLoading(true);
    try {
      const existing = records.find(r => r.id === editStudentId) || {};
      const payload = mapUiToSupabase({
        ...existing,
        name: editStudentName.trim(),
        admName: editStudentName.trim(),
        admFatherName: editStudentFatherName.trim(),
        fatherName: editStudentFatherName.trim(),
        admRegNo: editStudentRegNo.trim(),
        admClass: editStudentClassId
      });
      const updated = await updateStudentInSupabase(editStudentId, payload);
      const updatedUi = mapSupabaseToUi(updated);
      setRecords(prev => prev.map(r => r.id === editStudentId ? { ...r, ...updatedUi } : r));
      setIsEditStudentModalOpen(false);
      alert('طالب علم کی تفصیلات کامیابی سے اپ ڈیٹ ہو گئی ہیں۔');
    } catch (err) {
      console.error('Update student name error:', err);
      alert(err.message || 'تفصیلات محفوظ کرنے میں خرابی پیش آئی۔');
    } finally {
      setClassActionLoading(false);
    }
  };

  const handleDeleteStudentFromClass = async (studentId, studentName) => {
    if (!canEditCurrentTab || !canDeleteCurrentTab) return;
    if (!window.confirm(`کیا آپ واقعی طالب علم "${studentName}" کا ریکارڈ مکمل طور پر حذف کرنا چاہتے ہیں؟\nیہ عمل ناقابل واپسی ہے۔`)) {
      return;
    }
    setClassActionLoading(true);
    try {
      await deleteStudentFromSupabase(studentId, activeMadrasaId);
      setRecords(prev => prev.filter(r => r.id !== studentId));
      alert('طالب علم کا ریکارڈ کامیابی سے حذف کر دیا گیا ہے۔');
    } catch (err) {
      console.error('Delete student error:', err);
      alert(err.message || 'طالب علم حذف کرنے میں خرابی پیش آئی۔');
    } finally {
      setClassActionLoading(false);
    }
  };

  const handleManualSeedDefaultClasses = async () => {
    if (!canEditCurrentTab) return;
    if (!window.confirm('کیا آپ 5 ڈیفالٹ کلاسز اس مدرسے میں خودکار طور پر شامل کرنا چاہتے ہیں؟')) return;
    setClassActionLoading(true);
    try {
      const seeded = await seedDefaultClassesForMadrasa(activeMadrasaId);
      if (seeded && seeded.length > 0) {
        setClassesList(seeded);
        alert('5 ڈیفالٹ کلاسز کامیابی سے شامل ہو گئی ہیں۔');
      }
    } catch (err) {
      alert(err.message || 'کلاسز شامل کرنے میں خرابی پیش آئی۔');
    } finally {
      setClassActionLoading(false);
    }
  };

  const filteredClassesList = classesList.filter(c => {
    if (!classSearchQuery.trim()) return true;
    const q = classSearchQuery.toLowerCase().trim();
    const cName = (c.name || c.class_name || '').toLowerCase();
    const tName = (c.teacher || c.teacher_name || '').toLowerCase();
    return cName.includes(q) || tName.includes(q);
  });

  const scrollIntoStep = (stepNumber) => {
    setTimeout(() => {
      const el = document.getElementById(`step-panel-${stepNumber}`);
      if (el) {
        if (typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (typeof window.scrollTo === 'function') {
          window.scrollTo({ top: el.offsetTop - 85, behavior: 'smooth' });
        }
      }
    }, 60);
  };

  const advanceToStep = (targetStep) => {
    if (targetStep > 1 && !formData.admName.trim()) {
      alert('براہ کرم طالب علم کا نام درج کریں۔');
      return;
    }
    setMaxUnlockedStep(prev => Math.max(prev, targetStep));
    setWizardStep(targetStep);
    scrollIntoStep(targetStep);
  };

  const wizardNext = () => {
    advanceToStep(Math.min(4, wizardStep + 1));
  };

  const wizardBack = () => {
    const prevStep = Math.max(1, wizardStep - 1);
    setWizardStep(prevStep);
    scrollIntoStep(prevStep);
  };

  const goToStep = (stepNumber) => {
    if (stepNumber <= maxUnlockedStep) {
      setWizardStep(stepNumber);
      scrollIntoStep(stepNumber);
    }
  };

  const handleGuardianToggle = (val) => {
    setFormData(prev => ({ ...prev, isFatherGuardian: val }));
    if (val === 'no') {
      setTimeout(() => {
        const el = document.getElementById('guardianSectionCard');
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 50);
    }
  };

  const saveAdmission = async () => {
    if(!formData.admName.trim() || !formData.admRegNo) { alert("براہ کرم طالب علم کا نام درج کریں۔"); return; }
    
    // Check student quota limit before inserting
    if (checkStudentQuota) {
      const quota = await checkStudentQuota(1, activeMadrasaId);
      if (!quota.allowed) {
        const err = `آپ کے ادارے کی منظور شدہ حد (${quota.maxStudents} طلباء) مکمل ہو چکی ہے۔ مزید طلباء کے اندراج کے لیے برائے کرم اپنا پلان اپ گریڈ فرمائیں۔`;
        setQuotaErrorMsg(err);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        alert(err);
        return;
      }
    }

    try {
      const payload = mapUiToSupabase(formData);
      const insertedRow = await addStudentToSupabase(payload, activeMadrasaId);
      const newUiRecord = mapSupabaseToUi(insertedRow);
      
      setRecords(prev => [...prev, newUiRecord]);
      setQuotaErrorMsg('');
      alert("داخلہ کامیابی سے محفوظ ہو چکا ہے۔");
      setFormData(initialFormData);
      setWizardStep(1);
      setMaxUnlockedStep(1);
      handleTabChange('all');
    } catch (err) {
      console.error('Save admission error:', err);
      if (err.message && err.message.includes('منظور شدہ حد')) {
        setQuotaErrorMsg(err.message);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      alert(`داخلہ محفوظ نہیں ہو سکا!\n${err.message || 'سرور سے رابطہ قائم نہیں ہو سکا یا ڈیٹا میں خرابی ہے۔'}`);
    }
  };

  useEffect(() => {
    if (currentTab !== 'new') return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleScroll = () => {
      const panels = [1, 2, 3, 4]
        .filter(s => s <= maxUnlockedStep)
        .map(s => ({ step: s, el: document.getElementById(`step-panel-${s}`) }))
        .filter(item => item.el !== null);

      if (!panels.length) return;

      let current = 1;
      for (const p of panels) {
        const rect = p.el.getBoundingClientRect();
        if (rect.top <= 140 && rect.bottom > 140) {
          current = p.step;
          break;
        }
      }
      setWizardStep(prev => (prev !== current ? current : prev));
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [currentTab, maxUnlockedStep]);

  const handleProfileChange = (e) => {
    if (!canEditCurrentTab) return;
    const { name, value } = e.target;
    let val = value;
    if (['admBForm', 'fatherCnic', 'motherCnic', 'guardianCnic'].includes(name)) val = formatBForm(value);
    else if (['fatherMobile', 'fatherWhatsapp', 'motherMobile', 'motherWhatsapp', 'guardianMobile', 'guardianWhatsapp'].includes(name)) val = formatPhoneNumber(value);
    else if (['nameEnglish', 'fatherNameEnglish', 'admNameEnglish', 'admFatherNameEnglish'].includes(name)) val = value.toUpperCase();

    setProfileModal(prev => {
      const next = { ...prev, [name]: val };

      if (name === 'admDobFull') {
        const parsed = parseDobString(val);
        if (parsed) {
          next.admDobYear = parsed.year;
          next.admDobMonth = parsed.month;
          next.admDobDay = parsed.day;
          if (next.admDate) {
            next.admAge = calculateAge(parsed.day, parsed.month, parsed.year, next.admDate);
          }
        } else {
          next.admDobYear = '';
          next.admDobMonth = '';
          next.admDobDay = '';
          next.admAge = '';
        }
      } else if (name === 'admDate' && next.admDobYear && next.admDobMonth && next.admDobDay) {
        next.admAge = calculateAge(next.admDobDay, next.admDobMonth, next.admDobYear, val);
      }

      if (name === 'admDepartment' || name === 'admDate') {
        const d = next.admDepartment;
        const date = next.admDate;
        if (d && date) {
          if (d === 'قاعدہ' && !next.qaidaStartDate) next.qaidaStartDate = date;
          else if (d === 'ناظرہ' && !next.naziraStartDate) next.naziraStartDate = date;
          else if (d === 'حفظ' && !next.hifzStartDate) next.hifzStartDate = date;
          if (!next.initialDepartment) next.initialDepartment = d;
        }
      }

      return next;
    });
  };

  const saveStudentProfile = async () => {
    if (!canEditCurrentTab) return;
    if (!profileModal || !profileModal.id) {
      alert("طالب علم کے شناختی نمبر (ID) کی کمی ہے۔");
      return;
    }
    
    try {
      const payload = mapUiToSupabase(profileModal);
      const updatedRow = await updateStudentInSupabase(profileModal.id, payload);
      const updatedRecord = mapSupabaseToUi(updatedRow);

      setRecords(prev => prev.map(r => r.id === updatedRecord.id ? updatedRecord : r));
      alert("پروفائل کامیابی سے محفوظ ہو گئی۔");
      setProfileModal(null);
    } catch (err) {
      console.error('Save profile error:', err);
      alert(`پروفائل محفوظ نہیں ہو سکی!\n${err.message || 'سرور سے رابطہ قائم نہیں ہو سکا یا ڈیٹا میں خرابی ہے۔'}`);
    }
  };

  const getRegistrationSortValue = (regNo) => {
    const numeric = String(regNo || '').trim().match(/\d+/);
    if (numeric) return parseInt(numeric[0], 10);
    return Number.MAX_SAFE_INTEGER;
  };

  const filteredRecords = records.filter(r => {
    if (!r.isAdmissionProfile) return false;
    if (currentTab === 'search') {
      let matchId   = searchId   ? (r.admRegNo && r.admRegNo.includes(searchId)) : true;
      let matchName = searchName ? (r.name && r.name.toLowerCase().includes(searchName.toLowerCase())) : true;
      return matchId && matchName;
    }
    return true;
  }).sort((a, b) => {
    const diff = getRegistrationSortValue(a.admRegNo) - getRegistrationSortValue(b.admRegNo);
    if (diff !== 0) return diff;
    return String(a.admRegNo || '').localeCompare(String(b.admRegNo || ''), 'en', { numeric: true, sensitivity: 'base' });
  });

  const withdrawnRecords = records.filter(r => r.isAdmissionProfile && r.isWithdrawn).sort((a, b) => new Date(b.withdrawDate) - new Date(a.withdrawDate));

  const loadStudentForWithdrawal = () => {
    if (!withdrawSearchId.trim()) { alert("براہ کرم رجسٹریشن نمبر درج کریں۔"); return; }
    const student = records.find(r => r.isAdmissionProfile && r.admRegNo === withdrawSearchId);
    if (!student) { alert("اس رجسٹریشن نمبر سے کوئی طالب علم نہیں ملا۔"); setWithdrawStudent(null); return; }
    if (student.isWithdrawn) { alert(`یہ طالب علم پہلے ہی ${student.withdrawDate} کو خارج کیا جا چکا ہے۔\nوجہ: ${student.withdrawReason}`); setWithdrawStudent(null); return; }
    setWithdrawStudent(student);
    setWithdrawDate(new Date().toISOString().split('T')[0]);
    setWithdrawReason('');
  };

  const processWithdrawal = async () => {
    if (!canEditCurrentTab) return;
    if (!withdrawStudent || !withdrawStudent.id) return;
    if (!withdrawDate || !withdrawReason) { alert("براہ کرم تاریخ اخراج اور وجہ اخراج دونوں درج کریں۔"); return; }
    if (!window.confirm("کیا آپ واقعی اس طالب علم کا اخراج محفوظ کرنا چاہتے ہیں؟ یہ عمل ناقابل واپسی ہے۔")) return;

    try {
      const updatedRow = await withdrawStudentInSupabase(withdrawStudent.id, withdrawDate, withdrawReason);
      const updatedRecord = mapSupabaseToUi(updatedRow);

      setRecords(prev => prev.map(r => r.id === updatedRecord.id ? updatedRecord : r));
      alert("طالب علم کا ریکارڈ کامیابی سے خارج کر دیا گیا ہے۔");
      setWithdrawSearchId('');
      setWithdrawStudent(null);
    } catch (err) {
      console.error('Withdrawal error:', err);
      alert(`اخراج محفوظ نہیں ہو سکا!\n${err.message || 'سرور سے رابطہ قائم نہیں ہو سکا یا ڈیٹا میں خرابی ہے۔'}`);
    }
  };

  const renderTableRows = (list) => list.map((r, i) => (
    <tr key={i} className="adm-table-row">
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', textAlign: 'center', fontWeight: '700', color: 'var(--accent)', fontSize: '0.82rem' }}>{r.admRegNo || '—'}</td>
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', fontWeight: '700', textAlign: 'right' }}>{r.name || '—'}</td>
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', textAlign: 'right', color: 'var(--muted)' }}>{r.admFatherName || '—'}</td>
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', textAlign: 'center', fontSize: '0.8rem' }}>
        <div>{r.contactPhone1 || r.admPhone || r.fatherMobile || '—'}</div>
        <div style={{ color: 'var(--accent-2)', marginTop: '2px' }}>{r.contactWhatsapp1 || r.admWhatsapp || r.fatherWhatsapp || '—'}</div>
      </td>
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', textAlign: 'center', fontSize: '0.8rem' }}>{r.admDOB || r.admDobFull || '—'}</td>
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', textAlign: 'center', fontSize: '0.8rem' }}>{r.admDate || '—'}</td>
      <td style={{ padding: '9px 8px', border: '1px solid var(--border)', textAlign: 'center' }}>
        {r.isWithdrawn ? <span style={{ background: 'var(--danger)', color: '#fff', padding: '3px 8px', borderRadius: '20px', fontSize: '0.75rem', fontWeight: '700' }}>خارج</span>
                       : <span style={{ background: '#2e7d32', color: '#fff', padding: '3px 8px', borderRadius: '20px', fontSize: '0.75rem', fontWeight: '700' }}>فعال</span>}
      </td>
      <td style={{ padding: '7px 8px', border: '1px solid var(--border)', textAlign: 'center' }}>
        <button className="no-print" onClick={() => setProfileModal(r)} style={{ background: 'var(--accent)', color: '#fff', border: 'none', padding: '5px 10px', borderRadius: '7px', cursor: 'pointer', fontSize: '0.78rem', fontWeight: '700' }}>پروفائل</button>
      </td>
    </tr>
  ));

  if (accessLoading) {
    return (
      <div className="tab-content">
        <PlanAccessLoading />
      </div>
    );
  }

  return (
    <div className="tab-content">
      <div className="adm-type-grid no-print">
        {visibleAdmissionTabs.map((tab) => (
          <button key={tab.id} className={`adm-type-btn ${currentTab === tab.id ? 'active' : ''}`} onClick={() => handleTabChange(tab.id)}>{tab.label}</button>
        ))}
      </div>

      {currentTabAccess.status === 'locked' && currentTab !== 'bulk_io' && (
        <PlanLockedPage message={currentTabAccess.message} />
      )}

      {quotaErrorMsg && (
        <div className="quota-exceeded-banner no-print" role="alert">
          <div className="quota-exceeded-content">
            <strong>منظور شدہ حد مکمل:</strong> {quotaErrorMsg}
          </div>
          <button
            type="button"
            className="quota-exceeded-close"
            onClick={() => setQuotaErrorMsg('')}
            title="بند کریں"
          >
            ✕
          </button>
        </div>
      )}

      {fetchError && (
        <div className="no-print" style={{ background: '#fff3cd', color: '#856404', border: '1px solid #ffeeba', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{fetchError}</span>
          <button onClick={() => setFetchError(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 'bold', color: '#856404' }}>✕</button>
        </div>
      )}

      {currentTab === 'new' && currentTabAccess.status === 'open' && (() => {
        const activeCount = countOccupiedStudentSeats(records);
        const limit = Number(maxStudents || activeMadrasa?.max_students || 50);
        const remainingSeats = Math.max(0, limit - activeCount);
        const isQuotaFull = activeCount >= limit;

        return (
          <div className={`quota-summary-strip no-print ${isQuotaFull ? 'quota-strip-full' : ''}`}>
            <div className="quota-summary-item">
              <span className="quota-summary-label">منظور شدہ پلان:</span>
              <span className="quota-summary-value">{planDetails?.name || 'ابتدائی / مکتب پلان (مفت)'}</span>
            </div>
            <div className="quota-summary-item">
              <span className="quota-summary-label">داخل شدہ فعال طلباء:</span>
              <span className="quota-summary-value">{activeCount} / {limit}</span>
            </div>
            <div className="quota-summary-item">
              <span className="quota-summary-label">باقی گنجائش:</span>
              <span className={`quota-summary-value ${isQuotaFull ? 'quota-val-danger' : (remainingSeats <= 5 ? 'quota-val-warning' : 'quota-val-success')}`}>
                {isQuotaFull ? 'کوٹہ مکمل ہو چکا ہے' : `${remainingSeats} نشستیں دستیاب`}
              </span>
            </div>
          </div>
        );
      })()}

      {currentTab === 'new' && currentTabAccess.status === 'open' && (
        <div id="newAdmissionFormContainer" className="no-print">
          <div className="wizard-progress-wrap">
            <div className="wizard-steps">
              {[1, 2, 3, 4].map(step => (
                <React.Fragment key={step}>
                  <div
                    className={`wizard-step ${wizardStep === step ? 'active' : (maxUnlockedStep >= step ? 'done' : '')}`}
                    onClick={() => goToStep(step)}
                    style={{ cursor: step <= maxUnlockedStep ? 'pointer' : 'default' }}
                    title={`مرحلہ ${step}`}
                  >
                    <div className="wizard-step-circle">{step}</div>
                  </div>
                  {step < 4 && <div className={`wizard-connector ${maxUnlockedStep > step ? 'done' : ''}`}></div>}
                </React.Fragment>
              ))}
            </div>
          </div>

          {maxUnlockedStep >= 1 && (
            <div id="step-panel-1" className="wizard-panel wizard-step-panel active">
              <div className="form-section-card slide-down">
                <div className="form-section-header">
                  <div className="form-section-icon icon-blue"></div>
                  <div><div className="form-section-title">مرحلہ 1 — طالب علم کی معلومات</div><div className="form-section-subtitle">رجسٹریشن، کلاس اور ذاتی تفصیلات</div></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="admRegNo">رجسٹریشن نمبر</label><input type="text" id="admRegNo" readOnly value={formData.admRegNo} /></div>
                  <div><label htmlFor="admDate">تاریخ داخلہ</label><input type="date" id="admDate" value={formData.admDate} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="admName">نام</label><input type="text" id="admName" value={formData.admName} onChange={handleInputChange} /></div>
                  <div><label htmlFor="admFatherName">والد کا نام</label><input type="text" id="admFatherName" value={formData.admFatherName} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div>
                    <label htmlFor="admNameEnglish">نام طالب علم (انگلش — کیپیٹل حروف)</label>
                    <input
                      type="text"
                      id="admNameEnglish"
                      name="admNameEnglish"
                      value={formData.admNameEnglish}
                      onChange={handleInputChange}
                      placeholder="STUDENT NAME (CAPITAL)"
                      dir="ltr"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                  <div>
                    <label htmlFor="admFatherNameEnglish">ولدیت (انگلش — کیپیٹل حروف)</label>
                    <input
                      type="text"
                      id="admFatherNameEnglish"
                      name="admFatherNameEnglish"
                      value={formData.admFatherNameEnglish}
                      onChange={handleInputChange}
                      placeholder="FATHER'S NAME (CAPITAL)"
                      dir="ltr"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                </div>
                <div className="grid-row adm-dept-class-gender-row">  
                  <div>
                    <label htmlFor="admDepartment">شعبہ</label>
                    <select
                      id="admDepartment"
                      name="admDepartment"
                      value={formData.admDepartment || ''}
                      onChange={handleInputChange}
                    >
                      <option value="">شعبہ منتخب کریں...</option>
                      <option value="قاعدہ">قاعدہ</option>
                      <option value="ناظرہ">ناظرہ</option>
                      <option value="حفظ">حفظ</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="admClass">کلاس</label>
                    <select id="admClass" name="admClass" value={formData.admClass} onChange={handleInputChange}>
                      <option value="">کلاس منتخب کریں...</option>
                      {classesList.map(c => <option key={c.id} value={c.id}>{c.name || c.className || c.id}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>صنف</label>
                    <div className="gender-toggle-wrap" style={{ display: 'flex', gap: '10px' }}>
                      <input
                        type="radio"
                        name="admGender"
                        id="genderBoy"
                        value="لڑکا"
                        checked={formData.admGender === 'لڑکا'}
                        onChange={(e) => setFormData(prev => ({...prev, admGender: e.target.value}))}
                        style={{ display: 'none' }}
                      />
                      <label
                        htmlFor="genderBoy"
                        className={`gender-toggle-label boy-toggle-label ${formData.admGender === 'لڑکا' ? 'selected' : ''}`}
                        data-selected={formData.admGender === 'لڑکا'}
                        style={{
                          flex: 1,
                          textAlign: 'center',
                          padding: '10px',
                          borderWidth: '1px',
                          borderStyle: 'solid',
                          borderColor: formData.admGender === 'لڑکا' ? 'var(--accent)' : 'var(--border)',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          minHeight: '44px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxSizing: 'border-box',
                          ...(formData.admGender === 'لڑکا'
                            ? { background: 'var(--accent)', color: 'white', fontWeight: '700' }
                            : { background: 'var(--surface)', color: 'var(--text)' })
                        }}
                      >
                        لڑکا
                      </label>
                      <input
                        type="radio"
                        name="admGender"
                        id="genderGirl"
                        value="لڑکی"
                        checked={formData.admGender === 'لڑکی'}
                        onChange={(e) => setFormData(prev => ({...prev, admGender: e.target.value}))}
                        style={{ display: 'none' }}
                      />
                      <label
                        htmlFor="genderGirl"
                        className={`gender-toggle-label girl-toggle-label ${formData.admGender === 'لڑکی' ? 'selected' : ''}`}
                        data-selected={formData.admGender === 'لڑکی'}
                        style={{
                          flex: 1,
                          textAlign: 'center',
                          padding: '10px',
                          borderWidth: '1px',
                          borderStyle: 'solid',
                          borderColor: formData.admGender === 'لڑکی' ? 'var(--accent)' : 'var(--border)',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          minHeight: '44px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxSizing: 'border-box',
                          ...(formData.admGender === 'لڑکی'
                            ? { background: 'var(--accent)', color: 'white', fontWeight: '700' }
                            : { background: 'var(--surface)', color: 'var(--text)' })
                        }}
                      >
                        لڑکی
                      </label>
                    </div>
                  </div>
                </div>
                <div className="grid-row">
                  <div>
                    <label>تاریخ پیدائش</label>
                    <div style={{ display: 'flex', gap: '5px', direction: 'ltr' }}>
                      <input type="number" id="admDobDay" placeholder="DD" value={formData.admDobDay} onChange={handleInputChange} style={{ width: '30%' }} />
                      <input type="number" id="admDobMonth" placeholder="MM" value={formData.admDobMonth} onChange={handleInputChange} style={{ width: '30%' }} />
                      <input type="number" id="admDobYear" placeholder="YYYY" value={formData.admDobYear} onChange={handleInputChange} style={{ width: '40%' }} />
                    </div>
                  </div>
                  <div><label htmlFor="admAge">داخلے کے وقت عمر</label><input type="text" id="admAge" readOnly value={formData.admAge} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="admBForm">ب فارم نمبر</label><input type="text" id="admBForm" placeholder="00000-0000000-0" value={formData.admBForm} onChange={handleInputChange} /></div>
                  <div><label htmlFor="admAddress">موجودہ رہائشی پتہ</label><input type="text" id="admAddress" value={formData.admAddress} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div>
                    <label htmlFor="admPrevMadrasa">سابقہ مدرسہ / ادارہ کا نام</label>
                    <input
                      type="text"
                      id="admPrevMadrasa"
                      name="admPrevMadrasa"
                      placeholder="سابقہ مدرسہ یا اسکول کا نام درج کریں..."
                      value={formData.admPrevMadrasa}
                      onChange={handleInputChange}
                    />
                  </div>
                  <div>
                    <label htmlFor="admPrevEducation">سابقہ تعلیم اور دورانیہ</label>
                    <input
                      type="text"
                      id="admPrevEducation"
                      name="admPrevEducation"
                      placeholder="کیا پڑھا اور کتنا عرصہ (مثلاً: 5 پارے - 1 سال)..."
                      value={formData.admPrevEducation}
                      onChange={handleInputChange}
                    />
                  </div>
                </div>
                <div className="grid-row" style={{ gridTemplateColumns: '1fr' }}>
                  <div>
                    <label htmlFor="admPrevLeavingReason">سابقہ ادارہ چھوڑنے کی وجہ</label>
                    <input
                      type="text"
                      id="admPrevLeavingReason"
                      name="admPrevLeavingReason"
                      placeholder="سابقہ ادارہ چھوڑنے کی وجہ (مثلاً: نقل مکانی، رہائش کی تبدیلی، فاصلہ وغیرہ)..."
                      value={formData.admPrevLeavingReason}
                      onChange={handleInputChange}
                    />
                  </div>
                </div>
              </div>
              <div className="wizard-nav wizard-nav-centered"><button type="button" className="wizard-btn-next wizard-btn-down" onClick={wizardNext}>اگلا: والد کی معلومات ↓</button></div>
            </div>
          )}

          {maxUnlockedStep >= 2 && (
            <div id="step-panel-2" className="wizard-panel wizard-step-panel active">
              <div className="form-section-card slide-down">
                <div className="form-section-header">
                  <div className="form-section-icon icon-green"></div>
                  <div><div className="form-section-title">مرحلہ 2 — والد کی معلومات</div></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="fatherName">نام</label><input type="text" id="fatherName" value={formData.fatherName} onChange={handleInputChange} /></div>
                  <div><label htmlFor="fatherCnic">شناختی کارڈ نمبر</label><input type="text" id="fatherCnic" value={formData.fatherCnic} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="fatherEdu">تعلیمی قابلیت</label><input type="text" id="fatherEdu" value={formData.fatherEdu} onChange={handleInputChange} /></div>
                  <div><label htmlFor="fatherOcc">پیشہ</label><input type="text" id="fatherOcc" value={formData.fatherOcc} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="fatherMobile">موبائل نمبر</label><input type="text" id="fatherMobile" value={formData.fatherMobile} onChange={handleInputChange} /></div>
                  <div><label htmlFor="fatherWhatsapp">واٹس ایپ نمبر</label><input type="text" id="fatherWhatsapp" value={formData.fatherWhatsapp} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="fatherEmail">ای میل</label><input type="text" id="fatherEmail" value={formData.fatherEmail} onChange={handleInputChange} /></div>
                  <div><label htmlFor="fatherIncome">ماہانہ آمدنی</label><input type="text" id="fatherIncome" value={formData.fatherIncome} onChange={handleInputChange} /></div>
                </div>
                <div className="guardian-toggle-row">
                  <span className="guardian-toggle-label">کیا والد ہی سرپرست ہیں؟</span>
                  <div className="radio-toggle-group">
                    <input
                      type="radio"
                      name="isFatherGuardian"
                      id="guardianYes"
                      value="yes"
                      checked={formData.isFatherGuardian === 'yes'}
                      onChange={() => handleGuardianToggle('yes')}
                    />
                    <label
                      htmlFor="guardianYes"
                      className={formData.isFatherGuardian === 'yes' ? 'selected' : ''}
                      onClick={() => handleGuardianToggle('yes')}
                      style={{ cursor: 'pointer' }}
                    >
                      ہاں
                    </label>
                    <input
                      type="radio"
                      name="isFatherGuardian"
                      id="guardianNo"
                      value="no"
                      checked={formData.isFatherGuardian === 'no'}
                      onChange={() => handleGuardianToggle('no')}
                    />
                    <label
                      htmlFor="guardianNo"
                      className={formData.isFatherGuardian === 'no' ? 'selected' : ''}
                      onClick={() => handleGuardianToggle('no')}
                      style={{ cursor: 'pointer' }}
                    >
                      نہیں
                    </label>
                  </div>
                </div>
              </div>

              {formData.isFatherGuardian === 'no' && (
                <div id="guardianSectionCard" className="form-section-card slide-down" style={{ marginTop: '16px' }}>
                  <div className="form-section-header">
                    <div className="form-section-icon icon-purple"></div>
                    <div>
                      <div className="form-section-title">سرپرست کی معلومات</div>
                      <div className="form-section-subtitle">والد کی عدم موجودگی میں</div>
                    </div>
                  </div>
                  <div className="grid-row">
                    <div><label htmlFor="guardianName">نام</label><input type="text" id="guardianName" value={formData.guardianName} onChange={handleInputChange} /></div>
                    <div><label htmlFor="guardianRel">طالب علم سے رشتہ</label><input type="text" id="guardianRel" value={formData.guardianRel} onChange={handleInputChange} /></div>
                  </div>
                  <div className="grid-row">
                    <div><label htmlFor="guardianCnic">شناختی کارڈ نمبر</label><input type="text" id="guardianCnic" value={formData.guardianCnic} onChange={handleInputChange} /></div>
                    <div><label htmlFor="guardianEdu">تعلیمی قابلیت</label><input type="text" id="guardianEdu" value={formData.guardianEdu} onChange={handleInputChange} /></div>
                  </div>
                  <div className="grid-row">
                    <div><label htmlFor="guardianOcc">پیشہ</label><input type="text" id="guardianOcc" value={formData.guardianOcc} onChange={handleInputChange} /></div>
                    <div><label htmlFor="guardianIncome">ماہانہ آمدنی</label><input type="text" id="guardianIncome" value={formData.guardianIncome} onChange={handleInputChange} /></div>
                  </div>
                  <div className="grid-row">
                    <div><label htmlFor="guardianMobile">موبائل نمبر</label><input type="text" id="guardianMobile" value={formData.guardianMobile} onChange={handleInputChange} /></div>
                    <div><label htmlFor="guardianWhatsapp">واٹس ایپ نمبر</label><input type="text" id="guardianWhatsapp" value={formData.guardianWhatsapp} onChange={handleInputChange} /></div>
                  </div>
                </div>
              )}

              <div className="wizard-nav wizard-nav-centered"><button type="button" className="wizard-btn-back wizard-btn-up" onClick={wizardBack}>↑ واپس: طالب علم</button><button type="button" className="wizard-btn-next wizard-btn-down" onClick={wizardNext}>اگلا: والدہ کی معلومات ↓</button></div>
            </div>
          )}

          {maxUnlockedStep >= 3 && (
            <div id="step-panel-3" className="wizard-panel wizard-step-panel active">
              <div className="form-section-card slide-down">
                <div className="form-section-header">
                  <div className="form-section-icon icon-pink"></div>
                  <div><div className="form-section-title">مرحلہ 3 — والدہ کی معلومات</div></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="motherName">نام</label><input type="text" id="motherName" value={formData.motherName} onChange={handleInputChange} /></div>
                  <div><label htmlFor="motherCnic">شناختی کارڈ نمبر</label><input type="text" id="motherCnic" value={formData.motherCnic} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="motherEdu">تعلیمی قابلیت</label><input type="text" id="motherEdu" value={formData.motherEdu} onChange={handleInputChange} /></div>
                  <div><label htmlFor="motherOcc">پیشہ</label><input type="text" id="motherOcc" value={formData.motherOcc} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row">
                  <div><label htmlFor="motherMobile">موبائل نمبر</label><input type="text" id="motherMobile" value={formData.motherMobile} onChange={handleInputChange} /></div>
                  <div><label htmlFor="motherWhatsapp">واٹس ایپ نمبر</label><input type="text" id="motherWhatsapp" value={formData.motherWhatsapp} onChange={handleInputChange} /></div>
                </div>
                <div className="grid-row"><div><label htmlFor="motherIncome">ماہانہ آمدنی</label><input type="text" id="motherIncome" value={formData.motherIncome} onChange={handleInputChange} /></div></div>
              </div>
              <div className="wizard-nav wizard-nav-centered"><button type="button" className="wizard-btn-back wizard-btn-up" onClick={wizardBack}>↑ واپس: والد</button><button type="button" className="wizard-btn-next wizard-btn-down" onClick={wizardNext}>اگلا: جائزہ و تکمیل ↓</button></div>
            </div>
          )}

          {maxUnlockedStep >= 4 && (() => {
            const classInfo = getClassDetails(formData.admClass);
            const dobDisplay = (formData.admDobDay && formData.admDobMonth && formData.admDobYear)
              ? `${formData.admDobDay}/${formData.admDobMonth}/${formData.admDobYear}`
              : (formData.admDobFull || '—');
            const studentInitial = formData.admName?.trim() ? formData.admName.trim().charAt(0) : 'ط';
            const isBoy = formData.admGender === 'لڑکا';

            return (
              <div id="step-panel-4" className="wizard-panel wizard-step-panel active">
                <div className="form-section-card slide-down adm-review-main-card">
                  <div className="form-section-header" style={{ marginBottom: '18px' }}>
                    <div className="form-section-icon icon-green"></div>
                    <div>
                      <div className="form-section-title">مرحلہ 4 — جائزہ و تکمیل (Admission Profile Preview)</div>
                      <div className="form-section-subtitle">داخلہ محفوظ کرنے سے قبل تمام کوائف کا حتمی معائنہ فرمائیں۔</div>
                    </div>
                  </div>

                  <div id="wizardReviewArea" className="adm-review-container">
                    
                    {/* Top Identity Hero Card */}
                    <div className={`adm-review-hero ${isBoy ? 'gender-boy' : 'gender-girl'}`}>
                      <div className="adm-review-avatar-wrap">
                        <div className="adm-review-avatar">
                          {studentInitial}
                        </div>
                        <span className="adm-review-gender-pill">
                          {isBoy ? 'طالب علم (لڑکا)' : 'طالبہ (لڑکی)'}
                        </span>
                      </div>

                      <div className="adm-review-hero-info">
                        <div className="adm-review-hero-title-row">
                          <h2 className="adm-review-name">
                            {formData.admName || 'نام درج نہیں'}
                            {formData.admNameEnglish && <span style={{ fontSize: '0.85em', fontWeight: 600, marginRight: '10px', opacity: 0.85 }} className="ltr-text">({formData.admNameEnglish})</span>}
                          </h2>
                          <span className="adm-review-reg-badge">
                            رجسٹریشن نمبر: <strong>{formData.admRegNo || '—'}</strong>
                          </span>
                        </div>
                        <div className="adm-review-hero-subtitle">
                          <span>ولدیت: <strong>{formData.admFatherName || formData.fatherName || '—'}{formData.admFatherNameEnglish ? ` (${formData.admFatherNameEnglish})` : ''}</strong></span>
                          {formData.admDate && (
                            <>
                              <span className="adm-review-hero-sep">•</span>
                              <span>تاریخ داخلہ: <strong>{formData.admDate}</strong></span>
                            </>
                          )}
                          {formData.admAge && (
                            <>
                              <span className="adm-review-hero-sep">•</span>
                              <span>عمر: <strong>{formData.admAge}</strong></span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Class & Teacher Spotlight Banner */}
                    <div className="adm-class-spotlight">
                      <div className="adm-spotlight-item class-item">
                        <div className="adm-spotlight-text">
                          <span className="adm-spotlight-label">تفویض کردہ کلاس (Class Name)</span>
                          <span className="adm-spotlight-val" id="reviewClassNameDisplay">
                            {classInfo.name}
                          </span>
                        </div>
                      </div>

                      <div className="adm-spotlight-divider"></div>

                      <div className="adm-spotlight-item teacher-item">
                        <div className="adm-spotlight-text">
                          <span className="adm-spotlight-label">نگران استاد محترم (Assigned Teacher)</span>
                          <span className="adm-spotlight-val" id="reviewTeacherNameDisplay">
                            {classInfo.teacher}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="adm-review-edit-badge-btn"
                        onClick={() => goToStep(1)}
                        title="کلاس تبدیل کریں"
                      >
                        کلاس تبدیل کریں
                      </button>
                    </div>

                    {/* Profile Sections Grid */}
                    <div className="adm-review-sections-grid">
                      
                      {/* Section 1: Student Details */}
                      <div className="adm-review-card">
                        <div className="adm-review-card-header">
                          <div className="adm-review-card-title">
                            <span>طالب علم کی ذاتی تفصیلات</span>
                          </div>
                          <button
                            type="button"
                            className="adm-card-edit-btn"
                            onClick={() => setWizardStep(1)}
                            title="طالب علم کی معلومات میں ترمیم کریں"
                          >
                            ترمیم کریں
                          </button>
                        </div>
                        <div className="adm-review-fields-table">
                          <div className="review-field-row">
                            <span className="review-field-label">مکمل نام</span>
                            <span className="review-field-val highlight">{formData.admName || '—'}</span>
                          </div>
                          {formData.admNameEnglish && (
                            <div className="review-field-row">
                              <span className="review-field-label">نام طالب علم (انگلش)</span>
                              <span className="review-field-val ltr-text">{formData.admNameEnglish}</span>
                            </div>
                          )}
                          <div className="review-field-row">
                            <span className="review-field-label">والد کا نام</span>
                            <span className="review-field-val">{formData.admFatherName || '—'}</span>
                          </div>
                          {formData.admFatherNameEnglish && (
                            <div className="review-field-row">
                              <span className="review-field-label">ولدیت (انگلش)</span>
                              <span className="review-field-val ltr-text">{formData.admFatherNameEnglish}</span>
                            </div>
                          )}
                          <div className="review-field-row">
                            <span className="review-field-label">رجسٹریشن نمبر</span>
                            <span className="review-field-val">{formData.admRegNo || '—'}</span>
                          </div>
                          {formData.admDepartment && (
                            <div className="review-field-row">
                              <span className="review-field-label">شعبہ</span>
                              <span className="review-field-val highlight">{formData.admDepartment}</span>
                            </div>
                          )}
                          <div className="review-field-row">
                            <span className="review-field-label">کلاس اور استاد</span>
                            <span className="review-field-val highlight">
                              {classInfo.name} — استاد: {classInfo.teacher}
                            </span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">صنف</span>
                            <span className="review-field-val">{formData.admGender || 'لڑکا'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">تاریخ پیدائش</span>
                            <span className="review-field-val">{dobDisplay}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">داخلے کے وقت عمر</span>
                            <span className="review-field-val">{formData.admAge || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">ب فارم نمبر</span>
                            <span className="review-field-val">{formData.admBForm || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">رہائشی پتہ</span>
                            <span className="review-field-val">{formData.admAddress || '—'}</span>
                          </div>
                          {formData.admPrevMadrasa && (
                            <div className="review-field-row">
                              <span className="review-field-label">سابقہ مدرسہ / ادارہ</span>
                              <span className="review-field-val">{formData.admPrevMadrasa}</span>
                            </div>
                          )}
                          {formData.admPrevEducation && (
                            <div className="review-field-row">
                              <span className="review-field-label">سابقہ تعلیم اور دورانیہ</span>
                              <span className="review-field-val">{formData.admPrevEducation}</span>
                            </div>
                          )}
                          {formData.admPrevLeavingReason && (
                            <div className="review-field-row">
                              <span className="review-field-label">سابقہ ادارہ چھوڑنے کی وجہ</span>
                              <span className="review-field-val">{formData.admPrevLeavingReason}</span>
                            </div>
                          )}
                          <div className="review-field-row">
                            <span className="review-field-label">تاریخ داخلہ</span>
                            <span className="review-field-val">{formData.admDate || '—'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Section 2: Father Details */}
                      <div className="adm-review-card">
                        <div className="adm-review-card-header">
                          <div className="adm-review-card-title">
                            <span>والد محترم کے کوائف</span>
                          </div>
                          <button
                            type="button"
                            className="adm-card-edit-btn"
                            onClick={() => goToStep(2)}
                            title="والد کی معلومات میں ترمیم کریں"
                          >
                            ترمیم کریں
                          </button>
                        </div>
                        <div className="adm-review-fields-table">
                          <div className="review-field-row">
                            <span className="review-field-label">والد کا نام</span>
                            <span className="review-field-val highlight">{formData.fatherName || formData.admFatherName || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">شناختی کارڈ نمبر</span>
                            <span className="review-field-val">{formData.fatherCnic || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">موبائل فون نمبر</span>
                            <span className="review-field-val ltr-text">{formData.fatherMobile || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">واٹس ایپ نمبر</span>
                            <span className="review-field-val ltr-text">{formData.fatherWhatsapp || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">تعلیمی قابلیت</span>
                            <span className="review-field-val">{formData.fatherEdu || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">پیشہ / روزگار</span>
                            <span className="review-field-val">{formData.fatherOcc || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">ماہانہ آمدنی</span>
                            <span className="review-field-val">
                              {formData.fatherIncome ? `${Number(formData.fatherIncome).toLocaleString()} روپے` : '—'}
                            </span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">ای میل ایڈریس</span>
                            <span className="review-field-val ltr-text">{formData.fatherEmail || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">سرپرستی کی حیثیت</span>
                            <span className="review-field-val">
                              {formData.isFatherGuardian === 'yes' ? 'والد ہی قانونی سرپرست ہیں' : 'علیحدہ سرپرست مقرر ہے'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Section 3: Mother Details */}
                      <div className="adm-review-card">
                        <div className="adm-review-card-header">
                          <div className="adm-review-card-title">
                            <span>والدہ ماجدہ کے کوائف</span>
                          </div>
                          <button
                            type="button"
                            className="adm-card-edit-btn"
                            onClick={() => goToStep(3)}
                            title="والدہ کی معلومات میں ترمیم کریں"
                          >
                            ترمیم کریں
                          </button>
                        </div>
                        <div className="adm-review-fields-table">
                          <div className="review-field-row">
                            <span className="review-field-label">والدہ کا نام</span>
                            <span className="review-field-val highlight">{formData.motherName || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">شناختی کارڈ نمبر</span>
                            <span className="review-field-val">{formData.motherCnic || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">موبائل فون نمبر</span>
                            <span className="review-field-val ltr-text">{formData.motherMobile || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">واٹس ایپ نمبر</span>
                            <span className="review-field-val ltr-text">{formData.motherWhatsapp || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">تعلیمی قابلیت</span>
                            <span className="review-field-val">{formData.motherEdu || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">پیشہ / مصروفیات</span>
                            <span className="review-field-val">{formData.motherOcc || '—'}</span>
                          </div>
                          <div className="review-field-row">
                            <span className="review-field-label">ماہانہ آمدنی</span>
                            <span className="review-field-val">
                              {formData.motherIncome ? `${Number(formData.motherIncome).toLocaleString()} روپے` : '—'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Section 4: Guardian Details (if applicable) */}
                      {(formData.isFatherGuardian === 'no' || formData.guardianName) && (
                        <div className="adm-review-card adm-guardian-card">
                          <div className="adm-review-card-header">
                            <div className="adm-review-card-title">
                              <span>سرپرست کے کوائف (والد کے علاوہ)</span>
                            </div>
                            <button
                              type="button"
                              className="adm-card-edit-btn"
                              onClick={() => goToStep(2)}
                              title="سرپرست کی معلومات میں ترمیم کریں"
                            >
                              ترمیم کریں
                            </button>
                          </div>
                          <div className="adm-review-fields-table">
                            <div className="review-field-row">
                              <span className="review-field-label">سرپرست کا نام</span>
                              <span className="review-field-val highlight">{formData.guardianName || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">طالب علم سے رشتہ</span>
                              <span className="review-field-val">{formData.guardianRel || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">شناختی کارڈ نمبر</span>
                              <span className="review-field-val">{formData.guardianCnic || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">موبائل فون نمبر</span>
                              <span className="review-field-val ltr-text">{formData.guardianMobile || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">واٹس ایپ نمبر</span>
                              <span className="review-field-val ltr-text">{formData.guardianWhatsapp || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">تعلیمی قابلیت</span>
                              <span className="review-field-val">{formData.guardianEdu || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">پیشہ</span>
                              <span className="review-field-val">{formData.guardianOcc || '—'}</span>
                            </div>
                            <div className="review-field-row">
                              <span className="review-field-label">ماہانہ آمدنی</span>
                              <span className="review-field-val">
                                {formData.guardianIncome ? `${Number(formData.guardianIncome).toLocaleString()} روپے` : '—'}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                    </div>
                  </div>
                </div>

                {/* Wizard Bottom Navigation Bar */}
                <div className="wizard-nav adm-review-nav wizard-nav-centered">
                  <button type="button" className="wizard-btn-back wizard-btn-up" onClick={wizardBack}>
                    ↑ واپس: والدہ
                  </button>
                  <button type="button" className="save-admission-btn" onClick={saveAdmission}>
                    داخلہ محفوظ کریں
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {(currentTab === 'search' || currentTab === 'all') && currentTabAccess.status === 'open' && (
        <div id="searchStudentsContainer" className="no-print">
          <h2>{currentTab === 'search' ? 'طالب علم تلاش کریں (Search Student)' : 'تمام طلباء (All Students)'}</h2>
          {currentTab === 'search' && (
            <div className="search-container">
              <input type="text" placeholder="رجسٹریشن نمبر (Unique ID) درج کریں..." style={{ flex: '1' }} value={searchId} onChange={e => setSearchId(e.target.value)} />
              <input type="text" placeholder="یا نام سے تلاش کریں..." style={{ flex: '2' }} value={searchName} onChange={e => setSearchName(e.target.value)} />
              <button onClick={() => { setSearchId(''); setSearchName(''); }} style={{ background: 'var(--muted)' }}>واضح کریں</button>
            </div>
          )}
          <div style={{ overflowX: 'auto', marginTop: '16px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', tableLayout: 'fixed' }}>
              <thead>
                <tr style={{ background: 'var(--surface)', color: 'var(--text)', textAlign: 'center' }}>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>رجسٹریشن نمبر</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>نام</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>ولدیت</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>فون / واٹس ایپ</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>تاریخ پیدائش</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>تاریخ داخلہ</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>حیثیت</th>
                  <th style={{ padding: '10px 8px', border: '1px solid var(--border)' }}>پروفائل</th>
                </tr>
              </thead>
              <tbody>{filteredRecords.length > 0 ? renderTableRows(filteredRecords) : <tr><td colSpan="8" style={{ textAlign: 'center', padding: '20px' }}>کوئی طالب علم نہیں ملا</td></tr>}</tbody>
            </table>
          </div>
        </div>
      )}

      {currentTab === 'classes' && currentTabAccess.status === 'open' && (
        <div id="allClassesContainer" className="no-print classes-management-wrapper">
          {/* Top Header & Summary Card */}
          <div className="classes-management-hero">
            <div className="classes-hero-info">
              <h2>تمام کلاسز کا انتظام (All Classes Management)</h2>
              <p>ہر کلاس کے اساتذہ، طلباء، اور تمام تر تفصیلات کا آزادانہ اور خود مختار انتظام۔</p>
            </div>
            <div className="classes-hero-actions">
              {canEditCurrentTab && (
                <button
                  type="button"
                  className="add-class-primary-btn"
                  onClick={openAddClassModal}
                  disabled={classActionLoading}
                >
                  <span style={{ fontSize: '1.2rem', marginLeft: '6px' }}>+</span>
                  نیا کلاس شامل کریں
                </button>
              )}
            </div>
          </div>

          {/* Quick Metrics Row */}
          <div className="classes-metrics-grid">
            <div className="classes-metric-card">
              <div className="classes-metric-label">کل کلاسز</div>
              <div className="classes-metric-val">{classesList.length}</div>
            </div>
            <div className="classes-metric-card">
              <div className="classes-metric-label">کل فعال طلباء</div>
              <div className="classes-metric-val">{records.filter(r => r.isAdmissionProfile && !r.isWithdrawn).length}</div>
            </div>
            <div className="classes-metric-card">
              <div className="classes-metric-label">اوسط طلباء فی کلاس</div>
              <div className="classes-metric-val">
                {classesList.length > 0
                  ? (records.filter(r => r.isAdmissionProfile && !r.isWithdrawn).length / classesList.length).toFixed(1)
                  : '0.0'}
              </div>
            </div>
          </div>

          {/* Search & Actions Bar */}
          <div className="classes-toolbar">
            <div className="classes-search-box">
              <input
                type="text"
                placeholder="کلاس کا نام یا استاد کا نام تلاش کریں..."
                value={classSearchQuery}
                onChange={(e) => setClassSearchQuery(e.target.value)}
              />
              {classSearchQuery && (
                <button
                  type="button"
                  className="classes-clear-search-btn"
                  onClick={() => setClassSearchQuery('')}
                >
                  ✕
                </button>
              )}
            </div>
            {canEditCurrentTab && classesList.length === 0 && (
              <button
                type="button"
                className="seed-classes-btn"
                onClick={handleManualSeedDefaultClasses}
                disabled={classActionLoading}
              >
                5 ڈیفالٹ کلاسز شامل کریں
              </button>
            )}
          </div>

          {/* Classes Cards List */}
          {filteredClassesList.length === 0 ? (
            <div className="classes-empty-state">
              {classesList.length === 0 ? (
                <div>
                  <p>اس مدرسے کے لیے فی الحال کوئی کلاس موجود نہیں ہے۔</p>
                  {canEditCurrentTab && (
                    <button
                      type="button"
                      className="seed-classes-btn"
                      onClick={handleManualSeedDefaultClasses}
                      style={{ marginTop: '14px' }}
                      disabled={classActionLoading}
                    >
                      5 ڈیفالٹ کلاسز لوڈ کریں
                    </button>
                  )}
                </div>
              ) : (
                <p>تلاش کے معیار کے مطابق کوئی کلاس نہیں ملی۔</p>
              )}
            </div>
          ) : (
            <div className="classes-cards-grid">
              {filteredClassesList.map((cls) => {
                const enrolled = records.filter(r => isStudentInClass(r, cls));
                const isExpanded = expandedClassId === cls.id;

                return (
                  <div key={cls.id} className="class-card-item">
                    <div className="class-card-header">
                      <div className="class-card-title-group">
                        <h3 className="class-card-title">{cls.name || cls.class_name}</h3>
                        <div className="class-card-teacher-badge">
                          <span>استاد: <strong>{cls.teacher || cls.teacher_name || 'استاد کا نام درج نہیں'}</strong></span>
                        </div>
                      </div>
                      <div className="class-card-badge-group">
                        <span className="class-enrolled-count-badge">
                          {enrolled.length} طلباء
                        </span>
                      </div>
                    </div>

                    <div className="class-card-actions">
                      {canEditCurrentTab && (
                        <button
                          type="button"
                          className="class-action-btn edit-class-btn"
                          onClick={() => openEditClassModal(cls)}
                          title="کلاس اور استاد کے نام میں ترمیم کریں"
                        >
                          کلاس میں ترمیم
                        </button>
                      )}

                      {canEditCurrentTab && (
                        <button
                          type="button"
                          className="class-action-btn add-student-btn"
                          onClick={() => openAddStudentToClass(cls.id)}
                          title="اس کلاس میں نیا طالب علم شامل کریں"
                        >
                          طالب علم شامل کریں
                        </button>
                      )}

                      <button
                        type="button"
                        className={`class-action-btn view-students-btn ${isExpanded ? 'active' : ''}`}
                        onClick={() => setExpandedClassId(isExpanded ? null : cls.id)}
                        title="اس کلاس کے طلباء کی فہرست دیکھیں یا چھپائیں"
                      >
                        {isExpanded ? 'طلباء فہرست چھپائیں' : `طلباء فہرست دیکھیں (${enrolled.length})`}
                      </button>

                      <button
                        type="button"
                        className="class-action-btn print-class-btn"
                        onClick={() => triggerClassPrint(cls, enrolled)}
                        title="اس کلاس کے تمام طلباء کی باضابطہ فہرست پرنٹ کریں"
                      >
                        پرنٹ لسٹ
                      </button>

                      {canEditCurrentTab && (
                        <button
                          type="button"
                          className="class-action-btn bulk-import-class-btn"
                          onClick={() => {
                            setBulkIoClassId(cls.id);
                            handleTabChange('bulk_io');
                          }}
                          title="اس کلاس کے طلباء ایکسل، ورڈ یا پی ڈی ایف سے امپورٹ یا ایکسپورٹ کریں"
                        >
                          بلک امپورٹ / ایکسپورٹ
                        </button>
                      )}

                      {canEditCurrentTab && canDeleteCurrentTab && (
                        <button
                          type="button"
                          className="class-action-btn delete-class-btn"
                          onClick={() => handleDeleteClass(cls.id, cls.name || cls.class_name)}
                          title="کلاس کو حذف کریں"
                        >
                          حذف
                        </button>
                      )}
                    </div>

                    {/* Accordion view of enrolled students */}
                    {isExpanded && (
                      <div className="class-enrolled-drawer slide-down">
                        <div className="class-drawer-header">
                          <h4>اس کلاس میں داخل شدہ طلباء ({enrolled.length}):</h4>
                          <div className="class-drawer-header-actions">
                            <button
                              type="button"
                              className="drawer-print-btn"
                              onClick={() => triggerClassPrint(cls, enrolled)}
                              title="اس کلاس کے تمام طلباء کی باضابطہ فہرست پرنٹ کریں"
                            >
                              پرنٹ لسٹ
                            </button>
                            {canEditCurrentTab && (
                              <button
                                type="button"
                                className="drawer-bulk-btn"
                                onClick={() => {
                                  setBulkIoClassId(cls.id);
                                  handleTabChange('bulk_io');
                                }}
                                title="اس کلاس کے طلباء ایکسل، ورڈ یا پی ڈی ایف سے امپورٹ یا ایکسپورٹ کریں"
                              >
                                بلک امپورٹ / ایکسپورٹ
                              </button>
                            )}
                            {canEditCurrentTab && (
                              <button
                                type="button"
                                className="drawer-add-student-btn"
                                onClick={() => openAddStudentToClass(cls.id)}
                              >
                                + نیا طالب علم
                              </button>
                            )}
                          </div>
                        </div>

                        {enrolled.length === 0 ? (
                          <div className="drawer-empty-msg">
                            اس کلاس میں ابھی کوئی طالب علم داخل نہیں ہے۔ اوپر دیے گئے بٹن سے طالب علم شامل کریں۔
                          </div>
                        ) : (
                          <div className="drawer-table-wrapper">
                            <table className="drawer-students-table">
                              <thead>
                                <tr>
                                  <th>رجسٹریشن نمبر</th>
                                  <th>نام طالب علم</th>
                                  <th>والد کا نام</th>
                                  <th>رابطہ نمبر</th>
                                  <th>تاریخ داخلہ</th>
                                  <th>اقدامات</th>
                                </tr>
                              </thead>
                              <tbody>
                                {enrolled.map((std) => (
                                  <tr key={std.id}>
                                    <td className="std-reg-cell">{std.admRegNo || std.roll_number || '—'}</td>
                                    <td className="std-name-cell"><strong>{std.name || std.admName || std.student_name || '—'}</strong></td>
                                    <td>{std.admFatherName || std.fatherName || std.father_name || '—'}</td>
                                    <td>{std.fatherMobile || std.admPhone || '—'}</td>
                                    <td>{std.admDate || '—'}</td>
                                    <td className="std-actions-cell">
                                      {canEditCurrentTab && (
                                        <button
                                          type="button"
                                          className="std-quick-edit-btn"
                                          onClick={() => openEditStudentNameModal(std)}
                                          title="طالب علم کا نام اور کوائف تبدیل کریں"
                                        >
                                          نام / کوائف
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className="std-quick-profile-btn"
                                        onClick={() => setProfileModal(std)}
                                        title="مکمل پروفائل دیکھیں / ترمیم کریں"
                                      >
                                        پروفائل
                                      </button>
                                      {canEditCurrentTab && canDeleteCurrentTab && (
                                        <button
                                          type="button"
                                          className="std-quick-delete-btn"
                                          onClick={() => handleDeleteStudentFromClass(std.id, std.name)}
                                          title="طالب علم کا ریکارڈ حذف کریں"
                                        >
                                          حذف
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {currentTab === 'withdrawn_list' && currentTabAccess.status === 'open' && (
        <div className="no-print">
          <h2>خارج شدہ طلباء (Withdrawn Students)</h2>
          <div style={{ overflowX: 'auto', marginTop: '16px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', tableLayout: 'fixed' }}>
              <thead>
                <tr style={{ background: 'var(--danger)', color: '#fff', textAlign: 'center' }}>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>رجسٹریشن نمبر</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>نام</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>ولدیت</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>فون / واٹس ایپ</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>تاریخ پیدائش</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>تاریخ داخلہ</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>تاریخ اخراج</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>وجہ اخراج</th>
                  <th style={{ padding: '10px 12px', border: '1px solid rgba(255,255,255,0.2)' }}>پروفائل</th>
                </tr>
              </thead>
              <tbody>
                {withdrawnRecords.length > 0 ? withdrawnRecords.map((r, i) => (
                  <tr key={i} className="adm-withdrawn-row">
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'center', fontWeight: '700', color: 'var(--danger)' }}>{r.admRegNo || '—'}</td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', fontWeight: '700', textAlign: 'right' }}>{r.name || '—'}</td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'right', color: 'var(--muted)' }}>{r.admFatherName || '—'}</td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'center', fontSize: '0.82rem' }}><div>{r.contactPhone1 || r.admPhone || r.fatherMobile || '—'}</div><div style={{ color: 'var(--accent-2)', marginTop: '2px' }}>{r.contactWhatsapp1 || r.admWhatsapp || r.fatherWhatsapp || '—'}</div></td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'center', fontSize: '0.83rem' }}>{r.admDOB || r.admDobFull || '—'}</td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'center', fontSize: '0.83rem' }}>{r.admDate || '—'}</td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'center', color: 'var(--danger)', fontWeight: '700', fontSize: '0.83rem' }}>{r.withdrawDate || '—'}</td>
                    <td style={{ padding: '10px 12px', border: '1px solid var(--border)', textAlign: 'right', fontSize: '0.82rem', maxWidth: '200px' }}>{r.withdrawReason || '—'}</td>
                    <td style={{ padding: '8px 12px', border: '1px solid var(--border)', textAlign: 'center' }}>
                      <button onClick={() => setProfileModal(r)} style={{ background: 'var(--accent)', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', cursor: 'pointer', fontSize: '0.82rem', fontWeight: '700' }}>پروفائل</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan="9" style={{ textAlign: 'center', padding: '20px' }}>کوئی خارج شدہ طالب علم نہیں ہے</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {currentTab === 'withdraw' && currentTabAccess.status === 'open' && (
        <div id="withdrawStudentContainer" className="no-print">
          <div className="withdrawal-warning-banner"><div className="withdrawal-warning-icon"></div><div className="withdrawal-warning-text"><strong>اخراج / روانگی — احتیاط کریں</strong><p>یہ عمل طالب علم کو فعال فہرست سے ہٹا دے گا۔ اخراج سے پہلے تمام معلومات درست یقینی بنائیں۔</p></div></div>
          <div className="form-section-card">
            <div className="form-section-header"><div className="form-section-icon icon-amber"></div><div><div className="form-section-title">طالب علم تلاش کریں</div><div className="form-section-subtitle">رجسٹریشن نمبر سے تلاش</div></div></div>
            <div className="search-container"><input type="text" placeholder="رجسٹریشن نمبر درج کریں..." value={withdrawSearchId} onChange={e => setWithdrawSearchId(e.target.value)} /><button onClick={loadStudentForWithdrawal}>تلاش کریں</button></div>
          </div>
          {withdrawStudent && (
            <div id="withdrawDetailsArea">
              <div className="form-section-card">
                <div className="form-section-header"><div className="form-section-icon icon-blue"></div><div><div className="form-section-title">طالب علم کی تفصیلات</div></div></div>
                <div className="grid-row">
                    <div><label>نام</label><input type="text" readOnly value={withdrawStudent.name} /></div>
                    <div><label>والد کا نام</label><input type="text" readOnly value={withdrawStudent.admFatherName} /></div>
                    <div><label>تاریخ داخلہ</label><input type="text" readOnly value={withdrawStudent.admDate} /></div>
                </div>
              </div>
              <div className="withdrawal-form-area">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}><strong className="withdrawal-section-heading" style={{ fontSize: '1.05rem' }}>تفصیلاتِ اخراج</strong></div>
                <div className="grid-row"><div><label>تاریخ اخراج</label><input type="date" value={withdrawDate} readOnly={!canEditCurrentTab} onChange={e => setWithdrawDate(e.target.value)} /></div></div>
                <div style={{ marginTop: '12px' }}><label>وجہ اخراج</label><textarea rows="4" placeholder="اخراج کی مکمل تفصیل یا وجہ یہاں درج کریں..." value={withdrawReason} readOnly={!canEditCurrentTab} onChange={e => setWithdrawReason(e.target.value)}></textarea></div>
                {canEditCurrentTab && (
                  <div className="btn-container" style={{ marginTop: '20px' }}><button onClick={processWithdrawal} style={{ background: 'linear-gradient(135deg,#b71c1c,var(--danger))', padding: '13px 40px', borderRadius: '10px' }}>اخراج محفوظ کریں</button></div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {currentTab === 'printform' && currentTabAccess.status === 'open' && (() => {
        const printPrevMadrasa = selectedPrintStudent?.admPrevMadrasa || '';
        const printPrevEducation = selectedPrintStudent?.admPrevEducation || '';
        const printPrevLeavingReason = selectedPrintStudent?.admPrevLeavingReason || '';
        const printGuardian = {
          name: selectedPrintStudent?.guardianName || '',
          rel: selectedPrintStudent?.guardianRel || '',
          cnic: selectedPrintStudent?.guardianCnic || '',
          edu: selectedPrintStudent?.guardianEdu || '',
          occ: selectedPrintStudent?.guardianOcc || '',
          income: selectedPrintStudent?.guardianIncome || '',
          mobile: selectedPrintStudent?.guardianMobile || '',
          whatsapp: selectedPrintStudent?.guardianWhatsapp || ''
        };
        const hasGuardianDetails = Object.values(printGuardian).some((value) => String(value || '').trim() !== '');
        const showGuardianSection = Boolean(selectedPrintStudent && (selectedPrintStudent.isFatherGuardian === 'no' || hasGuardianDetails));

        const renderAdmissionFormInner = () => (
          <div className="a4-form-outer-border">
            {activeLogo ? (
              <img
                src={activeLogo}
                alt=""
                aria-hidden="true"
                className="a4-watermark"
              />
            ) : null}
            <div className="a4-form-inner-border">

              {/* Header */}
              <div className="a4-header-grid" dir="rtl">
                <div className="a4-header-madrasa">
                  {activeMadrasa?.name || ''}
                </div>
                <div className="a4-header-center">
                  <div className="a4-title-box">
                    <h1 className="a4-title-text">داخلہ فارم</h1>
                  </div>
                </div>
                <div className="a4-header-photo-col">
                  <div className="a4-photo-box">
                    <span>تصویر</span>
                  </div>
                </div>
              </div>

              {/* Section 1: Student Information */}
              <div className="a4-table-container">
                <table className="a4-table">
                  <colgroup>
                    <col style={{ width: '22%' }} />
                    <col style={{ width: '28%' }} />
                    <col style={{ width: '22%' }} />
                    <col style={{ width: '28%' }} />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td className="a4-label">رجسٹریشن نمبر</td>
                      <td className="a4-value print-a4-num">{selectedPrintStudent?.admRegNo || ''}</td>
                      <td className="a4-label">تاریخ داخلہ</td>
                      <td className="a4-value print-a4-num">{selectedPrintStudent?.admDate || (selectedPrintStudent ? '' : '____ / ____ / ______')}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">نام طالب علم</td>
                      <td colSpan="3" className="a4-value">{selectedPrintStudent?.name || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">ولدیت</td>
                      <td colSpan="3" className="a4-value">{selectedPrintStudent?.admFatherName || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">کلاس / شعبہ</td>
                      <td className="a4-value">{[selectedPrintStudent?.admClass ? getClassName(selectedPrintStudent.admClass) : '', selectedPrintStudent?.admDepartment].filter(Boolean).join(' — ') || ''}</td>
                      <td className="a4-label">تاریخ پیدائش</td>
                      <td className="a4-value print-a4-num">{selectedPrintStudent?.admDOB || selectedPrintStudent?.admDobFull || (selectedPrintStudent ? '' : '____ / ____ / ______')}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">عمر</td>
                      <td colSpan="3" className="a4-value">
                        <div className="a4-age-container">
                          <div className="a4-age-item">
                            <span className="a4-age-label">دن:</span>
                            <span className="a4-blank-line print-a4-num">{printAgeParts.day}</span>
                          </div>
                          <div className="a4-age-item">
                            <span className="a4-age-label">ماہ:</span>
                            <span className="a4-blank-line print-a4-num">{printAgeParts.month}</span>
                          </div>
                          <div className="a4-age-item">
                            <span className="a4-age-label">سال:</span>
                            <span className="a4-blank-line print-a4-num">{printAgeParts.year}</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="a4-label">رہائشی پتہ</td>
                      <td colSpan="3" className="a4-value">{selectedPrintStudent?.admAddress || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">سابقہ ادارہ</td>
                      <td className="a4-value">{printPrevMadrasa}</td>
                      <td className="a4-label">سابقہ تعلیم و دورانیہ</td>
                      <td className="a4-value">{printPrevEducation}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">چھوڑنے کی وجہ</td>
                      <td colSpan="3" className="a4-value">{printPrevLeavingReason}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Section 2: Parents' Information (merged RTL table) */}
              <div className="a4-section-divider">
                <span>والدین کی معلومات</span>
              </div>
              <div className="a4-table-container">
                <table className="a4-table a4-parents-table">
                  <colgroup>
                    <col style={{ width: '24%' }} />
                    <col style={{ width: '38%' }} />
                    <col style={{ width: '38%' }} />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td className="a4-label a4-parents-corner"></td>
                      <td className="a4-col-head">والد</td>
                      <td className="a4-col-head">والدہ</td>
                    </tr>
                    <tr>
                      <td className="a4-label">نام</td>
                      <td className="a4-value">{selectedPrintStudent?.fatherName || selectedPrintStudent?.admFatherName || ''}</td>
                      <td className="a4-value">{selectedPrintStudent?.motherName || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">شناختی کارڈ نمبر</td>
                      <td className="a4-value">{selectedPrintStudent?.fatherCnic || ''}</td>
                      <td className="a4-value">{selectedPrintStudent?.motherCnic || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">موبائل نمبر</td>
                      <td className="a4-value">{selectedPrintStudent?.fatherMobile || selectedPrintStudent?.contactPhone1 || ''}</td>
                      <td className="a4-value">{selectedPrintStudent?.motherMobile || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">واٹس ایپ نمبر</td>
                      <td className="a4-value">{selectedPrintStudent?.fatherWhatsapp || selectedPrintStudent?.contactWhatsapp1 || ''}</td>
                      <td className="a4-value">{selectedPrintStudent?.motherWhatsapp || ''}</td>
                    </tr>
                    <tr>
                      <td className="a4-label">پیشہ</td>
                      <td className="a4-value">{selectedPrintStudent?.fatherOcc || ''}</td>
                      <td className="a4-value">{selectedPrintStudent?.motherOcc || ''}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Section 3: Separate Guardian Information (if applicable) */}
              {showGuardianSection && (
                <>
                  <div className="a4-section-divider">
                    <span>سرپرست کی معلومات</span>
                  </div>
                  <div className="a4-table-container">
                    <table className="a4-table a4-guardian-table">
                      <colgroup>
                        <col style={{ width: '22%' }} />
                        <col style={{ width: '28%' }} />
                        <col style={{ width: '22%' }} />
                        <col style={{ width: '28%' }} />
                      </colgroup>
                      <tbody>
                        <tr>
                          <td className="a4-label">سرپرست کا نام</td>
                          <td className="a4-value">{printGuardian.name}</td>
                          <td className="a4-label">طالب علم سے رشتہ</td>
                          <td className="a4-value">{printGuardian.rel}</td>
                        </tr>
                        <tr>
                          <td className="a4-label">شناختی کارڈ نمبر</td>
                          <td className="a4-value">{printGuardian.cnic}</td>
                          <td className="a4-label">موبائل نمبر</td>
                          <td className="a4-value">{printGuardian.mobile}</td>
                        </tr>
                        <tr>
                          <td className="a4-label">واٹس ایپ نمبر</td>
                          <td className="a4-value">{printGuardian.whatsapp}</td>
                          <td className="a4-label">پیشہ</td>
                          <td className="a4-value">{printGuardian.occ}</td>
                        </tr>
                        <tr>
                          <td className="a4-label">تعلیمی قابلیت</td>
                          <td className="a4-value">{printGuardian.edu}</td>
                          <td className="a4-label">ماہانہ آمدنی</td>
                          <td className="a4-value">{printGuardian.income}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Declaration */}
              <div className="a4-declaration">
                <p className="a4-declaration-text">میں اقرار کرتا / کرتی ہوں کہ اس فارم میں درج تمام معلومات میرے علم کے مطابق درست ہیں۔ میں ادارے کے قواعد و ضوابط کی پابندی کروں گا / گی، اور اپنے بچے کی حاضری، تعلیم اور تربیت میں ادارے سے تعاون کروں گا / گی۔ معلومات میں کسی تبدیلی کی اطلاع ادارے کو دوں گا / گی۔</p>
              </div>

              {/* Section 4: Office Use */}
              <div className="a4-office-box">
                <div className="a4-office-title">برائے دفتری استعمال</div>
                <div className="a4-office-grid">
                  <div className="a4-office-field">
                    <span className="a4-office-label">منظور شدہ کلاس</span>
                    <span className="a4-office-blank"></span>
                  </div>
                  <div className="a4-office-field">
                    <span className="a4-office-label">فیصلہ (منظور / نامنظور)</span>
                    <span className="a4-office-blank"></span>
                  </div>
                  <div className="a4-office-field">
                    <span className="a4-office-label">داخلہ فیس</span>
                    <span className="a4-office-blank"></span>
                  </div>
                  <div className="a4-office-field">
                    <span className="a4-office-label">ماہانہ فیس</span>
                    <span className="a4-office-blank"></span>
                  </div>
                  <div className="a4-office-field">
                    <span className="a4-office-label">تاریخِ منظوری</span>
                    <span className="a4-office-blank"></span>
                  </div>
                  <div className="a4-office-field">
                    <span className="a4-office-label">جائزہ / ٹیسٹ کا نتیجہ</span>
                    <span className="a4-office-blank"></span>
                  </div>
                  <div className="a4-office-field a4-office-field--full">
                    <span className="a4-office-label">کیفیت</span>
                    <span className="a4-office-blank"></span>
                  </div>
                </div>
              </div>

              {/* Section 5: Signatures */}
              <div className="a4-signatures-flex">
                <div className="a4-sig-block">
                  <div className="a4-sig-line"></div>
                  <div className="a4-sig-title-ur">دستخط سرپرست</div>
                </div>
                <div className="a4-sig-block">
                  <div className="a4-sig-line"></div>
                  <div className="a4-sig-title-ur">ناظم داخلہ</div>
                </div>
                <div className="a4-sig-block">
                  <div className="a4-sig-line"></div>
                  <div className="a4-sig-title-ur">مہتمم مع مہر</div>
                </div>
              </div>

            </div>
          </div>
        );

        return (
          <div id="printFormContainer">
            <div className="form-section-card no-print">
              <div className="form-section-header">
                <div className="form-section-icon icon-blue"></div>
                <div>
                  <div className="form-section-title">پرنٹیبل داخلہ فارم</div>
                  <div className="form-section-subtitle">طالب علم کا انتخاب کر کے فارم پرنٹ کریں یا خالی فارم پرنٹ کریں</div>
                </div>
              </div>

              <div className="grid-row" style={{ marginTop: '16px', alignItems: 'center' }}>
                <div>
                  <label style={{ fontWeight: '700', marginBottom: '6px', display: 'block' }}>طالب علم منتخب کریں (ڈیٹا بھرنے کے لیے):</label>
                  <select
                    value={printStudentId}
                    onChange={(e) => setPrintStudentId(e.target.value)}
                    className="adm-student-select"
                  >
                    <option value="">-- خالی فارم (دستخطی اندراج کے لیے) --</option>
                    {records.filter(r => r.isAdmissionProfile && !r.isWithdrawn).map(s => (
                      <option key={s.admRegNo} value={s.admRegNo}>
                        {s.admRegNo} — {s.name} ({s.admFatherName || 'ولدیت نہیں'})
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={triggerAdmissionFormPrint}
                    style={{
                      background: 'linear-gradient(135deg, var(--accent), var(--accent-light))',
                      color: '#fff',
                      border: 'none',
                      padding: '12px 36px',
                      borderRadius: '10px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      boxShadow: '0 4px 12px rgba(13,59,102,0.25)',
                      width: '100%'
                    }}
                  >
                    فارم پرنٹ کریں
                  </button>
                </div>
              </div>
            </div>

            {/* Screen Preview of Admission Form */}
            <div id="printableAdmissionFormArea" className="a4-admission-form no-print">
              {renderAdmissionFormInner()}
            </div>

            {/* Print-Only Portal */}
            {isPrintingAdmissionForm && (
              <PrintPortal>
                <div className="print-a4-sheet print-a4-sheet--portrait admission-print-portal-sheet" dir="rtl">
                  {renderAdmissionFormInner()}
                </div>
              </PrintPortal>
            )}
          </div>
        );
      })()}

      {currentTab === 'bulk_io' && currentTabAccess.status === 'open' && (
        <BulkStudentImportExport
          classesList={classesList}
          records={records}
          onStudentsAdded={(newStudents) => {
            setRecords((prev) => [...prev, ...newStudents]);
          }}
          preSelectedClassId={bulkIoClassId}
          activeMadrasa={activeMadrasa}
          activeMadrasaId={activeMadrasaId}
          addBulkStudentsToSupabase={addBulkStudentsToSupabase}
          maxStudents={maxStudents}
          planDetails={planDetails}
          checkStudentQuota={checkStudentQuota}
          onViewClass={(clsId) => {
            setExpandedClassId(clsId);
            handleTabChange('classes');
          }}
        />
      )}
      
      {profileModal && (
        <div className="no-print" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <div style={{ background: 'var(--surface)', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--border)' }}>
               <h2 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '15px', marginBottom: '20px', color: 'var(--text)' }}>طالب علم کی پروفائل (ترمیم)</h2>
               
               <div className="grid-row">
                  <div><label>نام</label><input type="text" name="name" value={profileModal.name || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>والد کا نام</label><input type="text" name="admFatherName" value={profileModal.admFatherName || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div>
                    <label>نام طالب علم (انگلش — کیپیٹل حروف)</label>
                    <input
                      type="text"
                      name="nameEnglish"
                      value={profileModal.nameEnglish || profileModal.admNameEnglish || ''}
                      readOnly={!canEditCurrentTab}
                      onChange={handleProfileChange}
                      placeholder="STUDENT NAME (CAPITAL)"
                      dir="ltr"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                  <div>
                    <label>ولدیت (انگلش — کیپیٹل حروف)</label>
                    <input
                      type="text"
                      name="fatherNameEnglish"
                      value={profileModal.fatherNameEnglish || profileModal.admFatherNameEnglish || ''}
                      readOnly={!canEditCurrentTab}
                      onChange={handleProfileChange}
                      placeholder="FATHER'S NAME (CAPITAL)"
                      dir="ltr"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
               </div>
               <div className="grid-row">
                  <div>
                    <label>شعبہ</label>
                    <select name="admDepartment" value={profileModal.admDepartment || ''} disabled={!canEditCurrentTab} onChange={handleProfileChange}>
                        <option value="">شعبہ منتخب کریں...</option>
                        <option value="قاعدہ">قاعدہ</option>
                        <option value="ناظرہ">ناظرہ</option>
                        <option value="حفظ">حفظ</option>
                    </select>
                  </div>
                  <div>
                    <label>کلاس</label>
                    <select name="admClass" value={profileModal.admClass || ''} disabled={!canEditCurrentTab} onChange={handleProfileChange}>
                        <option value="">کلاس چنیں...</option>
                        {classesList.map(c => <option key={c.id} value={c.id}>{c.name || c.className || c.id}</option>)}
                    </select>
                  </div>
               </div>
               <div className="grid-row">
                  <div><label>تاریخ پیدائش (مکمل)</label><input type="text" name="admDobFull" value={profileModal.admDobFull || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>صنف</label><select name="admGender" value={profileModal.admGender || ''} disabled={!canEditCurrentTab} onChange={handleProfileChange}><option value="لڑکا">لڑکا</option><option value="لڑکی">لڑکی</option></select></div>
               </div>
               <div className="grid-row">
                  <div><label>تاریخ داخلہ</label><input type="date" name="admDate" value={profileModal.admDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>ب فارم نمبر</label><input type="text" name="admBForm" value={profileModal.admBForm || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div><label>رہائشی پتہ</label><input type="text" name="admAddress" value={profileModal.admAddress || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div>
                    <label>سابقہ مدرسہ / ادارہ کا نام</label>
                    <input type="text" name="admPrevMadrasa" value={profileModal.admPrevMadrasa || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} />
                  </div>
                  <div>
                    <label>سابقہ تعلیم اور دورانیہ</label>
                    <input type="text" name="admPrevEducation" value={profileModal.admPrevEducation || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} />
                  </div>
               </div>
               <div className="grid-row">
                  <div>
                    <label>سابقہ ادارہ چھوڑنے کی وجہ</label>
                    <input type="text" name="admPrevLeavingReason" value={profileModal.admPrevLeavingReason || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} />
                  </div>
               </div>

               <h3 style={{ marginTop: '20px', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>مراحلِ ترقی و شعبہ جاتی تواریخ</h3>
               <div className="grid-row">
                  <div><label>تاریخ آغاز قاعدہ</label><input type="date" name="qaidaStartDate" value={profileModal.qaidaStartDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>تاریخ تکمیل قاعدہ</label><input type="date" name="qaidaCompletionDate" value={profileModal.qaidaCompletionDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div><label>تاریخ آغاز ناظرہ</label><input type="date" name="naziraStartDate" value={profileModal.naziraStartDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>تاریخ تکمیل ناظرہ</label><input type="date" name="naziraCompletionDate" value={profileModal.naziraCompletionDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div><label>تاریخ آغاز حفظ</label><input type="date" name="hifzStartDate" value={profileModal.hifzStartDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>تاریخ تکمیل حفظ</label><input type="date" name="hifzCompletionDate" value={profileModal.hifzCompletionDate || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>


               <h3 style={{ marginTop: '20px', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>والد کی معلومات</h3>
               <div className="grid-row">
                  <div><label>شناختی کارڈ</label><input type="text" name="fatherCnic" value={profileModal.fatherCnic || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>موبائل نمبر</label><input type="text" name="fatherMobile" value={profileModal.fatherMobile || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div><label>پیشہ</label><input type="text" name="fatherOcc" value={profileModal.fatherOcc || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>واٹس ایپ</label><input type="text" name="fatherWhatsapp" value={profileModal.fatherWhatsapp || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>

               <h3 style={{ marginTop: '20px', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>والدہ کی معلومات</h3>
               <div className="grid-row">
                  <div><label>نام</label><input type="text" name="motherName" value={profileModal.motherName || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>شناختی کارڈ</label><input type="text" name="motherCnic" value={profileModal.motherCnic || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div><label>موبائل نمبر</label><input type="text" name="motherMobile" value={profileModal.motherMobile || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
                  <div><label>واٹس ایپ</label><input type="text" name="motherWhatsapp" value={profileModal.motherWhatsapp || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>
               <div className="grid-row">
                  <div><label>پیشہ</label><input type="text" name="motherOcc" value={profileModal.motherOcc || ''} readOnly={!canEditCurrentTab} onChange={handleProfileChange} /></div>
               </div>

               <div style={{ display: 'flex', gap: '15px', justifyContent: 'flex-end', marginTop: '30px' }}>
                  <button onClick={() => setProfileModal(null)} style={{ background: 'transparent', border: '1px solid var(--border)', padding: '10px 25px', borderRadius: '8px', color: 'var(--text)', cursor: 'pointer' }}>منسوخ کریں</button>
                  {canEditCurrentTab && (
                    <button onClick={saveStudentProfile} style={{ background: 'var(--accent)', color: '#fff', border: 'none', padding: '10px 30px', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>محفوظ کریں</button>
                  )}
               </div>
            </div>
        </div>
      )}

      {/* Class Add / Edit Modal */}
      {isClassModalOpen && (
        <div className="classes-modal-overlay" role="dialog" aria-modal="true">
          <div className="classes-modal-card slide-down">
            <div className="classes-modal-header">
              <h3>{classModalMode === 'add' ? 'نیا کلاس شامل کریں (Add New Class)' : 'کلاس اور استاد میں ترمیم (Edit Class)'}</h3>
              <button
                type="button"
                className="classes-modal-close"
                onClick={() => setIsClassModalOpen(false)}
                aria-label="بند کریں"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveClass}>
              <div className="classes-modal-body">
                <div className="classes-form-group">
                  <label htmlFor="modalInputClassName">کلاس کا نام (Class Name) *</label>
                  <input
                    id="modalInputClassName"
                    type="text"
                    className="classes-form-input"
                    placeholder="مثال: حفظِ قرآن — سال اول"
                    value={modalClassName}
                    onChange={(e) => setModalClassName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div className="classes-form-group" style={{ marginTop: '14px' }}>
                  <label htmlFor="modalInputTeacherName">استاد کا نام (Teacher's Name)</label>
                  <input
                    id="modalInputTeacherName"
                    type="text"
                    className="classes-form-input"
                    placeholder="مثال: مولانا محمد اسحاق"
                    value={modalTeacherName}
                    onChange={(e) => setModalTeacherName(e.target.value)}
                  />
                </div>
              </div>

              <div className="classes-modal-footer">
                <button
                  type="button"
                  className="classes-modal-cancel-btn"
                  onClick={() => setIsClassModalOpen(false)}
                  disabled={classActionLoading}
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="classes-modal-save-btn"
                  disabled={classActionLoading}
                >
                  {classActionLoading ? 'محفوظ ہو رہا ہے...' : 'محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Student Directly to Class Modal */}
      {isAddStudentModalOpen && (
        <div className="classes-modal-overlay" role="dialog" aria-modal="true">
          <div className="classes-modal-card slide-down">
            <div className="classes-modal-header">
              <h3>کلاس میں نیا طالب علم داخل کریں</h3>
              <button
                type="button"
                className="classes-modal-close"
                onClick={() => setIsAddStudentModalOpen(false)}
                aria-label="بند کریں"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveNewStudentToClass}>
              <div className="classes-modal-body">
                <div className="classes-selected-class-banner">
                  <span>منتخب کردہ کلاس: </span>
                  <strong>{getClassName(addStudentClassId)}</strong>
                </div>

                <div className="grid-row" style={{ marginTop: '14px' }}>
                  <div>
                    <label htmlFor="addStdRegNo">رجسٹریشن نمبر</label>
                    <input
                      id="addStdRegNo"
                      type="text"
                      className="classes-form-input"
                      value={addStudentRegNo}
                      onChange={(e) => setAddStudentRegNo(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="addStdName">طالب علم کا نام *</label>
                    <input
                      id="addStdName"
                      type="text"
                      className="classes-form-input"
                      placeholder="طالب علم کا نام"
                      value={addStudentName}
                      onChange={(e) => setAddStudentName(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                </div>

                <div className="grid-row" style={{ marginTop: '12px' }}>
                  <div>
                    <label htmlFor="addStdFatherName">والد کا نام</label>
                    <input
                      id="addStdFatherName"
                      type="text"
                      className="classes-form-input"
                      placeholder="والد کا نام"
                      value={addStudentFatherName}
                      onChange={(e) => setAddStudentFatherName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="addStdPhone">رابطہ / موبائل نمبر</label>
                    <input
                      id="addStdPhone"
                      type="text"
                      className="classes-form-input"
                      placeholder="0300-1234567"
                      value={addStudentPhone}
                      onChange={(e) => setAddStudentPhone(formatPhoneNumber(e.target.value))}
                    />
                  </div>
                </div>

                <div style={{ marginTop: '12px' }}>
                  <label>صنف</label>
                  <div className="gender-toggle-wrap" style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                    <button
                      type="button"
                      className={`gender-toggle-btn boy-toggle-btn ${addStudentGender === 'لڑکا' ? 'selected' : ''}`}
                      data-selected={addStudentGender === 'لڑکا'}
                      style={{
                        flex: 1,
                        padding: '8px',
                        borderRadius: '8px',
                        borderWidth: '1px',
                        borderStyle: 'solid',
                        borderColor: addStudentGender === 'لڑکا' ? 'var(--accent)' : 'var(--border)',
                        background: addStudentGender === 'لڑکا' ? 'var(--accent)' : 'var(--surface)',
                        color: addStudentGender === 'لڑکا' ? '#fff' : 'var(--text)',
                        cursor: 'pointer',
                        fontWeight: '600'
                      }}
                      onClick={() => setAddStudentGender('لڑکا')}
                    >
                      لڑکا
                    </button>
                    <button
                      type="button"
                      className={`gender-toggle-btn girl-toggle-btn ${addStudentGender === 'لڑکی' ? 'selected' : ''}`}
                      data-selected={addStudentGender === 'لڑکی'}
                      style={{
                        flex: 1,
                        padding: '8px',
                        borderRadius: '8px',
                        borderWidth: '1px',
                        borderStyle: 'solid',
                        borderColor: addStudentGender === 'لڑکی' ? 'var(--accent)' : 'var(--border)',
                        background: addStudentGender === 'لڑکی' ? 'var(--accent)' : 'var(--surface)',
                        color: addStudentGender === 'لڑکی' ? '#fff' : 'var(--text)',
                        cursor: 'pointer',
                        fontWeight: '600'
                      }}
                      onClick={() => setAddStudentGender('لڑکی')}
                    >
                      لڑکی
                    </button>
                  </div>
                </div>
              </div>

              <div className="classes-modal-footer">
                <button
                  type="button"
                  className="classes-modal-cancel-btn"
                  onClick={() => setIsAddStudentModalOpen(false)}
                  disabled={classActionLoading}
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="classes-modal-save-btn"
                  disabled={classActionLoading}
                >
                  {classActionLoading ? 'محفوظ ہو رہا ہے...' : 'طالب علم داخل کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Edit Student Name & Details Modal */}
      {isEditStudentModalOpen && (
        <div className="classes-modal-overlay" role="dialog" aria-modal="true">
          <div className="classes-modal-card slide-down">
            <div className="classes-modal-header">
              <h3>طالب علم کے نام اور کوائف میں ترمیم</h3>
              <button
                type="button"
                className="classes-modal-close"
                onClick={() => setIsEditStudentModalOpen(false)}
                aria-label="بند کریں"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditStudent}>
              <div className="classes-modal-body">
                <div className="grid-row">
                  <div>
                    <label htmlFor="editStdName">طالب علم کا نام *</label>
                    <input
                      id="editStdName"
                      type="text"
                      className="classes-form-input"
                      value={editStudentName}
                      onChange={(e) => setEditStudentName(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                  <div>
                    <label htmlFor="editStdFatherName">والد کا نام</label>
                    <input
                      id="editStdFatherName"
                      type="text"
                      className="classes-form-input"
                      value={editStudentFatherName}
                      onChange={(e) => setEditStudentFatherName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid-row" style={{ marginTop: '12px' }}>
                  <div>
                    <label htmlFor="editStdRegNo">رجسٹریشن نمبر</label>
                    <input
                      id="editStdRegNo"
                      type="text"
                      className="classes-form-input"
                      value={editStudentRegNo}
                      onChange={(e) => setEditStudentRegNo(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="editStdClassId">تفویض کردہ کلاس</label>
                    <select
                      id="editStdClassId"
                      className="classes-form-input"
                      value={editStudentClassId}
                      onChange={(e) => setEditStudentClassId(e.target.value)}
                    >
                      <option value="">کلاس چنیں...</option>
                      {classesList.map(c => (
                        <option key={c.id} value={c.id}>{c.name || c.className || c.class_name || c.id}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="classes-modal-footer">
                <button
                  type="button"
                  className="classes-modal-cancel-btn"
                  onClick={() => setIsEditStudentModalOpen(false)}
                  disabled={classActionLoading}
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="classes-modal-save-btn"
                  disabled={classActionLoading}
                >
                  {classActionLoading ? 'محفوظ ہو رہا ہے...' : 'تبدیلیاں محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Class Print Sheet Portal */}
      {printClassData && (
        <PrintPortal>
          <div className="print-a4-sheet print-a4-sheet--portrait class-print-sheet" dir="rtl">
            
            {/* Header */}
            <div className="class-print-header">
              <div className="class-print-brand">
                {activeLogo ? (
                  <img src={activeLogo} alt={activeMadrasa?.name || ''} className="class-print-logo" />
                ) : null}
                <div className="class-print-title-area">
                  <h1 className="print-a4-title" style={{ color: '#000000' }}>{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <p className="print-a4-meta" style={{ color: '#000000' }}>تعلیمی ریکارڈ و باضابطہ فہرستِ طلباء</p>
                </div>
              </div>
              <div className="class-print-badge-area">
                <div className="class-print-badge" style={{ color: '#000000' }}>کلاس وائز تفصیلی فہرست</div>
                <div className="class-print-date print-a4-meta" style={{ color: '#000000' }}>
                  تاریخِ پرنٹ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                </div>
              </div>
            </div>

            {/* Class Meta Box & Table */}
            {(() => {
              const enrolledStudents = (printClassData.students && Array.isArray(printClassData.students))
                ? printClassData.students
                : records.filter(r => isStudentInClass(r, printClassData));
              const muqeemCount = enrolledStudents.filter(s => (s.admResidential === 'مقیم' || s.residential === 'مقیم')).length;
              const ghairMuqeemCount = enrolledStudents.length - muqeemCount;

              return (
                <>
                  <div className="class-print-info-grid">
                    <div className="class-print-info-item">
                      <span className="class-print-info-label">کلاس / شعبہ:</span>
                      <span className="class-print-info-val">{printClassData.name || printClassData.class_name}</span>
                    </div>
                    <div className="class-print-info-item">
                      <span className="class-print-info-label">نگران استاد / مدرس:</span>
                      <span className="class-print-info-val">{printClassData.teacher || printClassData.teacher_name || 'استاد کا نام درج نہیں'}</span>
                    </div>
                    <div className="class-print-info-item">
                      <span className="class-print-info-label">کل داخل شدہ طلباء:</span>
                      <span className="class-print-info-val"><span className="print-a4-num">{enrolledStudents.length}</span> طلباء</span>
                    </div>
                    <div className="class-print-info-item">
                      <span className="class-print-info-label">تعلیمی سال:</span>
                      <span className="class-print-info-val"><span className="print-a4-num">{new Date().getFullYear()}</span>ء - <span className="print-a4-num">{new Date().getFullYear() + 1}</span>ء</span>
                    </div>
                  </div>

                  {/* Students Table */}
                  <table className="print-a4-table class-print-table" dir="rtl" style={{ tableLayout: 'fixed', width: '100%' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '5%', textAlign: 'center' }}>شمار</th>
                        <th style={{ width: '12%', textAlign: 'center' }}>داخلہ نمبر</th>
                        <th style={{ width: '20%', textAlign: 'center' }}>نام طالب علم</th>
                        <th style={{ width: '20%', textAlign: 'center' }}>ولدیت</th>
                        <th style={{ width: '15%', textAlign: 'center' }}>رابطہ نمبر</th>
                        <th style={{ width: '11%', textAlign: 'center' }}>رہائش</th>
                        <th style={{ width: '17%', textAlign: 'center' }}>کیفیت / دستخط</th>
                      </tr>
                    </thead>
                    <tbody>
                      {enrolledStudents.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '16px' }}>
                            اس کلاس میں فی الحال کوئی طالب علم داخل نہیں ہے۔
                          </td>
                        </tr>
                      ) : (
                        enrolledStudents.map((std, idx) => {
                          const studentName = std.name || std.admName || std.student_name || std.studentName || '—';
                          const fatherName = std.admFatherName || std.fatherName || std.father_name || std.studentFather || '—';
                          const regNo = std.admRegNo || std.roll_number || std.rollNumber || std.regNo || (idx + 1);
                          const mobile = std.fatherMobile || std.admPhone || std.mobile || std.phone || '—';
                          const residential = std.admResidential || std.residential || (std.isHostel ? 'مقیم' : 'غیر مقیم');

                          return (
                            <tr key={std.id || idx}>
                              <td className="print-a4-num" style={{ textAlign: 'center' }}>{idx + 1}</td>
                              <td className="print-a4-num" style={{ textAlign: 'center' }}>
                                {regNo}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: 'bold' }}>
                                <strong>{studentName}</strong>
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span>{fatherName}</span>
                              </td>
                              <td dir="ltr" className="print-a4-num" style={{ textAlign: 'center' }}>
                                {mobile}
                              </td>
                              <td style={{ textAlign: 'center' }}>{residential}</td>
                              <td className="empty-cell" style={{ textAlign: 'center' }}></td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>

                  {/* Summary Row */}
                  <div className="class-print-summary print-a4-meta" style={{ color: '#000000', border: '1px solid #bdbdbd' }}>
                    <span style={{ color: '#000000' }}>کل تعدادِ طلباء: <span className="print-a4-num">{enrolledStudents.length}</span></span>
                    <span style={{ color: '#000000' }}>مقیم طلباء: <span className="print-a4-num">{muqeemCount}</span></span>
                    <span style={{ color: '#000000' }}>غیر مقیم طلباء: <span className="print-a4-num">{ghairMuqeemCount}</span></span>
                  </div>

                  {/* Signatures */}
                  <div className="class-print-signatures print-a4-signatures">
                    <div className="class-print-sig-col">
                      <div className="class-print-sig-line"></div>
                      <div className="class-print-sig-title">دستخط نگران استاد</div>
                      <div className="class-print-sig-sub">{printClassData.teacher || printClassData.teacher_name || '—'}</div>
                    </div>
                    <div className="class-print-sig-col">
                      <div className="class-print-sig-line"></div>
                      <div className="class-print-sig-title">دستخط ناظمِ تعلیمات</div>
                      <div className="class-print-sig-sub">شعبہ حفظ و تجوید</div>
                    </div>
                    <div className="class-print-sig-col">
                      <div className="class-print-sig-line"></div>
                      <div className="class-print-sig-title">مہر و دستخط مہتمم / ایڈمن</div>
                      <div className="class-print-sig-sub">{activeMadrasa?.name || 'ادارہ'}</div>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </PrintPortal>
      )}

    </div>
  );
}
