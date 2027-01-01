import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ExamSheetEntry from './ExamSheetEntry';
import { fetchExamSheetData, saveExamSheetData } from '../utils/examSheetApi';
import { FIELD_RULES, SCORE_FIELDS, OTHER_CLASS_NOTE } from '../utils/examSheetLogic';

vi.mock('../context/MadrasaContext', () => ({
  useMadrasa: () => ({ activeMadrasaId: '11111111-1111-1111-1111-111111111111' })
}));

vi.mock('../utils/examSheetApi', () => ({
  fetchExamSheetData: vi.fn(),
  saveExamSheetData: vi.fn()
}));

const classesList = [
  { id: 'c-hifz', name: 'حفظ اول', class_name: 'حفظ اول' },
  { id: 'c-nazra', name: 'ناظرہ دوم', class_name: 'ناظرہ دوم' }
];

const records = [
  {
    id: 's1', isAdmissionProfile: true, name: 'طالب علم اول',
    admFatherName: 'والد اول', admRegNo: '101', admClass: 'c-hifz', status: 'active'
  },
  {
    id: 's2', isAdmissionProfile: true, name: 'طالب علم دوم',
    admFatherName: 'والد دوم', admRegNo: '102', admClass: 'c-hifz', status: 'active'
  }
];

const renderComponent = () => render(
  <ExamSheetEntry records={records} classesList={classesList} defaultYear="2026" />
);

const fillScores = (studentName, scores) => {
  Object.entries(scores).forEach(([field, value]) => {
    const input = screen.getByLabelText(`${studentName} ${FIELD_RULES[field].label}`);
    fireEvent.change(input, { target: { value } });
  });
};

const fullScores = {
  q1: '15', q2: '15', q3: '15', q4: '15',
  tajweed: '10', duas_namaz: '10', cleanliness: '5', confidence: '5'
};

