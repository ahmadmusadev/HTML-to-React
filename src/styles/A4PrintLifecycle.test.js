import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { render, fireEvent, waitFor, act, screen } from '@testing-library/react';
import PayrollPrint from '../pages/PayrollPrint';
import SubjectAnalysisModal from '../components/SubjectAnalysisModal';
import CumulativeHifzForm from '../components/CumulativeHifzForm';
import StudentParaRecords from '../components/StudentParaRecords';
import Admissions from '../pages/Admissions';
import Exams from '../pages/Exams';
import Attendance from '../pages/Attendance';
import * as MadrasaContextModule from '../context/MadrasaContext';
import * as AuthContextModule from '../context/AuthContext';

describe('A4PrintLifecycle - Rendered Para Records Two-Section Structure', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    const portalRoot = document.getElementById('print-portal-root');
    if (portalRoot && portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  it('asserts rendered StudentParaRecords PrintPortal splits into two 15-para sections with 8 headings and signatures', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: 'm-1',
      activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
      loadMadrasaData: () => ({}),
      saveMadrasaData: () => {},
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([{ id: 'c-1', name: 'حفظ اول' }]),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([
        { id: 's-1', name: 'عبداللہ', roll_number: '1', class_id: 'c-1', class_name: 'حفظ اول' }
      ]),
      fetchStudentParaRecordFromSupabase: vi.fn().mockResolvedValue(null),
      saveStudentParaRecordToSupabase: vi.fn().mockResolvedValue({})
    });

    const rendered = render(React.createElement(StudentParaRecords));
    await screen.findByText('عبداللہ (1)');
    fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 's-1' } });
    const printBtn = await screen.findByRole('button', { name: 'پرنٹ / پی ڈی ایف' });
    fireEvent.click(printBtn);

    const portal = document.getElementById('print-portal-root');
    const sec1 = portal?.querySelector('.para-print-section-1');
    const sec2 = portal?.querySelector('.para-print-section-2');
    expect(sec1).not.toBeNull();
    expect(sec2).not.toBeNull();

    // Section 1: own header, serials 1-15, reviews 1-3 (no removed subtitle)
    expect(sec1?.querySelector('.para-print-sub')).toBeNull();
    expect(sec1?.querySelector('table')?.classList.contains('print-a4-table--dense')).toBe(true);
    expect(sec1?.querySelectorAll('thead th').length).toBe(8);
    expect(sec1?.querySelectorAll('tbody tr:not(.para-print-review-row)').length).toBe(15);
    expect(sec1?.querySelectorAll('tbody tr.para-print-review-row').length).toBe(3);

    // Section 2: own header, serials 16-30, reviews 4-6, and signature block
    expect(sec2?.querySelector('table')?.classList.contains('print-a4-table--dense')).toBe(true);
    expect(sec2?.querySelectorAll('thead th').length).toBe(8);
    expect(sec2?.querySelectorAll('tbody tr:not(.para-print-review-row)').length).toBe(15);
    expect(sec2?.querySelectorAll('tbody tr.para-print-review-row').length).toBe(3);
    expect(sec2?.querySelector('.para-print-signatures')).not.toBeNull();

    // Exact restored Urdu column headings in both tables
    const sec1Headings = Array.from(sec1?.querySelectorAll('thead th') || []).map((th) => th.textContent.trim());
    const sec2Headings = Array.from(sec2?.querySelectorAll('thead th') || []).map((th) => th.textContent.trim());
    const expectedHeadings = ['نمبر شمار', 'نام پارہ', 'آغاز پارہ', 'اختتام پارہ', 'ایام لگے', 'تاریخ جائزہ', 'نام ممتحن', 'مختصر رپورٹ'];
    expect(sec1Headings).toEqual(expectedHeadings);
    expect(sec2Headings).toEqual(expectedHeadings);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    rendered.unmount();
  }, 20000);

  it('uses dense tier CSS variables and has no font-size under 10pt in para print rules', () => {
    const a4Css = fs.readFileSync(path.resolve(__dirname, 'a4-print.css'), 'utf8');
    const paraCss = fs.readFileSync(path.resolve(__dirname, '../components/StudentParaRecords.css'), 'utf8');
    const paraJsx = fs.readFileSync(path.resolve(__dirname, '../components/StudentParaRecords.jsx'), 'utf8');

    const rootMatch = a4Css.match(/:root\s*\{([^}]+)\}/);
    const vars = {};
    for (const m of rootMatch[1].matchAll(/(--a4-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      vars[m[1]] = m[2].trim();
    }

    const printSection = paraCss.substring(paraCss.indexOf('.para-records-print-sheet'));
    expect(printSection).toContain('var(--a4-dense-th)');
    expect(printSection).toContain('var(--a4-dense-td)');
    expect(printSection).toContain('var(--a4-dense-pad-y)');
    expect(printSection).toContain('var(--a4-dense-pad-x)');
    expect(printSection).toContain('var(--a4-line)');

    // Check every font-size declaration in the para print CSS section is >= 10pt
    for (const m of printSection.matchAll(/font-size\s*:\s*([^;!}]+)/gi)) {
      const val = m[1].trim();
      const varRef = val.match(/^var\((--a4-[a-z0-9-]+)\)$/i);
      const resolved = varRef ? vars[varRef[1]] : val;
      expect(resolved, `Unexpected font-size token "${val}"`).toBeDefined();
      expect(resolved).not.toMatch(/em$|rem$/i);
      const ptMatch = resolved.match(/^([\d.]+)pt$/i);
      if (ptMatch) {
        expect(parseFloat(ptMatch[1]), `Para print font-size ${resolved} must be >= 10pt`).toBeGreaterThanOrEqual(10);
      } else {
        const pxMatch = resolved.match(/^([\d.]+)px$/i);
        expect(pxMatch, `Unsupported para print font-size unit "${resolved}"`).not.toBeNull();
        expect(parseFloat(pxMatch[1]) * 0.75, `Para print font-size ${resolved} must be >= 10pt`).toBeGreaterThanOrEqual(10);
      }
    }

    // Check print block JSX (renderPrintTable + PrintPortal) uses dense table class and zero sub-10pt inline fontSize
    const printIdx = paraJsx.indexOf('Print-Ready Sheet via PrintPortal');
    expect(printIdx).toBeGreaterThan(-1);
    const portalJsx = paraJsx.substring(printIdx, paraJsx.indexOf('</PrintPortal>', printIdx));
    expect(portalJsx).toContain('print-a4-table--dense');
    for (const m of portalJsx.matchAll(/fontSize\s*:\s*['"]([^'"]+)['"]/g)) {
      const val = m[1].trim();
      expect(val).not.toMatch(/em$|rem$/i);
      const ptMatch = val.match(/^([\d.]+)pt$/i);
      expect(ptMatch && parseFloat(ptMatch[1]) >= 10, `Inline PrintPortal fontSize "${val}" must be >= 10pt`).toBe(true);
    }
  });
});

