import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TeacherAccountsList from './TeacherAccountsList';
import { supabase } from '../lib/supabaseClient';

vi.mock('../lib/supabaseClient', () => ({ supabase: { rpc: vi.fn(), functions: { invoke: vi.fn() } } }));

describe('TeacherAccountsList', () => {
  beforeEach(() => {
    supabase.rpc.mockReset();
    supabase.functions.invoke.mockReset();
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

  const openConfirm = async () => {
    supabase.rpc.mockResolvedValue({
      data: [{ id: 'a1', full_name: 'قاری احمد', email: 't@example.com', phone: null, created_at: null }],
      error: null
    });
    render(<TeacherAccountsList madrasaId="m1" />);
    fireEvent.click(await screen.findByText('نیا پاس ورڈ بنائیں'));
  };

  it('asks for confirmation, then shows the new password once', async () => {
    supabase.functions.invoke.mockResolvedValue({ data: { password: 'Abc#2345xyz9' }, error: null });
    await openConfirm();
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('ہاں، بنائیں'));
    expect(await screen.findByText('Abc#2345xyz9')).toBeInTheDocument();
    expect(supabase.functions.invoke).toHaveBeenCalledWith('reset-teacher-password', { body: { teacherId: 'a1' } });
    fireEvent.click(screen.getByText('بند کریں'));
    expect(screen.queryByText('Abc#2345xyz9')).not.toBeInTheDocument();
  });

  it('shows an Urdu message when the server function cannot be reached', async () => {
    supabase.functions.invoke.mockResolvedValue({ data: null, error: new Error('Failed to send a request') });
    await openConfirm();
    fireEvent.click(screen.getByText('ہاں، بنائیں'));
    expect(await screen.findByText('پاس ورڈ تبدیل نہیں ہو سکا۔ دوبارہ کوشش کریں۔')).toBeInTheDocument();
  });

  it('closes an account after confirmation and can offer to reopen it', async () => {
    supabase.rpc.mockResolvedValue({
      data: [{ id: 'a1', full_name: 'قاری احمد', email: 't@example.com', phone: null, created_at: null, is_disabled: false }],
      error: null
    });
    supabase.functions.invoke.mockResolvedValue({ data: { success: true }, error: null });
    render(<TeacherAccountsList madrasaId="m1" />);
    fireEvent.click(await screen.findByText('اکاؤنٹ بند کریں'));
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('ہاں، بند کریں'));
    expect(await screen.findByText('دوبارہ کھولیں')).toBeInTheDocument();
    expect(screen.getByText('اکاؤنٹ بند ہے')).toBeInTheDocument();
    expect(screen.queryByText('نیا پاس ورڈ بنائیں')).not.toBeInTheDocument();
    expect(supabase.functions.invoke).toHaveBeenCalledWith('set-teacher-access', { body: { teacherId: 'a1', disabled: true } });
  });
});
