import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TeacherAccountsList from './TeacherAccountsList';
import { supabase } from '../lib/supabaseClient';

vi.mock('../lib/supabaseClient', () => ({ supabase: { rpc: vi.fn() } }));

describe('TeacherAccountsList', () => {
  beforeEach(() => {
    supabase.rpc.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('lists teacher accounts for the madrasa', async () => {
    supabase.rpc.mockResolvedValue({
      data: [{ id: '1', full_name: 'قاری احمد', email: 't@example.com', phone: null, created_at: '2026-12-01T00:00:00Z' }],
      error: null
    });
    render(<TeacherAccountsList madrasaId="m1" />);
    expect(await screen.findByText('t@example.com')).toBeInTheDocument();
    expect(screen.getByText('استادوں کے لاگ ان اکاؤنٹ (1)')).toBeInTheDocument();
    expect(supabase.rpc).toHaveBeenCalledWith('list_teacher_accounts', { p_madrasa_id: 'm1' });
  });

  it('shows an Urdu message when there are no accounts', async () => {
    supabase.rpc.mockResolvedValue({ data: [], error: null });
    render(<TeacherAccountsList madrasaId="m1" />);
    expect(await screen.findByText('ابھی کسی استاد کا لاگ ان اکاؤنٹ نہیں بنا۔')).toBeInTheDocument();
  });

  it('shows an Urdu error when loading fails', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { message: 'missing function' } });
    render(<TeacherAccountsList madrasaId="m1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('فہرست حاصل نہیں ہو سکی');
  });
});
