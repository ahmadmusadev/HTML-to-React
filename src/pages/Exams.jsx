import React, { useState, useEffect, useRef } from 'react';
import { useMadrasa } from '../context/MadrasaContext';
import { usePlanFeatureAccess, resolveFeatureTab } from '../hooks/usePlanFeatureAccess';
import PlanLockedPage from '../components/PlanLockedPage';
import PlanAccessLoading from '../components/PlanAccessLoading';
import { mapSupabaseToUi as mapStudentToUi } from './Admissions';
import { DEFAULT_CLASSES } from '../constants/defaults';
import { isValidUUID } from '../lib/supabaseClient';
import PrintPortal from '../components/PrintPortal';
import ExamBlankForm from '../components/ExamBlankForm';
import ExamSheetEntry from '../components/ExamSheetEntry';
import useA4PrintPortal from '../utils/useA4PrintPortal';
import {
  calculateTargetPages,
  calculateEndTargetFromStart,
  getTermStartMonth,
  getHifzYearForPara,
  calculatePct,
  getExamGrade,
  getPctColor,
  mapExamMiqdarToUi,
  mapUiToExamMiqdarPayload,
  mapExamResultToUi,
  mapUiToExamResultPayload
} from '../utils/ExamsMappers';
import { calculateClassGrading, getGradeBadgeClass } from '../utils/classGrading';
import '../styles/a4-print.css';
import './ExamsPrint.css';

const EXAM_TABS = [
  { id: 'miqdar-class', label: 'اندراج مقدار خواندگی کلاس', featureKey: 'exams.entry' },
  { id: 'miqdar-individual', label: 'اندراج انفرادی طالب علم', featureKey: 'exams.entry' },
  { id: 'result-entry', label: 'اندراج کلاس رزلٹ', featureKey: 'exams.entry' },
  { id: 'class-result', label: 'کلاس کا رزلٹ', featureKey: 'exams.classResult' },
  { id: 'individual-result', label: 'انفرادی رزلٹ', featureKey: 'exams.individualResult' },
  { id: 'blank-form', label: 'خالی امتحانی فارم', featureKey: 'exams.entry' },
  { id: 'sheet-entry', label: 'اندراج امتحانی شیٹ', featureKey: 'exams.entry', roles: ['admin', 'super_admin'] }
];

