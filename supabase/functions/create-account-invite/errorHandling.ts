export const GENERIC_PROFILE_UPSERT_ERROR =
  'اکاؤنٹ بنانے کے بعد پروفائل کو محفوظ کرنے میں خرابی پیش آئی، براہ کرم دوبارہ کوشش کریں۔';

export const GENERIC_CREATE_ACCOUNT_ERROR = 'اکاؤنٹ بنانے میں مسئلہ پیش آیا۔';

export const GENERIC_MADRASA_CREATE_ERROR = 'مدرسہ بنانے میں مسئلہ پیش آیا۔';

const TEACHER_SEAT_LIMIT_PATTERN =
  /آپ کے پلان میں اساتذہ کے لاگ ان کی حد \(\d+\) مکمل ہو چکی ہے۔ مزید استاد شامل کرنے کے لیے پلان اپ گریڈ فرمائیں۔/;

/**
 * Extracts the exact Urdu message raised by public.check_madrasa_teacher_quota().
 * Any other database/server text is treated as a raw technical error.
 */
export function extractTeacherSeatLimitMessage(rawMessage) {
  if (typeof rawMessage !== 'string') return null;
  const match = rawMessage.match(TEACHER_SEAT_LIMIT_PATTERN);
  return match ? match[0] : null;
}

export function resolveProfileUpsertError(rawMessage) {
  const teacherSeatLimitMessage = extractTeacherSeatLimitMessage(rawMessage);
  if (teacherSeatLimitMessage) {
    return {
      error: teacherSeatLimitMessage,
      status: 400,
      isTeacherSeatLimit: true,
    };
  }
  return {
    error: GENERIC_PROFILE_UPSERT_ERROR,
    status: 500,
    isTeacherSeatLimit: false,
  };
}

export function resolveCreateAccountError(rawMessage) {
  const teacherSeatLimitMessage = extractTeacherSeatLimitMessage(rawMessage);
  if (teacherSeatLimitMessage) {
    return teacherSeatLimitMessage;
  }
  const errMsg = (rawMessage || '').toLowerCase();
  if (
    errMsg.includes('already been registered') ||
    errMsg.includes('already registered') ||
    errMsg.includes('already exists')
  ) {
    return 'یہ ای میل ایڈریس پہلے سے سسٹم میں رجسٹرڈ ہے۔';
  }
  return GENERIC_CREATE_ACCOUNT_ERROR;
}

/**
 * Rolls back a created auth user and (optionally) a newly created madrasa.
 * Deleting the auth user cascades to public.profiles, so no orphaned profile remains.
 */
export async function rollbackCreatedUserAndMadrasa(supabaseAdmin, { userId, madrasaId = null }) {
  let userRollbackFailed = false;

  if (userId) {
    try {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (error) {
        userRollbackFailed = true;
        console.error('Failed to rollback created auth user:', error);
      }
    } catch (deleteErr) {
      userRollbackFailed = true;
      console.error('Failed to rollback created auth user:', deleteErr);
    }
  }

  if (madrasaId) {
    try {
      const { error } = await supabaseAdmin.from('madrasas').delete().eq('id', madrasaId);
      if (error) {
        console.error('Failed to rollback created madrasa:', error);
      }
    } catch (madrasaDeleteErr) {
      console.error('Failed to rollback created madrasa:', madrasaDeleteErr);
    }
  }

  return { userRollbackFailed };
}
