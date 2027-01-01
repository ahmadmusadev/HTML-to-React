import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import Exams from './Exams';
import * as MadrasaContextModule from '../context/MadrasaContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

const CLASS_ROWS = [
  { id: 'cls-1', name: 'حفظ اول', class_name: 'حفظ اول' },
  { id: 'cls-2', name: 'حفظ دوم', class_name: 'حفظ دوم' }
];

const STUDENT = {
  id: 'std-1',
  roll_number: '101',
  admRegNo: '101',
  name: 'محمد ابراہیم',
  admName: 'محمد ابراہیم',
  father_name: 'محمد شاہد',
  admFatherName: 'محمد شاہد',
  class_id: 'cls-1',
  admClass: 'cls-1',
  isAdmissionProfile: true,
  status: 'active'
};

function buildContext() {
  return {
    activeMadrasaId: 'm-1',
    planName: 'standard_madrasa',
    madrasaLoading: false,
    activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
    classesList: CLASS_ROWS,
    setClassesList: vi.fn(),
    loadMadrasaData: vi.fn(() => ({ records: [STUDENT], classes: CLASS_ROWS })),
    saveMadrasaData: vi.fn(),
    fetchStudentsFromSupabase: vi.fn().mockResolvedValue([STUDENT]),
    fetchClassesFromSupabase: vi.fn().mockResolvedValue(CLASS_ROWS),
    fetchExamMiqdarFromSupabase: vi.fn().mockImplementation((filters = {}) => {
      if (filters && filters.class_id) {
        return Promise.resolve([{
          student_id: STUDENT.id,
          class_id: filters.class_id,
          term: filters.term,
          year: filters.year,
          target_ruku: 100,
          students: { roll_number: '101' },
          classes: { class_name: 'حفظ اول' }
        }]);
      }
      return Promise.resolve([]);
    }),
    upsertExamMiqdarToSupabase: vi.fn().mockResolvedValue([]),
    upsertExamMiqdarSingle: vi.fn().mockResolvedValue({}),
    fetchExamResultsFromSupabase: vi.fn().mockResolvedValue([]),
    upsertExamResultsToSupabase: vi.fn().mockResolvedValue([]),
    fetchMonthlyLiteracyFromSupabase: vi.fn().mockResolvedValue([])
  };
}