describe('A4PrintLifecycle - Urdu-Only Static Labels Guard (Rule 13)', () => {
  const fixtureClass = {
    id: 'cls-1',
    name: 'حفظ اول',
    class_name: 'حفظ اول',
    teacher: 'مولانا عبدالرحمن',
    teacher_name: 'مولانا عبدالرحمن'
  };

  const fixtureStudent = {
    id: 'std-1',
    roll_number: '101',
    admRegNo: '101',
    name: 'محمد ابراہیم',
    admName: 'محمد ابراہیم',
    father_name: 'محمد شاہد',
    admFatherName: 'محمد شاہد',
    date_of_birth: '2015-08-06',
    admission_date: '2019-04-04',
    department: 'حفظ',
    initial_department: 'حفظ',
    qaida_start_date: '2019-04-04',
    qaida_completion_date: '2020-09-23',
    nazira_start_date: '2019-04-03',
    nazira_completion_date: '2020-09-23',
    hifz_start_date: '2020-11-01',
    hifz_completion_date: '2026-05-20',
    address: 'لاہور',
    admAddress: 'لاہور',
    father_mobile: '03001234567',
    fatherMobile: '03001234567',
    admPhone: '03001234567',
    class_id: 'cls-1',
    admClass: 'cls-1',
    class_name: 'حفظ اول',
    admResidential: 'مقیم',
    residential: 'مقیم',
    status: 'active',
    isAdmissionProfile: true
  };

  beforeEach(() => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ role: 'admin' });
    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: 'm-1',
      activeMadrasa: {
        id: 'm-1',
        name: 'جامعہ حفظ القرآن الکریم',
        name_english: 'ENGLISH SHOULD NEVER PRINT'
      },
      activeLogo: 'data:image/png;base64,iVBORw0KGgo=',
      loadMadrasaData: () => ({ records: [fixtureStudent], classes: [fixtureClass] }),
      saveMadrasaData: () => {},
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      seedDefaultClassesForMadrasa: vi.fn().mockResolvedValue([fixtureClass]),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([fixtureStudent]),
      fetchHifzCompletionFormsFromSupabase: vi.fn().mockResolvedValue([]),
      fetchHifzCompletionFormForStudent: vi.fn().mockResolvedValue(null),
      saveHifzCompletionFormToSupabase: vi.fn().mockResolvedValue({}),
      fetchStudentParaRecordFromSupabase: vi.fn().mockResolvedValue(null),
      saveStudentParaRecordToSupabase: vi.fn().mockResolvedValue({}),
      fetchHifzHalfYearRecordsFromSupabase: vi.fn().mockResolvedValue([]),
      fetchExamMiqdarFromSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarToSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarSingle: vi.fn().mockResolvedValue({}),
      fetchExamResultsFromSupabase: vi.fn().mockResolvedValue([
        {
          id: 'er-1',
          student_id: 'std-1',
          class_id: 'cls-1',
          term: 'first',
          year: new Date().getFullYear(),
          target_ruku: 100,
          achieved_ruku: 92,
          pct: 92,
          students: { name: 'محمد ابراہیم', roll_number: '101' },
          classes: { class_name: 'حفظ اول' }
        }
      ]),
      upsertExamResultsToSupabase: vi.fn().mockResolvedValue([]),
      fetchStudentAttendanceFromSupabase: vi.fn().mockResolvedValue([
        { id: 'sa-1', student_id: 'std-1', date: '2026-11-01', status: 'present', remarks: '' },
        { id: 'sa-2', student_id: 'std-1', date: '2026-11-02', status: 'absent', remarks: '' }
      ]),
      saveStudentAttendanceToSupabase: vi.fn().mockResolvedValue({}),
      fetchStaffFromSupabase: vi.fn().mockResolvedValue([]),
      fetchStaffAttendanceFromSupabase: vi.fn().mockResolvedValue([]),
      fetchStaffAttendancePendingDate: vi.fn().mockResolvedValue(null),
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      planName: 'standard_madrasa',
      madrasaLoading: false
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const portalRoot = document.getElementById('print-portal-root');
    if (portalRoot && portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
    document.body.className = '';
  });

  it('rendered A4 print documents (all 6 prints) contain zero Latin letters in static labels', async () => {
    const payrollRun = { id: 'run-1', month_date: '2026-07-01', status: 'finalized' };
    const staffFixture = [{ id: 's-1', staff_code: '1', name: 'قاری محمد احمد', designation: 'استاذ', department: 'حفظ' }];
    const rowFixture = [{
      id: 'item-1',
      staff_id: 's-1',
      base_salary: 30000,
      working_days_in_month: 30,
      payable_working_days: 30,
      shift_minutes: 360,
      present_days: 30,
      absent_days: 0,
      leave_days_taken: 0,
      paid_leave_days: 0,
      unpaid_leave_days: 0,
      leave_balance_after: 5,
      late_minutes_charged: 0,
      early_minutes_charged: 0,
      absence_deduction: 0,
      unpaid_leave_deduction: 0,
      time_deduction: 0,
      leave_encashment_days: 1,
      leave_encashment_amount: 1000,
      bonus: 500,
      advance_deduction: 200,
      other_deduction: 100,
      net_salary: 31200,
      payment_status: 'paid',
      paid_on: '2026-08-02',
      notes: 'بہترین کارکردگی'
    }];

    // 1. Payroll Slip
    const u1 = render(
      React.createElement(PayrollPrint, {
        run: payrollRun,
        rows: rowFixture,
        staffList: staffFixture,
        madrasaName: 'جامعہ حفظ القرآن الکریم',
        target: { type: 'slip', staffId: 's-1' },
        onClose: vi.fn()
      })
    );
    let portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('تنخواہ کی سلپ');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    u1.unmount();

    // 2. Payroll Monthly Report
    const u2 = render(
      React.createElement(PayrollPrint, {
        run: payrollRun,
        rows: rowFixture,
        staffList: staffFixture,
        madrasaName: 'جامعہ حفظ القرآن الکریم',
        target: { type: 'report' },
        onClose: vi.fn()
      })
    );
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('ماہانہ پے رول رپورٹ');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    u2.unmount();

    // 3. Subject Analysis Report
    const u3 = render(
      React.createElement(SubjectAnalysisModal, {
        isOpen: true,
        onClose: vi.fn(),
        subjectKey: 'manzil',
        students: [{ id: 'std-1', name: 'محمد ابراہیم', regNo: '101', manzil: 55 }],
        className: 'حفظ اول',
        month: 'نومبر',
        year: '2026',
        madrasaName: 'جامعہ حفظ القرآن الکریم'
      })
    );
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('تجزیاتی رپورٹ برائے ماہانہ جائزہ');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    u3.unmount();

    // 4. Cumulative Hifz Completion Form
    const u4 = render(React.createElement(CumulativeHifzForm, { initialStudentId: 'std-1' }));
    await screen.findByDisplayValue('محمد ابراہیم');
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('کارکردگی فارم برائے طلباء و طالبات حفظ');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    const hifzImg = portal?.querySelector('img');
    if (hifzImg) {
      expect(hifzImg.getAttribute('alt') || '').not.toMatch(/[A-Za-z]/);
    }
    u4.unmount();

    // 5. Student Para Records
    const u5 = render(React.createElement(StudentParaRecords));
    await screen.findByText('محمد ابراہیم (101)');
    fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 'std-1' } });
    const paraPrintBtn = await screen.findByRole('button', { name: 'پرنٹ / پی ڈی ایف' });
    fireEvent.click(paraPrintBtn);
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('پارہ بہ پارہ تکمیلِ حفظ و تفصیلی جائزہ');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    u5.unmount();

    // 6. Class List Register in Admissions
    const u6 = render(React.createElement(Admissions));
    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));
    await screen.findByText('حفظ اول');
    await screen.findByText('1 طلباء');
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ لسٹ' }));
    await waitFor(() => {
      expect(document.getElementById('print-portal-root')?.textContent).toContain('تعلیمی ریکارڈ و باضابطہ فہرستِ طلباء');
    });
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    u6.unmount();
  }, 30000);
});

