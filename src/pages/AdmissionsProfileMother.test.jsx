import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Admissions, { mapSupabaseToUi, mapUiToSupabase } from './Admissions';
import * as MadrasaContextModule from '../context/MadrasaContext';

const authState = vi.hoisted(() => ({ role: 'admin' }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: authState.role, loading: false })
}));

const MADRASA_ID = '11111111-1111-1111-1111-111111111111';

const CLASSES = [
  { id: 'cls-1', name: 'حفظِ قرآن — سال اول', class_name: 'حفظِ قرآن — سال اول' }
];

const RAW_STUDENT = {
  id: 'std-1',
  roll_number: '101',
  admission_date: '2024-04-10',
  name: 'محمد ابراہیم',
  father_name: 'محمد شاہد',
  date_of_birth: '2014-05-12',
  class_id: 'cls-1',
  department: 'حفظ',
  status: 'active',
  mother_name: 'عائشہ بی بی',
  mother_cnic: '35202-7654321-2',
  mother_mobile: '0321-7654321',
  mother_whatsapp: '0321-7654321',
  mother_occupation: 'خاتون خانہ'
};

const MOTHER_FIELDS = [
  ['motherName', 'نام', 'عائشہ بی بی'],
  ['motherCnic', 'شناختی کارڈ', '35202-7654321-2'],
  ['motherMobile', 'موبائل نمبر', '0321-7654321'],
  ['motherWhatsapp', 'واٹس ایپ', '0321-7654321'],
  ['motherOcc', 'پیشہ', 'خاتون خانہ']
];

describe('Admissions profile modal - mother information', () => {
  let updateStudentInSupabase;

  beforeEach(() => {
    vi.clearAllMocks();
    authState.role = 'admin';
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);

    updateStudentInSupabase = vi.fn(async (id, payload) => ({
      ...RAW_STUDENT,
      ...payload,
      id
    }));

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: MADRASA_ID,
      activeMadrasa: { id: MADRASA_ID, name: 'جامعہ حفظ القرآن الکریم' },
      activeLogo: '',
      fetchClassesFromSupabase: vi.fn().mockResolvedValue(CLASSES),
      seedDefaultClassesForMadrasa: vi.fn().mockResolvedValue(CLASSES),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([RAW_STUDENT]),
      addClassToSupabase: vi.fn(),
      updateClassInSupabase: vi.fn(),
      deleteClassFromSupabase: vi.fn(),
      addStudentToSupabase: vi.fn(),
      updateStudentInSupabase,
      deleteStudentFromSupabase: vi.fn(),
      withdrawStudentInSupabase: vi.fn(),
      bulkImportStudentsToSupabase: vi.fn()
    });
  });

  const openProfileModal = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'تمام طلباء' }));
    const profileButton = await screen.findByRole('button', { name: 'پروفائل' });
    fireEvent.click(profileButton);
    const heading = await screen.findByRole('heading', { name: 'طالب علم کی پروفائل (ترمیم)' });
    return heading.parentElement;
  };

  it('maps all five mother fields both ways through mapUiToSupabase and mapSupabaseToUi', () => {
    const payload = mapUiToSupabase({
      admRegNo: '101',
      admName: 'محمد ابراہیم',
      admFatherName: 'محمد شاہد',
      motherName: 'فاطمہ بی بی',
      motherCnic: '35202-1111111-9',
      motherMobile: '0333-1111111',
      motherWhatsapp: '0344-2222222',
      motherOcc: 'استاد'
    });

    expect(payload.mother_name).toBe('فاطمہ بی بی');
    expect(payload.mother_cnic).toBe('35202-1111111-9');
    expect(payload.mother_mobile).toBe('0333-1111111');
    expect(payload.mother_whatsapp).toBe('0344-2222222');
    expect(payload.mother_occupation).toBe('استاد');

    const ui = mapSupabaseToUi({
      id: 'std-1',
      name: 'محمد ابراہیم',
      mother_name: 'فاطمہ بی بی',
      mother_cnic: '35202-1111111-9',
      mother_mobile: '0333-1111111',
      mother_whatsapp: '0344-2222222',
      mother_occupation: 'استاد'
    });

    expect(ui.motherName).toBe('فاطمہ بی بی');
    expect(ui.motherCnic).toBe('35202-1111111-9');
    expect(ui.motherMobile).toBe('0333-1111111');
    expect(ui.motherWhatsapp).toBe('0344-2222222');
    expect(ui.motherOcc).toBe('استاد');
  });

  it('renders mother information immediately after father information with all five editable fields and saves/reloads every field', async () => {
    render(<Admissions />);
    const modal = await openProfileModal();

    const sectionHeadings = [...modal.querySelectorAll('h3')].map((el) => el.textContent);
    const fatherIdx = sectionHeadings.indexOf('والد کی معلومات');
    const motherIdx = sectionHeadings.indexOf('والدہ کی معلومات');
    expect(fatherIdx).toBeGreaterThan(-1);
    expect(motherIdx).toBe(fatherIdx + 1);

    for (const [name, label, initialValue] of MOTHER_FIELDS) {
      const input = modal.querySelector(`input[name="${name}"]`);
      expect(input, `Missing input ${name}`).not.toBeNull();
      expect(input.closest('div').querySelector('label').textContent).toBe(label);
      expect(input.value).toBe(initialValue);
      expect(input.readOnly).toBe(false);
      expect(input.disabled).toBe(false);
    }

    const updates = {
      motherName: 'فاطمہ بی بی',
      motherCnic: '35202-1111111-9',
      motherMobile: '0333-1111111',
      motherWhatsapp: '0344-2222222',
      motherOcc: 'استاد'
    };

    for (const [name] of MOTHER_FIELDS) {
      const input = modal.querySelector(`input[name="${name}"]`);
      fireEvent.change(input, { target: { name, value: updates[name] } });
      expect(input.value).toBe(updates[name]);
    }

    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));

    await waitFor(() => expect(updateStudentInSupabase).toHaveBeenCalledTimes(1));
    expect(updateStudentInSupabase).toHaveBeenCalledWith(
      'std-1',
      expect.objectContaining({
        mother_name: 'فاطمہ بی بی',
        mother_cnic: '35202-1111111-9',
        mother_mobile: '0333-1111111',
        mother_whatsapp: '0344-2222222',
        mother_occupation: 'استاد'
      })
    );

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'طالب علم کی پروفائل (ترمیم)' })).toBeNull();
    });

    const reopenedModal = await openProfileModal();
    for (const [name] of MOTHER_FIELDS) {
      const input = reopenedModal.querySelector(`input[name="${name}"]`);
      expect(input.value).toBe(updates[name]);
    }
  });

  it('keeps all mother fields read-only when the current tab is view-only', async () => {
    authState.role = 'teacher';
    render(<Admissions />);
    const modal = await openProfileModal();

    for (const [name, , initialValue] of MOTHER_FIELDS) {
      const input = modal.querySelector(`input[name="${name}"]`);
      expect(input).not.toBeNull();
      expect(input.readOnly).toBe(true);
      expect(input.disabled).toBe(false);
      fireEvent.change(input, { target: { name, value: 'تبدیل شدہ' } });
      expect(input.value).toBe(initialValue);
    }

    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();
    expect(updateStudentInSupabase).not.toHaveBeenCalled();
  });
});
