import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import './TeacherAccountsList.css';

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en-GB') : '—';
};

export default function TeacherAccountsList({ madrasaId, refreshKey }) {
  const [accounts, setAccounts] = useState([]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true;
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
              <dl>
                <dt>ای میل</dt>
                <dd><bdi dir="ltr">{account.email}</bdi></dd>
                <dt>فون</dt>
                <dd><bdi dir="ltr">{account.phone || '—'}</bdi></dd>
                <dt>بننے کی تاریخ</dt>
                <dd><bdi dir="ltr">{formatDate(account.created_at)}</bdi></dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
