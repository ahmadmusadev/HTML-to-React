import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { supabase, isValidUUID } from '../lib/supabaseClient';
import { DEFAULT_CLASSES, MADRASA_PLANS, getPlanDetails } from '../constants/defaults';
import { useAuth } from './AuthContext';
import {
  OCCUPIED_SEAT_STATUS_FILTER,
  countOccupiedStudentSeats
} from '../utils/studentSeatQuota';
import {
  enqueueWrite,
  getQueue,
  isNetworkError,
  flushQueue,
  subscribeSyncQueue,
  SYNC_QUEUE_STORAGE_KEY
} from '../utils/syncQueue';
import { fetchRemoteLogo, saveRemoteLogo } from '../utils/logoStore';

const MadrasaContext = createContext();

const LOGO_STORAGE_KEY = 'hf_madrasa_logos_v1';
const MAX_LOGO_SIZE_BYTES = 500 * 1024;
const LOGO_TYPE_ERROR_URDU = 'برائے مہربانی درست تصویر کی فائل منتخب کریں۔';
const LOGO_SIZE_ERROR_URDU = 'لوگو فائل 500KB سے بڑی ہے۔ برائے مہربانی 500KB یا اس سے کم سائز کی تصویر منتخب کریں۔';
const LOGO_READ_ERROR_URDU = 'لوگو فائل پڑھنے میں مسئلہ پیش آیا۔ دوبارہ کوشش کریں۔';
const LOGO_SAVE_ERROR_URDU = 'لوگو محفوظ نہیں ہو سکا — براؤزر اسٹوریج بھر چکا ہے یا دستیاب نہیں ہے۔';
const LOGO_REMOTE_ERROR_URDU = 'لوگو سرور پر محفوظ نہیں ہو سکا۔ انٹرنیٹ کنکشن چیک کر کے دوبارہ کوشش کریں۔';