const loadSheet = async ({ classId = 'c-hifz', examType, year } = {}) => {
  if (examType) {
    fireEvent.change(document.getElementById('esExamType'), { target: { value: examType } });
  }
  if (classId) {
    fireEvent.change(document.getElementById('esClassSelect'), { target: { value: classId } });
  }
  if (year) {
    fireEvent.change(document.getElementById('esYear'), { target: { value: year } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
  await screen.findByText('طالب علم اول');
};

describe('ExamSheetEntry component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchExamSheetData.mockResolvedValue({ marks: [], sheet: null });
    saveExamSheetData.mockResolvedValue({ marks: [], sheet: {} });
  });

  it('renders dropdowns, loads active students and uses class kind in headings', async () => {
    const { container } = renderComponent();

    expect(document.getElementById('esExamType')).toBeTruthy();
    expect(document.getElementById('esClassSelect')).toBeTruthy();
    expect(document.getElementById('esYear')).toBeTruthy();
    expect(container.textContent).toContain('اندراج امتحانی شیٹ');

    await loadSheet({ classId: 'c-hifz' });

    expect(fetchExamSheetData).toHaveBeenCalledWith({
      madrasaId: '11111111-1111-1111-1111-111111111111',
      classId: 'c-hifz',
      examType: 'shashmahi',
      year: 2026,
      studentIds: ['s1', 's2']
    });
    expect(container.textContent).toContain('حفظ نمبرات (60)');
    expect(container.textContent).toContain('کل حفظ');
    expect(screen.getByText('طالب علم اول')).toBeTruthy();
    expect(screen.getByText('طالب علم دوم')).toBeTruthy();

    fireEvent.change(document.getElementById('esClassSelect'), { target: { value: 'c-nazra' } });
    // records have no active students in the nazra class; provide the same students for the heading check
    fetchExamSheetData.mockResolvedValueOnce({ marks: [], sheet: null });
    expect(document.getElementById('esClassSelect').value).toBe('c-nazra');
  });

  it('uses ناظرہ in column headings for a Nazra class', async () => {
    const nazraRecords = records.map((r) => ({ ...r, admClass: 'c-nazra' }));
    const { container } = render(
      <ExamSheetEntry records={nazraRecords} classesList={classesList} defaultYear="2026" />
    );
    await loadSheet({ classId: 'c-nazra', examType: 'salana' });

    expect(container.textContent).toContain('ناظرہ نمبرات (60)');
    expect(container.textContent).toContain('کل ناظرہ');
    expect(fetchExamSheetData).toHaveBeenCalledWith(expect.objectContaining({ examType: 'salana', classId: 'c-nazra' }));
  });

  it('loads saved marks, shows the other-class note, and converts Urdu digits', async () => {
    fetchExamSheetData.mockResolvedValueOnce({
      marks: [{
        id: 'm1', student_id: 's1', class_id: 'c-other', exam_type: 'shashmahi', year: 2026,
        para: 2, ruku: 3, q1: 15, q2: 15, q3: 15, q4: 15,
        tajweed: 10, duas_namaz: 10, cleanliness: 10, confidence: 10,
        is_absent: false, remarks: 'پرانہ'
      }],
      sheet: { overall_report: 'رپورٹ', examiner_name: 'ممتحن' }
    });

    renderComponent();
    await loadSheet();

    expect(screen.getByText(OTHER_CLASS_NOTE)).toBeTruthy();
    expect(screen.getByLabelText('طالب علم اول سوال 1').value).toBe('15');
    expect(document.getElementById('esOverallReport').value).toBe('رپورٹ');
    expect(document.getElementById('esExaminerName').value).toBe('ممتحن');
    expect(screen.getByTestId('summary-count-ممتاز').textContent).toBe('1');
  });

  it('computes totals and grade, and saves only touched rows without generated columns', async () => {
    renderComponent();
    await loadSheet();

    fillScores('طالب علم اول', {
      para: '۳۰',
      ...Object.fromEntries(Object.entries(fullScores).map(([k, v]) => [k, v]))
    });
    const urduScores = { ...fullScores, q1: '۱۵', q2: '۱۵', q3: '۱۵', q4: '۱۵' };
    fillScores('طالب علم اول', urduScores);

    expect(screen.getByTestId('summary-count-ممتاز').textContent).toBe('1');
    expect(screen.getByTestId('summary-pct-ممتاز').textContent).toBe('100%');
    expect(screen.getByTestId('summary-total').textContent).toContain('1 / 2');

    fireEvent.change(screen.getByLabelText('ریمارکس طالب علم اول'), { target: { value: 'بہت اچھا' } });
    fireEvent.change(document.getElementById('esOverallReport'), { target: { value: 'مجموعی رپورٹ' } });
    fireEvent.change(document.getElementById('esExaminerName'), { target: { value: 'ممتحن صاحب' } });

    let resolveSave;
    saveExamSheetData.mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));

    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
    await waitFor(() => expect(saveExamSheetData).toHaveBeenCalledTimes(1));

    expect(screen.queryByText('امتحانی شیٹ کامیابی سے محفوظ ہو گئی')).toBeNull();

    const call = saveExamSheetData.mock.calls[0][0];
    expect(call).toMatchObject({
      madrasaId: '11111111-1111-1111-1111-111111111111',
      classId: 'c-hifz',
      examType: 'shashmahi',
      year: 2026,
      sheet: { overall_report: 'مجموعی رپورٹ', examiner_name: 'ممتحن صاحب' }
    });
    expect(call.marks).toHaveLength(1);
    expect(call.marks[0]).toMatchObject({
      student_id: 's1',
      class_id: 'c-hifz',
      para: 30,
      q1: 15, q2: 15, q3: 15, q4: 15,
      tajweed: 10, duas_namaz: 10, cleanliness: 5, confidence: 5,
      is_absent: false,
      remarks: 'بہت اچھا'
    });
    expect(call.marks[0]).not.toHaveProperty('total_hifz');
    expect(call.marks[0]).not.toHaveProperty('total_marks');
    expect(call.marks[0]).not.toHaveProperty('grade');

    await act(async () => {
      resolveSave({ marks: [call.marks[0]], sheet: {} });
    });

    expect(await screen.findByText('امتحانی شیٹ کامیابی سے محفوظ ہو گئی')).toBeTruthy();
  });

  it('blocks saving incomplete rows and names the students', async () => {
    renderComponent();
    await loadSheet();

    fillScores('طالب علم اول', { q1: '10' });
    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));

    const alert = await screen.findByRole('alertdialog');
    expect(alert.textContent).toContain('طالب علم اول');
    expect(saveExamSheetData).not.toHaveBeenCalled();
  });

  it('shows error messages in a popup that stays until ٹھیک ہے is pressed', async () => {
    renderComponent();
    await loadSheet();

    fillScores('طالب علم اول', { q1: '10' });
    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));

    const dialog = await screen.findByTestId('es-notice-dialog');
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.textContent).toContain('طالب علم اول');
    expect(dialog.closest('.es-notice-overlay')).toBeTruthy();

    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId('es-notice-dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ٹھیک ہے' }));
    expect(screen.queryByTestId('es-notice-dialog')).toBeNull();
    expect(saveExamSheetData).not.toHaveBeenCalled();
  });

  it('closes a success popup automatically after a few seconds', async () => {
    renderComponent();
    await loadSheet();

    fireEvent.change(document.getElementById('esOverallReport'), { target: { value: 'رپورٹ' } });
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByTestId('es-notice-dialog').textContent)
        .toContain('امتحانی شیٹ کامیابی سے محفوظ ہو گئی');

      act(() => { vi.advanceTimersByTime(4000); });
      expect(screen.queryByTestId('es-notice-dialog')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows errors and blocks saving for decimal and out-of-range values', async () => {
    renderComponent();
    await loadSheet();

    fillScores('طالب علم اول', { ...fullScores, q1: '12.5' });
    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));

    expect(screen.queryAllByText(/اعشاریہ نمبر درج نہیں ہو سکتا/).length).toBeGreaterThan(0);
    expect(saveExamSheetData).not.toHaveBeenCalled();

    fillScores('طالب علم اول', { q1: '16' });
    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
    expect(screen.queryAllByText(/0 سے 15 کے درمیان عدد درج کریں/).length).toBeGreaterThan(0);
    expect(saveExamSheetData).not.toHaveBeenCalled();
  });

  it('saves an absent row with all eight scores null and no absent percentage', async () => {
    renderComponent();
    await loadSheet();

    fireEvent.click(screen.getByLabelText('غیر حاضر طالب علم اول'));
    expect(screen.getByTestId('summary-absent').textContent).toBe('1');
    expect(screen.getByTestId('summary-pct-absent').textContent).toBe('—');

    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
    await waitFor(() => expect(saveExamSheetData).toHaveBeenCalledTimes(1));

    const marks = saveExamSheetData.mock.calls[0][0].marks;
    expect(marks).toHaveLength(1);
    expect(marks[0].is_absent).toBe(true);
    SCORE_FIELDS.forEach((field) => expect(marks[0][field]).toBeNull());
    expect(marks[0].para).toBeNull();
    expect(marks[0].ruku).toBeNull();
    expect(await screen.findByText('امتحانی شیٹ کامیابی سے محفوظ ہو گئی')).toBeTruthy();
  });

  it('asks for in-page confirmation before changing filters with unsaved input', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    renderComponent();
    await loadSheet();

    fillScores('طالب علم اول', { q1: '10' });

    fireEvent.change(document.getElementById('esClassSelect'), { target: { value: 'c-nazra' } });
    expect(screen.getByRole('alertdialog').textContent).toContain('غیر محفوظ تبدیلیاں');
    expect(document.getElementById('esClassSelect').value).toBe('c-hifz');
    expect(confirmSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'منسوخ کریں' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.getElementById('esClassSelect').value).toBe('c-hifz');
    expect(screen.getByLabelText('طالب علم اول سوال 1').value).toBe('10');

    fireEvent.change(document.getElementById('esClassSelect'), { target: { value: 'c-nazra' } });
    fireEvent.click(screen.getByRole('button', { name: 'ہاں، تبدیلی کریں' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.getElementById('esClassSelect').value).toBe('c-nazra');
    expect(screen.queryByText('طالب علم اول')).toBeNull();
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('ignores a slow response for an earlier selection and keeps the current rows', async () => {
    const otherRecords = [
      {
        id: 'old1', isAdmissionProfile: true, name: 'پرانا طالب علم',
        admFatherName: 'والد پرانا', admRegNo: '201', admClass: 'c-hifz', status: 'active'
      },
      {
        id: 'new1', isAdmissionProfile: true, name: 'نیا طالب علم',
        admFatherName: 'والد نیا', admRegNo: '202', admClass: 'c-nazra', status: 'active'
      }
    ];

    let resolveFirst;
    fetchExamSheetData
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ marks: [], sheet: null });

    render(<ExamSheetEntry records={otherRecords} classesList={classesList} defaultYear="2026" />);

    fireEvent.change(document.getElementById('esClassSelect'), { target: { value: 'c-hifz' } });
    fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
    await waitFor(() => expect(fetchExamSheetData).toHaveBeenCalledTimes(1));

    expect(screen.queryByText('پرانا طالب علم')).toBeNull();
    expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).toBeNull();

    fireEvent.change(document.getElementById('esClassSelect'), { target: { value: 'c-nazra' } });
    fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));
    await screen.findByText('نیا طالب علم');

    expect(fetchExamSheetData).toHaveBeenCalledTimes(2);
    expect(fetchExamSheetData.mock.calls[1][0]).toMatchObject({ classId: 'c-nazra' });

    await act(async () => {
      resolveFirst({
        marks: [{
          id: 'slow-mark', student_id: 'old1', class_id: 'c-hifz',
          exam_type: 'shashmahi', year: 2026,
          q1: 15, q2: 15, q3: 15, q4: 15,
          tajweed: 10, duas_namaz: 10, cleanliness: 5, confidence: 5,
          is_absent: false, remarks: ''
        }],
        sheet: { overall_report: 'پرانے کی رپورٹ', examiner_name: 'پرانا ممتحن' }
      });
    });

    expect(screen.queryByText('پرانا طالب علم')).toBeNull();
    expect(screen.getByText('نیا طالب علم')).toBeTruthy();
    expect(document.getElementById('esOverallReport').value).not.toBe('پرانے کی رپورٹ');
    expect(document.getElementById('esClassSelect').value).toBe('c-nazra');
  });

  it('shows an Urdu error and no success when the server save fails', async () => {
    renderComponent();
    await loadSheet();

    fireEvent.change(document.getElementById('esOverallReport'), { target: { value: 'رپورٹ' } });
    saveExamSheetData.mockRejectedValueOnce(new Error('سرور سے رابطہ نہیں ہو سکا'));

    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));
    const alert = await screen.findByRole('alertdialog');
    expect(alert.textContent).toContain('سرور سے رابطہ نہیں ہو سکا');
    expect(screen.queryByText('امتحانی شیٹ کامیابی سے محفوظ ہو گئی')).toBeNull();
  });
});
