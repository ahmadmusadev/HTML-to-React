import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import Admissions from './Admissions';
import * as MadrasaContextModule from '../context/MadrasaContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

describe('Admissions Quota Seat Count', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: '11111111-1111-1111-1111-111111111111',
      activeMadrasa: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'جامعہ حفظ',
        plan_name: 'free_maktab',
        max_students: 50
      },
      madrasas: [{ id: '11111111-1111-1111-1111-111111111111', name: 'جامعہ حفظ' }],
      maxStudents: 50,
      planName: 'free_maktab',
      planDetails: { name: 'ابتدائی / مکتب پلان (مفت)', maxStudents: 50 },
      activeStudentsCount: 2,
      fetchActiveStudentsCount: vi.fn().mockResolvedValue(2),
      checkStudentQuota: vi.fn().mockResolvedValue({ allowed: true, currentCount: 2, maxStudents: 50, remaining: 48 }),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([
        { id: 'c1', name: 'حفظ اول', class_name: 'حفظ اول', teacher: 'استاد احمد' }
      ]),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([
        { id: 's1', roll_number: '01', name: 'زید', class_id: 'c1', status: 'active' },
        { id: 's2', roll_number: '02', name: 'عمر', class_id: 'c1', status: 'active' },
        { id: 's3', roll_number: '03', name: 'حافظ بلال', class_id: 'c1', status: 'graduated' },
        { id: 's4', roll_number: '04', name: 'خارج طالب', class_id: 'c1', status: 'left' },
        { id: 's5', roll_number: '05', name: 'روانگی طالب', class_id: 'c1', status: 'withdrawn' }
      ]),
      seedDefaultClassesForMadrasa: vi.fn().mockResolvedValue([]),
      addClassToSupabase: vi.fn(),
      updateClassInSupabase: vi.fn(),
      deleteClassFromSupabase: vi.fn(),
      deleteStudentFromSupabase: vi.fn(),
      addStudentToSupabase: vi.fn(),
      updateStudentInSupabase: vi.fn(),
      withdrawStudentInSupabase: vi.fn()
    });
  });

  it('shows used and remaining seats excluding graduated, left and withdrawn students', async () => {
    render(<Admissions />);

    await waitFor(() => {
      expect(screen.getByText('2 / 50')).toBeInTheDocument();
      expect(screen.getByText('48 نشستیں دستیاب')).toBeInTheDocument();
    });
  });
});