export function MadrasaProvider({ children }) {
  const { profile, user, role, loading: authLoading } = useAuth();
  const userId = user?.id || null;

  const activeMadrasaId = profile?.madrasa_id || null;
  const [activeMadrasa, setActiveMadrasa] = useState(null);
  const [madrasaLoading, setMadrasaLoading] = useState(false);
  const [madrasaError, setMadrasaError] = useState(null);

  const [logos, setLogos] = useState(() => {
    try {
      const stored = localStorage.getItem(LOGO_STORAGE_KEY);
      return stored ? JSON.parse(stored) : {};
    } catch (e) {
      return {};
    }
  });
  const logosRef = useRef(logos);
  logosRef.current = logos;

  const [pendingSyncCount, setPendingSyncCount] = useState(() => getQueue().length);
  const [activeStudentsCount, setActiveStudentsCount] = useState(0);

  // Fetch count of currently active students for quota management
  const fetchActiveStudentsCount = useCallback(async (madrasaId = activeMadrasaId) => {
    if (!madrasaId) {
      setActiveStudentsCount(0);
      return 0;
    }
    if (!isValidUUID(madrasaId)) {
      try {
        const local = loadMadrasaData('hf_records_v1', madrasaId);
        const count = countOccupiedStudentSeats(local?.records);
        setActiveStudentsCount(count);
        return count;
      } catch {
        return 0;
      }
    }
    try {
      const { count, error } = await supabase
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('madrasa_id', madrasaId)
        .not('status', 'in', OCCUPIED_SEAT_STATUS_FILTER);

      if (!error && typeof count === 'number') {
        setActiveStudentsCount(count);
        return count;
      }
    } catch (err) {
      console.warn('[MadrasaContext] Error fetching active student count:', err);
    }
    return activeStudentsCount;
  }, [activeMadrasaId, activeStudentsCount]);

  // Check if adding `additionalCount` students is permitted under the current quota
  const checkStudentQuota = useCallback(async (additionalCount = 1, madrasaId = activeMadrasaId) => {
    const mId = madrasaId || activeMadrasaId;
    let targetMadrasa = (mId === activeMadrasaId) ? activeMadrasa : null;

    if (!targetMadrasa && isValidUUID(mId)) {
      try {
        const { data } = await supabase.from('madrasas').select('*').eq('id', mId).single();
        if (data) targetMadrasa = data;
      } catch {}
    }

    const maxLimit = Number(targetMadrasa?.max_students || 50);
    const plan = targetMadrasa?.plan_name || 'free_maktab';

    let currentCount = activeStudentsCount;
    if (isValidUUID(mId)) {
      try {
        const { count, error } = await supabase
          .from('students')
          .select('id', { count: 'exact', head: true })
          .eq('madrasa_id', mId)
          .not('status', 'in', OCCUPIED_SEAT_STATUS_FILTER);

        if (!error && typeof count === 'number') {
          currentCount = count;
          if (mId === activeMadrasaId) {
            setActiveStudentsCount(count);
          }
        }
      } catch (err) {
        console.warn('[MadrasaContext] Live count failed during quota check:', err);
      }
    } else {
      const local = loadMadrasaData('hf_records_v1', mId);
      currentCount = countOccupiedStudentSeats(local?.records);
    }

    const remaining = Math.max(0, maxLimit - currentCount);
    const allowed = (currentCount + additionalCount) <= maxLimit;
    const message = allowed
      ? ''
      : `آپ کے ادارے کی منظور شدہ حد (${maxLimit} طلباء) مکمل ہو چکی ہے۔ مزید طلباء کے اندراج کے لیے برائے کرم اپنا پلان اپ گریڈ فرمائیں۔`;

    return {
      allowed,
      currentCount,
      maxStudents: maxLimit,
      remaining,
      planName: plan,
      message
    };
  }, [activeMadrasaId, activeMadrasa, activeStudentsCount]);

  // Fetch active madrasa record from Supabase
  const fetchActiveMadrasa = async (mId) => {
    if (!mId || !isValidUUID(mId)) {
      setActiveMadrasa(null);
      return null;
    }
    setMadrasaLoading(true);
    setMadrasaError(null);
    try {
      const { data, error } = await supabase
        .from('madrasas')
        .select('*')
        .eq('id', mId)
        .single();

      if (error) {
        console.warn('[MadrasaContext] Failed to fetch madrasa metadata:', error.message);
        const cached = localStorage.getItem(`hf_madrasa_meta_${mId}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          setActiveMadrasa(parsed);
          return parsed;
        }
        setMadrasaError('مدرسے کی معلومات لوڈ نہیں ہو سکیں۔ برائے مہربانی انٹرنیٹ چیک کریں۔');
        return null;
      }

      if (data) {
        setActiveMadrasa(data);
        try {
          localStorage.setItem(`hf_madrasa_meta_${mId}`, JSON.stringify(data));
        } catch (e) {}
        return data;
      }
    } catch (err) {
      console.error('[MadrasaContext] Error fetching madrasa:', err);
      const cached = localStorage.getItem(`hf_madrasa_meta_${mId}`);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          setActiveMadrasa(parsed);
          return parsed;
        } catch (e) {}
      }
      setMadrasaError('مدرسے کی معلومات لوڈ نہیں ہو سکیں۔');
    } finally {
      setMadrasaLoading(false);
    }
    return null;
  };

  // Synchronize madrasa state whenever auth/profile changes
  useEffect(() => {
    // Purge legacy multi-branch keys
    try {
      localStorage.removeItem('hf_madrasas_v1');
      localStorage.removeItem('hf_active_madrasa_id');
      localStorage.removeItem('hf_records_v1_madrasa_1');
    } catch (e) {}

    if (authLoading) return;

    if (!userId) {
      setActiveMadrasa(null);
      setMadrasaError(null);
      return;
    }

    if (activeMadrasaId) {
      fetchActiveMadrasa(activeMadrasaId);
      fetchActiveStudentsCount(activeMadrasaId);
    } else {
      if (role === 'super_admin') {
        setActiveMadrasa({ id: null, name: 'جامعہ حفظ منیجر — پورٹل' });
        setMadrasaError(null);
      } else {
        setActiveMadrasa(null);
        setMadrasaError('آپ کے اکاؤنٹ کے ساتھ کوئی مدرسہ منسلک نہیں ہے۔ براہ کرم سپر ایڈمن سے رابطہ کریں۔');
      }
    }
  }, [userId, activeMadrasaId, role, authLoading]);

  // Auto-flush effect: on mount if online, on 'online' event, and subscribe to queue changes
  useEffect(() => {
    const unsubscribe = subscribeSyncQueue((count) => {
      setPendingSyncCount(count);
    });

    const triggerFlush = async () => {
      if (supabase && typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          await flushQueue(supabase);
          setPendingSyncCount(getQueue().length);
        } catch (flushErr) {
          console.warn('[MadrasaContext] Auto-flush encountered error:', flushErr);
        }
      }
    };

    const handleOnline = () => {
      triggerFlush();
    };

    const handleStorage = (e) => {
      if (e.key === SYNC_QUEUE_STORAGE_KEY) {
        setPendingSyncCount(getQueue().length);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('storage', handleStorage);
    }

    // Flush once on mount if online
    triggerFlush();

    return () => {
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('storage', handleStorage);
      }
    };
  }, []);

  // Helper to resolve storage key scoped to a madrasa
  const getStorageKey = (baseKey = 'hf_records_v1', madrasaId = activeMadrasaId) => {
    return `${baseKey}_${madrasaId || 'tenant'}`;
  };

  // Helper to load scoped data
  const loadMadrasaData = (baseKey = 'hf_records_v1', madrasaId = activeMadrasaId) => {
    try {
      const key = getStorageKey(baseKey, madrasaId);
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
      return null;
    } catch (e) {
      return null;
    }
  };

  // Helper to save scoped data
  const saveMadrasaData = (baseKey = 'hf_records_v1', data = {}, madrasaId = activeMadrasaId) => {
    try {
      const key = getStorageKey(baseKey, madrasaId);
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      console.error('Failed to save data to localStorage (possible quota exceeded):', e);
      alert('ڈیٹا محفوظ نہیں ہو سکا — براؤزر اسٹوریج بھر چکا ہے یا پرائیویٹ موڈ میں ہے۔');
    }
  };

  const activeLogo = activeMadrasaId ? (logos[activeMadrasaId] || null) : null;

  // Bumped on every upload/remove so that an older fetch cannot undo a newer choice
  const logoVersionRef = useRef(0);
  const isCloudLogo = (madrasaId) => Boolean(supabase) && isValidUUID(madrasaId);

  // localStorage is only a cache of the server value
  const cacheLogo = (madrasaId, logoData) => {
    const next = { ...logosRef.current };
    if (logoData) next[madrasaId] = logoData;
    else delete next[madrasaId];
    try {
      localStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.warn('[MadrasaContext] Logo cache could not be written:', e);
    }
    logosRef.current = next;
    setLogos(next);
  };

  useEffect(() => {
    if (authLoading || !userId || !isCloudLogo(activeMadrasaId)) return undefined;
    let cancelled = false;
    const version = logoVersionRef.current;
    const isStale = () => cancelled || version !== logoVersionRef.current;

    (async () => {
      const { ok, row } = await fetchRemoteLogo(activeMadrasaId);
      if (!ok || isStale()) return;
      if (row) {
        cacheLogo(activeMadrasaId, row.logo_data);
        return;
      }
      // First run after this feature: move an existing browser-only logo to the server once
      const cached = logosRef.current[activeMadrasaId];
      if (!cached || role !== 'admin') return;
      try {
        await saveRemoteLogo(activeMadrasaId, cached, { onlyIfMissing: true });
      } catch (e) {
        console.warn('[MadrasaContext] Logo migration failed:', e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, activeMadrasaId, role, authLoading]);

  const uploadLogo = (file, madrasaId = activeMadrasaId) => {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('لوگو فائل منتخب نہیں کی گئی۔'));
        return;
      }
      if (!file.type || !file.type.startsWith('image/')) {
        reject(new Error(LOGO_TYPE_ERROR_URDU));
        return;
      }
      if (file.size > MAX_LOGO_SIZE_BYTES) {
        reject(new Error(LOGO_SIZE_ERROR_URDU));
        return;
      }

      const reader = new FileReader();
      reader.onload = async (e) => {
        const base64Url = e.target.result;
        if (isCloudLogo(madrasaId)) {
          try {
            await saveRemoteLogo(madrasaId, base64Url);
          } catch {
            reject(new Error(LOGO_REMOTE_ERROR_URDU));
            return;
          }
          logoVersionRef.current += 1;
          cacheLogo(madrasaId, base64Url);
          resolve(base64Url);
          return;
        }
        const next = { ...logosRef.current, [madrasaId || 'default']: base64Url };
        try {
          localStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify(next));
        } catch {
          reject(new Error(LOGO_SAVE_ERROR_URDU));
          return;
        }
        logosRef.current = next;
        setLogos(next);
        resolve(base64Url);
      };
      reader.onerror = () => {
        reject(new Error(LOGO_READ_ERROR_URDU));
      };
      reader.readAsDataURL(file);
    });
  };

  const removeLogo = (madrasaId = activeMadrasaId) => {
    if (isCloudLogo(madrasaId)) {
      return saveRemoteLogo(madrasaId, null).then(
        () => {
          logoVersionRef.current += 1;
          cacheLogo(madrasaId, null);
        },
        () => {
          throw new Error(LOGO_REMOTE_ERROR_URDU);
        }
      );
    }
    const next = { ...logosRef.current };
    delete next[madrasaId || 'default'];
    try {
      localStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify(next));
    } catch {
      throw new Error(LOGO_SAVE_ERROR_URDU);
    }
    logosRef.current = next;
    setLogos(next);
    return undefined;
  };

  const madrasas = activeMadrasa ? [activeMadrasa] : [];

  // --- SUPABASE LIVE DATA FETCHERS WITH RESILIENT LOCAL FALLBACK ---
  const FETCH_ERROR_URDU = 'سرور سے رابطہ نہ ہو سکا۔ برائے مہربانی اپنا انٹرنیٹ کنکشن چیک کریں یا دوبارہ کوشش کریں۔';

  const fetchStudentsFromSupabase = async (madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const local = loadMadrasaData('hf_records_v1', madrasaId);
      const list = local?.records || [];
      if (madrasaId === activeMadrasaId) {
        const count = countOccupiedStudentSeats(list);
        setActiveStudentsCount(count);
      }
      return list;
    }

    try {
      const { data, error } = await supabase
        .from('students')
        .select('*, classes(class_name)')
        .eq('madrasa_id', madrasaId);

      if (error) throw error;
      const list = data || [];
      if (madrasaId === activeMadrasaId) {
        const count = countOccupiedStudentSeats(list);
        setActiveStudentsCount(count);
      }
      return list;
    } catch (e) {
      console.error('[MadrasaContext] Error fetching students from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const fetchHifzRecordsFromSupabase = async (madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const local = loadMadrasaData('hf_records_v1', madrasaId);
      return local?.monthlyExams || [];
    }

    try {
      const { data, error } = await supabase
        .from('hifz_records')
        .select('*, students(name, roll_number)')
        .eq('madrasa_id', madrasaId)
        .order('date', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching Hifz records from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const fetchFeesFromSupabase = async (madrasaId = activeMadrasaId, filters = {}) => {
    let mId = madrasaId;
    let flt = filters;
    if (typeof madrasaId === 'object' && madrasaId !== null) {
      flt = madrasaId;
      mId = activeMadrasaId;
    }
    if (!mId) mId = activeMadrasaId;

    if (!isValidUUID(mId)) {
      const local = loadMadrasaData('hf_fees_v1', mId);
      if (local?.fees) return local.fees;
      const legacy = loadMadrasaData('hf_records_v1', mId);
      return (legacy?.records || []).filter(r => r.isFeeRecord);
    }

    try {
      let query = supabase
        .from('fees')
        .select('*, students(id, name, roll_number, father_name)')
        .eq('madrasa_id', mId);

      if (flt?.month_year) {
        query = query.eq('month_year', flt.month_year);
      }

      query = query.order('paid_at', { ascending: false });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching fees from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const addFeeToSupabase = async (feeData, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);

    if (isRemote) {
      const payload = {
        student_id: feeData.student_id,
        madrasa_id: madrasaId,
        invoice_id: feeData.invoice_id,
        amount: Number(feeData.amount) || 0,
        arrears: Number(feeData.arrears) || 0,
        payment_method: feeData.payment_method || 'Cash',
        month_year: feeData.month_year,
        status: feeData.status || 'paid',
        paid_at: feeData.paid_at || new Date().toISOString()
      };

      // If explicitly offline before call, queue directly without attempting fetch
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueWrite({
          table: 'fees',
          operation: 'insert',
          payload,
          madrasaId
        });

        const queuedRecord = {
          id: `fee_offline_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          ...payload,
          created_at: new Date().toISOString(),
          students: feeData.students || null,
          queued: true
        };

        try {
          const localData = loadMadrasaData('hf_fees_v1', madrasaId) || { fees: [] };
          localData.fees = [queuedRecord, ...(localData.fees || [])];
          saveMadrasaData('hf_fees_v1', localData, madrasaId);
        } catch (syncErr) {
          console.warn('Failed to sync offline fee to local cache:', syncErr);
        }

        return queuedRecord;
      }

      try {
        const { data, error } = await supabase
          .from('fees')
          .insert([payload])
          .select('*, students(id, name, roll_number, father_name)')
          .single();

        if (error) throw error;

        // Also sync to local storage cache
        try {
          const localData = loadMadrasaData('hf_fees_v1', madrasaId) || { fees: [] };
          localData.fees = [data, ...(localData.fees || [])];
          saveMadrasaData('hf_fees_v1', localData, madrasaId);
        } catch (syncErr) {
          console.warn('Failed to sync fee to local cache:', syncErr);
        }

        return data;
      } catch (e) {
        // Only queue on genuine network errors; database/app errors throw immediately as today
        if (isNetworkError(e)) {
          console.warn('Network error detected in addFeeToSupabase, enqueueing write for sync:', e);
          enqueueWrite({
            table: 'fees',
            operation: 'insert',
            payload,
            madrasaId
          });

          const queuedRecord = {
            id: `fee_offline_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            ...payload,
            created_at: new Date().toISOString(),
            students: feeData.students || null,
            queued: true
          };

          try {
            const localData = loadMadrasaData('hf_fees_v1', madrasaId) || { fees: [] };
            localData.fees = [queuedRecord, ...(localData.fees || [])];
            saveMadrasaData('hf_fees_v1', localData, madrasaId);
          } catch (syncErr) {
            console.warn('Failed to sync offline fee to local cache:', syncErr);
          }

          return queuedRecord;
        }

        console.error('Supabase add fee error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local storage fallback for offline / mock madrasa
      const localId = `fee_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const localRecord = {
        id: localId,
        student_id: feeData.student_id,
        madrasa_id: madrasaId,
        invoice_id: feeData.invoice_id,
        amount: Number(feeData.amount) || 0,
        arrears: Number(feeData.arrears) || 0,
        payment_method: feeData.payment_method || 'Cash',
        month_year: feeData.month_year,
        status: feeData.status || 'paid',
        paid_at: feeData.paid_at || new Date().toISOString(),
        created_at: new Date().toISOString(),
        students: feeData.students || null
      };
      const localData = loadMadrasaData('hf_fees_v1', madrasaId) || { fees: [] };
      localData.fees = [localRecord, ...(localData.fees || [])];
      saveMadrasaData('hf_fees_v1', localData, madrasaId);
      return localRecord;
    }
  };

  const fetchClassesFromSupabase = async (madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const localClasses = loadMadrasaData('hf_classes_v1', madrasaId);
      if (localClasses && Array.isArray(localClasses.classes) && localClasses.classes.length > 0) {
        return localClasses.classes;
      }
      const initial = (DEFAULT_CLASSES || []).map(c => ({
        id: c.id,
        name: c.name || '',
        class_name: c.name || '',
        teacher: c.teacher || '',
        teacher_name: c.teacher || ''
      }));
      saveMadrasaData('hf_classes_v1', { classes: initial }, madrasaId);
      return initial;
    }

    try {
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .eq('madrasa_id', madrasaId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      if (data && data.length > 0) {
        const localMeta = loadMadrasaData('hf_classes_meta_v1', madrasaId) || {};
        const mapped = data.map(c => ({
          id: c.id,
          name: c.class_name || c.name || '',
          class_name: c.class_name || c.name || '',
          teacher: c.teacher_name || localMeta[c.id]?.teacher_name || c.teacher || '',
          teacher_name: c.teacher_name || localMeta[c.id]?.teacher_name || c.teacher || ''
        }));
        saveMadrasaData('hf_classes_v1', { classes: mapped }, madrasaId);
        const rec = loadMadrasaData('hf_records_v1', madrasaId) || {};
        rec.classes = mapped;
        saveMadrasaData('hf_records_v1', rec, madrasaId);
        setClassesList(mapped);
        return mapped;
      }
      saveMadrasaData('hf_classes_v1', { classes: [] }, madrasaId);
      const rec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      rec.classes = [];
      saveMadrasaData('hf_records_v1', rec, madrasaId);
      return [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching classes from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const seedDefaultClassesForMadrasa = async (madrasaId = activeMadrasaId) => {
    const defaultList = [
      { name: 'حفظِ قرآن — ناظرہ', teacher: 'مولانا عبدالرحمن' },
      { name: 'حفظِ قرآن — سال اول', teacher: 'مولانا محمد اسحاق' },
      { name: 'حفظِ قرآن — سال دوم', teacher: 'مولانا یوسف' },
      { name: 'حفظِ قرآن — سال سوم', teacher: 'مولانا ابراہیم' },
      { name: 'حفظِ قرآن — سال چہارم', teacher: 'مولانا عبداللہ' }
    ];

    if (!isValidUUID(madrasaId)) {
      const offlineClasses = defaultList.map((c, i) => ({
        id: `cls-${i + 1}`,
        name: c.name,
        class_name: c.name,
        teacher: c.teacher,
        teacher_name: c.teacher
      }));
      saveMadrasaData('hf_classes_v1', { classes: offlineClasses }, madrasaId);
      return offlineClasses;
    }

    try {
      let insertedRows = null;
      try {
        const payloadWithTeacher = defaultList.map(c => ({
          madrasa_id: madrasaId,
          class_name: c.name,
          teacher_name: c.teacher
        }));
        const { data, error } = await supabase
          .from('classes')
          .insert(payloadWithTeacher)
          .select('*');
        if (!error && data && data.length > 0) {
          insertedRows = data;
        }
      } catch (err) {}

      if (!insertedRows) {
        const payloadBasic = defaultList.map(c => ({
          madrasa_id: madrasaId,
          class_name: c.name
        }));
        const { data, error } = await supabase
          .from('classes')
          .insert(payloadBasic)
          .select('*');
        if (error) throw error;
        insertedRows = data || [];
      }

      const localMeta = loadMadrasaData('hf_classes_meta_v1', madrasaId) || {};
      insertedRows.forEach((row, idx) => {
        const teacher = defaultList[idx]?.teacher || '';
        localMeta[row.id] = { teacher_name: teacher };
      });
      saveMadrasaData('hf_classes_meta_v1', localMeta, madrasaId);

      const seededList = insertedRows.map((c, idx) => ({
        id: c.id,
        name: c.class_name || c.name || '',
        class_name: c.class_name || c.name || '',
        teacher: c.teacher_name || defaultList[idx]?.teacher || '',
        teacher_name: c.teacher_name || defaultList[idx]?.teacher || ''
      }));
      saveMadrasaData('hf_classes_v1', { classes: seededList }, madrasaId);
      const rec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      rec.classes = seededList;
      saveMadrasaData('hf_records_v1', rec, madrasaId);
      setClassesList(seededList);
      return seededList;
    } catch (e) {
      console.error('[MadrasaContext] Error seeding default classes:', e);
      throw new Error(e?.message || 'کلاسز سیڈ کرنے میں مسئلہ پیش آیا۔');
    }
  };

  const addClassToSupabase = async (classData, madrasaId = activeMadrasaId) => {
    const className = (classData.class_name || classData.name || '').trim();
    const teacherName = (classData.teacher_name || classData.teacher || '').trim();
    if (!className) throw new Error('کلاس کا نام درج کرنا لازمی ہے۔');

    if (!isValidUUID(madrasaId)) {
      const localData = loadMadrasaData('hf_classes_v1', madrasaId) || { classes: [] };
      const newClass = {
        id: `cls_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        name: className,
        class_name: className,
        teacher: teacherName,
        teacher_name: teacherName
      };
      localData.classes = [...(localData.classes || []), newClass];
      saveMadrasaData('hf_classes_v1', localData, madrasaId);
      const rec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      rec.classes = [...(rec.classes || []), newClass];
      saveMadrasaData('hf_records_v1', rec, madrasaId);
      setClassesList(prev => [...(prev || []).filter(c => c.id !== newClass.id), newClass]);
      return newClass;
    }

    try {
      let createdRow = null;
      try {
        const { data, error } = await supabase
          .from('classes')
          .insert([{
            madrasa_id: madrasaId,
            class_name: className,
            teacher_name: teacherName
          }])
          .select('*')
          .single();
        if (!error && data) createdRow = data;
      } catch (err) {}

      if (!createdRow) {
        const { data, error } = await supabase
          .from('classes')
          .insert([{
            madrasa_id: madrasaId,
            class_name: className
          }])
          .select('*')
          .single();
        if (error) throw error;
        createdRow = data;
      }

      if (teacherName) {
        const localMeta = loadMadrasaData('hf_classes_meta_v1', madrasaId) || {};
        localMeta[createdRow.id] = { teacher_name: teacherName };
        saveMadrasaData('hf_classes_meta_v1', localMeta, madrasaId);
      }

      const createdObj = {
        id: createdRow.id,
        name: createdRow.class_name || className,
        class_name: createdRow.class_name || className,
        teacher: createdRow.teacher_name || teacherName,
        teacher_name: createdRow.teacher_name || teacherName
      };

      const localClasses = loadMadrasaData('hf_classes_v1', madrasaId) || { classes: [] };
      localClasses.classes = [...(localClasses.classes || []).filter(c => c.id !== createdRow.id), createdObj];
      saveMadrasaData('hf_classes_v1', localClasses, madrasaId);

      const localRec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      localRec.classes = [...(localRec.classes || []).filter(c => c.id !== createdRow.id), createdObj];
      saveMadrasaData('hf_records_v1', localRec, madrasaId);
      setClassesList(prev => [...(prev || []).filter(c => c.id !== createdObj.id), createdObj]);

      return createdObj;
    } catch (e) {
      console.error('[MadrasaContext] Error adding class to Supabase:', e);
      throw new Error(e?.message || 'کلاس شامل کرنے میں مسئلہ پیش آیا۔');
    }
  };

  const updateClassInSupabase = async (classId, classData, madrasaId = activeMadrasaId) => {
    const className = (classData.class_name || classData.name || '').trim();
    const teacherName = (classData.teacher_name || classData.teacher || '').trim();

    if (!isValidUUID(madrasaId)) {
      const localData = loadMadrasaData('hf_classes_v1', madrasaId) || { classes: [] };
      localData.classes = (localData.classes || []).map(c =>
        c.id === classId
          ? {
              ...c,
              ...(className ? { name: className, class_name: className } : {}),
              teacher: teacherName,
              teacher_name: teacherName
            }
          : c
      );
      saveMadrasaData('hf_classes_v1', localData, madrasaId);
      const rec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      rec.classes = localData.classes;
      saveMadrasaData('hf_records_v1', rec, madrasaId);
      const updatedLocalObj = { id: classId, name: className, class_name: className, teacher: teacherName, teacher_name: teacherName };
      setClassesList(prev => (prev || []).map(c => c.id === classId ? updatedLocalObj : c));
      return updatedLocalObj;
    }

    // If madrasaId is a valid UUID, but classId is NOT a valid UUID (e.g. 'cls-1', 'cls-2', or offline temporary id):
    if (!isValidUUID(classId)) {
      // It is a default or offline placeholder class being saved to Supabase for the first time!
      // Insert it into Supabase so it gets a real permanent UUID.
      return await addClassToSupabase({ class_name: className, teacher_name: teacherName }, madrasaId);
    }

    try {
      let updatedRow = null;
      try {
        const updatePayload = {};
        if (className) updatePayload.class_name = className;
        updatePayload.teacher_name = teacherName;

        const { data, error } = await supabase
          .from('classes')
          .update(updatePayload)
          .eq('id', classId)
          .select('*')
          .single();
        if (!error && data) updatedRow = data;
      } catch (err) {}

      if (!updatedRow) {
        const updatePayload = {};
        if (className) updatePayload.class_name = className;

        const { data, error } = await supabase
          .from('classes')
          .update(updatePayload)
          .eq('id', classId)
          .select('*')
          .single();
        if (error) throw error;
        updatedRow = data;
      }

      const localMeta = loadMadrasaData('hf_classes_meta_v1', madrasaId) || {};
      localMeta[classId] = { teacher_name: teacherName };
      saveMadrasaData('hf_classes_meta_v1', localMeta, madrasaId);

      const updatedObj = {
        id: updatedRow.id,
        name: updatedRow.class_name || className,
        class_name: updatedRow.class_name || className,
        teacher: updatedRow.teacher_name || teacherName,
        teacher_name: updatedRow.teacher_name || teacherName
      };

      const localClasses = loadMadrasaData('hf_classes_v1', madrasaId) || { classes: [] };
      localClasses.classes = (localClasses.classes || []).map(c => (c.id === classId || c.id === updatedRow.id) ? updatedObj : c);
      saveMadrasaData('hf_classes_v1', localClasses, madrasaId);

      const localRec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      localRec.classes = (localRec.classes || []).map(c => (c.id === classId || c.id === updatedRow.id) ? updatedObj : c);
      saveMadrasaData('hf_records_v1', localRec, madrasaId);
      setClassesList(prev => (prev || []).map(c => (c.id === classId || c.id === updatedRow.id) ? updatedObj : c));

      return updatedObj;
    } catch (e) {
      console.error('[MadrasaContext] Error updating class:', e);
      throw new Error(e?.message || 'کلاس میں ترمیم کرنے میں مسئلہ پیش آیا۔');
    }
  };

  const deleteClassFromSupabase = async (classId, madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId) || !isValidUUID(classId)) {
      const localData = loadMadrasaData('hf_classes_v1', madrasaId) || { classes: [] };
      localData.classes = (localData.classes || []).filter(c => c.id !== classId);
      saveMadrasaData('hf_classes_v1', localData, madrasaId);

      const stdData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      stdData.records = (stdData.records || []).map(r =>
        (r.admClass === classId || r.class_id === classId) ? { ...r, admClass: '', class_id: null } : r
      );
      saveMadrasaData('hf_records_v1', stdData, madrasaId);
      setClassesList(prev => (prev || []).filter(c => c.id !== classId));
      return true;
    }

    try {
      await supabase
        .from('students')
        .update({ class_id: null })
        .eq('class_id', classId)
        .eq('madrasa_id', madrasaId);

      const { error } = await supabase
        .from('classes')
        .delete()
        .eq('id', classId)
        .eq('madrasa_id', madrasaId);

      if (error) throw error;

      const localData = loadMadrasaData('hf_classes_v1', madrasaId) || { classes: [] };
      localData.classes = (localData.classes || []).filter(c => c.id !== classId);
      saveMadrasaData('hf_classes_v1', localData, madrasaId);

      const rec = loadMadrasaData('hf_records_v1', madrasaId) || {};
      rec.classes = (rec.classes || []).filter(c => c.id !== classId);
      saveMadrasaData('hf_records_v1', rec, madrasaId);
      setClassesList(prev => (prev || []).filter(c => c.id !== classId));

      try {
        const localMeta = loadMadrasaData('hf_classes_meta_v1', madrasaId) || {};
        delete localMeta[classId];
        saveMadrasaData('hf_classes_meta_v1', localMeta, madrasaId);
      } catch (err) {}

      return true;
    } catch (e) {
      console.error('[MadrasaContext] Error deleting class:', e);
      throw new Error(e?.message || 'کلاس حذف کرنے میں مسئلہ پیش آیا۔');
    }
  };

  // Central Reactive Classes State Scoped to Active Madrasa
  const [classesList, setClassesList] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = loadMadrasaData('hf_classes_v1', activeMadrasaId);
      if (stored?.classes && Array.isArray(stored.classes) && stored.classes.length > 0) {
        return stored.classes;
      }
      const rec = loadMadrasaData('hf_records_v1', activeMadrasaId);
      if (rec?.classes && Array.isArray(rec.classes) && rec.classes.length > 0) {
        return rec.classes;
      }
    } catch {}
    return [];
  });

  // Sync classes whenever active madrasa changes or on mount
  useEffect(() => {
    let isMounted = true;
    if (!activeMadrasaId) {
      setClassesList([]);
      return;
    }

    // 1. Immediately populate from local cache so UI is instantaneous
    const stored = loadMadrasaData('hf_classes_v1', activeMadrasaId);
    if (stored?.classes && Array.isArray(stored.classes) && stored.classes.length > 0) {
      setClassesList(stored.classes);
    } else {
      const rec = loadMadrasaData('hf_records_v1', activeMadrasaId);
      if (rec?.classes && Array.isArray(rec.classes) && rec.classes.length > 0) {
        setClassesList(rec.classes);
      }
    }

    // 2. Fetch authoritative fresh classes from Supabase
    fetchClassesFromSupabase(activeMadrasaId)
      .then(fetched => {
        if (isMounted && fetched && Array.isArray(fetched) && fetched.length > 0) {
          setClassesList(fetched);
        }
      })
      .catch(err => {
        console.warn('[MadrasaContext] Classes fetch warning:', err);
      });

    return () => { isMounted = false; };
  }, [activeMadrasaId]);

  const deleteStudentFromSupabase = async (studentId, madrasaId = activeMadrasaId) => {
    if (!isValidUUID(studentId)) {
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      localData.records = (localData.records || []).filter(r => r.id !== studentId);
      saveMadrasaData('hf_records_v1', localData, madrasaId);
      return true;
    }

    try {
      const { error } = await supabase
        .from('students')
        .delete()
        .eq('id', studentId);

      if (error) throw error;

      try {
        const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
        localData.records = (localData.records || []).filter(r => r.id !== studentId);
        saveMadrasaData('hf_records_v1', localData, madrasaId);
      } catch (err) {}

      if (madrasaId === activeMadrasaId) {
        setActiveStudentsCount(prev => Math.max(0, prev - 1));
      }

      return true;
    } catch (e) {
      console.error('[MadrasaContext] Error deleting student:', e);
      throw new Error(e?.message || 'طالب علم کا ریکارڈ حذف کرنے میں مسئلہ پیش آیا۔');
    }
  };

  const addStudentToSupabase = async (studentData, madrasaId = activeMadrasaId) => {
    // 1. Quota check before adding
    const quota = await checkStudentQuota(1, madrasaId);
    if (!quota.allowed) {
      throw new Error(quota.message);
    }

    const isRemote = isValidUUID(madrasaId);

    if (isRemote) {
      try {
        const payload = {
          ...studentData,
          madrasa_id: madrasaId,
          class_id: isValidUUID(studentData.class_id) ? studentData.class_id : null
        };
        let { data, error } = await supabase
          .from('students')
          .insert([payload])
          .select('*, classes(class_name)')
          .single();

        if (error && (error.code === '42703' || String(error.message).includes('name_english') || String(error.message).includes('father_name_english'))) {
          const fallbackPayload = { ...payload };
          delete fallbackPayload.name_english;
          delete fallbackPayload.father_name_english;
          const retry = await supabase
            .from('students')
            .insert([fallbackPayload])
            .select('*, classes(class_name)')
            .single();
          if (retry.error) throw retry.error;
          data = {
            ...retry.data,
            name_english: studentData.name_english,
            father_name_english: studentData.father_name_english
          };
          error = null;
        } else if (error) {
          throw error;
        }

        // Also sync to local storage cache
        try {
          const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
          localData.records = [...(localData.records || []), data];
          saveMadrasaData('hf_records_v1', localData, madrasaId);
        } catch (syncErr) {
          console.warn('Failed to sync to local cache:', syncErr);
        }

        if (madrasaId === activeMadrasaId) {
          setActiveStudentsCount(prev => prev + 1);
        }

        return data;
      } catch (e) {
        console.error('Supabase add student error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local storage fallback for offline / mock madrasa
      const localId = `std_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const localRecord = {
        id: localId,
        ...studentData,
        madrasa_id: madrasaId,
        created_at: new Date().toISOString()
      };
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      localData.records = [...(localData.records || []), localRecord];
      saveMadrasaData('hf_records_v1', localData, madrasaId);
      if (madrasaId === activeMadrasaId) {
        setActiveStudentsCount(prev => prev + 1);
      }
      return localRecord;
    }
  };

  const addBulkStudentsToSupabase = async (studentsArray = [], madrasaId = activeMadrasaId, onProgress = null) => {
    if (!studentsArray || studentsArray.length === 0) return [];

    // 1. Quota check before bulk adding
    const quota = await checkStudentQuota(studentsArray.length, madrasaId);
    if (!quota.allowed) {
      throw new Error(`آپ کے ادارے کی منظور شدہ حد (${quota.maxStudents} طلباء) کے مطابق صرف ${quota.remaining} نشستیں باقی ہیں، جبکہ فائل میں ${studentsArray.length} طلباء شامل ہیں۔ برائے کرم اپنا پلان اپ گریڈ فرمائیں۔`);
    }

    const isRemote = isValidUUID(madrasaId);

    if (isRemote) {
      try {
        const chunkSize = 50;
        const insertedResults = [];

        for (let i = 0; i < studentsArray.length; i += chunkSize) {
          const chunk = studentsArray.slice(i, i + chunkSize).map((s) => ({
            ...s,
            madrasa_id: madrasaId,
            class_id: isValidUUID(s.class_id) ? s.class_id : null
          }));

          let { data, error } = await supabase
            .from('students')
            .insert(chunk)
            .select('*, classes(class_name)');

          if (
            error &&
            (error.code === '42703' ||
              String(error.message).includes('name_english') ||
              String(error.message).includes('father_name_english'))
          ) {
            const fallbackChunk = chunk.map((c) => {
              const cp = { ...c };
              delete cp.name_english;
              delete cp.father_name_english;
              return cp;
            });
            const retry = await supabase
              .from('students')
              .insert(fallbackChunk)
              .select('*, classes(class_name)');
            if (retry.error) throw retry.error;
            data = (retry.data || []).map((row, idx) => ({
              ...row,
              name_english: chunk[idx]?.name_english || null,
              father_name_english: chunk[idx]?.father_name_english || null
            }));
            error = null;
          } else if (error) {
            throw error;
          }

          if (data) {
            insertedResults.push(...data);
          }

          if (typeof onProgress === 'function') {
            onProgress(insertedResults.length, studentsArray.length);
          }
        }

        // Sync all inserted records to local storage cache
        try {
          const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
          localData.records = [...(localData.records || []), ...insertedResults];
          saveMadrasaData('hf_records_v1', localData, madrasaId);
        } catch (syncErr) {
          console.warn('[MadrasaContext] Failed to sync bulk students to local cache:', syncErr);
        }

        if (madrasaId === activeMadrasaId) {
          setActiveStudentsCount(prev => prev + insertedResults.length);
        }

        return insertedResults;
      } catch (e) {
        console.error('[MadrasaContext] Supabase bulk add students error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local storage fallback for offline / mock madrasa
      const localRecords = studentsArray.map((s, idx) => ({
        id: `std_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 5)}`,
        ...s,
        madrasa_id: madrasaId,
        created_at: new Date().toISOString()
      }));

      const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      localData.records = [...(localData.records || []), ...localRecords];
      saveMadrasaData('hf_records_v1', localData, madrasaId);

      if (typeof onProgress === 'function') {
        onProgress(localRecords.length, localRecords.length);
      }

      if (madrasaId === activeMadrasaId) {
        setActiveStudentsCount(prev => prev + localRecords.length);
      }

      return localRecords;
    }
  };

  const updateStudentInSupabase = async (id, studentData) => {
    const isRemote = isValidUUID(id);

    if (isRemote) {
      try {
        const payload = {
          ...studentData,
          class_id: isValidUUID(studentData.class_id) ? studentData.class_id : null
        };
        let { data, error } = await supabase
          .from('students')
          .update(payload)
          .eq('id', id)
          .select('*, classes(class_name)')
          .single();

        if (error && (error.code === '42703' || String(error.message).includes('name_english') || String(error.message).includes('father_name_english'))) {
          const fallbackPayload = { ...payload };
          delete fallbackPayload.name_english;
          delete fallbackPayload.father_name_english;
          const retry = await supabase
            .from('students')
            .update(fallbackPayload)
            .eq('id', id)
            .select('*, classes(class_name)')
            .single();
          if (retry.error) throw retry.error;
          data = {
            ...retry.data,
            name_english: studentData.name_english,
            father_name_english: studentData.father_name_english
          };
          error = null;
        } else if (error) {
          throw error;
        }

        return data;
      } catch (e) {
        console.error('Supabase update student error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Update in local storage
      const localData = loadMadrasaData('hf_records_v1', activeMadrasaId) || { records: [] };
      localData.records = (localData.records || []).map(r => r.id === id ? { ...r, ...studentData } : r);
      saveMadrasaData('hf_records_v1', localData, activeMadrasaId);
      return { id, ...studentData };
    }
  };

  const withdrawStudentInSupabase = async (id, withdrawalDate, withdrawalReason) => {
    const isRemote = isValidUUID(id);

    if (isRemote) {
      try {
        const payload = {
          status: 'left',
          withdrawal_date: withdrawalDate || null,
          withdrawal_reason: withdrawalReason || null
        };
        const { data, error } = await supabase
          .from('students')
          .update(payload)
          .eq('id', id)
          .select('*, classes(class_name)')
          .single();

        if (error) throw error;
        setActiveStudentsCount(prev => Math.max(0, prev - 1));
        return data;
      } catch (e) {
        console.error('Supabase withdraw student error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      const localData = loadMadrasaData('hf_records_v1', activeMadrasaId) || { records: [] };
      localData.records = (localData.records || []).map(r =>
        r.id === id ? { ...r, status: 'left', withdrawal_date: withdrawalDate, withdrawal_reason: withdrawalReason } : r
      );
      saveMadrasaData('hf_records_v1', localData, activeMadrasaId);
      setActiveStudentsCount(prev => Math.max(0, prev - 1));
      return { id, status: 'left', withdrawal_date: withdrawalDate, withdrawal_reason: withdrawalReason };
    }
  };

  const fetchHifzHalfYearRecordsFromSupabase = async (madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const local = loadMadrasaData('hf_records_v1', madrasaId);
      return (local?.records || []).filter(r => r && r.name && !r.isAdmissionProfile && !r.isFeeRecord);
    }

    try {
      const { data, error } = await supabase
        .from('hifz_half_year_records')
        .select('*, students(id, name, roll_number, father_name, hifz_start_date)')
        .eq('madrasa_id', madrasaId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching Hifz half-year records from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const saveHifzHalfYearRecordToSupabase = async (recordData, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId) && isValidUUID(recordData.student_id);

    if (isRemote) {
      try {
        const payload = {
          madrasa_id: madrasaId,
          student_id: recordData.student_id,
          hifz_year: Number(recordData.hifz_year),
          half_year: Number(recordData.half_year),
          total_pages: Number(recordData.total_pages) || 0,
          pao: Number(recordData.pao) || 0,
          juz: Number(recordData.juz) || 0,
          pct: Number(recordData.pct) || 0,
          score: Number(recordData.score) || 0,
          total_working: Number(recordData.total_working) || 0,
          total_present: Number(recordData.total_present) || 0,
          total_absent: Number(recordData.total_absent) || 0,
          total_leave: Number(recordData.total_leave) || 0,
          attendance_pct: Number(recordData.attendance_pct) || 0,
          monthly_academic_details: recordData.monthly_academic_details || {},
          monthly_attendance_details: recordData.monthly_attendance_details || {},
          updated_at: new Date().toISOString()
        };

        const { data, error } = await supabase
          .from('hifz_half_year_records')
          .upsert(payload, { onConflict: 'student_id,hifz_year,half_year' })
          .select('*, students(id, name, roll_number, father_name, hifz_start_date)')
          .single();

        if (error) throw error;

        // Also sync to local cache
        try {
          const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
          const recs = localData.records || [];
          const idx = recs.findIndex(r =>
            r.isAdmissionProfile !== true &&
            (r.student_id === recordData.student_id || r.id === data.id) &&
            Number(r.year || r.hifz_year) === Number(recordData.hifz_year) &&
            Number(r.halfYear || r.half_year) === Number(recordData.half_year)
          );
          const cachedRec = {
            id: data.id,
            student_id: data.student_id,
            name: data.students?.name || recordData.student_name,
            year: data.hifz_year,
            hifz_year: data.hifz_year,
            halfYear: data.half_year,
            half_year: data.half_year,
            pages: data.total_pages,
            total_pages: data.total_pages,
            pao: data.pao,
            juz: data.juz,
            pct: data.pct,
            score: data.score,
            attendance: {
              working: data.total_working,
              present: data.total_present,
              absent: data.total_absent,
              leave: data.total_leave,
              pct: data.attendance_pct,
              monthlyDetails: data.monthly_attendance_details
            },
            monthlyAcademicDetails: data.monthly_academic_details,
            ts: data.updated_at || data.created_at || new Date().toISOString()
          };
          if (idx > -1) recs[idx] = cachedRec;
          else recs.unshift(cachedRec);
          localData.records = recs;
          saveMadrasaData('hf_records_v1', localData, madrasaId);
        } catch (syncErr) {
          console.warn('Local cache sync warning:', syncErr);
        }

        return data;
      } catch (e) {
        console.error('Supabase save Hifz half-year record error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local storage fallback
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      const records = localData.records || [];
      const studentName = recordData.student_name || recordData.name || '';
      const existingIdx = records.findIndex(r =>
        !r.isAdmissionProfile &&
        Number(r.year || r.hifz_year) === Number(recordData.hifz_year) &&
        Number(r.halfYear || r.half_year) === Number(recordData.half_year) &&
        ((recordData.student_id && (r.student_id === recordData.student_id || r.id === recordData.student_id)) ||
         (studentName && r.name === studentName))
      );

      const localRec = {
        id: recordData.id || `rec_${Date.now()}`,
        student_id: recordData.student_id,
        name: studentName,
        year: Number(recordData.hifz_year),
        hifz_year: Number(recordData.hifz_year),
        halfYear: Number(recordData.half_year),
        half_year: Number(recordData.half_year),
        pages: Number(recordData.total_pages) || 0,
        total_pages: Number(recordData.total_pages) || 0,
        pao: Number(recordData.pao) || 0,
        juz: Number(recordData.juz) || 0,
        pct: Number(recordData.pct) || 0,
        score: Number(recordData.score) || 0,
        attendance: {
          working: Number(recordData.total_working) || 0,
          present: Number(recordData.total_present) || 0,
          absent: Number(recordData.total_absent) || 0,
          leave: Number(recordData.total_leave) || 0,
          pct: Number(recordData.attendance_pct) || 0,
          monthlyDetails: recordData.monthly_attendance_details || {}
        },
        monthlyAcademicDetails: recordData.monthly_academic_details || {},
        ts: new Date().toISOString()
      };

      if (existingIdx > -1) {
        records[existingIdx] = { ...records[existingIdx], ...localRec };
      } else {
        records.unshift(localRec);
      }
      localData.records = records;
      saveMadrasaData('hf_records_v1', localData, madrasaId);
      return localRec;
    }
  };

  const deleteHifzHalfYearRecordFromSupabase = async (id, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(id);

    if (isRemote) {
      try {
        const { error } = await supabase
          .from('hifz_half_year_records')
          .delete()
          .eq('id', id);

        if (error) throw error;
      } catch (e) {
        console.error('Supabase delete Hifz half-year record error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    }

    // Also update local cache
    const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
    localData.records = (localData.records || []).filter(r => r.id !== id && r.ts !== id);
    saveMadrasaData('hf_records_v1', localData, madrasaId);
  };

  const updateStudentHifzStartDate = async (studentId, hifzStartDate, madrasaId = activeMadrasaId) => {
    if (!studentId) return;
    const isRemote = isValidUUID(studentId);

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('students')
          .update({ hifz_start_date: hifzStartDate || null })
          .eq('id', studentId)
          .select()
          .single();

        if (error) throw error;
        return data;
      } catch (e) {
        console.warn('Supabase update student hifz_start_date warning:', e.message || e);
      }
    } else {
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      localData.records = (localData.records || []).map(r =>
        (r.id === studentId || r.admRegNo === studentId) ? { ...r, hifz_start_date: hifzStartDate, startDate: hifzStartDate } : r
      );
      saveMadrasaData('hf_records_v1', localData, madrasaId);
    }
  };

  // --- Student Para Completion Records (پارہ بہ پارہ تکمیلِ حفظ) ---
  const fetchStudentParaRecordFromSupabase = async (studentId, madrasaId = activeMadrasaId) => {
    if (!studentId) return null;
    const isRemote = isValidUUID(madrasaId) && isValidUUID(studentId);

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('student_para_records')
          .select('*')
          .eq('madrasa_id', madrasaId)
          .eq('student_id', studentId)
          .maybeSingle();

        if (error) {
          console.warn('[MadrasaContext] Error fetching student para record from Supabase:', error.message);
        } else if (data) {
          try {
            const localStore = loadMadrasaData('hf_student_para_records_v1', madrasaId) || {};
            localStore[studentId] = data;
            saveMadrasaData('hf_student_para_records_v1', localStore, madrasaId);
          } catch (cErr) {}
          return data;
        }
      } catch (e) {
        console.warn('[MadrasaContext] Exception in fetchStudentParaRecordFromSupabase:', e);
      }
    }

    // Local fallback
    const localStore = loadMadrasaData('hf_student_para_records_v1', madrasaId) || {};
    return localStore[studentId] || null;
  };

  const saveStudentParaRecordToSupabase = async (recordData, madrasaId = activeMadrasaId) => {
    if (!recordData || !recordData.student_id) {
      throw new Error('طالب علم کا انتخاب لازمی ہے۔');
    }
    const studentId = recordData.student_id;
    const isRemote = isValidUUID(madrasaId) && isValidUUID(studentId);

    const payload = {
      madrasa_id: madrasaId,
      student_id: studentId,
      is_mid_hifz: !!recordData.is_mid_hifz,
      starting_para: Number(recordData.starting_para || 30),
      prior_madrasa_name: recordData.prior_madrasa_name || '',
      prior_paras_count: Number(recordData.prior_paras_count || 0),
      prior_paras_note: recordData.prior_paras_note || '',
      paras: Array.isArray(recordData.paras) ? recordData.paras : [],
      reviews: Array.isArray(recordData.reviews) ? recordData.reviews : [],
      completion_status: recordData.completion_status || 'in_progress',
      completion_date: recordData.completion_date || null,
      saved_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('student_para_records')
          .upsert(payload, { onConflict: 'madrasa_id,student_id' })
          .select()
          .single();

        if (error) {
          console.error('[MadrasaContext] Supabase upsert student_para_records error:', error);
          if (isNetworkError(error)) {
            enqueueWrite({
              table: 'student_para_records',
              operation: 'upsert',
              payload,
              onConflict: 'madrasa_id,student_id',
              madrasaId
            });
          } else {
            throw error;
          }
        }

        const savedResult = data || payload;
        const localStore = loadMadrasaData('hf_student_para_records_v1', madrasaId) || {};
        localStore[studentId] = savedResult;
        saveMadrasaData('hf_student_para_records_v1', localStore, madrasaId);
        return savedResult;
      } catch (e) {
        console.error('[MadrasaContext] Error saving student para record:', e);
        const localStore = loadMadrasaData('hf_student_para_records_v1', madrasaId) || {};
        localStore[studentId] = payload;
        saveMadrasaData('hf_student_para_records_v1', localStore, madrasaId);
        throw new Error(e.message || 'ریکارڈ محفوظ کرنے میں خرابی پیش آئی۔');
      }
    } else {
      const localStore = loadMadrasaData('hf_student_para_records_v1', madrasaId) || {};
      localStore[studentId] = payload;
      saveMadrasaData('hf_student_para_records_v1', localStore, madrasaId);
      return payload;
    }
  };

  // --- Hifz Completion Forms (مجموعی حفظ کارکردگی فارم) ---
  const fetchHifzCompletionFormsFromSupabase = async (madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
      return Object.values(localStore);
    }
    try {
      const { data, error } = await supabase
        .from('hifz_completion_forms')
        .select('*')
        .eq('madrasa_id', madrasaId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('[MadrasaContext] Error fetching hifz completion forms:', error.message);
        const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
        return Object.values(localStore);
      }
      if (data) {
        try {
          const localStore = {};
          data.forEach(item => {
            if (item.student_id) localStore[item.student_id] = item;
          });
          saveMadrasaData('hf_hifz_completion_forms_v1', localStore, madrasaId);
        } catch (cErr) {}
        return data;
      }
    } catch (e) {
      console.warn('[MadrasaContext] Exception in fetchHifzCompletionFormsFromSupabase:', e);
    }
    const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
    return Object.values(localStore);
  };

  const fetchHifzCompletionFormForStudent = async (studentId, madrasaId = activeMadrasaId) => {
    if (!studentId) return null;
    if (isValidUUID(madrasaId) && isValidUUID(studentId)) {
      try {
        const { data, error } = await supabase
          .from('hifz_completion_forms')
          .select('*')
          .eq('madrasa_id', madrasaId)
          .eq('student_id', studentId)
          .maybeSingle();

        if (error) {
          console.warn('[MadrasaContext] Error fetching completion form for student:', error.message);
        } else if (data) {
          try {
            const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
            localStore[studentId] = data;
            saveMadrasaData('hf_hifz_completion_forms_v1', localStore, madrasaId);
          } catch (cErr) {}
          return data;
        }
      } catch (e) {
        console.warn('[MadrasaContext] Exception in fetchHifzCompletionFormForStudent:', e);
      }
    }
    const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
    return localStore[studentId] || null;
  };

  const saveHifzCompletionFormToSupabase = async (formData, madrasaId = activeMadrasaId) => {
    if (!formData || !formData.student_id) {
      throw new Error('طالب علم کا انتخاب لازمی ہے۔');
    }
    const studentId = formData.student_id;
    const isRemote = isValidUUID(madrasaId) && isValidUUID(studentId);
    const payload = {
      ...formData,
      madrasa_id: madrasaId,
      student_id: studentId,
      updated_at: new Date().toISOString()
    };

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('hifz_completion_forms')
          .upsert(payload, { onConflict: 'madrasa_id,student_id' })
          .select()
          .single();

        if (error) {
          console.error('[MadrasaContext] Supabase upsert hifz_completion_forms error:', error);
          if (isNetworkError(error)) {
            enqueueWrite({
              table: 'hifz_completion_forms',
              operation: 'upsert',
              payload,
              onConflict: 'madrasa_id,student_id',
              madrasaId
            });
          } else {
            throw error;
          }
        }
        const savedResult = data || payload;
        const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
        localStore[studentId] = savedResult;
        saveMadrasaData('hf_hifz_completion_forms_v1', localStore, madrasaId);
        return savedResult;
      } catch (e) {
        console.error('[MadrasaContext] Error saving hifz completion form:', e);
        const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
        localStore[studentId] = payload;
        saveMadrasaData('hf_hifz_completion_forms_v1', localStore, madrasaId);
        throw new Error(e.message || 'فارم محفوظ کرنے میں خرابی پیش آئی۔');
      }
    } else {
      const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
      localStore[studentId] = payload;
      saveMadrasaData('hf_hifz_completion_forms_v1', localStore, madrasaId);
      return payload;
    }
  };

  const deleteHifzCompletionFormFromSupabase = async (studentId, madrasaId = activeMadrasaId) => {
    if (!studentId) return;
    if (isValidUUID(madrasaId) && isValidUUID(studentId)) {
      try {
        const { error } = await supabase
          .from('hifz_completion_forms')
          .delete()
          .eq('madrasa_id', madrasaId)
          .eq('student_id', studentId);
        if (error) console.warn('[MadrasaContext] Error deleting hifz completion form:', error.message);
      } catch (e) {
        console.warn('[MadrasaContext] Exception deleting hifz completion form:', e);
      }
    }
    const localStore = loadMadrasaData('hf_hifz_completion_forms_v1', madrasaId) || {};
    delete localStore[studentId];
    saveMadrasaData('hf_hifz_completion_forms_v1', localStore, madrasaId);
  };

  // --- Monthly Evaluations (ماہانہ جائزہ) ---
  const fetchMonthlyEvaluationsFromSupabase = async (filters = {}, madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const stored = loadMadrasaData('hf_monthly_exams_v1', madrasaId);
      if (Array.isArray(stored) && stored.length > 0) return stored;
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      return Array.isArray(legacy.monthlyExams) ? legacy.monthlyExams : [];
    }

    try {
      let query = supabase
        .from('monthly_evaluations')
        .select('*')
        .eq('madrasa_id', madrasaId);

      if (filters.classId && isValidUUID(filters.classId)) {
        query = query.eq('class_id', filters.classId);
      }
      if (filters.month) {
        query = query.eq('month', filters.month);
      }
      if (filters.year) {
        query = query.eq('year', String(filters.year));
      }

      query = query.order('created_at', { ascending: false });

      const { data, error } = await query;
      if (error) throw error;

      const mapped = (data || []).map(r => ({
        id: r.id,
        classId: r.class_id,
        className: r.class_name,
        month: r.month,
        year: r.year,
        students: r.students || [],
        savedAt: r.saved_at || r.updated_at || r.created_at
      }));

      // Update local cache
      try {
        saveMadrasaData('hf_monthly_exams_v1', mapped, madrasaId);
        const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
        legacy.monthlyExams = mapped;
        saveMadrasaData('hf_records_v1', legacy, madrasaId);
      } catch (e) {
        console.warn('Local cache sync warning:', e);
      }

      return mapped;
    } catch (e) {
      console.error('[MadrasaContext] Error fetching monthly evaluations from Supabase:', e);
      // Fallback to local cache on network error
      const stored = loadMadrasaData('hf_monthly_exams_v1', madrasaId);
      if (Array.isArray(stored) && stored.length > 0) return stored;
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      return Array.isArray(legacy.monthlyExams) ? legacy.monthlyExams : [];
    }
  };

  const saveMonthlyEvaluationToSupabase = async (recordData, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);

    if (isRemote) {
      try {
        const payload = {
          madrasa_id: madrasaId,
          class_id: isValidUUID(recordData.classId) ? recordData.classId : null,
          class_name: recordData.className || '',
          month: recordData.month,
          year: String(recordData.year),
          students: recordData.students || [],
          saved_at: recordData.savedAt || new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        if (recordData.id && isValidUUID(recordData.id)) {
          payload.id = recordData.id;
        }

        const { data, error } = await supabase
          .from('monthly_evaluations')
          .upsert(payload, { onConflict: 'madrasa_id,class_id,month,year' })
          .select('*')
          .single();

        if (error) throw error;

        const resultRecord = {
          id: data.id,
          classId: data.class_id,
          className: data.class_name,
          month: data.month,
          year: data.year,
          students: data.students || [],
          savedAt: data.saved_at
        };

        // Sync to local cache
        try {
          const localData = loadMadrasaData('hf_monthly_exams_v1', madrasaId) || [];
          const exams = Array.isArray(localData) ? [...localData] : [];
          const idx = exams.findIndex(r =>
            (r.id && r.id === resultRecord.id) ||
            ((r.classId === resultRecord.classId || r.className === resultRecord.className) &&
              r.month === resultRecord.month &&
              String(r.year) === String(resultRecord.year))
          );
          if (idx > -1) exams[idx] = resultRecord;
          else exams.unshift(resultRecord);

          saveMadrasaData('hf_monthly_exams_v1', exams, madrasaId);
          const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
          legacy.monthlyExams = exams;
          saveMadrasaData('hf_records_v1', legacy, madrasaId);
        } catch (syncErr) {
          console.warn('Local cache sync warning for monthly evaluation:', syncErr);
        }

        return resultRecord;
      } catch (e) {
        console.error('Supabase save monthly evaluation error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const localData = loadMadrasaData('hf_monthly_exams_v1', madrasaId) || [];
      const exams = Array.isArray(localData) ? [...localData] : [];
      const localRecord = {
        ...recordData,
        id: recordData.id || `me_${Date.now()}`,
        year: String(recordData.year),
        savedAt: recordData.savedAt || new Date().toISOString()
      };
      const idx = exams.findIndex(r =>
        (recordData.id && r.id === recordData.id) ||
        ((r.classId === recordData.classId || r.className === recordData.className) &&
          r.month === recordData.month &&
          String(r.year) === String(recordData.year))
      );
      if (idx > -1) exams[idx] = localRecord;
      else exams.unshift(localRecord);

      saveMadrasaData('hf_monthly_exams_v1', exams, madrasaId);
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      legacy.monthlyExams = exams;
      saveMadrasaData('hf_records_v1', legacy, madrasaId);
      return localRecord;
    }
  };

  const deleteMonthlyEvaluationFromSupabase = async (target, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);
    const targetObj = typeof target === 'object' && target !== null ? target : {};
    const targetId = typeof target === 'string' ? target : targetObj.id;

    if (isRemote) {
      try {
        if (targetId && isValidUUID(targetId)) {
          const { error } = await supabase
            .from('monthly_evaluations')
            .delete()
            .eq('id', targetId)
            .eq('madrasa_id', madrasaId);
          if (error) throw error;
        } else if (targetObj.month && targetObj.year) {
          let q = supabase
            .from('monthly_evaluations')
            .delete()
            .eq('madrasa_id', madrasaId)
            .eq('month', targetObj.month)
            .eq('year', String(targetObj.year));
          if (targetObj.classId && isValidUUID(targetObj.classId)) {
            q = q.eq('class_id', targetObj.classId);
          }
          const { error } = await q;
          if (error) throw error;
        }
      } catch (e) {
        console.error('Supabase delete monthly evaluation error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    }

    // Sync local cache
    try {
      const localData = loadMadrasaData('hf_monthly_exams_v1', madrasaId) || [];
      const filtered = (Array.isArray(localData) ? localData : []).filter(r => {
        if (targetId && r.id === targetId) return false;
        if (targetObj.classId && r.classId === targetObj.classId && r.month === targetObj.month && String(r.year) === String(targetObj.year)) return false;
        if (target === r) return false;
        return true;
      });
      saveMadrasaData('hf_monthly_exams_v1', filtered, madrasaId);
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      legacy.monthlyExams = filtered;
      saveMadrasaData('hf_records_v1', legacy, madrasaId);
    } catch (syncErr) {
      console.warn('Local cache sync warning for delete monthly evaluation:', syncErr);
    }

    return true;
  };

  // --- Monthly Literacy (اندراج ماہانہ خواندگی) ---
  const fetchMonthlyLiteracyFromSupabase = async (filters = {}, madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const stored = loadMadrasaData('hf_monthly_literacy_v1', madrasaId);
      if (Array.isArray(stored) && stored.length > 0) return stored;
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      return Array.isArray(legacy.monthlyLiteracy) ? legacy.monthlyLiteracy : [];
    }

    try {
      let query = supabase
        .from('monthly_literacy')
        .select('*')
        .eq('madrasa_id', madrasaId);

      if (filters.classId && isValidUUID(filters.classId)) {
        query = query.eq('class_id', filters.classId);
      }
      if (filters.month) {
        query = query.eq('month', filters.month);
      }
      if (filters.year) {
        query = query.eq('year', String(filters.year));
      }

      query = query.order('created_at', { ascending: false });

      const { data, error } = await query;
      if (error) throw error;

      const mapped = (data || []).map(r => ({
        id: r.id,
        classId: r.class_id,
        className: r.class_name,
        month: r.month,
        year: r.year,
        students: r.students || [],
        savedAt: r.saved_at || r.updated_at || r.created_at
      }));

      // Update local cache
      try {
        saveMadrasaData('hf_monthly_literacy_v1', mapped, madrasaId);
        const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
        legacy.monthlyLiteracy = mapped;
        saveMadrasaData('hf_records_v1', legacy, madrasaId);
      } catch (e) {
        console.warn('Local cache sync warning for monthly literacy:', e);
      }

      return mapped;
    } catch (e) {
      console.error('[MadrasaContext] Error fetching monthly literacy from Supabase:', e);
      const stored = loadMadrasaData('hf_monthly_literacy_v1', madrasaId);
      if (Array.isArray(stored) && stored.length > 0) return stored;
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      return Array.isArray(legacy.monthlyLiteracy) ? legacy.monthlyLiteracy : [];
    }
  };

  const saveMonthlyLiteracyToSupabase = async (recordData, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);

    if (isRemote) {
      try {
        const payload = {
          madrasa_id: madrasaId,
          class_id: isValidUUID(recordData.classId) ? recordData.classId : null,
          class_name: recordData.className || '',
          month: recordData.month,
          year: String(recordData.year),
          students: recordData.students || [],
          saved_at: recordData.savedAt || new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        if (recordData.id && isValidUUID(recordData.id)) {
          payload.id = recordData.id;
        }

        const { data, error } = await supabase
          .from('monthly_literacy')
          .upsert(payload, { onConflict: 'madrasa_id,class_id,month,year' })
          .select('*')
          .single();

        if (error) throw error;

        const resultRecord = {
          id: data.id,
          classId: data.class_id,
          className: data.class_name,
          month: data.month,
          year: data.year,
          students: data.students || [],
          savedAt: data.saved_at
        };

        // Sync to local cache
        try {
          const localData = loadMadrasaData('hf_monthly_literacy_v1', madrasaId) || [];
          const items = Array.isArray(localData) ? [...localData] : [];
          const idx = items.findIndex(r =>
            (r.id && r.id === resultRecord.id) ||
            ((r.classId === resultRecord.classId || r.className === resultRecord.className) &&
              r.month === resultRecord.month &&
              String(r.year) === String(resultRecord.year))
          );
          if (idx > -1) items[idx] = resultRecord;
          else items.unshift(resultRecord);

          saveMadrasaData('hf_monthly_literacy_v1', items, madrasaId);
          const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
          legacy.monthlyLiteracy = items;
          saveMadrasaData('hf_records_v1', legacy, madrasaId);
        } catch (syncErr) {
          console.warn('Local cache sync warning for monthly literacy:', syncErr);
        }

        // Auto-sync pages to hifz half-year records
        try {
          await syncMonthlyLiteracyToHifzRecords(resultRecord, madrasaId);
        } catch (hifzSyncErr) {
          console.warn('Could not auto-sync monthly literacy to hifz records:', hifzSyncErr);
        }

        return resultRecord;
      } catch (e) {
        console.error('Supabase save monthly literacy error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const localData = loadMadrasaData('hf_monthly_literacy_v1', madrasaId) || [];
      const items = Array.isArray(localData) ? [...localData] : [];
      const localRecord = {
        ...recordData,
        id: recordData.id || `ml_${Date.now()}`,
        year: String(recordData.year),
        savedAt: recordData.savedAt || new Date().toISOString()
      };
      const idx = items.findIndex(r =>
        (recordData.id && r.id === recordData.id) ||
        ((r.classId === recordData.classId || r.className === recordData.className) &&
          r.month === recordData.month &&
          String(r.year) === String(recordData.year))
      );
      if (idx > -1) items[idx] = localRecord;
      else items.unshift(localRecord);

      saveMadrasaData('hf_monthly_literacy_v1', items, madrasaId);
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      legacy.monthlyLiteracy = items;
      saveMadrasaData('hf_records_v1', legacy, madrasaId);

      // Auto-sync pages to hifz half-year records locally
      try {
        await syncMonthlyLiteracyToHifzRecords(localRecord, madrasaId);
      } catch (hifzSyncErr) {
        console.warn('Could not auto-sync monthly literacy to hifz records locally:', hifzSyncErr);
      }

      return localRecord;
    }
  };

  const deleteMonthlyLiteracyFromSupabase = async (target, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);
    const targetObj = typeof target === 'object' && target !== null ? target : {};
    const targetId = typeof target === 'string' ? target : targetObj.id;

    if (isRemote) {
      try {
        if (targetId && isValidUUID(targetId)) {
          const { error } = await supabase
            .from('monthly_literacy')
            .delete()
            .eq('id', targetId)
            .eq('madrasa_id', madrasaId);
          if (error) throw error;
        } else if (targetObj.month && targetObj.year) {
          let q = supabase
            .from('monthly_literacy')
            .delete()
            .eq('madrasa_id', madrasaId)
            .eq('month', targetObj.month)
            .eq('year', String(targetObj.year));
          if (targetObj.classId && isValidUUID(targetObj.classId)) {
            q = q.eq('class_id', targetObj.classId);
          }
          const { error } = await q;
          if (error) throw error;
        }
      } catch (e) {
        console.error('Supabase delete monthly literacy error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    }

    // Sync local cache
    try {
      const localData = loadMadrasaData('hf_monthly_literacy_v1', madrasaId) || [];
      const filtered = (Array.isArray(localData) ? localData : []).filter(r => {
        if (targetId && r.id === targetId) return false;
        if (targetObj.classId && r.classId === targetObj.classId && r.month === targetObj.month && String(r.year) === String(targetObj.year)) return false;
        if (target === r) return false;
        return true;
      });
      saveMadrasaData('hf_monthly_literacy_v1', filtered, madrasaId);
      const legacy = loadMadrasaData('hf_records_v1', madrasaId) || {};
      legacy.monthlyLiteracy = filtered;
      saveMadrasaData('hf_records_v1', legacy, madrasaId);
    } catch (syncErr) {
      console.warn('Local cache sync warning for delete monthly literacy:', syncErr);
    }

    return true;
  };

  const syncMonthlyLiteracyToHifzRecords = async (literacyRecord, madrasaId = activeMadrasaId) => {
    if (!literacyRecord || !Array.isArray(literacyRecord.students)) return;

    try {
      const localHfData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      const localRecs = localHfData.records || [];
      const month = literacyRecord.month;
      if (!month) return;

      const halfYear1Months = ['اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر'];
      const targetHalfYear = halfYear1Months.includes(month) ? 1 : 2;

      let recordsChanged = false;

      for (const st of literacyRecord.students) {
        const stdId = st.student_id;
        const regNo = st.regNo;
        const pages = Number(st.pages || 0);

        const matchingRecs = localRecs.filter(r =>
          !r.isAdmissionProfile &&
          !r.isFeeRecord &&
          Number(r.halfYear || r.half_year || 1) === targetHalfYear &&
          ((stdId && (r.student_id === stdId || r.id === stdId || r.studentUuid === stdId)) ||
           (regNo && (r.roll_number === regNo || r.admRegNo === regNo)))
        );

        for (const hfRec of matchingRecs) {
          const academicDetails = { ...(hfRec.monthly_academic_details || hfRec.monthlyAcademicDetails || {}) };
          academicDetails[month] = pages;

          const targetMonths = targetHalfYear === 1
            ? ['اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر']
            : ['اکتوبر', 'نومبر', 'دسمبر', 'جنوری', 'فروری', 'مارچ'];

          let totalPgs = 0;
          targetMonths.forEach(m => {
            totalPgs += Number(academicDetails[m] || 0);
          });

          const pao = +(totalPgs / 5).toFixed(2);
          const juz = +(totalPgs / 20).toFixed(2);

          hfRec.monthly_academic_details = academicDetails;
          hfRec.total_pages = totalPgs;
          hfRec.pao = pao;
          hfRec.juz = juz;
          recordsChanged = true;

          if (isValidUUID(madrasaId) && hfRec.id && isValidUUID(hfRec.id)) {
            supabase
              .from('hifz_half_year_records')
              .update({
                monthly_academic_details: academicDetails,
                total_pages: totalPgs,
                pao: pao,
                juz: juz,
                updated_at: new Date().toISOString()
              })
              .eq('id', hfRec.id)
              .eq('madrasa_id', madrasaId)
              .then(() => {})
              .catch(e => console.warn('Supabase hifz half-year academic sync error:', e));
          }
        }
      }

      if (recordsChanged) {
        localHfData.records = localRecs;
        saveMadrasaData('hf_records_v1', localHfData, madrasaId);
      }
    } catch (err) {
      console.warn('Error syncing monthly literacy to hifz records:', err);
    }
  };

  const fetchStudentAttendanceFromSupabase = async (filters = {}, madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const localCustom = loadMadrasaData('hf_student_attendance_v1', madrasaId) || [];
      return localCustom;
    }

    try {
      let query = supabase
        .from('student_attendance')
        .select('*, students(id, name, roll_number, father_name, class_id)')
        .eq('madrasa_id', madrasaId);

      if (filters.date) {
        query = query.eq('date', filters.date);
      }
      if (filters.studentId) {
        query = query.eq('student_id', filters.studentId);
      }
      if (filters.startDate && filters.endDate) {
        query = query.gte('date', filters.startDate).lte('date', filters.endDate);
      } else if (filters.startDate) {
        query = query.gte('date', filters.startDate);
      } else if (filters.endDate) {
        query = query.lte('date', filters.endDate);
      }
      if (filters.month) {
        const start = `${filters.month}-01`;
        const [y, m] = filters.month.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        const end = `${filters.month}-${String(lastDay).padStart(2, '0')}`;
        query = query.gte('date', start).lte('date', end);
      }

      query = query.order('date', { ascending: false });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching student attendance from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const saveStudentAttendanceToSupabase = async (recordsArray, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);
    const records = Array.isArray(recordsArray) ? recordsArray : [recordsArray];
    if (!records.length) return [];

    if (isRemote) {
      try {
        const payload = records.map(r => ({
          madrasa_id: madrasaId,
          student_id: r.student_id || r.studentUuid,
          date: r.date,
          status: r.status,
          remarks: r.remarks || null,
          updated_at: new Date().toISOString()
        }));

        const { data, error } = await supabase
          .from('student_attendance')
          .upsert(payload, { onConflict: 'student_id,date' })
          .select('*, students(id, name, roll_number, father_name, class_id)');

        if (error) throw error;

        // Sync to local cache
        try {
          const cached = loadMadrasaData('hf_student_attendance_v1', madrasaId) || [];
          const updatedMap = new Map();
          cached.forEach(c => updatedMap.set(`${c.student_id}_${c.date}`, c));
          (data || []).forEach(d => updatedMap.set(`${d.student_id}_${d.date}`, d));
          saveMadrasaData('hf_student_attendance_v1', Array.from(updatedMap.values()), madrasaId);
        } catch (syncErr) {
          console.warn('Failed to sync attendance to local cache:', syncErr);
        }

        // Also sync updated attendance to any existing Hifz half-year records in Supabase & local cache
        syncDailyAttendanceToHifzRecords(data || payload, madrasaId);

        return data;
      } catch (e) {
        console.error('Supabase save student attendance error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const cached = loadMadrasaData('hf_student_attendance_v1', madrasaId) || [];
      const updatedMap = new Map();
      cached.forEach(c => updatedMap.set(`${c.student_id}_${c.date}`, c));

      const newRows = records.map(r => ({
        id: r.id || `att_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        madrasa_id: madrasaId,
        student_id: r.student_id || r.studentUuid,
        date: r.date,
        status: r.status,
        remarks: r.remarks || '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        students: r.students || null
      }));

      newRows.forEach(row => updatedMap.set(`${row.student_id}_${row.date}`, row));
      const finalArr = Array.from(updatedMap.values());
      saveMadrasaData('hf_student_attendance_v1', finalArr, madrasaId);

      // Also sync updated attendance to any existing Hifz half-year records in local cache
      syncDailyAttendanceToHifzRecords(newRows, madrasaId);

      return newRows;
    }
  };

  const syncDailyAttendanceToHifzRecords = async (savedAttendanceRecords, madrasaId = activeMadrasaId) => {
    if (!savedAttendanceRecords || !savedAttendanceRecords.length) return;

    try {
      const studentIds = new Set(savedAttendanceRecords.map(r => r.student_id || r.studentUuid).filter(Boolean));
      if (!studentIds.size) return;

      const localHfData = loadMadrasaData('hf_records_v1', madrasaId) || { records: [] };
      const localRecs = localHfData.records || [];
      const allStudentAtt = loadMadrasaData('hf_student_attendance_v1', madrasaId) || [];
      const monthNames = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'];

      let recordsChanged = false;

      for (const stdId of studentIds) {
        const matchingHifzRecs = localRecs.filter(r =>
          !r.isAdmissionProfile &&
          !r.isFeeRecord &&
          (r.student_id === stdId || r.id === stdId || r.studentUuid === stdId)
        );

        if (!matchingHifzRecs.length) continue;

        const studentDaily = allStudentAtt.filter(a => a && (a.student_id === stdId || a.studentUuid === stdId));

        for (const hifzRec of matchingHifzRecs) {
          const halfYear = Number(hifzRec.halfYear || hifzRec.half_year || 1);
          const monthlyDetails = hifzRec.monthly_attendance_details || hifzRec.attendance?.monthlyDetails || {};

          let totalW = 0;
          let totalA = 0;
          let totalL = 0;
          let totalP = 0;
          const updatedMonthlyDetails = { ...monthlyDetails };

          const targetMonths = halfYear === 1
            ? ['اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر']
            : ['اکتوبر', 'نومبر', 'دسمبر', 'جنوری', 'فروری', 'مارچ'];

          targetMonths.forEach(mName => {
            const mIdx = monthNames.indexOf(mName);
            const mNumStr = String(mIdx + 1).padStart(2, '0');
            const prevRow = monthlyDetails[mName] || {};

            let a = 0;
            let l = 0;
            const recordedDates = new Set();

            studentDaily.forEach(att => {
              if (att.date && att.date.slice(5, 7) === mNumStr) {
                recordedDates.add(att.date);
                if (att.status === 'absent' || att.status === 'غائب' || att.status === 'A') a++;
                else if (att.status === 'leave' || att.status === 'رخصت' || att.status === 'L') l++;
                else if (att.status === 'half_leave') l += 0.5;
              }
            });

            const hasDaily = recordedDates.size > 0;
            const finalW = hasDaily ? recordedDates.size : Number(prevRow.working || 0);
            const finalA = hasDaily ? a : Number(prevRow.absent || 0);
            const finalL = hasDaily ? l : Number(prevRow.leave || 0);
            const finalP = Math.max(0, finalW - (finalA + finalL));

            totalW += finalW;
            totalA += finalA;
            totalL += finalL;
            totalP += finalP;

            updatedMonthlyDetails[mName] = {
              working: finalW,
              absent: finalA,
              leave: finalL,
              present: finalP
            };
          });

          const attPct = totalW > 0 ? +((totalP / totalW) * 100).toFixed(2) : 0;

          hifzRec.total_working = totalW;
          hifzRec.total_present = totalP;
          hifzRec.total_absent = totalA;
          hifzRec.total_leave = totalL;
          hifzRec.attendance_pct = attPct;
          hifzRec.monthly_attendance_details = updatedMonthlyDetails;
          if (hifzRec.attendance) {
            hifzRec.attendance.working = totalW;
            hifzRec.attendance.present = totalP;
            hifzRec.attendance.absent = totalA;
            hifzRec.attendance.leave = totalL;
            hifzRec.attendance.pct = attPct;
            hifzRec.attendance.monthlyDetails = updatedMonthlyDetails;
          }
          recordsChanged = true;

          if (isValidUUID(madrasaId) && hifzRec.id && isValidUUID(hifzRec.id)) {
            supabase
              .from('hifz_half_year_records')
              .update({
                total_working: totalW,
                total_present: totalP,
                total_absent: totalA,
                total_leave: totalL,
                attendance_pct: attPct,
                monthly_attendance_details: updatedMonthlyDetails,
                updated_at: new Date().toISOString()
              })
              .eq('id', hifzRec.id)
              .then(() => {})
              .catch(err => console.warn('Could not sync attendance to Supabase Hifz record:', err));
          }
        }
      }

      if (recordsChanged) {
        localHfData.records = localRecs;
        saveMadrasaData('hf_records_v1', localHfData, madrasaId);
      }
    } catch (err) {
      console.warn('syncDailyAttendanceToHifzRecords warning:', err);
    }
  };

  const fetchStaffFromSupabase = async (madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const local = loadMadrasaData('hf_records_v1', madrasaId);
      return local?.staffProfiles || [];
    }

    try {
      const { data, error } = await supabase
        .from('staff')
        .select('*, classes(id, class_name)')
        .eq('madrasa_id', madrasaId)
        .order('staff_code', { ascending: true });

      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching staff from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const addStaffToSupabase = async (staffData, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);

    if (isRemote) {
      const getNextCode = async () => {
        const { data: maxRows, error: maxError } = await supabase
          .from('staff')
          .select('staff_code')
          .eq('madrasa_id', madrasaId)
          .order('staff_code', { ascending: false })
          .limit(1);

        if (maxError) throw maxError;
        const highest = maxRows && maxRows.length > 0 && maxRows[0].staff_code ? Number(maxRows[0].staff_code) : 1000;
        return highest + 1;
      };

      const insertWithRetry = async (attempt = 1) => {
        try {
          let code = staffData.staff_code || (staffData.staffCode ? Number(staffData.staffCode) : null);
          if (!code) {
            code = await getNextCode();
          }

          const payload = {
            madrasa_id: madrasaId,
            staff_code: code,
            name: (staffData.name || '').trim(),
            father_name: (staffData.father_name || staffData.fatherName || '').trim(),
            cnic: staffData.cnic ? String(staffData.cnic).trim() : null,
            assigned_class_id: isValidUUID(staffData.assigned_class_id || staffData.assignedClass)
              ? (staffData.assigned_class_id || staffData.assignedClass)
              : null,
            phone: (staffData.phone || '').trim(),
            whatsapp: staffData.whatsapp ? String(staffData.whatsapp).trim() : null,
            residence_status: staffData.residence_status || staffData.residenceStatus || 'ذاتی مکان',
            address: staffData.address ? String(staffData.address).trim() : null,
            qualification: staffData.qualification ? String(staffData.qualification).trim() : null,
            joining_date: staffData.joining_date || staffData.joiningDate || null,
            shift_start: staffData.shift_start || staffData.shiftStart || '06:50',
            shift_end: staffData.shift_end || staffData.shiftEnd || '14:45',
            experience: staffData.experience ? String(staffData.experience).trim() : null,
            reference: staffData.reference ? String(staffData.reference).trim() : null,
            notes: staffData.notes ? String(staffData.notes).trim() : null,
            ...(isValidUUID(staffData.profile_id || staffData.profileId)
              ? { profile_id: staffData.profile_id || staffData.profileId }
              : {})
          };

          const { data, error } = await supabase
            .from('staff')
            .insert([payload])
            .select('*, classes(id, class_name)')
            .single();

          if (error) {
            if ((error.code === '23505' || String(error.message).includes('unique') || String(error.message).includes('staff_code')) && attempt <= 2) {
              staffData.staff_code = null;
              staffData.staffCode = null;
              return await insertWithRetry(attempt + 1);
            }
            throw error;
          }

          // Sync to local cache
          try {
            const localData = loadMadrasaData('hf_records_v1', madrasaId) || {};
            const profiles = localData.staffProfiles || [];
            localData.staffProfiles = [...profiles, data];
            localData.staffIdCounter = Math.max(Number(localData.staffIdCounter || 1000), Number(data.staff_code || 1000) + 1);
            saveMadrasaData('hf_records_v1', localData, madrasaId);
          } catch (syncErr) {
            console.warn('Local cache sync warning:', syncErr);
          }

          return data;
        } catch (e) {
          if (attempt <= 1 && (e.code === '23505' || String(e.message).includes('unique') || String(e.message).includes('staff_code'))) {
            staffData.staff_code = null;
            staffData.staffCode = null;
            return await insertWithRetry(attempt + 1);
          }
          console.error('Supabase add staff error:', e.message || e);
          throw new Error(e.message || FETCH_ERROR_URDU);
        }
      };

      return await insertWithRetry();
    } else {
      // Local fallback
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || {};
      const profiles = localData.staffProfiles || [];
      const maxCode = profiles.reduce((max, s) => Math.max(max, Number(s.staffCode || s.staff_code || 0)), 1000);
      const newCode = maxCode + 1;
      const localRecord = {
        id: `staff-${Date.now()}`,
        staff_code: newCode,
        staffCode: newCode,
        name: (staffData.name || '').trim(),
        father_name: (staffData.father_name || staffData.fatherName || '').trim(),
        fatherName: (staffData.father_name || staffData.fatherName || '').trim(),
        cnic: staffData.cnic || '',
        assigned_class_id: staffData.assigned_class_id || staffData.assignedClass || '',
        assignedClass: staffData.assigned_class_id || staffData.assignedClass || '',
        phone: (staffData.phone || '').trim(),
        whatsapp: staffData.whatsapp || '',
        residence_status: staffData.residence_status || staffData.residenceStatus || 'ذاتی مکان',
        residenceStatus: staffData.residence_status || staffData.residenceStatus || 'ذاتی مکان',
        address: staffData.address || '',
        qualification: staffData.qualification || '',
        joining_date: staffData.joining_date || staffData.joiningDate || '',
        joiningDate: staffData.joining_date || staffData.joiningDate || '',
        shift_start: staffData.shift_start || staffData.shiftStart || '06:50',
        shiftStart: staffData.shift_start || staffData.shiftStart || '06:50',
        shift_end: staffData.shift_end || staffData.shiftEnd || '14:45',
        shiftEnd: staffData.shift_end || staffData.shiftEnd || '14:45',
        experience: staffData.experience || '',
        reference: staffData.reference || '',
        notes: staffData.notes || '',
        created_at: new Date().toISOString(),
        createdAt: new Date().toISOString()
      };
      localData.staffProfiles = [...profiles, localRecord];
      localData.staffIdCounter = newCode + 1;
      saveMadrasaData('hf_records_v1', localData, madrasaId);
      return localRecord;
    }
  };

  const updateStaffInSupabase = async (staffId, staffData, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(staffId);

    if (isRemote) {
      try {
        const payload = {
          name: (staffData.name || '').trim(),
          father_name: (staffData.father_name || staffData.fatherName || '').trim(),
          cnic: staffData.cnic ? String(staffData.cnic).trim() : null,
          assigned_class_id: isValidUUID(staffData.assigned_class_id || staffData.assignedClass)
            ? (staffData.assigned_class_id || staffData.assignedClass)
            : null,
          phone: (staffData.phone || '').trim(),
          whatsapp: staffData.whatsapp ? String(staffData.whatsapp).trim() : null,
          residence_status: staffData.residence_status || staffData.residenceStatus || 'ذاتی مکان',
          address: staffData.address ? String(staffData.address).trim() : null,
          qualification: staffData.qualification ? String(staffData.qualification).trim() : null,
          joining_date: staffData.joining_date || staffData.joiningDate || null,
          shift_start: staffData.shift_start || staffData.shiftStart || '06:50',
          shift_end: staffData.shift_end || staffData.shiftEnd || '14:45',
          experience: staffData.experience ? String(staffData.experience).trim() : null,
          reference: staffData.reference ? String(staffData.reference).trim() : null,
          notes: staffData.notes ? String(staffData.notes).trim() : null,
          updated_at: new Date().toISOString()
        };

        if (staffData.staff_code || staffData.staffCode) {
          payload.staff_code = Number(staffData.staff_code || staffData.staffCode);
        }
        if (isValidUUID(staffData.profile_id || staffData.profileId)) {
          payload.profile_id = staffData.profile_id || staffData.profileId;
        }

        const { data, error } = await supabase
          .from('staff')
          .update(payload)
          .eq('id', staffId)
          .select('*, classes(id, class_name)')
          .single();

        if (error) throw error;

        // Sync to local cache
        try {
          const localData = loadMadrasaData('hf_records_v1', madrasaId) || {};
          const profiles = localData.staffProfiles || [];
          localData.staffProfiles = profiles.map(p => (p.id === staffId ? data : p));
          saveMadrasaData('hf_records_v1', localData, madrasaId);
        } catch (syncErr) {
          console.warn('Local cache sync warning:', syncErr);
        }

        return data;
      } catch (e) {
        console.error('Supabase update staff error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || {};
      const profiles = localData.staffProfiles || [];
      const updatedProfiles = profiles.map(p => {
        if (String(p.id) === String(staffId) || String(p.staffCode) === String(staffId) || String(p.staff_code) === String(staffId)) {
          return {
            ...p,
            ...staffData,
            name: (staffData.name || p.name).trim(),
            fatherName: (staffData.fatherName || staffData.father_name || p.fatherName || p.father_name).trim(),
            father_name: (staffData.fatherName || staffData.father_name || p.fatherName || p.father_name).trim()
          };
        }
        return p;
      });
      localData.staffProfiles = updatedProfiles;
      saveMadrasaData('hf_records_v1', localData, madrasaId);
      return { id: staffId, ...staffData };
    }
  };

  const deleteStaffFromSupabase = async (staffId, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(staffId);

    if (isRemote) {
      try {
        const { error } = await supabase
          .from('staff')
          .delete()
          .eq('id', staffId);

        if (error) throw error;
      } catch (e) {
        console.error('Supabase delete staff error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    }

    // Also update local cache
    try {
      const localData = loadMadrasaData('hf_records_v1', madrasaId) || {};
      const profiles = localData.staffProfiles || [];
      localData.staffProfiles = profiles.filter(p => p.id !== staffId && String(p.staffCode) !== String(staffId) && String(p.staff_code) !== String(staffId));
      saveMadrasaData('hf_records_v1', localData, madrasaId);
    } catch (syncErr) {
      console.warn('Local cache sync warning:', syncErr);
    }
  };

  const fetchStaffAttendanceFromSupabase = async (madrasaId = activeMadrasaId, date) => {
    let mId = madrasaId;
    let d = date;
    if (typeof mId === 'string' && (/^\d{4}-\d{2}-\d{2}$/.test(mId) || mId.length === 7) && !d) {
      d = mId;
      mId = activeMadrasaId;
    } else if (typeof mId === 'object' && mId !== null && !d) {
      d = mId;
      mId = activeMadrasaId;
    }
    if (!mId) mId = activeMadrasaId;

    if (!isValidUUID(mId)) {
      const local = loadMadrasaData('hf_staff_attendance_v1', mId) || [];
      if (!d) return local;
      if (typeof d === 'string') {
        return local.filter(r => r.date === d || r.date?.startsWith(d));
      }
      if (typeof d === 'object') {
        return local.filter(r => {
          if (d.date && r.date !== d.date) return false;
          if (d.startDate && r.date < d.startDate) return false;
          if (d.endDate && r.date > d.endDate) return false;
          if (d.month && !r.date.startsWith(d.month)) return false;
          return true;
        });
      }
      return local;
    }

    try {
      let query = supabase
        .from('staff_attendance')
        .select('*, staff(id, name, staff_code, shift_start, shift_end)')
        .eq('madrasa_id', mId);

      if (typeof d === 'string' && d) {
        if (d.length === 7) {
          const start = `${d}-01`;
          const [y, m] = d.split('-').map(Number);
          const lastDay = new Date(y, m, 0).getDate();
          const end = `${d}-${String(lastDay).padStart(2, '0')}`;
          query = query.gte('date', start).lte('date', end);
        } else {
          query = query.eq('date', d);
        }
      } else if (d && typeof d === 'object') {
        if (d.date) query = query.eq('date', d.date);
        if (d.startDate && d.endDate) {
          query = query.gte('date', d.startDate).lte('date', d.endDate);
        } else if (d.startDate) {
          query = query.gte('date', d.startDate);
        } else if (d.endDate) {
          query = query.lte('date', d.endDate);
        }
        if (d.month) {
          const start = `${d.month}-01`;
          const [y, m] = d.month.split('-').map(Number);
          const lastDay = new Date(y, m, 0).getDate();
          const end = `${d.month}-${String(lastDay).padStart(2, '0')}`;
          query = query.gte('date', start).lte('date', end);
        }
      }

      query = query.order('date', { ascending: false });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching staff attendance from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const upsertStaffAttendanceCheckIn = async (madrasaId = activeMadrasaId, date, records) => {
    let mId = madrasaId;
    let d = date;
    let recs = records;
    if (typeof mId === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(mId) && Array.isArray(d)) {
      recs = d;
      d = mId;
      mId = activeMadrasaId;
    }
    if (!mId) mId = activeMadrasaId;

    const isRemote = isValidUUID(mId);
    const recordsArray = Array.isArray(recs) ? recs : (recs ? [recs] : []);
    if (!recordsArray.length) return [];

    const payload = recordsArray.map(r => {
      const status = r.status || 'present';
      const isPresentOrHalf = status === 'present' || status === 'half_leave';
      return {
        madrasa_id: mId,
        staff_id: r.staff_id || r.staffId || r.id,
        date: r.date || d,
        status: status,
        check_in: (isPresentOrHalf && (r.check_in || r.checkIn)) ? (r.check_in || r.checkIn) : null,
        check_out: (isPresentOrHalf && (r.check_out || r.checkOut)) ? (r.check_out || r.checkOut) : null,
        late_minutes: isPresentOrHalf ? Number(r.late_minutes ?? r.lateMinutes ?? 0) : 0,
        early_leave_minutes: isPresentOrHalf ? Number(r.early_leave_minutes ?? r.earlyLeaveMinutes ?? 0) : 0,
        remarks: r.remarks || null,
        updated_at: new Date().toISOString()
      };
    });

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('staff_attendance')
          .upsert(payload, { onConflict: 'staff_id,date' })
          .select('*, staff(id, name, staff_code, shift_start, shift_end)');

        if (error) throw error;

        // Sync to local cache
        try {
          const cached = loadMadrasaData('hf_staff_attendance_v1', mId) || [];
          const updatedMap = new Map();
          cached.forEach(c => updatedMap.set(`${c.staff_id}_${c.date}`, c));
          (data || []).forEach(row => updatedMap.set(`${row.staff_id}_${row.date}`, row));
          saveMadrasaData('hf_staff_attendance_v1', Array.from(updatedMap.values()), mId);
        } catch (syncErr) {
          console.warn('Failed to sync staff attendance to local cache:', syncErr);
        }

        return data;
      } catch (e) {
        console.error('Supabase upsert staff check-in error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const cached = loadMadrasaData('hf_staff_attendance_v1', mId) || [];
      const updatedMap = new Map();
      cached.forEach(c => updatedMap.set(`${c.staff_id}_${c.date}`, c));

      const newRows = payload.map(r => ({
        id: r.id || `staff_att_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        ...r,
        created_at: new Date().toISOString()
      }));

      newRows.forEach(row => updatedMap.set(`${row.staff_id}_${row.date}`, row));
      const finalArr = Array.from(updatedMap.values());
      saveMadrasaData('hf_staff_attendance_v1', finalArr, mId);
      return newRows;
    }
  };

  const upsertStaffAttendanceCheckOut = async (madrasaId = activeMadrasaId, date, records) => {
    let mId = madrasaId;
    let d = date;
    let recs = records;
    if (typeof mId === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(mId) && Array.isArray(d)) {
      recs = d;
      d = mId;
      mId = activeMadrasaId;
    }
    if (!mId) mId = activeMadrasaId;

    const isRemote = isValidUUID(mId);
    const recordsArray = Array.isArray(recs) ? recs : (recs ? [recs] : []);
    if (!recordsArray.length) return [];

    const payload = recordsArray.map(r => {
      const status = r.status || 'present';
      const isPresentOrHalf = status === 'present' || status === 'half_leave';
      return {
        madrasa_id: mId,
        staff_id: r.staff_id || r.staffId || r.id,
        date: r.date || d,
        status: status,
        check_in: (isPresentOrHalf && (r.check_in || r.checkIn)) ? (r.check_in || r.checkIn) : null,
        check_out: (isPresentOrHalf && (r.check_out || r.checkOut)) ? (r.check_out || r.checkOut) : null,
        late_minutes: isPresentOrHalf ? Number(r.late_minutes ?? r.lateMinutes ?? 0) : 0,
        early_leave_minutes: isPresentOrHalf ? Number(r.early_leave_minutes ?? r.earlyLeaveMinutes ?? 0) : 0,
        remarks: r.remarks || null,
        updated_at: new Date().toISOString()
      };
    });

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('staff_attendance')
          .upsert(payload, { onConflict: 'staff_id,date' })
          .select('*, staff(id, name, staff_code, shift_start, shift_end)');

        if (error) throw error;

        // Sync to local cache
        try {
          const cached = loadMadrasaData('hf_staff_attendance_v1', mId) || [];
          const updatedMap = new Map();
          cached.forEach(c => updatedMap.set(`${c.staff_id}_${c.date}`, c));
          (data || []).forEach(row => updatedMap.set(`${row.staff_id}_${row.date}`, row));
          saveMadrasaData('hf_staff_attendance_v1', Array.from(updatedMap.values()), mId);
        } catch (syncErr) {
          console.warn('Failed to sync staff attendance to local cache:', syncErr);
        }

        return data;
      } catch (e) {
        console.error('Supabase upsert staff check-out error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const cached = loadMadrasaData('hf_staff_attendance_v1', mId) || [];
      const updatedMap = new Map();
      cached.forEach(c => updatedMap.set(`${c.staff_id}_${c.date}`, c));

      const newRows = payload.map(r => ({
        id: r.id || `staff_att_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        ...r,
        created_at: new Date().toISOString()
      }));

      newRows.forEach(row => updatedMap.set(`${row.staff_id}_${row.date}`, row));
      const finalArr = Array.from(updatedMap.values());
      saveMadrasaData('hf_staff_attendance_v1', finalArr, mId);
      return newRows;
    }
  };

  const fetchStaffAttendancePendingDate = async (madrasaId = activeMadrasaId) => {
    const mId = madrasaId || activeMadrasaId;
    if (!isValidUUID(mId)) {
      const local = loadMadrasaData('hf_staff_attendance_v1', mId) || [];
      const pendingRows = local.filter(r => r.status === 'present' && (r.check_in || r.checkIn) && !(r.check_out || r.checkOut));
      if (pendingRows.length > 0) {
        pendingRows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
        return pendingRows[0].date;
      }
      const legacy = loadMadrasaData('hf_records_v1', mId) || {};
      if (legacy.staffAttendanceFlow?.checkInSaved && !legacy.staffAttendanceFlow?.checkOutSaved && legacy.staffAttendanceFlow?.pendingDate) {
        return legacy.staffAttendanceFlow.pendingDate;
      }
      return null;
    }

    try {
      const { data, error } = await supabase
        .from('staff_attendance')
        .select('date')
        .eq('madrasa_id', mId)
        .eq('status', 'present')
        .not('check_in', 'is', null)
        .is('check_out', null)
        .order('date', { ascending: false })
        .limit(1);

      if (error) throw error;
      if (data && data.length > 0 && data[0].date) {
        return data[0].date;
      }
      return null;
    } catch (e) {
      console.error('[MadrasaContext] Error fetching pending staff attendance date from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const fetchExamMiqdarFromSupabase = async (filters = {}, madrasaId = activeMadrasaId) => {
    const mId = madrasaId || activeMadrasaId;
    if (!isValidUUID(mId)) {
      const local = loadMadrasaData('hf_records_v1', mId) || {};
      let miqdar = local.examMiqdar || [];
      if (filters.class_id || filters.classId) {
        const cid = filters.class_id || filters.classId;
        miqdar = miqdar.filter(m => m.classId === cid || m.class_id === cid);
      }
      if (filters.term) {
        miqdar = miqdar.filter(m => m.term === filters.term);
      }
      if (filters.year) {
        miqdar = miqdar.filter(m => String(m.year) === String(filters.year));
      }
      if (filters.student_id || filters.studentId) {
        const sid = filters.student_id || filters.studentId;
        miqdar = miqdar.filter(m => m.student_id === sid || m.studentId === sid || m.regNo === sid);
      }
      return miqdar;
    }

    try {
      let query = supabase
        .from('exam_miqdar')
        .select('*, students(id, name, roll_number, father_name, class_id), classes(id, class_name)')
        .eq('madrasa_id', mId);

      if (filters.class_id || filters.classId) {
        query = query.eq('class_id', filters.class_id || filters.classId);
      }
      if (filters.term) {
        query = query.eq('term', filters.term);
      }
      if (filters.year) {
        query = query.eq('year', parseInt(filters.year));
      }
      if (filters.student_id || filters.studentId) {
        query = query.eq('student_id', filters.student_id || filters.studentId);
      }

      query = query.order('created_at', { ascending: true });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching exam miqdar from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const upsertExamMiqdarToSupabase = async (recordsArray, madrasaId = activeMadrasaId) => {
    const mId = madrasaId || activeMadrasaId;
    const records = Array.isArray(recordsArray) ? recordsArray : [recordsArray];
    if (!records.length) return [];

    const isRemote = isValidUUID(mId);

    const payload = records.map(r => {
      const sp = parseInt(r.start_para ?? r.startPara) || 0;
      const sr = parseInt(r.start_ruku ?? r.startRuku) || 0;
      const ep = parseInt(r.end_para ?? r.endPara) || 0;
      const er = parseInt(r.end_ruku ?? r.endRuku) || 0;
      const targetRuku = r.target_ruku !== undefined ? (parseInt(r.target_ruku) || 0) :
                         (r.targetRuku !== undefined ? (parseInt(r.targetRuku) || 0) :
                         Math.max(0, (ep - sp) * 8 + (er - sr)));

      const classId = r.class_id || r.classId;

      return {
        madrasa_id: mId,
        student_id: r.student_id || r.studentId,
        class_id: isValidUUID(classId) ? classId : null,
        term: r.term || 'first',
        year: parseInt(r.year) || 2025,
        start_para: sp,
        start_ruku: sr,
        end_para: ep,
        end_ruku: er,
        target_ruku: targetRuku,
        updated_at: new Date().toISOString()
      };
    });

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('exam_miqdar')
          .upsert(payload, { onConflict: 'student_id,term,year' })
          .select('*, students(id, name, roll_number, father_name, class_id), classes(id, class_name)');

        if (error) throw error;

        // Sync to local cache
        try {
          const stored = loadMadrasaData('hf_records_v1', mId) || {};
          let localMiqdar = [...(stored.examMiqdar || [])];
          (data || payload).forEach(d => {
            const studentId = d.student_id;
            const regNo = d.students?.roll_number;
            const idx = localMiqdar.findIndex(m =>
              ((studentId && (m.student_id === studentId || m.studentId === studentId)) ||
                (regNo && m.regNo === regNo)) &&
              m.term === d.term &&
              String(m.year) === String(d.year)
            );
            const cachedItem = {
              student_id: d.student_id,
              studentId: d.student_id,
              regNo: d.students?.roll_number || d.regNo || '',
              classId: d.class_id,
              term: d.term,
              year: d.year,
              startPara: d.start_para,
              startRuku: d.start_ruku,
              endPara: d.end_para,
              endRuku: d.end_ruku,
              targetRuku: d.target_ruku
            };
            if (idx >= 0) localMiqdar[idx] = cachedItem;
            else localMiqdar.push(cachedItem);
          });
          stored.examMiqdar = localMiqdar;
          saveMadrasaData('hf_records_v1', stored, mId);
        } catch (syncErr) {
          console.warn('Failed to sync exam_miqdar to local cache:', syncErr);
        }

        return data;
      } catch (e) {
        console.error('Supabase upsertExamMiqdar error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const stored = loadMadrasaData('hf_records_v1', mId) || {};
      let localMiqdar = [...(stored.examMiqdar || [])];
      payload.forEach(d => {
        const studentId = d.student_id;
        const regNo = d.regNo;
        const idx = localMiqdar.findIndex(m =>
          ((studentId && (m.student_id === studentId || m.studentId === studentId)) ||
            (regNo && m.regNo === regNo)) &&
          m.term === d.term &&
          String(m.year) === String(d.year)
        );
        const cachedItem = {
          student_id: d.student_id,
          studentId: d.student_id,
          regNo: d.regNo || '',
          classId: d.class_id,
          term: d.term,
          year: d.year,
          startPara: d.start_para,
          startRuku: d.start_ruku,
          endPara: d.end_para,
          endRuku: d.end_ruku,
          targetRuku: d.target_ruku
        };
        if (idx >= 0) localMiqdar[idx] = cachedItem;
        else localMiqdar.push(cachedItem);
      });
      stored.examMiqdar = localMiqdar;
      saveMadrasaData('hf_records_v1', stored, mId);
      return payload;
    }
  };

  const upsertExamMiqdarSingle = async (recordData, madrasaId = activeMadrasaId) => {
    const res = await upsertExamMiqdarToSupabase([recordData], madrasaId);
    return Array.isArray(res) ? res[0] : res;
  };

  const fetchExamResultsFromSupabase = async (filters = {}, madrasaId = activeMadrasaId) => {
    const mId = madrasaId || activeMadrasaId;
    if (!isValidUUID(mId)) {
      const local = loadMadrasaData('hf_records_v1', mId) || {};
      let results = local.examResults || [];
      if (filters.class_id || filters.classId) {
        const cid = filters.class_id || filters.classId;
        results = results.filter(r => r.classId === cid || r.class_id === cid);
      }
      if (filters.term) {
        results = results.filter(r => r.term === filters.term);
      }
      if (filters.year) {
        results = results.filter(r => String(r.year) === String(filters.year));
      }
      if (filters.student_id || filters.studentId) {
        const sid = filters.student_id || filters.studentId;
        results = results.filter(r => r.student_id === sid || r.studentId === sid || r.regNo === sid);
      }
      return results;
    }

    try {
      let query = supabase
        .from('exam_results')
        .select('*, students(id, name, roll_number, father_name, class_id), classes(id, class_name)')
        .eq('madrasa_id', mId);

      if (filters.class_id || filters.classId) {
        query = query.eq('class_id', filters.class_id || filters.classId);
      }
      if (filters.term) {
        query = query.eq('term', filters.term);
      }
      if (filters.year) {
        query = query.eq('year', parseInt(filters.year));
      }
      if (filters.student_id || filters.studentId) {
        query = query.eq('student_id', filters.student_id || filters.studentId);
      }

      query = query.order('created_at', { ascending: true });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('[MadrasaContext] Error fetching exam results from Supabase:', e);
      throw (e instanceof Error ? e : new Error(e?.message || FETCH_ERROR_URDU));
    }
  };

  const upsertExamResultsToSupabase = async (recordsArray, madrasaId = activeMadrasaId) => {
    const mId = madrasaId || activeMadrasaId;
    const records = Array.isArray(recordsArray) ? recordsArray : [recordsArray];
    if (!records.length) return [];

    const isRemote = isValidUUID(mId);

    const payload = records.map(r => {
      const target = parseInt(r.target_ruku ?? r.targetRuku) || 0;
      const achieved = parseInt(r.achieved_ruku ?? r.achievedRuku) || 0;
      const pct = (r.pct !== null && r.pct !== undefined) ? Number(r.pct) :
                  (target > 0 ? Math.round((achieved / target) * 100) : 0);

      const classId = r.class_id || r.classId;

      return {
        madrasa_id: mId,
        student_id: r.student_id || r.studentId,
        class_id: isValidUUID(classId) ? classId : null,
        term: r.term || 'first',
        year: parseInt(r.year) || 2025,
        target_ruku: target,
        achieved_ruku: achieved,
        pct: pct,
        updated_at: new Date().toISOString()
      };
    });

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('exam_results')
          .upsert(payload, { onConflict: 'student_id,term,year' })
          .select('*, students(id, name, roll_number, father_name, class_id), classes(id, class_name)');

        if (error) throw error;

        // Sync to local cache
        try {
          const stored = loadMadrasaData('hf_records_v1', mId) || {};
          let localResults = [...(stored.examResults || [])];
          (data || payload).forEach(d => {
            const studentId = d.student_id;
            const regNo = d.students?.roll_number;
            const idx = localResults.findIndex(e =>
              ((studentId && (e.student_id === studentId || e.studentId === studentId)) ||
                (regNo && e.regNo === regNo)) &&
              e.term === d.term &&
              String(e.year) === String(d.year)
            );
            const cachedItem = {
              student_id: d.student_id,
              studentId: d.student_id,
              regNo: d.students?.roll_number || d.regNo || '',
              studentName: d.students?.name || d.studentName || '',
              classId: d.class_id,
              classNm: d.classes?.class_name || d.classNm || '',
              term: d.term,
              year: d.year,
              targetRuku: d.target_ruku,
              achievedRuku: d.achieved_ruku,
              pct: d.pct
            };
            if (idx >= 0) localResults[idx] = cachedItem;
            else localResults.push(cachedItem);
          });
          stored.examResults = localResults;
          saveMadrasaData('hf_records_v1', stored, mId);
        } catch (syncErr) {
          console.warn('Failed to sync exam_results to local cache:', syncErr);
        }

        return data;
      } catch (e) {
        console.error('Supabase upsertExamResults error:', e.message || e);
        throw new Error(e.message || FETCH_ERROR_URDU);
      }
    } else {
      // Local fallback
      const stored = loadMadrasaData('hf_records_v1', mId) || {};
      let localResults = [...(stored.examResults || [])];
      payload.forEach(d => {
        const studentId = d.student_id;
        const regNo = d.regNo;
        const idx = localResults.findIndex(e =>
          ((studentId && (e.student_id === studentId || e.studentId === studentId)) ||
            (regNo && e.regNo === regNo)) &&
          e.term === d.term &&
          String(e.year) === String(d.year)
        );
        const cachedItem = {
          student_id: d.student_id,
          studentId: d.student_id,
          regNo: d.regNo || '',
          studentName: d.studentName || '',
          classId: d.class_id,
          classNm: d.classNm || '',
          term: d.term,
          year: d.year,
          targetRuku: d.target_ruku,
          achievedRuku: d.achieved_ruku,
          pct: d.pct
        };
        if (idx >= 0) localResults[idx] = cachedItem;
        else localResults.push(cachedItem);
      });
      stored.examResults = localResults;
      saveMadrasaData('hf_records_v1', stored, mId);
      return payload;
    }
  };

  const fetchDailyAcademicRecordsFromSupabase = async (filters = {}, madrasaId = activeMadrasaId) => {
    if (!isValidUUID(madrasaId)) {
      const localCustom = loadMadrasaData('hf_daily_academic_records_v1', madrasaId) || [];
      let filtered = localCustom;
      if (filters.date) filtered = filtered.filter(r => r.date === filters.date);
      if (filters.classId) filtered = filtered.filter(r => r.class_id === filters.classId);
      if (filters.studentId) filtered = filtered.filter(r => r.student_id === filters.studentId);
      if (filters.startDate && filters.endDate) {
        filtered = filtered.filter(r => r.date >= filters.startDate && r.date <= filters.endDate);
      }
      return filtered;
    }

    try {
      let query = supabase
        .from('daily_academic_records')
        .select('*, students(id, name, roll_number, father_name, class_id)')
        .eq('madrasa_id', madrasaId);

      if (filters.date) {
        query = query.eq('date', filters.date);
      }
      if (filters.classId) {
        query = query.eq('class_id', filters.classId);
      }
      if (filters.studentId) {
        query = query.eq('student_id', filters.studentId);
      }
      if (filters.startDate && filters.endDate) {
        query = query.gte('date', filters.startDate).lte('date', filters.endDate);
      }

      query = query.order('created_at', { ascending: true });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.warn('[MadrasaContext] Error fetching daily academic records from Supabase:', e);
      const localCustom = loadMadrasaData('hf_daily_academic_records_v1', madrasaId) || [];
      let filtered = localCustom;
      if (filters.date) filtered = filtered.filter(r => r.date === filters.date);
      if (filters.classId) filtered = filtered.filter(r => r.class_id === filters.classId);
      if (filters.studentId) filtered = filtered.filter(r => r.student_id === filters.studentId);
      if (filters.startDate && filters.endDate) {
        filtered = filtered.filter(r => r.date >= filters.startDate && r.date <= filters.endDate);
      }
      return filtered;
    }
  };

  const saveDailyAcademicRecordsToSupabase = async (recordsArray, madrasaId = activeMadrasaId) => {
    const isRemote = isValidUUID(madrasaId);
    const records = Array.isArray(recordsArray) ? recordsArray : [recordsArray];
    if (!records.length) return [];

    const payload = records.map(r => ({
      madrasa_id: madrasaId,
      student_id: r.student_id || r.studentUuid,
      class_id: r.class_id || r.classId || null,
      date: r.date,
      sabaq: Boolean(r.sabaq),
      sabqi: Boolean(r.sabqi),
      manzil: Boolean(r.manzil),
      manzil_para: r.manzil_para ? Number(r.manzil_para) : null,
      manzil_amount: r.manzil_amount || null,
      sami_name: r.sami_name || null,
      kaifiyat_checked: Boolean(r.kaifiyat_checked),
      kaifiyat_text: r.kaifiyat_text || null,
      mutalaah: Boolean(r.mutalaah),
      updated_at: new Date().toISOString()
    }));

    if (isRemote) {
      try {
        const { data, error } = await supabase
          .from('daily_academic_records')
          .upsert(payload, { onConflict: 'student_id,date' })
          .select('*, students(id, name, roll_number, father_name, class_id)');

        if (error) throw error;

        try {
          const cached = loadMadrasaData('hf_daily_academic_records_v1', madrasaId) || [];
          const updatedMap = new Map();
          cached.forEach(c => updatedMap.set(`${c.student_id}_${c.date}`, c));
          (data || payload).forEach(d => updatedMap.set(`${d.student_id}_${d.date}`, d));
          saveMadrasaData('hf_daily_academic_records_v1', Array.from(updatedMap.values()), madrasaId);
        } catch (syncErr) {
          console.warn('Failed to sync daily academic records to local cache:', syncErr);
        }

        return data;
      } catch (e) {
        console.warn('Supabase save daily academic records error, fallback to local:', e.message || e);
        const cached = loadMadrasaData('hf_daily_academic_records_v1', madrasaId) || [];
        const updatedMap = new Map();
        cached.forEach(c => updatedMap.set(`${c.student_id}_${c.date}`, c));
        payload.forEach(d => updatedMap.set(`${d.student_id}_${d.date}`, { ...d, id: d.id || `local_${Date.now()}_${Math.random()}` }));
        const merged = Array.from(updatedMap.values());
        saveMadrasaData('hf_daily_academic_records_v1', merged, madrasaId);
        return merged;
      }
    } else {
      const cached = loadMadrasaData('hf_daily_academic_records_v1', madrasaId) || [];
      const updatedMap = new Map();
      cached.forEach(c => updatedMap.set(`${c.student_id}_${c.date}`, c));
      payload.forEach(d => updatedMap.set(`${d.student_id}_${d.date}`, { ...d, id: d.id || `local_${Date.now()}_${Math.random()}` }));
      const merged = Array.from(updatedMap.values());
      saveMadrasaData('hf_daily_academic_records_v1', merged, madrasaId);
      return merged;
    }
  };

  return (
    <MadrasaContext.Provider value={{
      madrasas,
      activeMadrasaId,
      activeMadrasa,
      planName: activeMadrasa?.plan_name || 'free_maktab',
      maxStudents: Number(activeMadrasa?.max_students || 50),
      planDetails: getPlanDetails(activeMadrasa?.plan_name, activeMadrasa?.max_students),
      activeStudentsCount,
      fetchActiveStudentsCount,
      checkStudentQuota,
      activeLogo,
      logos,
      uploadLogo,
      removeLogo,
      refreshMadrasa: () => fetchActiveMadrasa(activeMadrasaId),
      madrasaLoading,
      madrasaError,
      getStorageKey,
      loadMadrasaData,
      saveMadrasaData,
      fetchStudentsFromSupabase,
      fetchHifzRecordsFromSupabase,
      fetchFeesFromSupabase,
      addFeeToSupabase,
      pendingSyncCount,
      flushOfflineQueue: () => flushQueue(supabase),
      fetchClassesFromSupabase,
      classesList,
      setClassesList,
      seedDefaultClassesForMadrasa,
      addClassToSupabase,
      updateClassInSupabase,
      deleteClassFromSupabase,
      deleteStudentFromSupabase,
      addStudentToSupabase,
      addBulkStudentsToSupabase,
      updateStudentInSupabase,
      withdrawStudentInSupabase,
      fetchHifzHalfYearRecordsFromSupabase,
      saveHifzHalfYearRecordToSupabase,
      deleteHifzHalfYearRecordFromSupabase,
      updateStudentHifzStartDate,
      fetchStudentAttendanceFromSupabase,
      saveStudentAttendanceToSupabase,
      fetchStaffFromSupabase,
      addStaffToSupabase,
      updateStaffInSupabase,
      deleteStaffFromSupabase,
      fetchStaffAttendanceFromSupabase,
      upsertStaffAttendanceCheckIn,
      upsertStaffAttendanceCheckOut,
      fetchStaffAttendancePendingDate,
      fetchExamMiqdarFromSupabase,
      upsertExamMiqdarToSupabase,
      upsertExamMiqdarSingle,
      fetchExamResultsFromSupabase,
      upsertExamResultsToSupabase,
      fetchMonthlyEvaluationsFromSupabase,
      saveMonthlyEvaluationToSupabase,
      deleteMonthlyEvaluationFromSupabase,
      fetchMonthlyLiteracyFromSupabase,
      saveMonthlyLiteracyToSupabase,
      deleteMonthlyLiteracyFromSupabase,
      syncMonthlyLiteracyToHifzRecords,
      syncDailyAttendanceToHifzRecords,
      fetchStudentParaRecordFromSupabase,
      saveStudentParaRecordToSupabase,
      fetchHifzCompletionFormsFromSupabase,
      fetchHifzCompletionFormForStudent,
      saveHifzCompletionFormToSupabase,
      deleteHifzCompletionFormFromSupabase,
      fetchDailyAcademicRecordsFromSupabase,
      saveDailyAcademicRecordsToSupabase,
      isMadrasaDisabled: activeMadrasa?.status === 'disabled'
    }}>
      {children}
    </MadrasaContext.Provider>
  );
}

export function useMadrasa() {
  const context = useContext(MadrasaContext);
  if (!context) {
    return {};
  }
  return context;
}