export default function Exams() {
  const {
    activeMadrasa,
    activeMadrasaId,
    loadMadrasaData,
    saveMadrasaData,
    fetchStudentsFromSupabase,
    fetchClassesFromSupabase,
    fetchExamMiqdarFromSupabase,
    upsertExamMiqdarToSupabase,
    upsertExamMiqdarSingle,
    fetchExamResultsFromSupabase,
    upsertExamResultsToSupabase,
    fetchMonthlyLiteracyFromSupabase,
    classesList: contextClassesList,
    setClassesList: setContextClassesList
  } = useMadrasa();

  const { loading: accessLoading, accessFor, role } = usePlanFeatureAccess();
  const [activeTab, setActiveTab] = useState(null);
  const visibleExamTabs = EXAM_TABS.filter((tab) => (
    (!tab.roles || tab.roles.includes(role)) &&
    accessFor(tab.featureKey).status !== 'hidden'
  ));
  const currentTab = resolveFeatureTab(visibleExamTabs, activeTab, accessFor);
  const currentTabDef = EXAM_TABS.find((tab) => tab.id === currentTab);
  const currentTabAccess = currentTabDef ? accessFor(currentTabDef.featureKey) : { status: 'hidden', message: '' };
  
  const [records, setRecords] = useState([]);
  const [classesList, setClassesList] = useState(() => (
    contextClassesList && contextClassesList.length > 0 ? contextClassesList : []
  ));
  const [examMiqdar, setExamMiqdar] = useState([]);
  const [examResults, setExamResults] = useState([]);

  // Synchronize classes with central MadrasaContext
  useEffect(() => {
    if (contextClassesList && Array.isArray(contextClassesList) && contextClassesList.length > 0) {
      setClassesList(contextClassesList);
    }
  }, [contextClassesList]);

  // Sync state with active madrasa
  useEffect(() => {
    let isMounted = true;

    const loadInitialData = async () => {
      const storedData = loadMadrasaData('hf_records_v1', activeMadrasaId) || {};
      const storedClasses = loadMadrasaData('hf_classes_v1', activeMadrasaId) || {};
      const initialClasses = (contextClassesList && contextClassesList.length > 0)
        ? contextClassesList
        : (storedClasses.classes && storedClasses.classes.length > 0
          ? storedClasses.classes
          : (storedData.classes && storedData.classes.length > 0
            ? storedData.classes
            : (isValidUUID(activeMadrasaId) ? [] : DEFAULT_CLASSES)));

      if (isMounted) {
        setRecords(storedData.records || []);
        setClassesList(initialClasses);
        setExamMiqdar((storedData.examMiqdar || []).map(mapExamMiqdarToUi).filter(Boolean));
        setExamResults((storedData.examResults || []).map(mapExamResultToUi).filter(Boolean));
      }

      try {
        const [stdData, clsData, miqdarData, resultsData] = await Promise.all([
          fetchStudentsFromSupabase(activeMadrasaId).catch(() => null),
          fetchClassesFromSupabase(activeMadrasaId).catch(() => null),
          fetchExamMiqdarFromSupabase({}, activeMadrasaId).catch(() => null),
          fetchExamResultsFromSupabase({}, activeMadrasaId).catch(() => null)
        ]);

        if (isMounted) {
          if (stdData && stdData.length > 0) {
            setRecords(stdData.map(s => mapStudentToUi(s)));
          }
          if (clsData && Array.isArray(clsData) && clsData.length > 0) {
            setClassesList(clsData);
            if (setContextClassesList) setContextClassesList(clsData);
          }
          if (miqdarData && miqdarData.length > 0) {
            setExamMiqdar(miqdarData.map(mapExamMiqdarToUi).filter(Boolean));
          }
          if (resultsData && resultsData.length > 0) {
            setExamResults(resultsData.map(mapExamResultToUi).filter(Boolean));
          }
        }
      } catch (err) {
        console.warn('Initial data load warning in Exams:', err);
      }
    };

    loadInitialData();
    return () => { isMounted = false; };
  }, [activeMadrasaId]);

  const defaultExamYear = String(new Date().getFullYear());

  // Sub-tab 1: Miqdar Class state
  const [mqClassSelect, setMqClassSelect] = useState('');
  const [mqTermSelect, setMqTermSelect] = useState('first');
  const [mqYear, setMqYear] = useState(defaultExamYear);
  const [mqClassStudents, setMqClassStudents] = useState(null);
  const mqClassLoadSeqRef = useRef(0);

  // Sub-tab 2: Miqdar Individual state
  const [mqIndId, setMqIndId] = useState('');
  const [mqIndTerm, setMqIndTerm] = useState('first');
  const [mqIndYear, setMqIndYear] = useState(defaultExamYear);
  const [mqIndStudent, setMqIndStudent] = useState(null);
  const [mqIndStartPara, setMqIndStartPara] = useState('');
  const [mqIndStartRuku, setMqIndStartRuku] = useState('');
  const [mqIndEndPara, setMqIndEndPara] = useState('');
  const [mqIndEndRuku, setMqIndEndRuku] = useState('');
  const [mqIndMsg, setMqIndMsg] = useState('');
  const mqIndLoadSeqRef = useRef(0);

  // Sub-tab 3: Result Entry state
  const [reClassSelect, setReClassSelect] = useState('');
  const [reTermSelect, setReTermSelect] = useState('first');
  const [reYear, setReYear] = useState(defaultExamYear);
  const [reStudents, setReStudents] = useState(null);
  const reLoadSeqRef = useRef(0);

  // Sub-tab 4: Class Result state
  const [crExamClass, setCrExamClass] = useState('');
  const [crExamTerm, setCrExamTerm] = useState('first');
  const [crExamYear, setCrExamYear] = useState(defaultExamYear);
  const [crResultsData, setCrResultsData] = useState(null);

  // Sub-tab 5: Individual Result state
  const [indExamId, setIndExamId] = useState('');
  const [indExamYear, setIndExamYear] = useState(defaultExamYear);
  const [indResultsData, setIndResultsData] = useState(null);

  const resetMiqdarClassLoad = () => {
    mqClassLoadSeqRef.current += 1;
    setMqClassStudents(null);
  };

  const resetMiqdarIndividualLoad = () => {
    mqIndLoadSeqRef.current += 1;
    setMqIndStudent(null);
    setMqIndStartPara('');
    setMqIndStartRuku('');
    setMqIndEndPara('');
    setMqIndEndRuku('');
    setMqIndMsg('');
  };

  const resetResultEntryLoad = () => {
    reLoadSeqRef.current += 1;
    setReStudents(null);
  };

  const switchTab = (tab) => {
    if (accessLoading) return;
    const target = EXAM_TABS.find((item) => item.id === tab);
    if (!target || accessFor(target.featureKey).status === 'hidden' || (target.roles && !target.roles.includes(role))) return;
    setActiveTab(tab);
    mqClassLoadSeqRef.current += 1;
    mqIndLoadSeqRef.current += 1;
    reLoadSeqRef.current += 1;
    setMqClassStudents(null);
    setMqIndStudent(null);
    setMqIndMsg('');
    setReStudents(null);
    setCrResultsData(null);
    setIndResultsData(null);
  };

  // Helper to filter active students by class
  const getActiveStudentsByClass = (clsId) => {
    const selectedClsObj = classesList.find(c => c.id === clsId || c.name === clsId || c.class_name === clsId);
    return records.filter(r => 
      r.isAdmissionProfile && 
      (r.admClass === clsId || r.classId === clsId || r.class_id === clsId || (selectedClsObj && (r.admClass === selectedClsObj.name || r.admClass === selectedClsObj.class_name || r.admClass === selectedClsObj.id))) && 
      !r.isWithdrawn && 
      r.status !== 'left' &&
      r.status !== 'withdrawn'
    );
  };

  // Helper to get matching monthly literacy student row for a term's starting month
  const fetchTermStartLiteracyMap = async (clsId, clsObj, term, yearStr) => {
    const startMonth = getTermStartMonth(term);
    let literacyList = [];
    try {
      if (typeof fetchMonthlyLiteracyFromSupabase === 'function') {
        const fetched = await fetchMonthlyLiteracyFromSupabase({
          classId: clsId || undefined,
          month: startMonth,
          year: String(yearStr)
        }, activeMadrasaId);
        if (Array.isArray(fetched) && fetched.length > 0) {
          literacyList = fetched;
        }
      }
    } catch (e) {
      console.warn('Could not fetch monthly literacy for exam auto-sync:', e);
    }

    if (!literacyList.length) {
      const storedLit = loadMadrasaData('hf_monthly_literacy_v1', activeMadrasaId);
      if (Array.isArray(storedLit) && storedLit.length > 0) {
        literacyList = storedLit;
      } else {
        const legacy = loadMadrasaData('hf_records_v1', activeMadrasaId) || {};
        literacyList = Array.isArray(legacy.monthlyLiteracy) ? legacy.monthlyLiteracy : [];
      }
    }

    const clsName = clsObj ? (clsObj.class_name || clsObj.name || clsObj.className || '') : '';
    const matchingRecords = literacyList.filter(r =>
      r &&
      r.month === startMonth &&
      String(r.year) === String(yearStr) &&
      (!clsId || r.classId === clsId || (clsName && r.className === clsName))
    );

    const byStudentKey = new Map();
    matchingRecords.forEach(rec => {
      (rec.students || []).forEach(st => {
        if (st.student_id) byStudentKey.set(`id:${st.student_id}`, st);
        if (st.regNo) byStudentKey.set(`reg:${String(st.regNo).trim()}`, st);
      });
    });

    return { startMonth, byStudentKey };
  };

  // Load Sub-tab 1: Miqdar Class
  const loadMiqdarClass = async () => {
    if (!mqClassSelect) { alert('کلاس منتخب کریں'); return; }
    const loadSeq = ++mqClassLoadSeqRef.current;
    const selectedClass = mqClassSelect;
    const selectedTerm = mqTermSelect;
    const selectedYear = mqYear;
    const students = getActiveStudentsByClass(selectedClass);
    if (!students.length) { alert('اس کلاس میں کوئی طالب علم نہیں'); setMqClassStudents(null); return; }
    
    const cls = classesList.find(c => c.id === selectedClass || c.name === selectedClass || c.class_name === selectedClass);

    let existing = [];
    try {
      const fetched = await fetchExamMiqdarFromSupabase({
        class_id: selectedClass,
        term: selectedTerm,
        year: parseInt(selectedYear)
      });
      existing = (fetched || []).map(mapExamMiqdarToUi).filter(Boolean);
    } catch (e) {
      console.warn('Failed to fetch miqdar from Supabase, checking local state:', e);
      existing = examMiqdar.filter(m => (m.classId === selectedClass || m.class_id === selectedClass) && m.term === selectedTerm && String(m.year) === String(selectedYear));
    }

    if (loadSeq !== mqClassLoadSeqRef.current) return;

    const { startMonth, byStudentKey } = await fetchTermStartLiteracyMap(selectedClass, cls, selectedTerm, selectedYear);
    let autoSyncedCount = 0;

    const loadedStudents = students.map(s => {
      const prev = existing.find(m => (m.studentId && m.studentId === s.id) || (m.regNo && (m.regNo === s.admRegNo || m.regNo === s.roll_number))) || {};
      const hasSavedMiqdar = Boolean(prev.startPara || prev.startRuku || prev.endPara || prev.endRuku || prev.targetRuku);

      if (hasSavedMiqdar) {
        const sp = prev.startPara !== undefined ? prev.startPara : '';
        const sr = prev.startRuku !== undefined ? prev.startRuku : '';
        const ep = prev.endPara !== undefined ? prev.endPara : '';
        const er = prev.endRuku !== undefined ? prev.endRuku : '';
        return {
          student: s,
          startPara: sp,
          startRuku: sr,
          endPara: ep,
          endRuku: er,
          targetRuku: prev.targetRuku || calculateTargetPages(sp, sr, ep, er),
          hifzYear: getHifzYearForPara(sp),
          autoSynced: false
        };
      }

      // Auto-populate from monthly literacy start month (اپریل / اکتوبر) when no saved miqdar exists
      const litRow = byStudentKey.get(`id:${s.id}`) || byStudentKey.get(`reg:${String(s.admRegNo || s.roll_number || '').trim()}`);
      const litStartPara = litRow && litRow.start_para !== '' && litRow.start_para !== null && litRow.start_para !== undefined ? Number(litRow.start_para) : 0;
      const litStartPage = litRow && litRow.start_page !== '' && litRow.start_page !== null && litRow.start_page !== undefined ? Number(litRow.start_page) : 0;

      if (litStartPara >= 1 && litStartPara <= 30 && litStartPage >= 1 && litStartPage <= 20) {
        const computed = calculateEndTargetFromStart(litStartPara, litStartPage);
        autoSyncedCount += 1;
        return {
          student: s,
          startPara: litStartPara,
          startRuku: litStartPage,
          endPara: computed ? computed.endPara : '',
          endRuku: computed ? computed.endPage : '',
          targetRuku: computed ? computed.targetPages : 0,
          hifzYear: computed ? computed.hifzYear : getHifzYearForPara(litStartPara),
          autoSynced: true
        };
      }

      return {
        student: s,
        startPara: '',
        startRuku: '',
        endPara: '',
        endRuku: '',
        targetRuku: 0,
        hifzYear: null,
        autoSynced: false
      };
    });

    if (loadSeq !== mqClassLoadSeqRef.current) return;

    setMqClassStudents({
      title: `${cls ? (cls.class_name || cls.name) : ''} — ${selectedTerm === 'first' ? 'پہلی' : 'دوسری'} ششماہی ${selectedYear}`,
      startMonth,
      autoSyncedCount,
      list: loadedStudents
    });
  };

  const handleMqClassChange = (index, field, value) => {
    const newList = [...mqClassStudents.list];
    const row = { ...newList[index], [field]: value };

    if (field === 'startPara' || field === 'startRuku') {
      const sp = parseInt(row.startPara, 10) || 0;
      const sg = parseInt(row.startRuku, 10) || 0;
      const computed = calculateEndTargetFromStart(sp, sg);
      if (computed) {
        row.endPara = computed.endPara;
        row.endRuku = computed.endPage;
        row.targetRuku = computed.targetPages;
        row.hifzYear = computed.hifzYear;
      } else {
        row.hifzYear = getHifzYearForPara(sp);
        row.targetRuku = calculateTargetPages(row.startPara, row.startRuku, row.endPara, row.endRuku);
      }
      row.autoSynced = false;
    } else {
      row.targetRuku = calculateTargetPages(row.startPara, row.startRuku, row.endPara, row.endRuku);
    }

    newList[index] = row;
    setMqClassStudents({ ...mqClassStudents, list: newList });
  };

  const saveMiqdarClass = async () => {
    if (!mqClassStudents || !mqClassStudents.list) return;
    const year = parseInt(mqYear);
    
    const payload = mqClassStudents.list.map(item => {
      const sp = parseInt(item.startPara) || 0;
      const sr = parseInt(item.startRuku) || 0;
      const ep = parseInt(item.endPara) || 0;
      const er = parseInt(item.endRuku) || 0;
      const targetPages = calculateTargetPages(sp, sr, ep, er);
      
      return {
        student_id: item.student.id,
        class_id: mqClassSelect,
        term: mqTermSelect,
        year: year,
        start_para: sp,
        start_ruku: sr,
        end_para: ep,
        end_ruku: er,
        target_ruku: targetPages,
        regNo: item.student.admRegNo
      };
    });

    try {
      await upsertExamMiqdarToSupabase(payload);
      // Update local state
      const updatedMapped = payload.map(p => ({
        studentId: p.student_id,
        regNo: p.regNo,
        classId: p.class_id,
        term: p.term,
        year: p.year,
        startPara: p.start_para,
        startRuku: p.start_ruku,
        endPara: p.end_para,
        endRuku: p.end_ruku,
        targetRuku: p.target_ruku
      }));
      setExamMiqdar(prev => {
        const next = [...prev];
        updatedMapped.forEach(u => {
          const idx = next.findIndex(m =>
            ((u.studentId && (m.studentId === u.studentId || m.student_id === u.studentId)) ||
              (u.regNo && m.regNo === u.regNo)) &&
            m.term === u.term &&
            String(m.year) === String(u.year)
          );
          if (idx >= 0) next[idx] = { ...next[idx], ...u };
          else next.push(u);
        });
        return next;
      });
      alert('مقدار خواندگی محفوظ ہو گئی');
    } catch (e) {
      console.error('Failed to save exam miqdar:', e);
      alert('مقدار خواندگی محفوظ کرنے میں خرابی: ' + (e.message || e));
    }
  };

  // Load Sub-tab 2: Miqdar Individual
  const loadMiqdarIndividual = async () => {
    const id = mqIndId.trim();
    if (!id) { alert('رجسٹریشن نمبر درج کریں'); return; }
    const loadSeq = ++mqIndLoadSeqRef.current;
    const selectedTerm = mqIndTerm;
    const selectedYear = mqIndYear;
    const s = records.find(r => r.isAdmissionProfile && (String(r.admRegNo).trim() === id || String(r.roll_number || '').trim() === id || String(r.id).trim() === id));
    if (!s) { alert('طالب علم نہیں ملا'); setMqIndStudent(null); return; }
    
    let prev = {};
    try {
      const fetched = await fetchExamMiqdarFromSupabase({
        student_id: s.id,
        term: selectedTerm,
        year: parseInt(selectedYear)
      });
      if (fetched && fetched.length > 0) {
        prev = mapExamMiqdarToUi(fetched[0]) || {};
      }
    } catch (e) {
      console.warn('Failed to fetch individual miqdar from Supabase, checking local:', e);
    }

    if (!prev.id && !prev.targetRuku) {
      prev = examMiqdar.find(m => ((m.studentId && m.studentId === s.id) || m.regNo === id) && m.term === selectedTerm && String(m.year) === String(selectedYear)) || {};
    }

    let startParaVal = prev.startPara !== undefined ? prev.startPara : '';
    let startPageVal = prev.startRuku !== undefined ? prev.startRuku : '';
    let endParaVal = prev.endPara !== undefined ? prev.endPara : '';
    let endPageVal = prev.endRuku !== undefined ? prev.endRuku : '';
    let msg = '';

    if (!prev.startPara && !prev.startRuku && !prev.endPara && !prev.endRuku) {
      const { startMonth, byStudentKey } = await fetchTermStartLiteracyMap(null, null, selectedTerm, selectedYear);
      const litRow = byStudentKey.get(`id:${s.id}`) || byStudentKey.get(`reg:${String(s.admRegNo || s.roll_number || id).trim()}`);
      const litStartPara = litRow && litRow.start_para !== '' && litRow.start_para !== null && litRow.start_para !== undefined ? Number(litRow.start_para) : 0;
      const litStartPage = litRow && litRow.start_page !== '' && litRow.start_page !== null && litRow.start_page !== undefined ? Number(litRow.start_page) : 0;
      if (litStartPara >= 1 && litStartPara <= 30 && litStartPage >= 1 && litStartPage <= 20) {
        const computed = calculateEndTargetFromStart(litStartPara, litStartPage);
        startParaVal = litStartPara;
        startPageVal = litStartPage;
        if (computed) {
          endParaVal = computed.endPara;
          endPageVal = computed.endPage;
          msg = `${startMonth} کی ماہانہ خواندگی سے خودکار بھرا گیا — ہدف: ${computed.targetPages} صفحات (سال ${computed.hifzYear})`;
        }
      }
    }

    if (loadSeq !== mqIndLoadSeqRef.current) return;

    setMqIndStudent(s);
    setMqIndStartPara(startParaVal);
    setMqIndStartRuku(startPageVal);
    setMqIndEndPara(endParaVal);
    setMqIndEndRuku(endPageVal);
    setMqIndMsg(msg);
  };

  const handleMqIndStartChange = (field, value) => {
    const nextSp = field === 'para' ? value : mqIndStartPara;
    const nextSg = field === 'page' ? value : mqIndStartRuku;
    if (field === 'para') setMqIndStartPara(value);
    else setMqIndStartRuku(value);

    const computed = calculateEndTargetFromStart(nextSp, nextSg);
    if (computed) {
      setMqIndEndPara(computed.endPara);
      setMqIndEndRuku(computed.endPage);
    }
  };

  const saveMiqdarIndividual = async () => {
    const id = mqIndId.trim();
    if (!mqIndStudent || !id) return;
    const year = parseInt(mqIndYear);
    const sp = parseInt(mqIndStartPara) || 0;
    const sr = parseInt(mqIndStartRuku) || 0;
    const ep = parseInt(mqIndEndPara) || 0;
    const er = parseInt(mqIndEndRuku) || 0;
    const targetPages = calculateTargetPages(sp, sr, ep, er);
    
    const rec = {
      student_id: mqIndStudent.id,
      class_id: mqIndStudent.admClass || mqIndStudent.classId || mqIndStudent.class_id || null,
      term: mqIndTerm,
      year: year,
      start_para: sp,
      start_ruku: sr,
      end_para: ep,
      end_ruku: er,
      target_ruku: targetPages,
      regNo: mqIndStudent.admRegNo || id
    };

    try {
      await upsertExamMiqdarSingle(rec);
      setExamMiqdar(prev => {
        const next = [...prev];
        const idx = next.findIndex(m =>
          ((rec.student_id && (m.studentId === rec.student_id || m.student_id === rec.student_id)) ||
            (rec.regNo && m.regNo === rec.regNo)) &&
          m.term === rec.term &&
          String(m.year) === String(rec.year)
        );
        const mappedItem = {
          studentId: rec.student_id,
          classId: rec.class_id,
          term: rec.term,
          year: rec.year,
          startPara: rec.start_para,
          startRuku: rec.start_ruku,
          endPara: rec.end_para,
          endRuku: rec.end_ruku,
          targetRuku: rec.target_ruku,
          regNo: rec.regNo
        };
        if (idx >= 0) next[idx] = { ...next[idx], ...mappedItem };
        else next.push(mappedItem);
        return next;
      });
      setMqIndMsg(`محفوظ ہو گیا — ہدف: ${targetPages} صفحات`);
    } catch (e) {
      console.error('Failed to save individual miqdar:', e);
      setMqIndMsg('محفوظ کرنے میں خرابی: ' + (e.message || e));
    }
  };

  // Load Sub-tab 3: Result Entry
  const loadResultEntry = async () => {
    if (!reClassSelect) { alert('کلاس منتخب کریں'); return; }
    const loadSeq = ++reLoadSeqRef.current;
    const selectedClass = reClassSelect;
    const selectedTerm = reTermSelect;
    const selectedYear = reYear;
    const students = getActiveStudentsByClass(selectedClass);
    if (!students.length) { alert('اس کلاس میں کوئی طالب علم نہیں'); setReStudents(null); return; }
    
    const cls = classesList.find(c => c.id === selectedClass || c.name === selectedClass || c.class_name === selectedClass);

    let miqdarList = [];
    let resultsList = [];

    try {
      const [fetchedMiqdar, fetchedResults] = await Promise.all([
        fetchExamMiqdarFromSupabase({
          class_id: selectedClass,
          term: selectedTerm,
          year: parseInt(selectedYear)
        }),
        fetchExamResultsFromSupabase({
          class_id: selectedClass,
          term: selectedTerm,
          year: parseInt(selectedYear)
        })
      ]);
      miqdarList = (fetchedMiqdar || []).map(mapExamMiqdarToUi).filter(Boolean);
      resultsList = (fetchedResults || []).map(mapExamResultToUi).filter(Boolean);
    } catch (e) {
      console.warn('Failed to fetch from Supabase, checking local state:', e);
      miqdarList = examMiqdar.filter(m => (m.classId === selectedClass || m.class_id === selectedClass) && m.term === selectedTerm && String(m.year) === String(selectedYear));
      resultsList = examResults.filter(e => (e.classId === selectedClass || e.class_id === selectedClass) && e.term === selectedTerm && String(e.year) === String(selectedYear));
    }

    const loadedStudents = students.map(s => {
      const mq = miqdarList.find(m => (m.studentId && m.studentId === s.id) || (m.regNo && (m.regNo === s.admRegNo || m.regNo === s.roll_number)));
      const prev = resultsList.find(e => (e.studentId && e.studentId === s.id) || (e.regNo && (e.regNo === s.admRegNo || e.regNo === s.roll_number)));
      const tgt = mq ? (mq.targetRuku || 0) : 0;
      return {
        student: s,
        targetRuku: tgt,
        achievedRuku: prev ? (prev.achievedRuku !== undefined ? prev.achievedRuku : '') : '',
        pct: prev && prev.pct !== undefined ? prev.pct : null
      };
    });

    if (loadSeq !== reLoadSeqRef.current) return;

    setReStudents({
      title: `${cls ? (cls.class_name || cls.name) : ''} — ${selectedTerm === 'first' ? 'پہلی' : 'دوسری'} ششماہی ${selectedYear}`,
      list: loadedStudents
    });
  };

  const handleResultChange = (index, value) => {
    const newList = [...reStudents.list];
    newList[index].achievedRuku = value;
    const achieved = parseInt(value) || 0;
    const target = newList[index].targetRuku || 0;
    newList[index].pct = calculatePct(achieved, target);
    setReStudents({ ...reStudents, list: newList });
  };

  const saveResultEntry = async () => {
    if (!reStudents || !reStudents.list) return;
    const year = parseInt(reYear);
    const cls = classesList.find(c => c.id === reClassSelect);
    
    const payload = reStudents.list.map(item => {
      const target = item.targetRuku || 0;
      const achieved = parseInt(item.achievedRuku) || 0;
      const pct = calculatePct(achieved, target);
      return {
        student_id: item.student.id,
        class_id: reClassSelect,
        term: reTermSelect,
        year: year,
        target_ruku: target,
        achieved_ruku: achieved,
        pct: pct,
        studentName: item.student.name || '',
        classNm: cls ? (cls.class_name || cls.name) : '',
        regNo: item.student.admRegNo
      };
    });

    try {
      await upsertExamResultsToSupabase(payload);
      // Update local state
      const updatedMapped = payload.map(p => ({
        studentId: p.student_id,
        studentName: p.studentName,
        regNo: p.regNo,
        classId: p.class_id,
        classNm: p.classNm,
        term: p.term,
        year: p.year,
        targetRuku: p.target_ruku,
        achievedRuku: p.achieved_ruku,
        pct: p.pct
      }));
      setExamResults(prev => {
        const next = [...prev];
        updatedMapped.forEach(u => {
          const idx = next.findIndex(e =>
            ((u.studentId && (e.studentId === u.studentId || e.student_id === u.studentId)) ||
              (u.regNo && e.regNo === u.regNo)) &&
            e.term === u.term &&
            String(e.year) === String(u.year)
          );
          if (idx >= 0) next[idx] = { ...next[idx], ...u };
          else next.push(u);
        });
        return next;
      });
      alert('رزلٹ محفوظ ہو گیا');
    } catch (e) {
      console.error('Failed to save exam results:', e);
      alert('رزلٹ محفوظ کرنے میں خرابی: ' + (e.message || e));
    }
  };

  // Sub-tab 4: Class Exam Result
  const [crPrintNotice, setCrPrintNotice] = useState(null);
  const [indPrintNotice, setIndPrintNotice] = useState(null);
  const {
    isPrinting: isPrintingClassResult,
    startPrint: startClassResultPrint
  } = useA4PrintPortal('printing-exam-class-result', 'portrait');
  const {
    isPrinting: isPrintingIndividualResult,
    startPrint: startIndividualResultPrint
  } = useA4PrintPortal('printing-exam-individual-result', 'portrait');

  const formatPrintClassGrade = (grade) => {
    if (!grade) return grade;
    return String(grade)
      .replace(/اعلیٰ\s*A/g, 'اعلیٰ (الف)')
      .replace(/اعلیٰ\s*B/g, 'اعلیٰ (ب)');
  };

  const renderClassExamResult = async (options = {}) => {
    const silent = Boolean(options && options.silent === true);
    if (!crExamClass) {
      if (!silent) alert('کلاس منتخب کریں');
      return null;
    }
    const cls = classesList.find(c => c.id === crExamClass || c.name === crExamClass || c.class_name === crExamClass);
    const yr = parseInt(crExamYear);

    let results = [];
    try {
      const filters = {
        class_id: crExamClass,
        year: yr
      };
      if (crExamTerm !== 'annual') {
        filters.term = crExamTerm;
      }
      const fetched = await fetchExamResultsFromSupabase(filters);
      results = (fetched || []).map(mapExamResultToUi).filter(Boolean);
    } catch (e) {
      console.warn('Failed to query class exam results from Supabase, checking local:', e);
      results = examResults.filter(e => (e.classId === crExamClass || e.class_id === crExamClass) && Number(e.year) === yr);
      if (crExamTerm !== 'annual') results = results.filter(e => e.term === crExamTerm);
    }

    if (!results.length) {
      setCrResultsData('empty');
      return null;
    }
    const avg = results.reduce((s, r) => s + (r.pct || 0), 0) / results.length;
    const classGrading = calculateClassGrading(results);
    const payload = { clsName: cls ? (cls.class_name || cls.name) : '', term: crExamTerm, year: yr, results, avg, classGrading };
    setCrResultsData(payload);
    setCrPrintNotice(null);
    return payload;
  };

  const printClassExamResult = async () => {
    setCrPrintNotice(null);
    if (!crExamClass) {
      setCrPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم کلاس منتخب کریں۔');
      return;
    }
    let targetData = crResultsData;
    if (!targetData || targetData === 'empty' || !Array.isArray(targetData.results) || targetData.results.length === 0) {
      targetData = await renderClassExamResult({ silent: true });
    }
    if (!targetData || targetData === 'empty' || !Array.isArray(targetData.results) || targetData.results.length === 0) {
      setCrPrintNotice('اس کلاس کا کوئی رزلٹ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    startClassResultPrint();
  };

  // Sub-tab 5: Individual Exam Result
  const renderIndividualExamResult = async (options = {}) => {
    const silent = Boolean(options && options.silent === true);
    const id = indExamId.trim();
    if (!id) {
      if (!silent) alert('رجسٹریشن نمبر درج کریں');
      return null;
    }
    const yr = parseInt(indExamYear);
    const s = records.find(r => r.isAdmissionProfile && (String(r.admRegNo).trim() === id || String(r.roll_number || '').trim() === id || String(r.id).trim() === id));
    if (!s) {
      setIndResultsData('notfound');
      return null;
    }
    
    let results = [];
    try {
      const fetched = await fetchExamResultsFromSupabase({
        student_id: s.id,
        year: yr
      });
      results = (fetched || []).map(mapExamResultToUi).filter(Boolean);
      results = results.filter(e =>
        (!e.studentId && !e.regNo) ||
        e.studentId === s.id ||
        String(e.regNo || '').trim() === id
      );
    } catch (e) {
      console.warn('Failed to query individual exam results from Supabase, checking local:', e);
      results = examResults.filter(e => ((e.studentId && e.studentId === s.id) || e.regNo === id) && Number(e.year) === yr);
    }

    if (!results.length) {
      setIndResultsData({ empty: true, student: s, year: yr });
      return null;
    }
    
    const avg = results.reduce((sum, r) => sum + (r.pct || 0), 0) / results.length;
    const payload = { student: s, regNo: id, results, avg, year: yr };
    setIndResultsData(payload);
    setIndPrintNotice(null);
    return payload;
  };

  const printIndividualExamResult = async () => {
    setIndPrintNotice(null);
    if (!indExamId.trim()) {
      setIndPrintNotice('پرنٹ کرنے سے پہلے براہِ کرم طالب علم کا رجسٹریشن نمبر درج کریں۔');
      return;
    }
    let targetData = indResultsData;
    if (!targetData || targetData === 'notfound' || targetData.empty || !Array.isArray(targetData.results) || targetData.results.length === 0) {
      targetData = await renderIndividualExamResult({ silent: true });
    }
    if (!targetData || targetData === 'notfound' || targetData.empty || !Array.isArray(targetData.results) || targetData.results.length === 0) {
      setIndPrintNotice('اس طالب علم کا رزلٹ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
      return;
    }
    startIndividualResultPrint();
  };

  if (accessLoading) {
    return (
      <div className="tab-content" id="tab-exams">
        <PlanAccessLoading />
      </div>
    );
  }

  return (
    <div className="tab-content" id="tab-exams">
      {/* Sub-tab Navigation Buttons */}
      <div className="adm-type-grid no-print" style={{ marginBottom: "20px" }}>
        {visibleExamTabs.map(t => (
          <button 
            key={t.id} 
            className={`adm-type-btn ${currentTab === t.id ? 'active' : ''}`}
            onClick={() => switchTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {currentTabAccess.status === 'locked' && (
        <PlanLockedPage message={currentTabAccess.message} />
      )}

      {/* 1: اندراج مقدار خواندگی کلاس */}
      {currentTab === 'miqdar-class' && currentTabAccess.status === 'open' && (
        <div id="examSection-miqdar-class" className="no-print">
          <div className="form-section-card">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-green"></div>
              <div>
                <div className="form-section-title">اندراج مقدار خواندگی کلاس</div>
                <div className="form-section-subtitle">ششماہی شروع ہونے پر ہر طالب علم کا ہدف درج کریں</div>
              </div>
            </div>
            <div className="grid-row" style={{ marginBottom: "14px" }}>
              <div>
                <label>کلاس منتخب کریں</label>
                <select id="mqClassSelect" value={mqClassSelect} onChange={e => { resetMiqdarClassLoad(); setMqClassSelect(e.target.value); }}>
                  <option value="">کلاس منتخب کریں...</option>
                  {classesList.map(c => (
                    <option key={c.id} value={c.id}>{c.name || c.className || c.class_name || c.id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>ششماہی</label>
                <select id="mqTermSelect" value={mqTermSelect} onChange={e => { resetMiqdarClassLoad(); setMqTermSelect(e.target.value); }}>
                  <option value="first">پہلی ششماہی</option>
                  <option value="second">دوسری ششماہی</option>
                </select>
              </div>
              <div>
                <label>سال</label>
                <input type="number" id="mqYear" value={mqYear} onChange={e => { resetMiqdarClassLoad(); setMqYear(e.target.value); }} min="2020" max="2035" />
              </div>
            </div>
            <div className="btn-container" style={{ marginTop: "0" }}>
              <button onClick={loadMiqdarClass} style={{ background: "var(--accent)" }}>طلباء لوڈ کریں</button>
            </div>
          </div>

          {mqClassStudents && (
            <div id="miqdarClassArea" className="form-section-card" style={{ marginTop: "14px" }}>
              <h3 id="miqdarClassTitle" style={{ margin: "0 0 14px 0", color: "var(--accent)" }}>
                {mqClassStudents.title}
              </h3>
              {mqClassStudents.autoSyncedCount > 0 && (
                <div className="exam-autosync-note" role="status">
                  {mqClassStudents.autoSyncedCount} طلباء کی ابتدائی خواندگی اور ہدف {mqClassStudents.startMonth} کی ماہانہ خواندگی سے خودکار بھرے گئے ہیں (ضرورت پڑنے پر دستی تبدیلی ممکن ہے)۔
                </div>
              )}
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                  <thead>
                    <tr style={{ background: "var(--accent)", color: "#fff" }}>
                      <th style={{ padding: "10px" }}>نام</th>
                      <th style={{ padding: "10px" }}>ID</th>
                      <th style={{ padding: "10px" }}>شروع (پارہ/صفحہ)</th>
                      <th style={{ padding: "10px" }}>ہدف اختتام (پارہ/صفحہ)</th>
                      <th style={{ padding: "10px" }}>کل صفحات ہدف</th>
                    </tr>
                  </thead>
                  <tbody id="miqdarClassTableBody">
                    {mqClassStudents.list.map((item, idx) => (
                      <tr key={item.student.admRegNo} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "8px", textAlign: "right", fontWeight: "600" }}>
                          {item.student.name || '—'}
                          {item.autoSynced && (
                            <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 500 }}>
                              {mqClassStudents.startMonth} سے خودکار{item.hifzYear ? ` — سال ${item.hifzYear}` : ''}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "8px", textAlign: "center", fontSize: "0.82rem", color: "var(--muted)" }}>{item.student.admRegNo}</td>
                        <td style={{ padding: "8px" }}>
                          <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                            <input 
                              type="number" 
                              className="mq-start-para" 
                              data-id={item.student.admRegNo} 
                              min="1" 
                              max="30" 
                              value={item.startPara} 
                              placeholder="پارہ" 
                              onChange={e => handleMqClassChange(idx, 'startPara', e.target.value)} 
                              style={{ width: "60px", padding: "5px", border: "1px solid var(--border)", borderRadius: "6px", textAlign: "center" }} 
                            />
                            <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>پ</span>
                            <input 
                              type="number" 
                              className="mq-start-ruku" 
                              data-id={item.student.admRegNo} 
                              min="1" 
                              max="20" 
                              value={item.startRuku} 
                              placeholder="صفحہ" 
                              onChange={e => handleMqClassChange(idx, 'startRuku', e.target.value)} 
                              style={{ width: "60px", padding: "5px", border: "1px solid var(--border)", borderRadius: "6px", textAlign: "center" }} 
                            />
                            <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>ص</span>
                          </div>
                        </td>
                        <td style={{ padding: "8px" }}>
                          <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                            <input 
                              type="number" 
                              className="mq-end-para" 
                              data-id={item.student.admRegNo} 
                              min="1" 
                              max="30" 
                              value={item.endPara} 
                              placeholder="پارہ" 
                              onChange={e => handleMqClassChange(idx, 'endPara', e.target.value)} 
                              style={{ width: "60px", padding: "5px", border: "1px solid var(--border)", borderRadius: "6px", textAlign: "center" }} 
                            />
                            <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>پ</span>
                            <input 
                              type="number" 
                              className="mq-end-ruku" 
                              data-id={item.student.admRegNo} 
                              min="1" 
                              max="20" 
                              value={item.endRuku} 
                              placeholder="صفحہ" 
                              onChange={e => handleMqClassChange(idx, 'endRuku', e.target.value)} 
                              style={{ width: "60px", padding: "5px", border: "1px solid var(--border)", borderRadius: "6px", textAlign: "center" }} 
                            />
                            <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>ص</span>
                          </div>
                        </td>
                        <td style={{ padding: "8px", textAlign: "center" }} id={`mqTarget-${item.student.admRegNo}`}>
                          {item.targetRuku ? <strong style={{ color: "var(--accent-2)" }}>{item.targetRuku} صفحات</strong> : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="btn-container" style={{ marginTop: "16px" }}>
                <button onClick={saveMiqdarClass} style={{ background: "var(--accent-2)", padding: "12px 36px" }}>مقدار خواندگی محفوظ کریں</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2: اندراج انفرادی طالب علم */}
      {currentTab === 'miqdar-individual' && currentTabAccess.status === 'open' && (
        <div id="examSection-miqdar-individual" className="no-print">
          <div className="form-section-card">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-amber"></div>
              <div>
                <div className="form-section-title">اندراج انفرادی طالب علم</div>
                <div className="form-section-subtitle">کسی ایک طالب علم کا ہدف الگ سے درج کریں</div>
              </div>
            </div>
            <div className="grid-row">
              <div>
                <label>رجسٹریشن نمبر</label>
                <input type="text" id="mqIndId" value={mqIndId} onChange={e => { resetMiqdarIndividualLoad(); setMqIndId(e.target.value); }} placeholder="رجسٹریشن نمبر..." />
              </div>
              <div>
                <label>ششماہی</label>
                <select id="mqIndTerm" value={mqIndTerm} onChange={e => { resetMiqdarIndividualLoad(); setMqIndTerm(e.target.value); }}>
                  <option value="first">پہلی ششماہی</option>
                  <option value="second">دوسری ششماہی</option>
                </select>
              </div>
              <div>
                <label>سال</label>
                <input type="number" id="mqIndYear" value={mqIndYear} onChange={e => { resetMiqdarIndividualLoad(); setMqIndYear(e.target.value); }} min="2020" max="2035" />
              </div>
            </div>
            <div className="btn-container" style={{ marginTop: "12px" }}>
              <button onClick={loadMiqdarIndividual} style={{ background: "var(--accent)" }}>تلاش کریں</button>
            </div>
          </div>

          {mqIndStudent && (
            <div id="miqdarIndArea" className="form-section-card" style={{ marginTop: "14px" }}>
              <div className="fee-student-badge" style={{ marginBottom: "16px" }}>
                <div className="fee-student-avatar">{(mqIndStudent.name?.trim()?.charAt(0) || 'ط')}</div>
                <div>
                  <div className="fee-student-name" id="mqIndName">{mqIndStudent.name || '—'}</div>
                  <div className="fee-student-father">والد: <span id="mqIndFather">{mqIndStudent.admFatherName || '—'}</span></div>
                </div>
              </div>
              <div className="grid-row exam-four-col-grid">
                <div>
                  <label>شروع پارہ</label>
                  <input type="number" id="mqIndStartPara" min="1" max="30" placeholder="30" value={mqIndStartPara} onChange={e => handleMqIndStartChange('para', e.target.value)} />
                </div>
                <div>
                  <label>شروع صفحہ</label>
                  <input type="number" id="mqIndStartRuku" min="1" max="20" placeholder="1" value={mqIndStartRuku} onChange={e => handleMqIndStartChange('page', e.target.value)} />
                </div>
                <div>
                  <label>ہدف اختتام پارہ</label>
                  <input type="number" id="mqIndEndPara" min="1" max="30" placeholder="29" value={mqIndEndPara} onChange={e => setMqIndEndPara(e.target.value)} />
                </div>
                <div>
                  <label>ہدف اختتام صفحہ</label>
                  <input type="number" id="mqIndEndRuku" min="1" max="20" placeholder="10" value={mqIndEndRuku} onChange={e => setMqIndEndRuku(e.target.value)} />
                </div>
              </div>
              <div className="btn-container" style={{ marginTop: "14px" }}>
                <button onClick={saveMiqdarIndividual} style={{ background: "var(--accent-2)", padding: "12px 36px" }}>محفوظ کریں</button>
              </div>
              <div id="mqIndMsg" style={{ marginTop: "10px", fontSize: "0.9rem" }}>
                {mqIndMsg && <span style={{ color: "var(--accent-2)", fontWeight: "700" }}>{mqIndMsg}</span>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3: اندراج کلاس رزلٹ */}
      {currentTab === 'result-entry' && currentTabAccess.status === 'open' && (
        <div id="examSection-result-entry" className="no-print">
          <div className="form-section-card">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-blue"></div>
              <div>
                <div className="form-section-title">اندراج کلاس رزلٹ</div>
                <div className="form-section-subtitle">امتحان کے بعد حاصل شدہ مقدار درج کریں</div>
              </div>
            </div>
            <div className="grid-row" style={{ marginBottom: "14px" }}>
              <div>
                <label>کلاس</label>
                <select id="reClassSelect" value={reClassSelect} onChange={e => { resetResultEntryLoad(); setReClassSelect(e.target.value); }}>
                  <option value="">کلاس منتخب کریں...</option>
                  {classesList.map(c => (
                    <option key={c.id} value={c.id}>{c.name || c.className || c.class_name || c.id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>ششماہی</label>
                <select id="reTermSelect" value={reTermSelect} onChange={e => { resetResultEntryLoad(); setReTermSelect(e.target.value); }}>
                  <option value="first">پہلی ششماہی</option>
                  <option value="second">دوسری ششماہی</option>
                </select>
              </div>
              <div>
                <label>سال</label>
                <input type="number" id="reYear" value={reYear} onChange={e => { resetResultEntryLoad(); setReYear(e.target.value); }} min="2020" max="2035" />
              </div>
            </div>
            <div className="btn-container">
              <button onClick={loadResultEntry} style={{ background: "var(--accent)" }}>طلباء لوڈ کریں</button>
            </div>
          </div>

          {reStudents && (
            <div id="resultEntryArea" className="form-section-card" style={{ marginTop: "14px" }}>
              <h3 id="resultEntryTitle" style={{ margin: "0 0 14px 0", color: "var(--accent)" }}>
                {reStudents.title}
              </h3>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                  <thead>
                    <tr style={{ background: "var(--accent)", color: "#fff" }}>
                      <th style={{ padding: "10px" }}>نام</th>
                      <th style={{ padding: "10px" }}>ID</th>
                      <th style={{ padding: "10px" }}>ہدف (صفحات)</th>
                      <th style={{ padding: "10px" }}>حاصل شدہ (صفحات)</th>
                      <th style={{ padding: "10px" }}>فیصد</th>
                    </tr>
                  </thead>
                  <tbody id="resultEntryTableBody">
                    {reStudents.list.map((item, idx) => (
                      <tr key={item.student.admRegNo} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "8px", textAlign: "right", fontWeight: "600" }}>{item.student.name || '—'}</td>
                        <td style={{ padding: "8px", textAlign: "center", fontSize: "0.82rem", color: "var(--muted)" }}>{item.student.admRegNo}</td>
                        <td style={{ padding: "8px", textAlign: "center", fontWeight: "700", color: "var(--accent-2)" }}>{item.targetRuku || '—'}</td>
                        <td style={{ padding: "8px" }}>
                          <input 
                            type="number" 
                            className="re-achieved" 
                            data-id={item.student.admRegNo} 
                            data-target={item.targetRuku || 0} 
                            min="0" 
                            value={item.achievedRuku} 
                            placeholder="صفحات" 
                            onChange={e => handleResultChange(idx, e.target.value)} 
                            style={{ width: "80px", padding: "6px", border: "1px solid var(--border)", borderRadius: "6px", textAlign: "center" }} 
                          />
                        </td>
                        <td style={{ padding: "8px", textAlign: "center", fontWeight: "700" }} id={`rePct-${item.student.admRegNo}`}>
                          {item.pct !== null ? <span style={{ color: getPctColor(item.pct) }}>{item.pct}%</span> : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="btn-container" style={{ marginTop: "16px" }}>
                <button onClick={saveResultEntry} style={{ background: "var(--accent-2)", padding: "12px 36px" }}>رزلٹ محفوظ کریں</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4: کلاس کا رزلٹ */}
      {currentTab === 'class-result' && currentTabAccess.status === 'open' && (
        <div id="examSection-class-result">
          <div className="form-section-card no-print">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-green"></div>
              <div>
                <div className="form-section-title">کلاس کا رزلٹ</div>
                <div className="form-section-subtitle">کسی بھی کلاس کا ششماہی یا سالانہ رزلٹ دیکھیں</div>
              </div>
            </div>
            <div className="grid-row">
              <div>
                <label>کلاس</label>
                <select id="crExamClass" value={crExamClass} onChange={e => setCrExamClass(e.target.value)}>
                  <option value="">کلاس منتخب کریں...</option>
                  {classesList.map(c => (
                    <option key={c.id} value={c.id}>{c.name || c.className || c.class_name || c.id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>ششماہی</label>
                <select id="crExamTerm" value={crExamTerm} onChange={e => setCrExamTerm(e.target.value)}>
                  <option value="first">پہلی ششماہی</option>
                  <option value="second">دوسری ششماہی</option>
                  <option value="annual">سالانہ (دونوں)</option>
                </select>
              </div>
              <div>
                <label>سال</label>
                <input type="number" id="crExamYear" value={crExamYear} onChange={e => setCrExamYear(e.target.value)} min="2020" max="2035" />
              </div>
            </div>
            <div className="btn-container" style={{ marginTop: "12px" }}>
              <button onClick={renderClassExamResult} style={{ background: "var(--accent)" }}>رزلٹ دیکھیں</button>
              <button onClick={printClassExamResult} style={{ background: "var(--accent-2)" }}>پرنٹ کریں</button>
            </div>
            {crPrintNotice && (
              <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "#b91c1c" }}>
                {crPrintNotice}
              </div>
            )}
          </div>
          
          <div id="classExamResultArea">
            {crResultsData === 'empty' ? (
              <div className="empty-dashboard-state">رزلٹ موجود نہیں</div>
            ) : crResultsData && (
              <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: "12px", padding: "20px", marginTop: "14px" }}>
                <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
                  <div style={{ fontSize: "1.3rem", fontWeight: "800", color: "var(--accent)" }}>کلاس رزلٹ</div>
                  <div style={{ color: "var(--muted)" }}>
                    {crResultsData.clsName} — {crResultsData.term === 'annual' ? 'سالانہ' : crResultsData.term === 'first' ? 'پہلی' : 'دوسری'} ششماہی {crResultsData.year}
                  </div>
                  <div style={{ display: "flex", justifyContent: "center", gap: "16px", alignItems: "center", flexWrap: "wrap", marginTop: "8px" }}>
                    <div style={{ color: "var(--accent-2)", fontWeight: "700" }}>
                      اوسط: {crResultsData.avg.toFixed(1)}%
                    </div>
                    {crResultsData.classGrading && crResultsData.classGrading.classGrade !== '—' && (
                      <div className={`class-grade-badge ${getGradeBadgeClass(crResultsData.classGrading.classGrade)}`}>
                        درجہ کلاس: {crResultsData.classGrading.classGrade}
                      </div>
                    )}
                  </div>
                  {crResultsData.classGrading && crResultsData.classGrading.total > 0 && (
                    <div style={{ display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap", marginTop: "10px", fontSize: "0.85rem" }}>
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
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                    <thead>
                      <tr style={{ background: "var(--accent)", color: "#fff" }}>
                        <th style={{ padding: "10px" }}>#</th>
                        <th style={{ padding: "10px" }}>نام</th>
                        <th style={{ padding: "10px" }}>ID</th>
                        <th style={{ padding: "10px" }}>ششماہی</th>
                        <th style={{ padding: "10px" }}>ہدف</th>
                        <th style={{ padding: "10px" }}>حاصل</th>
                        <th style={{ padding: "10px" }}>فیصد</th>
                        <th style={{ padding: "10px" }}>درجہ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {crResultsData.results.map((r, i) => (
                        <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                          <td style={{ padding: "10px", textAlign: "center" }}>{i + 1}</td>
                          <td style={{ padding: "10px", textAlign: "right", fontWeight: "700" }}>{r.studentName || '—'}</td>
                          <td style={{ padding: "10px", textAlign: "center" }}>{r.regNo}</td>
                          <td style={{ padding: "10px", textAlign: "center" }}>{r.term === 'first' ? 'پہلی' : 'دوسری'}</td>
                          <td style={{ padding: "10px", textAlign: "center" }}>{r.targetRuku}</td>
                          <td style={{ padding: "10px", textAlign: "center" }}>{r.achievedRuku}</td>
                          <td style={{ padding: "10px", textAlign: "center", fontWeight: "800", color: getPctColor(r.pct) }}>{r.pct}%</td>
                          <td style={{ padding: "10px", textAlign: "center", fontWeight: "700" }}>{getExamGrade(r.pct)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
          {isPrintingClassResult && crResultsData && crResultsData !== 'empty' && Array.isArray(crResultsData.results) && crResultsData.results.length > 0 && (
            <PrintPortal>
              <div className="print-a4-sheet print-a4-sheet--portrait exams-print-sheet" dir="rtl">
                <div className="exams-print-header">
                  <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <div className="print-a4-heading">کلاس رزلٹ</div>
                  <div className="print-a4-meta">
                    کلاس: {crResultsData.clsName || '—'} | {crResultsData.term === 'annual' ? 'سالانہ' : (crResultsData.term === 'first' ? 'پہلی ششماہی' : 'دوسری ششماہی')} <span className="print-a4-num">{crResultsData.year}</span> | تاریخ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK')}</span>
                  </div>
                  <div className="exams-print-summary-row">
                    <span>اوسط: <span className="print-a4-num">{crResultsData.avg.toFixed(1)}%</span></span>
                    {crResultsData.classGrading && crResultsData.classGrading.classGrade !== '—' && (
                      <span className="exams-print-chip">درجہ کلاس: {formatPrintClassGrade(crResultsData.classGrading.classGrade)}</span>
                    )}
                    {crResultsData.classGrading && crResultsData.classGrading.total > 0 && (
                      <>
                        <span className="exams-print-chip">اعلیٰ: <span className="print-a4-num">{crResultsData.classGrading.aCount} ({crResultsData.classGrading.aPct}%)</span></span>
                        <span className="exams-print-chip">اوسط: <span className="print-a4-num">{crResultsData.classGrading.mCount} ({crResultsData.classGrading.mPct}%)</span></span>
                        <span className="exams-print-chip">کمزور: <span className="print-a4-num">{crResultsData.classGrading.wCount} ({crResultsData.classGrading.wPct}%)</span></span>
                      </>
                    )}
                  </div>
                </div>
                <table className="print-a4-table print-a4-table--dense exams-print-table--class" dir="rtl">
                  <colgroup>
                    <col style={{ width: '15mm' }} />
                    <col />
                    <col style={{ width: '26mm' }} />
                    <col style={{ width: '16mm' }} />
                    <col style={{ width: '14mm' }} />
                    <col style={{ width: '14mm' }} />
                    <col style={{ width: '16mm' }} />
                    <col style={{ width: '21mm' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>نمبر شمار</th>
                      <th>نام</th>
                      <th>رجسٹریشن نمبر</th>
                      <th>ششماہی</th>
                      <th>ہدف</th>
                      <th>حاصل</th>
                      <th>فیصد</th>
                      <th>درجہ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {crResultsData.results.map((r, i) => (
                      <tr key={r.id || r.studentId || r.regNo || i}>
                        <td className="print-a4-num exams-print-nowrap">{i + 1}</td>
                        <td className="exams-print-name-cell">{r.studentName || '—'}</td>
                        <td className="print-a4-num exams-print-nowrap">{r.regNo || '—'}</td>
                        <td className="exams-print-nowrap">{r.term === 'first' ? 'پہلی' : 'دوسری'}</td>
                        <td className="print-a4-num exams-print-nowrap">{r.targetRuku}</td>
                        <td className="print-a4-num exams-print-nowrap">{r.achievedRuku}</td>
                        <td className="print-a4-num exams-print-nowrap">{r.pct}%</td>
                        <td className="exams-print-nowrap">{getExamGrade(r.pct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PrintPortal>
          )}
        </div>
      )}

      {/* 5: انفرادی رزلٹ */}
      {currentTab === 'individual-result' && currentTabAccess.status === 'open' && (
        <div id="examSection-individual-result">
          <div className="form-section-card no-print">
            <div className="form-section-header" style={{ marginBottom: "16px" }}>
              <div className="form-section-icon icon-amber"></div>
              <div>
                <div className="form-section-title">انفرادی رزلٹ</div>
                <div className="form-section-subtitle">رجسٹریشن نمبر سے کسی بھی طالب علم کا رزلٹ دیکھیں</div>
              </div>
            </div>
            <div className="grid-row">
              <div>
                <label>رجسٹریشن نمبر</label>
                <input type="text" id="indExamId" value={indExamId} onChange={e => setIndExamId(e.target.value)} placeholder="رجسٹریشن نمبر..." />
              </div>
              <div>
                <label>سال</label>
                <input type="number" id="indExamYear" value={indExamYear} onChange={e => setIndExamYear(e.target.value)} min="2020" max="2035" />
              </div>
            </div>
            <div className="btn-container" style={{ marginTop: "12px" }}>
              <button onClick={renderIndividualExamResult} style={{ background: "var(--accent)" }}>رزلٹ دیکھیں</button>
              <button onClick={printIndividualExamResult} style={{ background: "var(--accent-2)" }}>پرنٹ کریں</button>
            </div>
            {indPrintNotice && (
              <div role="alert" style={{ marginTop: "10px", fontWeight: 700, color: "#b91c1c" }}>
                {indPrintNotice}
              </div>
            )}
          </div>
          
          <div id="individualExamResultArea">
            {indResultsData === 'notfound' ? (
              <div className="empty-dashboard-state">طالب علم نہیں ملا</div>
            ) : indResultsData && indResultsData.empty ? (
              <div className="empty-dashboard-state">{indResultsData.student.name} کا {indResultsData.year} میں کوئی رزلٹ نہیں</div>
            ) : indResultsData && !indResultsData.empty && (
              <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: "12px", padding: "20px", marginTop: "14px" }}>
                <div style={{ textAlign: "center", borderBottom: "2px solid var(--accent)", paddingBottom: "12px", marginBottom: "16px" }}>
                  <div style={{ fontSize: "1.3rem", fontWeight: "800", color: "var(--accent)" }}>انفرادی رزلٹ {indResultsData.year}</div>
                  <div style={{ fontWeight: "700", fontSize: "1.1rem" }}>{indResultsData.student.name}</div>
                  <div style={{ fontSize: "0.88rem", color: "var(--muted)" }}>
                    والد: {indResultsData.student.admFatherName || '—'} | ID: {indExamId}
                  </div>
                  <div style={{ color: "var(--accent-2)", fontWeight: "700", marginTop: "4px" }}>
                    سالانہ اوسط: {indResultsData.avg.toFixed(1)}% ({getExamGrade(indResultsData.avg)})
                  </div>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                  <thead>
                    <tr style={{ background: "var(--accent)", color: "#fff" }}>
                      <th style={{ padding: "10px" }}>ششماہی</th>
                      <th style={{ padding: "10px" }}>ہدف (صفحات)</th>
                      <th style={{ padding: "10px" }}>حاصل (صفحات)</th>
                      <th style={{ padding: "10px" }}>فیصد</th>
                      <th style={{ padding: "10px" }}>درجہ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indResultsData.results.map((r, i) => (
                      <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "10px", textAlign: "center" }}>{r.term === 'first' ? 'پہلی' : 'دوسری'} ششماہی</td>
                        <td style={{ padding: "10px", textAlign: "center" }}>{r.targetRuku}</td>
                        <td style={{ padding: "10px", textAlign: "center" }}>{r.achievedRuku}</td>
                        <td style={{ padding: "10px", textAlign: "center", fontWeight: "800", color: getPctColor(r.pct) }}>{r.pct}%</td>
                        <td style={{ padding: "10px", textAlign: "center", fontWeight: "700" }}>
                          {getExamGrade(r.pct)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {isPrintingIndividualResult && indResultsData && indResultsData !== 'notfound' && !indResultsData.empty && Array.isArray(indResultsData.results) && indResultsData.results.length > 0 && (
            <PrintPortal>
              <div className="print-a4-sheet print-a4-sheet--portrait exams-print-sheet" dir="rtl">
                <div className="exams-print-header">
                  <h1 className="print-a4-title">{activeMadrasa?.name || 'جامعہ حفظ القرآن الکریم'}</h1>
                  <div className="print-a4-heading">انفرادی رزلٹ <span className="print-a4-num">{indResultsData.year}</span></div>
                  <div className="print-a4-meta">
                    طالب علم: <b>{indResultsData.student.name}</b> | والد: {indResultsData.student.admFatherName || indResultsData.student.father_name || '—'} | رجسٹریشن نمبر: <span className="print-a4-num">{indResultsData.regNo || indResultsData.student.admRegNo || indExamId}</span>
                  </div>
                  <div className="exams-print-summary-row">
                    <span>سالانہ اوسط: <span className="print-a4-num">{indResultsData.avg.toFixed(1)}%</span> ({getExamGrade(indResultsData.avg)})</span>
                    <span>تاریخ: <span className="print-a4-num">{new Date().toLocaleDateString('ur-PK')}</span></span>
                  </div>
                </div>
                <table className="print-a4-table exams-print-table--individual" dir="rtl">
                  <thead>
                    <tr>
                      <th>ششماہی</th>
                      <th>ہدف (صفحات)</th>
                      <th>حاصل (صفحات)</th>
                      <th>فیصد</th>
                      <th>درجہ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indResultsData.results.map((r, i) => (
                      <tr key={r.id || r.term || i}>
                        <td>{r.term === 'first' ? 'پہلی ششماہی' : (r.term === 'second' ? 'دوسری ششماہی' : 'سالانہ')}</td>
                        <td className="print-a4-num">{r.targetRuku}</td>
                        <td className="print-a4-num">{r.achievedRuku}</td>
                        <td className="print-a4-num">{r.pct}%</td>
                        <td>{getExamGrade(r.pct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PrintPortal>
          )}
        </div>
      )}
      {/* 6: خالی امتحانی فارم (ششماہی و سالانہ — مشترکہ A4 لینڈ اسکیپ ٹیمپلیٹ) */}
      {currentTab === 'blank-form' && currentTabAccess.status === 'open' && (
        <ExamBlankForm
          activeMadrasa={activeMadrasa}
          classesList={classesList}
          records={records}
          defaultYear={defaultExamYear}
        />
      )}
      {currentTab === 'sheet-entry' && currentTabAccess.status === 'open' && (
        <ExamSheetEntry
          records={records}
          classesList={classesList}
          defaultYear={defaultExamYear}
        />
      )}
    </div>
  );
}