describe('A4PrintLifecycle - Real Component Print Lifecycle Tests', () => {
  const fixtureClass = {
    id: 'cls-1',
    name: 'حفظ اول',
    class_name: 'حفظ اول',
    teacher: 'مولانا عبدالرحمن',
    teacher_name: 'مولانا عبدالرحمن'
  };

  const fixtureStudent = {
    id: 'std-1',
    roll_number: '101',
    admRegNo: '101',
    name: 'محمد ابراہیم',
    admName: 'محمد ابراہیم',
    father_name: 'محمد شاہد',
    admFatherName: 'محمد شاہد',
    date_of_birth: '2015-08-06',
    admission_date: '2019-04-04',
    department: 'حفظ',
    initial_department: 'حفظ',
    hifz_start_date: '2020-11-01',
    address: 'لاہور',
    father_mobile: '03001234567',
    class_id: 'cls-1',
    admClass: 'cls-1',
    class_name: 'حفظ اول',
    status: 'active',
    isAdmissionProfile: true
  };

  let printSpy;

  beforeEach(() => {
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
    document.body.className = '';
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ role: 'admin' });
    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: 'm-1',
      activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
      activeLogo: '',
      loadMadrasaData: () => ({ records: [fixtureStudent], classes: [fixtureClass] }),
      saveMadrasaData: () => {},
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      seedDefaultClassesForMadrasa: vi.fn().mockResolvedValue([fixtureClass]),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([fixtureStudent]),
      fetchHifzCompletionFormsFromSupabase: vi.fn().mockResolvedValue([]),
      fetchHifzCompletionFormForStudent: vi.fn().mockResolvedValue(null),
      saveHifzCompletionFormToSupabase: vi.fn().mockResolvedValue({}),
      fetchStudentParaRecordFromSupabase: vi.fn().mockResolvedValue(null),
      saveStudentParaRecordToSupabase: vi.fn().mockResolvedValue({}),
      fetchHifzHalfYearRecordsFromSupabase: vi.fn().mockResolvedValue([]),
      fetchExamMiqdarFromSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarToSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarSingle: vi.fn().mockResolvedValue({}),
      fetchExamResultsFromSupabase: vi.fn().mockResolvedValue([
        {
          id: 'er-1',
          student_id: 'std-1',
          class_id: 'cls-1',
          term: 'first',
          year: new Date().getFullYear(),
          target_ruku: 100,
          achieved_ruku: 92,
          pct: 92,
          students: { name: 'محمد ابراہیم', roll_number: '101' },
          classes: { class_name: 'حفظ اول' }
        }
      ]),
      upsertExamResultsToSupabase: vi.fn().mockResolvedValue([]),
      fetchStudentAttendanceFromSupabase: vi.fn().mockResolvedValue([
        { id: 'sa-1', student_id: 'std-1', date: '2026-11-01', status: 'present', remarks: '' },
        { id: 'sa-2', student_id: 'std-1', date: '2026-11-02', status: 'absent', remarks: '' }
      ]),
      saveStudentAttendanceToSupabase: vi.fn().mockResolvedValue({}),
      fetchStaffFromSupabase: vi.fn().mockResolvedValue([]),
      fetchStaffAttendanceFromSupabase: vi.fn().mockResolvedValue([]),
      fetchStaffAttendancePendingDate: vi.fn().mockResolvedValue(null),
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      planName: 'standard_madrasa',
      madrasaLoading: false
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const portalRoot = document.getElementById('print-portal-root');
    if (portalRoot && portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
    document.body.className = '';
  });

  async function verifyRealComponentLifecycle({ mountAndPrepare, triggerPrint, expectedBodyClass }) {
    // Pass 1: click print -> active body class + single style[data-print-page] -> afterprint cleans both
    printSpy.mockClear();
    const view1 = await mountAndPrepare();
    expect(document.body.classList.contains(expectedBodyClass)).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

    triggerPrint();
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains(expectedBodyClass)).toBe(true);
    const activeStyles = document.querySelectorAll('style[data-print-page]');
    expect(activeStyles.length).toBe(1);
    expect(activeStyles[0].getAttribute('data-print-page')).toBe('a4-portrait');
    expect(activeStyles[0].textContent).toBe('@page { size: A4 portrait; margin: 12mm 15mm; }');

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    expect(document.body.classList.contains(expectedBodyClass)).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    view1.unmount();

    // Pass 2: click print -> active -> unmount cleans both without afterprint
    printSpy.mockClear();
    const view2 = await mountAndPrepare();
    triggerPrint();
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    expect(document.body.classList.contains(expectedBodyClass)).toBe(true);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

    view2.unmount();
    expect(document.body.classList.contains(expectedBodyClass)).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
  }

  it('SubjectAnalysisModal manages printing-subject-analysis and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-subject-analysis',
      mountAndPrepare: async () =>
        render(
          React.createElement(SubjectAnalysisModal, {
            isOpen: true,
            onClose: vi.fn(),
            subjectKey: 'manzil',
            students: [{ id: 'std-1', name: 'محمد ابراہیم', regNo: '101', manzil: 55 }],
            className: 'حفظ اول',
            month: 'نومبر',
            year: '2026',
            madrasaName: 'جامعہ حفظ القرآن الکریم'
          })
        ),
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / PDF' }));
      }
    });
  }, 20000);

  it('SubjectAnalysisModal clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      subjectKey: 'manzil',
      students: [{ id: 'std-1', name: 'محمد ابراہیم', regNo: '101', manzil: 55 }],
      className: 'حفظ اول',
      month: 'نومبر',
      year: '2026',
      madrasaName: 'جامعہ حفظ القرآن الکریم'
    };

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const view1 = render(React.createElement(SubjectAnalysisModal, props));
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / PDF' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-subject-analysis')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-subject-analysis')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(SubjectAnalysisModal, props));
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / PDF' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-subject-analysis')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-subject-analysis')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('CumulativeHifzForm manages printing-hifz-completion and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-hifz-completion',
      mountAndPrepare: async () => {
        const view = render(React.createElement(CumulativeHifzForm, { initialStudentId: 'std-1' }));
        await screen.findByDisplayValue('محمد ابراہیم');
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف ڈاؤن لوڈ' }));
      }
    });
  }, 20000);

  it('CumulativeHifzForm clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(CumulativeHifzForm, { initialStudentId: 'std-1' }));
    await screen.findByDisplayValue('محمد ابراہیم');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف ڈاؤن لوڈ' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-hifz-completion')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-hifz-completion')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(CumulativeHifzForm, { initialStudentId: 'std-1' }));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف ڈاؤن لوڈ' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-hifz-completion')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-hifz-completion')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('StudentParaRecords manages printing-para-records and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-para-records',
      mountAndPrepare: async () => {
        const view = render(React.createElement(StudentParaRecords));
        await screen.findByText('محمد ابراہیم (101)');
        fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 'std-1' } });
        await screen.findByRole('button', { name: 'پرنٹ / پی ڈی ایف' });
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' }));
      }
    });
  }, 20000);

  it('StudentParaRecords clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(StudentParaRecords));
    await screen.findByText('محمد ابراہیم (101)');
    fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 'std-1' } });
    await screen.findByRole('button', { name: 'پرنٹ / پی ڈی ایف' });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // Trigger first print (schedules 3000ms fallback timer) then unmount WITHOUT afterprint
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-para-records')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-para-records')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      // Advance 500ms, then mount next print and trigger its own active print (t = 500ms)
      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(StudentParaRecords));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 'std-1' } });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });

      expect(document.body.classList.contains('printing-para-records')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      // Advance past t = 3000ms of view1 (to t = 3200ms, still before view2's t = 3500ms fallback):
      // view1's unmounted timer must NOT fire and clear view2's class or style.
      await act(async () => {
        vi.advanceTimersByTime(2700);
      });

      expect(document.body.classList.contains('printing-para-records')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('Admissions class list manages printing-class-sheet and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-class-sheet',
      mountAndPrepare: async () => {
        const view = render(React.createElement(Admissions));
        fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));
        await screen.findByText('1 طلباء');
        await screen.findByRole('button', { name: 'پرنٹ لسٹ' });
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ لسٹ' }));
      }
    });
  }, 20000);

  it('Admissions class list clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(Admissions));
    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));
    await screen.findByText('1 طلباء');
    await screen.findByRole('button', { name: 'پرنٹ لسٹ' });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ لسٹ' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-class-sheet')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-class-sheet')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(Admissions));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ لسٹ' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-class-sheet')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-class-sheet')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('Exams class result manages printing-exam-class-result and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-exam-class-result',
      mountAndPrepare: async () => {
        const view = render(React.createElement(Exams));
        fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
        await waitFor(() => {
          expect(document.getElementById('crExamClass')?.options.length).toBeGreaterThan(1);
        });
        fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
        fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
        await screen.findByText('محمد ابراہیم');
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
      }
    });
  }, 20000);

  it('Exams class result clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(Exams));
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
    await waitFor(() => {
      expect(document.getElementById('crExamClass')?.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await screen.findByText('محمد ابراہیم');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(Exams));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
      fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
      fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('Exams individual result manages printing-exam-individual-result and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-exam-individual-result',
      mountAndPrepare: async () => {
        const view = render(React.createElement(Exams));
        fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
        fireEvent.change(document.getElementById('indExamId'), { target: { value: '101' } });
        fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
        await screen.findByText(/سالانہ اوسط/);
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
      }
    });
  }, 20000);

  it('Exams individual result clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(Exams));
    fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
    fireEvent.change(document.getElementById('indExamId'), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await screen.findByText(/سالانہ اوسط/);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-exam-individual-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-exam-individual-result')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(Exams));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
      fireEvent.change(document.getElementById('indExamId'), { target: { value: '101' } });
      fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-exam-individual-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-exam-individual-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('Attendance student report manages printing-attendance-student and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-attendance-student',
      mountAndPrepare: async () => {
        const view = render(React.createElement(Attendance));
        fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
        const sec = document.getElementById('attSection-studentreport');
        const dates = sec.querySelectorAll('input[type="date"]');
        fireEvent.change(sec.querySelector('input[type="text"]'), { target: { value: '101' } });
        fireEvent.change(dates[0], { target: { value: '2026-11-01' } });
        fireEvent.change(dates[1], { target: { value: '2026-11-05' } });
        fireEvent.click(sec.querySelectorAll('.btn-container button')[0]);
        await waitFor(() => {
          expect(document.getElementById('studentAttReportArea')).toBeTruthy();
        });
        return view;
      },
      triggerPrint: () => {
        const sec = document.getElementById('attSection-studentreport');
        fireEvent.click(sec.querySelectorAll('.btn-container button')[1]);
      }
    });
  }, 20000);

  it('Attendance student report clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(Attendance));
    fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
    const sec1 = document.getElementById('attSection-studentreport');
    const dates1 = sec1.querySelectorAll('input[type="date"]');
    fireEvent.change(sec1.querySelector('input[type="text"]'), { target: { value: '101' } });
    fireEvent.change(dates1[0], { target: { value: '2026-11-01' } });
    fireEvent.change(dates1[1], { target: { value: '2026-11-05' } });
    fireEvent.click(sec1.querySelectorAll('.btn-container button')[0]);
    await waitFor(() => {
      expect(document.getElementById('studentAttReportArea')).toBeTruthy();
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(sec1.querySelectorAll('.btn-container button')[1]);
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-attendance-student')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-attendance-student')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(Attendance));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
      const sec2 = document.getElementById('attSection-studentreport');
      const dates2 = sec2.querySelectorAll('input[type="date"]');
      fireEvent.change(sec2.querySelector('input[type="text"]'), { target: { value: '101' } });
      fireEvent.change(dates2[0], { target: { value: '2026-11-01' } });
      fireEvent.change(dates2[1], { target: { value: '2026-11-05' } });
      fireEvent.click(sec2.querySelectorAll('.btn-container button')[0]);
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(sec2.querySelectorAll('.btn-container button')[1]);
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-attendance-student')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-attendance-student')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('Attendance class report manages printing-attendance-class and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-attendance-class',
      mountAndPrepare: async () => {
        const view = render(React.createElement(Attendance));
        fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
        const sec = document.getElementById('attSection-classreport');
        const sel = sec.querySelector('select');
        await waitFor(() => {
          expect(sel.options.length).toBeGreaterThan(1);
        });
        fireEvent.change(sel, { target: { value: 'cls-1' } });
        fireEvent.change(sec.querySelector('input[type="month"]'), { target: { value: '2026-11' } });
        fireEvent.click(sec.querySelectorAll('.btn-container button')[0]);
        await waitFor(() => {
          expect(document.getElementById('classAttReportArea')).toBeTruthy();
        });
        return view;
      },
      triggerPrint: () => {
        const sec = document.getElementById('attSection-classreport');
        fireEvent.click(sec.querySelectorAll('.btn-container button')[1]);
      }
    });
  }, 20000);

  it('Attendance class report clears 3s fallback timer on afterprint and unmount so no leftover timer removes the next print class or style', async () => {
    const view1 = render(React.createElement(Attendance));
    fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
    const sec1 = document.getElementById('attSection-classreport');
    const sel1 = sec1.querySelector('select');
    await waitFor(() => {
      expect(sel1.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(sel1, { target: { value: 'cls-1' } });
    fireEvent.change(sec1.querySelector('input[type="month"]'), { target: { value: '2026-11' } });
    fireEvent.click(sec1.querySelectorAll('.btn-container button')[0]);
    await waitFor(() => {
      expect(document.getElementById('classAttReportArea')).toBeTruthy();
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(sec1.querySelectorAll('.btn-container button')[1]);
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-attendance-class')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-attendance-class')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(React.createElement(Attendance));
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
      const sec2 = document.getElementById('attSection-classreport');
      const sel2 = sec2.querySelector('select');
      fireEvent.change(sel2, { target: { value: 'cls-1' } });
      fireEvent.change(sec2.querySelector('input[type="month"]'), { target: { value: '2026-11' } });
      fireEvent.click(sec2.querySelectorAll('.btn-container button')[0]);
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      fireEvent.click(sec2.querySelectorAll('.btn-container button')[1]);
      await act(async () => {
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      });
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-attendance-class')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-attendance-class')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  }, 20000);
});
