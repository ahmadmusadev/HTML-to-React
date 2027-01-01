import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
  { id: 'c-nazra', name: 'ناظرہ دوم', class_name: 'ناظرہ دوم' },
  { id: 'c-qaida', name: 'قاعدہ اول', class_name: 'قاعدہ اول' }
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

  it('uses قاعدہ in column headings for a Qaida class', async () => {
    const qaidaRecords = records.map((r) => ({ ...r, admClass: 'c-qaida' }));
    const { container } = render(
      <ExamSheetEntry records={qaidaRecords} classesList={classesList} defaultYear="2026" />
    );
    await loadSheet({ classId: 'c-qaida' });

    expect(container.textContent).toContain('قاعدہ نمبرات (60)');
    expect(container.textContent).toContain('کل قاعدہ');
    expect(container.textContent).toContain('کلاس کی قسم: قاعدہ');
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

describe('ExamSheetEntry filled print', () => {
  const threeRecords = [
    ...records,
    {
      id: 's3', isAdmissionProfile: true, name: 'طالب علم سوم',
      admFatherName: 'والد سوم', admRegNo: '103', admClass: 'c-hifz', status: 'active'
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    fetchExamSheetData.mockResolvedValue({ marks: [], sheet: null });
    saveExamSheetData.mockResolvedValue({ marks: [], sheet: {} });
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
    const oldPortal = document.getElementById('print-portal-root');
    if (oldPortal && oldPortal.parentNode) oldPortal.parentNode.removeChild(oldPortal);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
    const portal = document.getElementById('print-portal-root');
    if (portal && portal.parentNode) portal.parentNode.removeChild(portal);
  });

  it('prints loaded saved data in the shared form layout with summary, report and examiner', async () => {
    fetchExamSheetData.mockResolvedValueOnce({
      marks: [
        {
          id: 'm1', student_id: 's1', class_id: 'c-hifz', exam_type: 'shashmahi', year: 2026,
          para: 2, ruku: 3, q1: 15, q2: 15, q3: 15, q4: 15,
          tajweed: 10, duas_namaz: 10, cleanliness: 5, confidence: 5,
          is_absent: false, remarks: 'بہت اچھا'
        },
        {
          id: 'm2', student_id: 's2', class_id: 'c-hifz', exam_type: 'shashmahi', year: 2026,
          para: null, ruku: null, q1: null, q2: null, q3: null, q4: null,
          tajweed: null, duas_namaz: null, cleanliness: null, confidence: null,
          is_absent: true, remarks: 'بیمار'
        }
      ],
      sheet: { overall_report: 'مجموعی رپورٹ برائے امتحان', examiner_name: 'ممتحن صاحب' }
    });

    let bodyClassAtPrint = '';
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      bodyClassAtPrint = document.body.className;
    });

    render(<ExamSheetEntry records={threeRecords} classesList={classesList} defaultYear="2026" />);
    await loadSheet();

    const scaleSelect = document.getElementById('esPrintScale');
    expect(Array.from(scaleSelect.options).map((o) => Number(o.value)))
      .toEqual([100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90]);
    fireEvent.change(scaleSelect, { target: { value: '94' } });

    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
    await waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1));

    expect(bodyClassAtPrint).toContain('printing-exam-blank-form');
    const pageStyle = document.querySelector('style[data-print-page="a4-landscape"]');
    expect(pageStyle.textContent).toContain('size: A4 landscape');
    expect(pageStyle.textContent).toContain('margin: 6mm 6mm');

    const portal = document.getElementById('print-portal-root');
    const root = portal.querySelector('.ebf-print-root');
    expect(root.classList.contains('ebf-filled')).toBe(true);
    expect(root.style.getPropertyValue('--ebf-scale')).toBe('0.94');
    expect(root.querySelector('.ebf-title').textContent).toContain('ششماہی امتحان');
    const metaText = root.querySelector('.ebf-meta-row').textContent;
    expect(metaText).toContain('حفظ اول');
    expect(metaText).toContain('2026');
    expect(metaText).toContain('ممتحن صاحب');
    const metaValues = root.querySelectorAll('.ebf-meta-row .ebf-meta-value');
    expect(metaValues[metaValues.length - 1].textContent).toBe('');

    const rows = root.querySelectorAll('.ebf-table tbody tr');
    expect(rows.length).toBe(3);
    const firstCells = Array.from(rows[0].children).map((cell) => cell.textContent.trim());
    expect(firstCells[0]).toBe('1');
    expect(firstCells[1]).toBe('101');
    expect(firstCells[2]).toBe('طالب علم اول ولد والد اول');
    expect(firstCells.slice(3)).toEqual([
      '2', '3', '15', '15', '15', '15', '60',
      '10', '10', '5', '5', '90', 'ممتاز', 'بہت اچھا'
    ]);

    const absentCells = Array.from(rows[1].children).map((cell) => cell.textContent.trim());
    for (let i = 3; i <= 14; i += 1) expect(absentCells[i]).toBe('');
    expect(absentCells[15]).toBe('غیر حاضر');
    expect(absentCells[16]).toBe('بیمار');

    const unsavedCells = Array.from(rows[2].children).map((cell) => cell.textContent.trim());
    for (let i = 3; i <= 16; i += 1) expect(unsavedCells[i]).toBe('');

    const summaryRows = root.querySelectorAll('.ebf-summary-table tbody tr');
    const countCells = summaryRows[0].querySelectorAll('td');
    expect(countCells[1].textContent).toBe('1');
    expect(countCells[2].textContent).toBe('0');
    expect(countCells[6].textContent).toBe('1');
    const totalLines = Array.from(countCells[7].querySelectorAll('.ebf-total-line'))
      .map((line) => line.textContent.trim());
    expect(totalLines).toEqual(['شریک: 1', 'کل: 3']);
    const pctCells = summaryRows[1].querySelectorAll('td');
    expect(pctCells[1].textContent).toBe('100%');
    expect(pctCells[2].textContent).toBe('0%');

    expect(root.textContent).toContain('مجموعی رپورٹ برائے امتحان');
    const signItems = root.querySelectorAll('.ebf-sign-row .ebf-sign-item');
    expect(signItems[0].textContent).toContain('ممتحن صاحب');
    expect(signItems[1].querySelector('.ebf-sign-line')).toBeTruthy();
    expect(signItems[1].querySelector('.ebf-sign-value')).toBeNull();
  });

  it('shows an Urdu popup and does not print when nothing is saved yet', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderComponent();
    await loadSheet();

    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
    const dialog = await screen.findByTestId('es-notice-dialog');
    expect(dialog.textContent).toContain('کوئی ڈیٹا محفوظ نہیں');
    expect(printSpy).not.toHaveBeenCalled();
  });

  it('shows an Urdu popup and does not print when there is unsaved input', async () => {
    fetchExamSheetData.mockResolvedValueOnce({
      marks: [{
        id: 'm1', student_id: 's1', class_id: 'c-hifz', exam_type: 'shashmahi', year: 2026,
        para: 2, ruku: 3, q1: 15, q2: 15, q3: 15, q4: 15,
        tajweed: 10, duas_namaz: 10, cleanliness: 5, confidence: 5,
        is_absent: false, remarks: ''
      }],
      sheet: { overall_report: 'رپورٹ', examiner_name: 'ممتحن' }
    });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderComponent();
    await loadSheet();

    fireEvent.change(document.getElementById('esOverallReport'), { target: { value: 'نئی رپورٹ' } });
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
    const dialog = await screen.findByTestId('es-notice-dialog');
    expect(dialog.textContent).toContain('غیر محفوظ تبدیلیاں محفوظ کریں');
    expect(printSpy).not.toHaveBeenCalled();
  });
});
