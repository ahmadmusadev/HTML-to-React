import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Staff from './Staff';
import { supabase } from '../lib/supabaseClient';
import * as MadrasaContextModule from '../context/MadrasaContext';
import * as AuthContextModule from '../context/AuthContext';

const VALID_UUID = '11111111-1111-1111-1111-111111111111';
const TEACHER_LIMIT_MESSAGE =
  'آپ کے پلان میں اساتذہ کے لاگ ان کی حد (2) مکمل ہو چکی ہے۔ مزید استاد شامل کرنے کے لیے پلان اپ گریڈ فرمائیں۔';

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    functions: {
      invoke: vi.fn()
    },
    from: vi.fn()
  },
  isValidUUID: (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}));

describe('Staff Teacher Account Seat Limit Message', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      role: 'admin',
      user: { id: 'user-1' },
      profile: { madrasa_id: VALID_UUID }
    });

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: VALID_UUID,
      fetchStaffFromSupabase: vi.fn().mockResolvedValue([]),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([]),
      addStaffToSupabase: vi.fn(),
      updateStaffInSupabase: vi.fn(),
      deleteStaffFromSupabase: vi.fn(),
      classesList: [],
      setClassesList: vi.fn()
    });
  });

  it('shows the exact teacher seat limit message returned by the edge function response', async () => {
    supabase.functions.invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          json: async () => ({ error: TEACHER_LIMIT_MESSAGE }),
          clone() {
            return this;
          }
        }
      }
    });

    render(<Staff />);

    fireEvent.click(screen.getByText('استاد کا لاگ ان اکاؤنٹ بنائیں'));

    fireEvent.change(screen.getByPlaceholderText('مثال: قاری بلال احمد'), {
      target: { value: 'قاری بلال احمد' }
    });
    fireEvent.change(screen.getByPlaceholderText('مثال: teacher@madrasa.com'), {
      target: { value: 'teacher@madrasa.com' }
    });
    fireEvent.click(screen.getByText('اکاؤنٹ بنائیں'));

    await waitFor(() => {
      expect(screen.getByText(TEACHER_LIMIT_MESSAGE)).toBeInTheDocument();
    });

    expect(supabase.functions.invoke).toHaveBeenCalledWith(
      'create-account-invite',
      expect.objectContaining({
        body: expect.objectContaining({
          email: 'teacher@madrasa.com',
          fullName: 'قاری بلال احمد',
          role: 'teacher',
          madrasaId: VALID_UUID
        })
      })
    );
    expect(screen.queryByText('اکاؤنٹ بنانے میں مسئلہ پیش آیا۔')).not.toBeInTheDocument();
    expect(screen.queryByText(/Edge Function returned/)).not.toBeInTheDocument();
  });
});
