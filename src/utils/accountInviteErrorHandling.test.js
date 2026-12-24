import { describe, it, expect, vi } from 'vitest';
import {
  GENERIC_PROFILE_UPSERT_ERROR,
  GENERIC_CREATE_ACCOUNT_ERROR,
  extractTeacherSeatLimitMessage,
  resolveProfileUpsertError,
  resolveCreateAccountError,
  rollbackCreatedUserAndMadrasa
} from '../../supabase/functions/create-account-invite/errorHandling.ts';

const TEACHER_LIMIT_2 =
  'آپ کے پلان میں اساتذہ کے لاگ ان کی حد (2) مکمل ہو چکی ہے۔ مزید استاد شامل کرنے کے لیے پلان اپ گریڈ فرمائیں۔';

describe('create-account-invite error handling', () => {
  it('extracts the exact teacher seat limit message raised by the database trigger', () => {
    const postgrestError = `ERROR: ${TEACHER_LIMIT_2}`;
    expect(extractTeacherSeatLimitMessage(TEACHER_LIMIT_2)).toBe(TEACHER_LIMIT_2);
    expect(extractTeacherSeatLimitMessage(postgrestError)).toBe(TEACHER_LIMIT_2);
    expect(extractTeacherSeatLimitMessage('duplicate key value violates unique constraint')).toBeNull();
    expect(extractTeacherSeatLimitMessage(null)).toBeNull();
  });

  it('returns the exact teacher limit message as the profile upsert error response', () => {
    const resolved = resolveProfileUpsertError(TEACHER_LIMIT_2);
    expect(resolved.error).toBe(TEACHER_LIMIT_2);
    expect(resolved.isTeacherSeatLimit).toBe(true);
    expect(resolved.status).toBe(400);
  });

  it('never exposes raw technical database errors in the profile upsert response', () => {
    const resolved = resolveProfileUpsertError('column "updated_at" of relation "profiles" does not exist');
    expect(resolved.error).toBe(GENERIC_PROFILE_UPSERT_ERROR);
    expect(resolved.error).not.toContain('updated_at');
    expect(resolved.isTeacherSeatLimit).toBe(false);
    expect(resolved.status).toBe(500);
  });

  it('resolves create-account errors without leaking raw technical messages', () => {
    expect(resolveCreateAccountError(TEACHER_LIMIT_2)).toBe(TEACHER_LIMIT_2);
    expect(resolveCreateAccountError('Database error saving new user')).toBe(GENERIC_CREATE_ACCOUNT_ERROR);
    expect(resolveCreateAccountError('User already registered')).toBe('یہ ای میل ایڈریس پہلے سے سسٹم میں رجسٹرڈ ہے۔');
  });

  it('rolls back the created auth user and newly created madrasa so no half-created account remains', async () => {
    const deleteUser = vi.fn().mockResolvedValue({ error: null });
    const madrasaEq = vi.fn().mockResolvedValue({ error: null });
    const deleteMadrasaRow = vi.fn().mockReturnValue({ eq: madrasaEq });
    const supabaseAdmin = {
      auth: { admin: { deleteUser } },
      from: vi.fn().mockReturnValue({ delete: deleteMadrasaRow })
    };

    const result = await rollbackCreatedUserAndMadrasa(supabaseAdmin, {
      userId: 'created-user-id',
      madrasaId: 'created-madrasa-id'
    });

    expect(result.userRollbackFailed).toBe(false);
    expect(deleteUser).toHaveBeenCalledWith('created-user-id');
    expect(supabaseAdmin.from).toHaveBeenCalledWith('madrasas');
    expect(deleteMadrasaRow).toHaveBeenCalled();
    expect(madrasaEq).toHaveBeenCalledWith('id', 'created-madrasa-id');
  });

  it('reports rollback failure without throwing so the caller can still return an error response', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const supabaseAdmin = {
      auth: { admin: { deleteUser: vi.fn().mockResolvedValue({ error: new Error('delete failed') }) } },
      from: vi.fn()
    };

    const result = await rollbackCreatedUserAndMadrasa(supabaseAdmin, { userId: 'created-user-id' });

    expect(result.userRollbackFailed).toBe(true);
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
