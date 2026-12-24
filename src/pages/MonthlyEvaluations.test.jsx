import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Entry from './Entry';
import * as MadrasaContextModule from '../context/MadrasaContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

const MADRASA_ID = '11111111-1111-1111-1111-111111111111';
const CLASS_ID = '251aecd8-1990-4907-a02a-4651bb35a6d4';

const SAMPLE_CLASSES = [
  { id: CLASS_ID, name: 'کلاس نمبر: 1-شعبہ حفظ', teacher: 'حافظ احمد' }
];

const SAMPLE_STUDENTS = [
  {
    id: 'std-uuid-101',
    name: 'محمد حذیفہ',
    roll_number: '101',
    admRegNo: '101',
    class_id: CLASS_ID,
    admClass: CLASS_ID,
    status: 'active',
    isAdmissionProfile: true
  }
];

describe('Monthly Evaluations (ماہانہ جائزہ) - Local & Supabase Persistence', () => {
  let mockFetchClasses;
  let mockFetchStudents;
  let mockFetchMonthlyEvaluations;
  let mockSaveMonthlyEvaluation;
  let mockDeleteMonthlyEvaluation;
  let mockSaveMadrasaData;
  let mockLoadMadrasaData;

  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    window.confirm = vi.fn().mockReturnValue(true);

    mockFetchClasses = vi.fn().mockResolvedValue([...SAMPLE_CLASSES]);
    mockFetchStudents = vi.fn().mockResolvedValue([...SAMPLE_STUDENTS]);
    mockFetchMonthlyEvaluations = vi.fn().mockResolvedValue([]);
    mockSaveMonthlyEvaluation = vi.fn().mockImplementation((payload) => Promise.resolve({
      id: 'monthly-eval-uuid-1',
      ...payload
    }));
    mockDeleteMonthlyEvaluation = vi.fn().mockResolvedValue(true);
    mockSaveMadrasaData = vi.fn();
    mockLoadMadrasaData = vi.fn().mockReturnValue({});

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: MADRASA_ID,
      loadMadrasaData: mockLoadMadrasaData,
      saveMadrasaData: mockSaveMadrasaData,
      fetchStudentsFromSupabase: mockFetchStudents,
      fetchClassesFromSupabase: mockFetchClasses,
      fetchMonthlyEvaluationsFromSupabase: mockFetchMonthlyEvaluations,
      saveMonthlyEvaluationToSupabase: mockSaveMonthlyEvaluation,
      deleteMonthlyEvaluationFromSupabase: mockDeleteMonthlyEvaluation,
      classesList: [...SAMPLE_CLASSES],
      setClassesList: vi.fn(),
      saveHifzHalfYearRecordToSupabase: vi.fn(),
      updateStudentHifzStartDate: vi.fn(),
      isMadrasaDisabled: false
    });
  });

  it('fetches existing monthly evaluations from Supabase on mount', async () => {
    const existingExam = {
      id: 'monthly-eval-uuid-1',
      classId: CLASS_ID,
      className: 'کلاس نمبر: 1-شعبہ حفظ',
      month: 'اپریل',
      year: '2025',
      students: [
        {
          student_id: 'std-uuid-101',
          regNo: '101',
          name: 'محمد حذیفہ',
          attendance: 10,
          manzil: 60,
          tajweed: 10,
          islamic: 10,
          confidence: 10,
          total: 100,
          pct: 100,
          grade: 'A+'
        }
      ],
      savedAt: '2025-04-15T10:00:00.000Z'
    };

    mockFetchMonthlyEvaluations.mockResolvedValueOnce([existingExam]);

    render(<Entry />);

    // Check that fetchMonthlyEvaluationsFromSupabase was called on mount
    await waitFor(() => {
      expect(mockFetchMonthlyEvaluations).toHaveBeenCalledWith({}, MADRASA_ID);
    });

    // Verify existing exam is rendered in the history section
    await waitFor(() => {
      const historyArea = document.getElementById('meHistoryArea');
      expect(historyArea).toBeInTheDocument();
      expect(within(historyArea).getByText(/کلاس نمبر: 1-شعبہ حفظ/i)).toBeInTheDocument();
      expect(within(historyArea).getByText(/اپریل 2025/i)).toBeInTheDocument();
    });
  });

  it('loads students, enters marks, saves to Supabase and LocalStorage, and keeps input values populated', async () => {
    render(<Entry />);

    // Wait for students and classes to be loaded
    await waitFor(() => {
      expect(mockFetchClasses).toHaveBeenCalled();
    });

    // Select class
    const classSelect = screen.getByRole('combobox', { name: /کلاس منتخب کریں/i });
    fireEvent.change(classSelect, { target: { value: CLASS_ID } });

    // Select month
    const monthSelect = screen.getByRole('combobox', { name: /^ماہ$/i });
    fireEvent.change(monthSelect, { target: { value: 'اپریل' } });

    // Click "طلباء لوڈ کریں"
    const loadBtn = screen.getByText('طلباء لوڈ کریں');
    fireEvent.click(loadBtn);

    // Verify student name is visible in the marks entry table
    await waitFor(() => {
      expect(screen.getByText('محمد حذیفہ')).toBeInTheDocument();
    });

    // Find input spinbuttons for student row
    const inputs = screen.getAllByRole('spinbutton');
    expect(inputs.length).toBeGreaterThanOrEqual(5);

    // Enter marks:
    // 0: attendance (max 10) -> 9
    // 1: manzil (max 60) -> 55
    // 2: tajweed (max 10) -> 8
    // 3: islamic (max 10) -> 9
    // 4: confidence (max 10) -> 8
    fireEvent.change(inputs[0], { target: { value: '9' } });
    fireEvent.change(inputs[1], { target: { value: '55' } });
    fireEvent.change(inputs[2], { target: { value: '8' } });
    fireEvent.change(inputs[3], { target: { value: '9' } });
    fireEvent.change(inputs[4], { target: { value: '8' } });

    // Total should be 9 + 55 + 8 + 9 + 8 = 89
    expect(screen.getAllByText('89').length).toBeGreaterThanOrEqual(1);

    // Click Save Button
    const saveBtn = screen.getByRole('button', { name: /محفوظ کریں/i });
    fireEvent.click(saveBtn);

    // Verify saveMonthlyEvaluationToSupabase was called with exact payload
    await waitFor(() => {
      expect(mockSaveMonthlyEvaluation).toHaveBeenCalledTimes(1);
    });

    const passedPayload = mockSaveMonthlyEvaluation.mock.calls[0][0];
    expect(passedPayload.classId).toBe(CLASS_ID);
    expect(passedPayload.month).toBe('اپریل');
    expect(passedPayload.students).toHaveLength(1);
    expect(passedPayload.students[0].regNo).toBe('101');
    expect(passedPayload.students[0].name).toBe('محمد حذیفہ');
    expect(passedPayload.students[0].attendance).toBe(9);
    expect(passedPayload.students[0].manzil).toBe(55);
    expect(passedPayload.students[0].total).toBe(89);

    // Verify alert message was shown after saving completed
    await waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith(
        expect.stringContaining('محفوظ ہو گیا!')
      );
    });

    // Verify saveMadrasaData was called for local storage persistence
    expect(mockSaveMadrasaData).toHaveBeenCalledWith(
      'hf_monthly_exams_v1',
      expect.any(Array),
      MADRASA_ID
    );

    // Verify input fields DID NOT get wiped out! They retain the saved values!
    await waitFor(() => {
      const updatedInputs = screen.getAllByRole('spinbutton');
      expect(updatedInputs[0].value).toBe('9');
      expect(updatedInputs[1].value).toBe('55');
    });
    expect(screen.getAllByText('89').length).toBeGreaterThanOrEqual(1);
  });

  it('allows deleting a monthly evaluation and calls delete on Supabase and LocalStorage', async () => {
    const existingExam = {
      id: 'monthly-eval-uuid-99',
      classId: CLASS_ID,
      className: 'کلاس نمبر: 1-شعبہ حفظ',
      month: 'اپریل',
      year: '2025',
      students: [
        {
          student_id: 'std-uuid-101',
          regNo: '101',
          name: 'محمد حذیفہ',
          total: 95,
          pct: 95,
          grade: 'A+'
        }
      ],
      savedAt: '2025-04-10T12:00:00.000Z'
    };

    mockFetchMonthlyEvaluations.mockResolvedValueOnce([existingExam]);

    render(<Entry />);

    // Verify record exists in history
    await waitFor(() => {
      const historyArea = document.getElementById('meHistoryArea');
      expect(historyArea).toBeInTheDocument();
      expect(within(historyArea).getByText(/کلاس نمبر: 1-شعبہ حفظ/i)).toBeInTheDocument();
    });

    // Find Delete button
    const deleteBtn = screen.getByRole('button', { name: 'حذف' });
    fireEvent.click(deleteBtn);

    // Verify confirmation was asked
    expect(window.confirm).toHaveBeenCalledWith('کیا آپ یہ ریکارڈ حذف کرنا چاہتے ہیں؟');

    // Verify deleteMonthlyEvaluationFromSupabase was called
    await waitFor(() => {
      expect(mockDeleteMonthlyEvaluation).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'monthly-eval-uuid-99' }),
        MADRASA_ID
      );
    });

    // Verify local storage was updated
    expect(mockSaveMadrasaData).toHaveBeenCalledWith(
      'hf_monthly_exams_v1',
      [],
      MADRASA_ID
    );

    // Verify card is removed from history
    await waitFor(() => {
      expect(screen.getByText('کوئی ریکارڈ موجود نہیں۔')).toBeInTheDocument();
    });
  });

  it('displays correct "رکوع" and "رکوع نمبر" labels and no typo "ترکو" in monthly evaluations', async () => {
    const existingExam = {
      id: 'monthly-eval-uuid-77',
      classId: CLASS_ID,
      className: 'کلاس نمبر: 1-شعبہ حفظ',
      month: 'اپریل',
      year: '2025',
      students: [
        {
          student_id: 'std-uuid-101',
          regNo: '101',
          name: 'محمد حذیفہ',
          para: '12',
          tarkoo: '3',
          total: 100,
          pct: 100,
          grade: 'A+'
        }
      ],
      savedAt: '2025-04-10T12:00:00.000Z'
    };

    mockFetchMonthlyEvaluations.mockResolvedValueOnce([existingExam]);

    render(<Entry />);

    // In history card, table header must have رکوع and NOT ترکو
    await waitFor(() => {
      const historyArea = document.getElementById('meHistoryArea');
      expect(historyArea).toBeInTheDocument();
      expect(within(historyArea).getByText('رکوع')).toBeInTheDocument();
      expect(within(historyArea).queryByText('ترکو')).not.toBeInTheDocument();
      expect(within(historyArea).getByText('3')).toBeInTheDocument();

      // Check month & year badge is rendered with me-history-badge
      const badge = within(historyArea).getByText('اپریل 2025');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveClass('me-history-badge');
    });

    // In entry form table, header must have رکوع نمبر and NOT ترکو نمبر
    await waitFor(() => {
      expect(mockFetchClasses).toHaveBeenCalled();
    });

    const classSelect = screen.getByRole('combobox', { name: /کلاس منتخب کریں/i });
    fireEvent.change(classSelect, { target: { value: CLASS_ID } });

    const loadBtn = screen.getByText('طلباء لوڈ کریں');
    fireEvent.click(loadBtn);

    await waitFor(() => {
      const tableArea = document.getElementById('meTableArea');
      expect(tableArea).toBeInTheDocument();
      expect(within(tableArea).getByText('رکوع نمبر')).toBeInTheDocument();
      expect(within(tableArea).queryByText('ترکو نمبر')).not.toBeInTheDocument();
      expect(within(tableArea).getByPlaceholderText('ر')).toBeInTheDocument();
    });
  });

  it('orders columns with name and father name, then para/ruku, then marks, then wide remarks (کیفیت only) and supports blank & filled printing', async () => {
    window.print = vi.fn();

    const studentsWithFather = [
      {
        ...SAMPLE_STUDENTS[0],
        admFatherName: 'مولانا عبداللہ'
      }
    ];
    mockFetchStudents.mockResolvedValueOnce(studentsWithFather);

    render(<Entry />);

    await waitFor(() => {
      expect(mockFetchClasses).toHaveBeenCalled();
    });

    const classSelect = screen.getByRole('combobox', { name: /کلاس منتخب کریں/i });
    fireEvent.change(classSelect, { target: { value: CLASS_ID } });
    fireEvent.click(screen.getByText('طلباء لوڈ کریں'));

    await waitFor(() => {
      expect(screen.getByText('محمد حذیفہ')).toBeInTheDocument();
      expect(screen.getByText('مولانا عبداللہ')).toBeInTheDocument();
    });

    const tableArea = document.getElementById('meTableArea');
    const firstHeaderCells = Array.from(tableArea.querySelectorAll('thead tr:first-child th')).map(th => th.textContent.replace(/\s+/g, ' ').trim());
    // Expected order: نمبر, طالب علم, ولدیت, خواندگی, حاضری..., منزل..., تجوید..., اسلامیات..., اعتماد..., کل..., کیفیت
    expect(firstHeaderCells[0]).toBe('نمبر');
    expect(firstHeaderCells[1]).toBe('طالب علم');
    expect(firstHeaderCells[2]).toBe('ولدیت');
    expect(firstHeaderCells[3]).toBe('خواندگی');
    expect(firstHeaderCells[4]).toContain('حاضری');
    expect(firstHeaderCells[firstHeaderCells.length - 1]).toBe('کیفیت');
    expect(firstHeaderCells[firstHeaderCells.length - 1]).not.toContain('دستخط');

    // Fill para, ruku, marks, and remarks
    const paraInput = tableArea.querySelector('input[data-row="0"][data-col="para"]');
    const rukuInput = tableArea.querySelector('input[data-row="0"][data-col="tarkoo"]');
    const remarksInput = tableArea.querySelector('input[data-row="0"][data-col="remarks"]');
    const spinInputs = within(tableArea).getAllByRole('spinbutton');

    fireEvent.change(paraInput, { target: { value: '14' } });
    fireEvent.change(rukuInput, { target: { value: '6' } });
    fireEvent.change(spinInputs[0], { target: { value: '10' } });
    fireEvent.change(spinInputs[1], { target: { value: '56' } });
    fireEvent.change(spinInputs[2], { target: { value: '9' } });
    fireEvent.change(spinInputs[3], { target: { value: '8' } });
    fireEvent.change(spinInputs[4], { target: { value: '9' } });
    fireEvent.change(remarksInput, { target: { value: 'طالب علم کی منزل اور تجوید بہت عمدہ ہے۔' } });

    // Save and verify remarks + fatherName are persisted
    fireEvent.click(screen.getByRole('button', { name: /محفوظ کریں/i }));
    await waitFor(() => {
      expect(mockSaveMonthlyEvaluation).toHaveBeenCalledTimes(1);
    });
    const savedStudent = mockSaveMonthlyEvaluation.mock.calls[0][0].students[0];
    expect(savedStudent.fatherName).toBe('مولانا عبداللہ');
    expect(savedStudent.para).toBe('14');
    expect(savedStudent.tarkoo).toBe('6');
    expect(savedStudent.remarks).toBe('طالب علم کی منزل اور تجوید بہت عمدہ ہے۔');

    // Trigger Blank Form Print
    fireEvent.click(screen.getByRole('button', { name: 'خالی فارم پرنٹ کریں' }));
    const portalRoot = document.getElementById('print-portal-root');
    expect(portalRoot).toBeTruthy();
    expect(document.body.classList.contains('printing-monthly-eval')).toBe(true);
    expect(portalRoot.textContent).toContain('خالی امتحانی فارم');
    expect(portalRoot.textContent).toContain('محمد حذیفہ');
    expect(portalRoot.textContent).toContain('مولانا عبداللہ');
    expect(portalRoot.textContent).not.toContain('طالب علم کی منزل اور تجوید بہت عمدہ ہے۔');

    const printHeaders = Array.from(portalRoot.querySelectorAll('thead tr:first-child th')).map(th => th.textContent.replace(/\s+/g, ' ').trim());
    expect(printHeaders[1]).toBe('طالب علم');
    expect(printHeaders[2]).toBe('ولدیت');
    expect(printHeaders[3]).toBe('خواندگی');
    expect(printHeaders[printHeaders.length - 1]).toBe('کیفیت');

    // Verify "مجموعی جائزہ رپورٹ" with 4 inline/ruled lines appears before signatures
    const overallSection = portalRoot.querySelector('.me-print-overall-report');
    const signaturesSection = portalRoot.querySelector('.me-print-signatures');
    expect(overallSection).toBeTruthy();
    expect(overallSection.querySelector('.me-print-overall-title')?.textContent).toBe('مجموعی جائزہ رپورٹ:');
    expect(overallSection.querySelectorAll('.me-print-overall-row')).toHaveLength(4);
    expect(overallSection.querySelectorAll('.me-print-overall-line')).toHaveLength(4);
    expect(overallSection.querySelector('.me-print-overall-row-first .me-print-overall-title')).toBeTruthy();
    expect(overallSection.querySelector('.me-print-overall-row-first .me-print-overall-line')).toBeTruthy();
    expect(overallSection.compareDocumentPosition(signaturesSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent(window, new Event('afterprint'));
    expect(document.body.classList.contains('printing-monthly-eval')).toBe(false);

    // Trigger Filled Form Print
    fireEvent.click(screen.getByRole('button', { name: 'اندراج شدہ فارم پرنٹ کریں' }));
    expect(portalRoot.textContent).toContain('اندراج شدہ ریکارڈ');
    expect(portalRoot.textContent).toContain('طالب علم کی منزل اور تجوید بہت عمدہ ہے۔');
    expect(portalRoot.textContent).toContain('92');
    const filledOverallSection = portalRoot.querySelector('.me-print-overall-report');
    expect(filledOverallSection).toBeTruthy();
    expect(filledOverallSection.querySelectorAll('.me-print-overall-line')).toHaveLength(4);

    fireEvent(window, new Event('afterprint'));
  });
});
