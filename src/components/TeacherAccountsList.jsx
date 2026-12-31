import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { extractEdgeFunctionError } from '../utils/accountInviteValidation';
import './TeacherAccountsList.css';

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en-GB') : '—';
};

export default function TeacherAccountsList({ madrasaId, refreshKey }) {
  const [accounts, setAccounts] = useState([]);
  const [status, setStatus] = useState('loading');
  // One account at a time: { id, step: 'confirm' | 'busy' | 'done' | 'error', password, message, copied }
  const [reset, setReset] = useState(null);
  // Closing or reopening: { id, step: 'confirm' | 'busy' | 'error', message }
  const [access, setAccess] = useState(null);

  useEffect(() => {
    let active = true;
    setReset(null);
    setAccess(null);
    setStatus('loading');
    setAccounts([]);
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('list_teacher_accounts', {
          p_madrasa_id: madrasaId || null
        });
        if (error) throw error;
        if (!active) return;
        setAccounts(data || []);
        setStatus('ready');
      } catch (err) {
        console.error('[Staff] Error fetching teacher accounts:', err);
        if (active) setStatus('error');
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [madrasaId, refreshKey]);

  const resetPassword = async (id) => {
    setReset({ id, step: 'busy' });
    try {
      const { data, error } = await supabase.functions.invoke('reset-teacher-password', {
        body: { teacherId: id }
      });
      if (error) throw new Error(await extractEdgeFunctionError(error));
      if (!data?.password) throw new Error(data?.error || '');
      setReset({ id, step: 'done', password: data.password });
    } catch (err) {
      console.error('[Staff] Error resetting teacher password:', err);
      // Server messages are Urdu; anything else (network, missing function) is replaced.
      const message = /[\u0600-\u06FF]/.test(err.message)
        ? err.message
        : 'پاس ورڈ تبدیل نہیں ہو سکا۔ دوبارہ کوشش کریں۔';
      setReset({ id, step: 'error', message });
    }
  };

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(reset.password);
      setReset((prev) => ({ ...prev, copied: true }));
    } catch {
      setReset((prev) => ({ ...prev, message: 'کاپی نہیں ہو سکا۔ پاس ورڈ ہاتھ سے لکھ لیں۔' }));
    }
  };

  const renderReset = (account) => {
    const current = reset?.id === account.id ? reset : null;
    const locked = reset?.step === 'busy' || (reset?.step === 'done' && !current);
    return (
      <div className="teacher-accounts-reset">
        {current?.step === 'confirm' && (
          <>
            <p>پرانا پاس ورڈ ختم ہو جائے گا۔ کیا آپ نیا پاس ورڈ بنانا چاہتے ہیں؟</p>
            <button type="button" className="primary" onClick={() => resetPassword(account.id)}>ہاں، بنائیں</button>
            <button type="button" onClick={() => setReset(null)}>منسوخ</button>
          </>
        )}
        {current?.step === 'done' && (
          <>
            <p role="status">نیا پاس ورڈ ابھی کاپی کر لیں، یہ دوبارہ نہیں دکھایا جائے گا۔</p>
            <code dir="ltr">{current.password}</code>
            <button type="button" className="primary" onClick={copyPassword}>
              {current.copied ? 'کاپی ہو گیا' : 'کاپی کریں'}
            </button>
            <button type="button" onClick={() => setReset(null)}>بند کریں</button>
            {current.message && <p role="alert">{current.message}</p>}
          </>
        )}
        {current?.step !== 'confirm' && current?.step !== 'done' && (
          <button
            type="button"
            disabled={locked || current?.step === 'busy'}
            onClick={() => setReset({ id: account.id, step: 'confirm' })}
          >
            {current?.step === 'busy' ? 'بن رہا ہے...' : 'نیا پاس ورڈ بنائیں'}
          </button>
        )}
        {current?.step === 'error' && <p role="alert">{current.message}</p>}
      </div>
    );
  };

  const changeAccess = async (id, disabled) => {
    setAccess({ id, step: 'busy' });
    try {
      const { data, error } = await supabase.functions.invoke('set-teacher-access', {
        body: { teacherId: id, disabled }
      });
      if (error) throw new Error(await extractEdgeFunctionError(error));
      if (!data?.success) throw new Error(data?.error || '');
      setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, is_disabled: disabled } : a)));
      setAccess(null);
    } catch (err) {
      console.error('[Staff] Error changing teacher access:', err);
      const message = /[\u0600-\u06FF]/.test(err.message)
        ? err.message
        : 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔';
      setAccess({ id, step: 'error', message });
    }
  };

  const renderAccess = (account) => {
    const current = access?.id === account.id ? access : null;
    const close = !account.is_disabled;
    return (
      <div className="teacher-accounts-reset">
        {current?.step === 'confirm' ? (
          <>
            <p>
              {close
                ? 'استاد لاگ ان نہیں کر سکے گا۔ پرانا ریکارڈ محفوظ رہے گا۔ کیا اکاؤنٹ بند کریں؟'
                : 'استاد دوبارہ لاگ ان کر سکے گا۔ کیا اکاؤنٹ کھولیں؟'}
            </p>
            <button type="button" className="primary" onClick={() => changeAccess(account.id, close)}>
              {close ? 'ہاں، بند کریں' : 'ہاں، کھولیں'}
            </button>
            <button type="button" onClick={() => setAccess(null)}>منسوخ</button>
          </>
        ) : (
          <button
            type="button"
            disabled={access?.step === 'busy'}
            onClick={() => setAccess({ id: account.id, step: 'confirm' })}
          >
            {current?.step === 'busy' ? 'محفوظ ہو رہا ہے...' : close ? 'اکاؤنٹ بند کریں' : 'دوبارہ کھولیں'}
          </button>
        )}
        {current?.step === 'error' && <p role="alert">{current.message}</p>}
      </div>
    );
  };

  return (
    <details className="teacher-accounts" dir="rtl">
      <summary>
        استادوں کے لاگ ان اکاؤنٹ{status === 'ready' ? ` (${accounts.length})` : ''}
      </summary>
      {status === 'loading' && <p className="teacher-accounts-note">فہرست لوڈ ہو رہی ہے...</p>}
      {status === 'error' && (
        <p className="teacher-accounts-note" role="alert">
          اکاؤنٹ کی فہرست حاصل نہیں ہو سکی۔ براہ کرم دوبارہ کوشش کریں۔
        </p>
      )}
      {status === 'ready' && accounts.length === 0 && (
        <p className="teacher-accounts-note">ابھی کسی استاد کا لاگ ان اکاؤنٹ نہیں بنا۔</p>
      )}
      {status === 'ready' && accounts.length > 0 && (
        <ul>
          {accounts.map((account) => (
            <li key={account.id}>
              <strong>{account.full_name}</strong>
              {account.is_disabled && <span className="teacher-accounts-closed">اکاؤنٹ بند ہے</span>}
              <dl>
                <dt>ای میل</dt>
                <dd><bdi dir="ltr">{account.email}</bdi></dd>
                <dt>فون</dt>
                <dd><bdi dir="ltr">{account.phone || '—'}</bdi></dd>
                <dt>بننے کی تاریخ</dt>
                <dd><bdi dir="ltr">{formatDate(account.created_at)}</bdi></dd>
              </dl>
              {!account.is_disabled && renderReset(account)}
              {renderAccess(account)}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