async function flushAsync() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('Exams local state save and selection reset behavior', () => {
  let ctx;
  let alertSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = buildContext();
    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue(ctx);
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('keeps records for a different year and term, and updates same term/year in place', async () => {
    render(<Exams />);
    await waitFor(() => expect(ctx.fetchStudentsFromSupabase).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'اندراج کلاس رزلٹ' }));
    fireEvent.change(document.getElementById('reClassSelect'), { target: { value: 'cls-1' } });
    fireEvent.change(document.getElementById('reYear'), { target: { value: '2026' } });

    const loadStudents = () => fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
    const saveResult = async (value) => {
      await waitFor(() => expect(document.querySelector('.re-achieved')).toBeTruthy());
      fireEvent.change(document.querySelector('.re-achieved'), { target: { value } });
      alertSpy.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'رزلٹ محفوظ کریں' }));
      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('رزلٹ محفوظ ہو گیا'));
    };

    loadStudents();
    await saveResult('20');

    fireEvent.change(document.getElementById('reYear'), { target: { value: '2027' } });
    expect(screen.queryByRole('button', { name: 'رزلٹ محفوظ کریں' })).toBeNull();
    loadStudents();
    await saveResult('30');

    fireEvent.change(document.getElementById('reTermSelect'), { target: { value: 'second' } });
    expect(screen.queryByRole('button', { name: 'رزلٹ محفوظ کریں' })).toBeNull();
    loadStudents();
    await saveResult('40');

    await saveResult('45');

    ctx.fetchExamResultsFromSupabase.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
    fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
    fireEvent.change(document.getElementById('crExamYear'), { target: { value: '2027' } });
    fireEvent.change(document.getElementById('crExamTerm'), { target: { value: 'annual' } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));

    await waitFor(() => {
      expect(document.querySelectorAll('#classExamResultArea tbody tr').length).toBe(2);
    });
    const results2027 = document.getElementById('classExamResultArea').textContent;
    expect(results2027).toContain('30');
    expect(results2027).toContain('45');

    fireEvent.change(document.getElementById('crExamYear'), { target: { value: '2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await waitFor(() => {
      expect(document.querySelectorAll('#classExamResultArea tbody tr').length).toBe(1);
    });
    expect(document.getElementById('classExamResultArea').textContent).toContain('20');
  });

  it('keeps miqdar records for a different year and updates same term/year in place', async () => {
    ctx.fetchExamMiqdarFromSupabase.mockResolvedValue([]);
    render(<Exams />);
    await waitFor(() => expect(ctx.fetchStudentsFromSupabase).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'اندراج انفرادی طالب علم' }));
    fireEvent.change(document.getElementById('mqIndId'), { target: { value: '101' } });
    fireEvent.change(document.getElementById('mqIndYear'), { target: { value: '2026' } });

    const search = () => fireEvent.click(screen.getByRole('button', { name: 'تلاش کریں' }));
    const saveMiqdar = async (para, page) => {
      await waitFor(() => expect(document.getElementById('mqIndStartPara')).toBeTruthy());
      fireEvent.change(document.getElementById('mqIndStartPara'), { target: { value: para } });
      fireEvent.change(document.getElementById('mqIndStartRuku'), { target: { value: page } });
      fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
      await waitFor(() => expect(screen.getByText(/محفوظ ہو گیا/)).toBeTruthy());
    };

    search();
    await saveMiqdar('30', '1');

    fireEvent.change(document.getElementById('mqIndYear'), { target: { value: '2027' } });
    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();
    search();
    await saveMiqdar('29', '2');

    fireEvent.change(document.getElementById('mqIndYear'), { target: { value: '2026' } });
    search();
    await waitFor(() => expect(document.getElementById('mqIndStartPara').value).toBe('30'));
    expect(document.getElementById('mqIndStartRuku').value).toBe('1');

    fireEvent.change(document.getElementById('mqIndStartPara'), { target: { value: '28' } });
    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
    await waitFor(() => expect(ctx.upsertExamMiqdarSingle).toHaveBeenLastCalledWith(expect.objectContaining({
      student_id: 'std-1',
      term: 'first',
      year: 2026,
      start_para: 28
    })));

    fireEvent.change(document.getElementById('mqIndYear'), { target: { value: '2027' } });
    search();
    await waitFor(() => expect(document.getElementById('mqIndStartPara').value).toBe('29'));
    expect(document.getElementById('mqIndStartRuku').value).toBe('2');
  });

  it('clears loaded data and removes save buttons when class, term, year or student id changes', async () => {
    render(<Exams />);
    await waitFor(() => expect(ctx.fetchStudentsFromSupabase).toHaveBeenCalled());

    // Miqdar class
    fireEvent.click(screen.getByRole('button', { name: 'اندراج مقدار خواندگی کلاس' }));
    fireEvent.change(document.getElementById('mqClassSelect'), { target: { value: 'cls-1' } });
    fireEvent.change(document.getElementById('mqYear'), { target: { value: '2026' } });
    const loadMiqdarClass = () => fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
    const saveMiqdarClassBtn = 'مقدار خواندگی محفوظ کریں';

    loadMiqdarClass();
    await waitFor(() => expect(screen.getByRole('button', { name: saveMiqdarClassBtn })).toBeTruthy());
    fireEvent.change(document.getElementById('mqTermSelect'), { target: { value: 'second' } });
    expect(screen.queryByRole('button', { name: saveMiqdarClassBtn })).toBeNull();

    loadMiqdarClass();
    await waitFor(() => expect(screen.getByRole('button', { name: saveMiqdarClassBtn })).toBeTruthy());
    fireEvent.change(document.getElementById('mqClassSelect'), { target: { value: 'cls-2' } });
    expect(screen.queryByRole('button', { name: saveMiqdarClassBtn })).toBeNull();

    fireEvent.change(document.getElementById('mqClassSelect'), { target: { value: 'cls-1' } });
    loadMiqdarClass();
    await waitFor(() => expect(screen.getByRole('button', { name: saveMiqdarClassBtn })).toBeTruthy());
    fireEvent.change(document.getElementById('mqYear'), { target: { value: '2030' } });
    expect(screen.queryByRole('button', { name: saveMiqdarClassBtn })).toBeNull();

    // Miqdar individual
    fireEvent.click(screen.getByRole('button', { name: 'اندراج انفرادی طالب علم' }));
    fireEvent.change(document.getElementById('mqIndId'), { target: { value: '101' } });
    const searchIndividual = () => fireEvent.click(screen.getByRole('button', { name: 'تلاش کریں' }));

    searchIndividual();
    await waitFor(() => expect(screen.getByRole('button', { name: 'محفوظ کریں' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
    await waitFor(() => expect(screen.getByText(/محفوظ ہو گیا/)).toBeTruthy());

    fireEvent.change(document.getElementById('mqIndTerm'), { target: { value: 'second' } });
    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();
    expect(screen.queryByText(/محفوظ ہو گیا/)).toBeNull();

    fireEvent.change(document.getElementById('mqIndTerm'), { target: { value: 'first' } });
    searchIndividual();
    await waitFor(() => expect(screen.getByRole('button', { name: 'محفوظ کریں' })).toBeTruthy());
    fireEvent.change(document.getElementById('mqIndYear'), { target: { value: '2028' } });
    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();

    searchIndividual();
    await waitFor(() => expect(screen.getByRole('button', { name: 'محفوظ کریں' })).toBeTruthy());
    fireEvent.change(document.getElementById('mqIndId'), { target: { value: '102' } });
    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();

    // Result entry
    fireEvent.click(screen.getByRole('button', { name: 'اندراج کلاس رزلٹ' }));
    fireEvent.change(document.getElementById('reClassSelect'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'رزلٹ محفوظ کریں' })).toBeTruthy());
    fireEvent.change(document.getElementById('reClassSelect'), { target: { value: 'cls-2' } });
    expect(screen.queryByRole('button', { name: 'رزلٹ محفوظ کریں' })).toBeNull();
  });

  it('ignores a slow earlier result-entry load after the selection changes', async () => {
    let resolveSlowLoad;
    const slowLoad = new Promise((resolve) => { resolveSlowLoad = resolve; });
    ctx.fetchExamResultsFromSupabase = vi.fn((filters = {}) => {
      if (filters && filters.class_id) return slowLoad;
      return Promise.resolve([]);
    });
    MadrasaContextModule.useMadrasa.mockReturnValue(ctx);

    render(<Exams />);
    await waitFor(() => expect(ctx.fetchStudentsFromSupabase).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'اندراج کلاس رزلٹ' }));
    fireEvent.change(document.getElementById('reClassSelect'), { target: { value: 'cls-1' } });
    fireEvent.change(document.getElementById('reYear'), { target: { value: '2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));

    await waitFor(() => expect(ctx.fetchExamResultsFromSupabase).toHaveBeenCalledWith(
      expect.objectContaining({ class_id: 'cls-1', year: 2026 })
    ));

    fireEvent.change(document.getElementById('reYear'), { target: { value: '2027' } });
    await act(async () => {
      resolveSlowLoad([]);
      await slowLoad;
    });
    await flushAsync();

    expect(document.querySelector('.re-achieved')).toBeNull();
    expect(screen.queryByRole('button', { name: 'رزلٹ محفوظ کریں' })).toBeNull();
  });

  it('ignores slow earlier miqdar loads after selection changes', async () => {
    let resolveClassLoad;
    const slowClassLoad = new Promise((resolve) => { resolveClassLoad = resolve; });
    let resolveIndividualLoad;
    const slowIndividualLoad = new Promise((resolve) => { resolveIndividualLoad = resolve; });
    ctx.fetchExamMiqdarFromSupabase = vi.fn((filters = {}) => {
      if (filters && filters.class_id) return slowClassLoad;
      if (filters && filters.student_id) return slowIndividualLoad;
      return Promise.resolve([]);
    });
    MadrasaContextModule.useMadrasa.mockReturnValue(ctx);

    render(<Exams />);
    await waitFor(() => expect(ctx.fetchStudentsFromSupabase).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'اندراج مقدار خواندگی کلاس' }));
    fireEvent.change(document.getElementById('mqClassSelect'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
    await waitFor(() => expect(ctx.fetchExamMiqdarFromSupabase).toHaveBeenCalledWith(
      expect.objectContaining({ class_id: 'cls-1' })
    ));
    fireEvent.change(document.getElementById('mqTermSelect'), { target: { value: 'second' } });
    await act(async () => {
      resolveClassLoad([]);
      await slowClassLoad;
    });
    await flushAsync();
    expect(screen.queryByRole('button', { name: 'مقدار خواندگی محفوظ کریں' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'اندراج انفرادی طالب علم' }));
    fireEvent.change(document.getElementById('mqIndId'), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: 'تلاش کریں' }));
    await waitFor(() => expect(ctx.fetchExamMiqdarFromSupabase).toHaveBeenCalledWith(
      expect.objectContaining({ student_id: 'std-1' })
    ));
    fireEvent.change(document.getElementById('mqIndYear'), { target: { value: '2030' } });
    await act(async () => {
      resolveIndividualLoad([]);
      await slowIndividualLoad;
    });
    await flushAsync();
    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();
  });
});
