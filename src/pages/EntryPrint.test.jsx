import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Entry from './Entry';
import * as MadrasaContextModule from '../context/MadrasaContext';
import { A4_PRINT_TOKENS } from '../utils/a4PrintTokens';
import { calculateClassGrading } from '../utils/classGrading';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

describe('EntryPrint - Class Monthly Report A4 Landscape PrintPortal Guards', () => {
  const CLASS_UUID = '22222222-2222-4222-8222-222222222222';
  const MADRASA_NAME = 'جامعہ حفظ القرآن الکریم';

  const fixtureClass = {
    id: CLASS_UUID,
    name: 'درجہ اول حفظ',
    class_name: 'درجہ اول حفظ',
    status: 'active'
  };

  const fixtureStudentRecords = [
    {
      id: 'std-1',
      roll_number: '101',
      admRegNo: '101',
      name: 'محمد ابراہیم',
      admName: 'محمد ابراہیم',
      father_name: 'قاری محمد یوسف',
      admFatherName: 'قاری محمد یوسف',
      class_id: CLASS_UUID,
      admClass: CLASS_UUID,
      isAdmissionProfile: true,
      status: 'active'
    }
  ];

  const makeReportStudent = (index, pct = 85, overrides = {}) => ({
    student_id: `std-${index}`,
    regNo: String(100 + index),
    name: `طالب علم ${index}`,
    attendance: 9,
    manzil: 50,
    tajweed: 9,
    islamiat: 8,
    itmaad: 9,
    para: 2,
    tarkoo: 3,
    total: Math.round(pct),
    pct,
    grade: 'ممتاز',
    ...overrides
  });

  const makeYearAClassReportStudents = () => {
    const pcts = [95, 95, 95, 95, 95, 95, 95, 95, 70, 50]; // 80% اعلیٰ, 10% کمزور => اعلیٰ A
    return pcts.map((pct, idx) => makeReportStudent(idx + 1, pct));
  };

  const makeYearBClassReportStudents = () => {
    const pcts = [95, 95, 95, 95, 95, 95, 95, 95, 50, 50]; // 80% اعلیٰ, 20% کمزور => اعلیٰ B
    return pcts.map((pct, idx) => makeReportStudent(idx + 1, pct));
  };

  const makeExam = (students, overrides = {}) => ({
    id: 'exam-1',
    classId: CLASS_UUID,
    className: 'درجہ اول حفظ',
    month: 'اپریل',
    year: '2026',
    students,
    ...overrides
  });

  let printSpy;
  let currentMonthlyExams;

  beforeEach(() => {
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());

    currentMonthlyExams = [makeExam(makeYearAClassReportStudents())];

    const ctx = {
      activeMadrasaId: 'm-1',
      planName: 'standard_madrasa',
      madrasaLoading: false,
      activeMadrasa: { id: 'm-1', name: MADRASA_NAME },
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      loadMadrasaData: (key) => {
        if (key === 'hf_records_v1') {
          return {
            records: fixtureStudentRecords,
            classes: [fixtureClass],
            monthlyExams: currentMonthlyExams
          };
        }
        if (key === 'hf_classes_v1') return { classes: [fixtureClass] };
        if (key === 'hf_monthly_exams_v1') return currentMonthlyExams;
        return {};
      },
      saveMadrasaData: vi.fn(),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue(fixtureStudentRecords),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      fetchMonthlyEvaluationsFromSupabase: vi.fn().mockImplementation(() => Promise.resolve(currentMonthlyExams)),
      saveMonthlyEvaluationToSupabase: vi.fn().mockResolvedValue({}),
      deleteMonthlyEvaluationFromSupabase: vi.fn().mockResolvedValue({}),
      fetchMonthlyLiteracyFromSupabase: vi.fn().mockResolvedValue([]),
      saveMonthlyLiteracyToSupabase: vi.fn().mockResolvedValue({}),
      deleteMonthlyLiteracyFromSupabase: vi.fn().mockResolvedValue({}),
      fetchHifzHalfYearRecordsFromSupabase: vi.fn().mockResolvedValue([]),
      saveHifzHalfYearRecordToSupabase: vi.fn().mockResolvedValue({}),
      updateStudentHifzStartDate: vi.fn().mockResolvedValue({}),
      fetchStudentAttendanceFromSupabase: vi.fn().mockResolvedValue([])
    };

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue(ctx);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const portal = document.getElementById('print-portal-root');
    if (portal && portal.parentNode) {
      portal.parentNode.removeChild(portal);
    }
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  const openClassReportTabAndSetFields = async (selectClass = true) => {
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کی انفرادی رپورٹ' }));
    const sec = document.getElementById('entrySection-classreport');
    const selects = sec.querySelectorAll('select');
    const [classSelect, monthSelect, yearSelect] = selects;
    await waitFor(() => {
      expect(classSelect.options.length).toBeGreaterThan(1);
    });
    if (selectClass) {
      fireEvent.change(classSelect, { target: { value: CLASS_UUID } });
    }
    fireEvent.change(monthSelect, { target: { value: 'اپریل' } });
    fireEvent.change(yearSelect, { target: { value: '2026' } });
    return sec;
  };

  it('CSS guard: EntryPrint.css allows only white/transparent backgrounds, no gradients, resolved font-size >= 10pt, and a4-print.css resets Entry body pseudo-elements', () => {
    const css = fs.readFileSync(path.resolve(__dirname, './EntryPrint.css'), 'utf8');
    const a4Css = fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8');

    expect(a4Css).toContain('body.printing-entry-class::before');
    expect(a4Css).toContain('body.printing-entry-class::after');
    expect(a4Css).toContain('body.printing-entry-student::before');
    expect(a4Css).toContain('body.printing-entry-student::after');
    expect(a4Css).toContain('body.printing-entry-institute::before');
    expect(a4Css).toContain('body.printing-entry-institute::after');

    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(cleanCss.toLowerCase()).not.toContain('gradient');
    expect(cleanCss).toContain('min-width: 0 !important');

    for (const block of cleanCss.split('}')) {
      const parts = block.split('{');
      if (parts.length < 2) continue;
      for (const decl of parts[1].split(';')) {
        const colon = decl.indexOf(':');
        if (colon === -1) continue;
        const prop = decl.slice(0, colon).trim().toLowerCase();
        const val = decl.slice(colon + 1).trim().toLowerCase();
        const cleanVal = val.replace(/\s*!important\s*/i, '').trim();
        if (prop === 'background' || prop === 'background-color') {
          expect(['#ffffff', '#fff', 'transparent', 'none']).toContain(cleanVal);
        }
        if (prop === 'background-image') {
          expect(cleanVal).toBe('none');
        }
      }
    }

    for (const m of cleanCss.matchAll(/#[0-9a-fA-F]{3,6}/g)) {
      expect(['#ffffff', '#fff', '#000000', '#bdbdbd']).toContain(m[0].toLowerCase());
    }

    let checkedCount = 0;
    for (const m of cleanCss.matchAll(/font-size\s*:\s*([^;]+);/g)) {
      let rawVal = m[1].replace(/\s*!important\s*/i, '').trim();
      const varMatch = rawVal.match(/^var\(\s*(--[\w-]+)\s*\)$/);
      if (varMatch) {
        expect(A4_PRINT_TOKENS).toHaveProperty(varMatch[1]);
        rawVal = A4_PRINT_TOKENS[varMatch[1]];
      }
      const sizeMatch = rawVal.match(/^([\d.]+)(pt|px)$/);
      expect(sizeMatch).not.toBeNull();
      const num = parseFloat(sizeMatch[1]);
      const pt = sizeMatch[2] === 'px' ? (num * 72) / 96 : num;
      expect(pt).toBeGreaterThanOrEqual(10);
      checkedCount += 1;
    }
    expect(checkedCount).toBeGreaterThanOrEqual(8);
  });

  it('class monthly report print renders 12 RTL columns in dense landscape sheet, Urdu-only text, اعلیٰ (الف) label, zero controls, and prints once with cleanup on afterprint, Escape and unmount', async () => {
    const view = render(<Entry />);
    const sec = await openClassReportTabAndSetFields();
    expect(calculateClassGrading(makeYearAClassReportStudents()).classGrade).toBe('اعلیٰ A');

    const buttons = sec.querySelectorAll('.btn-container button');
    fireEvent.click(buttons[0]);
    await screen.findByText('طالب علم 1');

    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    fireEvent.click(buttons[1]);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const sheet = portal.querySelector('.print-a4-sheet');
    expect(sheet.classList.contains('print-a4-sheet--landscape')).toBe(true);
    expect(sheet.classList.contains('entry-print-sheet')).toBe(true);
    expect(sheet.getAttribute('dir')).toBe('rtl');
    expect(portal.querySelector('.print-a4-title').textContent).toBe(MADRASA_NAME);

    const heading = portal.querySelector('.print-a4-heading');
    expect(heading.tagName).toBe('DIV');
    expect(heading.textContent).toBe('ماہانہ جائزہ رپورٹ');

    const meta = portal.querySelector('.print-a4-meta').textContent;
    expect(meta).toContain('کلاس: درجہ اول حفظ');
    expect(meta).toContain('اپریل 2026');
    expect(meta).toContain('طلباء: 10');
    expect(meta).toContain('تاریخ:');

    expect(portal.textContent).toContain('اوسط: 88.0%');
    expect(portal.textContent).toContain('درجہ کلاس: اعلیٰ (الف)');
    expect(portal.textContent).toContain('اعلیٰ: 8 (80%)');
    expect(portal.textContent).toContain('اوسط: 1 (10%)');
    expect(portal.textContent).toContain('کمزور: 1 (10%)');
    expect(portal.textContent).toContain('رجسٹریشن نمبر');
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal.querySelectorAll('input, button, select, textarea').length).toBe(0);

    const table = portal.querySelector('table');
    expect(table.classList.contains('print-a4-table--dense')).toBe(true);
    expect(table.classList.contains('entry-print-table--class')).toBe(true);
    expect(table.getAttribute('dir')).toBe('rtl');

    const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
    expect(headers).toEqual([
      'نمبر',
      'رجسٹریشن نمبر',
      'نام',
      'حاضری',
      'منزل',
      'تجوید',
      'اسلامیات',
      'اعتماد',
      'پارہ',
      'رکوع',
      'کل',
      'فیصد'
    ]);
    expect(headers.length).toBe(12);

    const colWidths = Array.from(table.querySelectorAll('colgroup col')).map((c) => c.style.width || 'auto');
    expect(colWidths).toEqual([
      '12mm',
      '22mm',
      'auto',
      '20mm',
      '22mm',
      '20mm',
      '20mm',
      '20mm',
      '16mm',
      '16mm',
      '14mm',
      '30mm'
    ]);
    expect(table.querySelectorAll('tbody tr').length).toBe(10);
    expect(table.querySelector('tbody tr td.entry-print-name-cell')?.textContent).toBe('طالب علم 1');

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-entry-class')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    const clearCallsBeforeAfterprint = clearTimeoutSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(clearCallsBeforeAfterprint);

    // Escape cleanup
    fireEvent.click(buttons[1]);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(2);
    expect(document.body.classList.contains('printing-entry-class')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

    // Unmount cleanup
    fireEvent.click(buttons[1]);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(3);
    expect(document.body.classList.contains('printing-entry-class')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    view.unmount();
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
  });

  it('maps اعلیٰ B class grade to اعلیٰ (ب) in print and emits zero Latin letters', async () => {
    currentMonthlyExams = [makeExam(makeYearBClassReportStudents())];
    expect(calculateClassGrading(makeYearBClassReportStudents()).classGrade).toBe('اعلیٰ B');

    const view = render(<Entry />);
    const sec = await openClassReportTabAndSetFields();
    const buttons = sec.querySelectorAll('.btn-container button');
    fireEvent.click(buttons[0]);
    await screen.findByText('طالب علم 1');
    fireEvent.click(buttons[1]);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });
    const portal = document.getElementById('print-portal-root');
    expect(portal.textContent).toContain('درجہ کلاس: اعلیٰ (ب)');
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('shows role="alert" Urdu notice and never calls window.print when class is missing or report data is missing', async () => {
    currentMonthlyExams = [];
    const view = render(<Entry />);
    const sec = await openClassReportTabAndSetFields(false);
    const printBtn = sec.querySelectorAll('.btn-container button')[1];

    fireEvent.click(printBtn);
    const alert1 = await screen.findByRole('alert');
    expect(alert1.textContent).toBe('پرنٹ کرنے سے پہلے براہِ کرم کلاس منتخب کریں۔');
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .entry-print-sheet')).toBeNull();

    const classSelect = sec.querySelectorAll('select')[0];
    fireEvent.change(classSelect, { target: { value: CLASS_UUID } });
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('اس کلاس اور مہینے کا کوئی ماہانہ جائزہ ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .entry-print-sheet')).toBeNull();
    expect(window.alert).not.toHaveBeenCalled();

    view.unmount();
  });

  it('print always recomputes from the CURRENT monthlyExams instead of reusing cached crResultsData', async () => {
    currentMonthlyExams = [makeExam([makeReportStudent(1, 95)])];
    const view = render(<Entry />);
    const sec = await openClassReportTabAndSetFields();
    const buttons = sec.querySelectorAll('.btn-container button');

    fireEvent.click(buttons[0]);
    await screen.findByText('طالب علم 1');

    // Change the mocked monthly data after viewing the report (same array/object held in state).
    currentMonthlyExams[0].students = [
      makeReportStudent(1, 42, { name: 'طالب علم تازہ', regNo: '501' }),
      makeReportStudent(2, 55, { name: 'طالب علم دوم', regNo: '502' })
    ];

    fireEvent.click(buttons[1]);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    expect(portal.textContent).toContain('طالب علم تازہ');
    expect(portal.textContent).toContain('طالب علم دوم');
    expect(portal.textContent).not.toContain('طالب علم 1');
    expect(portal.textContent).toContain('طلباء: 2');
    expect(portal.querySelectorAll('tbody tr').length).toBe(2);
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('produces identical computed textAlign, direction, fontWeight, padding, width, and backgroundColor under light and dark data-theme for every cell in the class print table', async () => {
    const unwrapMediaPrint = (rawCss) => {
      const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
      let out = '';
      let i = 0;
      while (i < css.length) {
        if (css.startsWith('@media print', i)) {
          const braceOpen = css.indexOf('{', i);
          if (braceOpen === -1) break;
          let depth = 1;
          let j = braceOpen + 1;
          while (j < css.length && depth > 0) {
            if (css[j] === '{') depth += 1;
            else if (css[j] === '}') depth -= 1;
            j += 1;
          }
          out += css.slice(braceOpen + 1, j - 1);
          i = j;
        } else {
          out += css[i];
          i += 1;
        }
      }
      return out.replace(/@page\s*\{[^}]*\}/g, '');
    };

    const injectedStyles = [];
    const addStyle = (cssText) => {
      const styleEl = document.createElement('style');
      styleEl.textContent = cssText;
      document.head.appendChild(styleEl);
      injectedStyles.push(styleEl);
    };

    try {
      addStyle(fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8'));
      addStyle(fs.readFileSync(path.resolve(__dirname, '../dark-mode.css'), 'utf8'));
      addStyle(fs.readFileSync(path.resolve(__dirname, './Entry.css'), 'utf8'));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8')));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, './EntryPrint.css'), 'utf8')));

      const snapshotCellStyles = (portal) => {
        const table = portal.querySelector('table');
        const cols = Array.from(table.querySelectorAll('colgroup col')).map((c) => c.style.width || '');
        const cells = Array.from(table.querySelectorAll('th, td')).map((el, idx) => {
          const cs = getComputedStyle(el);
          return {
            idx,
            tag: el.tagName,
            className: el.className,
            textAlign: cs.textAlign,
            direction: cs.direction,
            fontWeight: cs.fontWeight,
            paddingTop: cs.paddingTop,
            paddingRight: cs.paddingRight,
            paddingBottom: cs.paddingBottom,
            paddingLeft: cs.paddingLeft,
            width: cs.width,
            backgroundColor: cs.backgroundColor
          };
        });
        return { cols, cells };
      };

      currentMonthlyExams = [makeExam([makeReportStudent(1, 90), makeReportStudent(2, 75)])];
      const view = render(<Entry />);
      const sec = await openClassReportTabAndSetFields();
      fireEvent.click(sec.querySelectorAll('.btn-container button')[1]);

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
      });
      const portal = document.getElementById('print-portal-root');
      expect(portal.querySelectorAll('tbody tr').length).toBe(2);

      const table = portal.querySelector('table');
      expect(getComputedStyle(table).minWidth).toBe('0px');

      document.documentElement.setAttribute('data-theme', 'light');
      const lightSnapshot = snapshotCellStyles(portal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const darkSnapshot = snapshotCellStyles(portal);

      expect(darkSnapshot).toEqual(lightSnapshot);
      expect(darkSnapshot.cells.every((c) => c.backgroundColor === 'rgb(255, 255, 255)')).toBe(true);

      const nameCells = darkSnapshot.cells.filter((c) => String(c.className).includes('entry-print-name-cell'));
      expect(nameCells.length).toBe(2);
      for (const c of nameCells) {
        expect(c.textAlign).toBe('right');
        expect(c.direction).toBe('rtl');
        expect(c.fontWeight).toBe('700');
        expect(c.backgroundColor).toBe('rgb(255, 255, 255)');
      }

      const otherCells = darkSnapshot.cells.filter((c) => !String(c.className).includes('entry-print-name-cell'));
      for (const c of otherCells) {
        expect(c.textAlign).toBe('center');
        expect(c.direction).toBe('rtl');
      }

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(printSpy).toHaveBeenCalledTimes(1);
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view.unmount();
    } finally {
      document.documentElement.removeAttribute('data-theme');
      injectedStyles.forEach((s) => s.remove());
    }
  }, 60000);

  const openStudentReportTab = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی انفرادی رپورٹ' }));
    const sec = document.getElementById('entrySection-studentreport');
    await waitFor(() => {
      expect(sec.querySelector('.search-container input')).toBeTruthy();
    });
    return sec;
  };

  const viewStudentReport = async (id = '101') => {
    const sec = await openStudentReportTab();
    const input = sec.querySelector('.search-container input');
    fireEvent.change(input, { target: { value: id } });
    fireEvent.click(sec.querySelector('.search-container button'));
    return sec;
  };

  it('CSS guard: student report rules are normal tier, RTL, white/black, no clipped cells, and mirrored identically in dark mode', () => {
    const css = fs.readFileSync(path.resolve(__dirname, './EntryPrint.css'), 'utf8');
    const a4Css = fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8');

    // a4-print.css resets (verified, not edited)
    expect(a4Css).toContain('body.printing-entry-student::before');
    expect(a4Css).toContain('body.printing-entry-student::after');

    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(cleanCss.toLowerCase()).not.toContain('gradient');
    expect(cleanCss).toContain('body.printing-entry-student #root');
    expect(cleanCss).toContain('body.printing-entry-student #print-portal-root');

    const unwrapMediaPrint = (rawCss) => {
      let out = '';
      let i = 0;
      while (i < rawCss.length) {
        if (rawCss.startsWith('@media print', i)) {
          const braceOpen = rawCss.indexOf('{', i);
          if (braceOpen === -1) break;
          let depth = 1;
          let j = braceOpen + 1;
          while (j < rawCss.length && depth > 0) {
            if (rawCss[j] === '{') depth += 1;
            else if (rawCss[j] === '}') depth -= 1;
            j += 1;
          }
          out += rawCss.slice(braceOpen + 1, j - 1);
          i = j;
        } else {
          out += rawCss[i];
          i += 1;
        }
      }
      return out.replace(/@page\s*\{[^}]*\}/g, '');
    };

    const unwrapped = unwrapMediaPrint(cleanCss);
    const rules = new Map();
    {
      let i = 0;
      while (i < unwrapped.length) {
        const open = unwrapped.indexOf('{', i);
        if (open === -1) break;
        const selText = unwrapped.slice(i, open).trim();
        let depth = 1;
        let j = open + 1;
        while (j < unwrapped.length && depth > 0) {
          if (unwrapped[j] === '{') depth += 1;
          else if (unwrapped[j] === '}') depth -= 1;
          j += 1;
        }
        const body = unwrapped.slice(open + 1, j - 1);
        const decls = body.split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter(Boolean).sort().join(';');
        for (const sel of selText.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
          rules.set(sel, decls);
        }
        i = j;
      }
    }

    const tableSel = '#print-portal-root .entry-print-table--student';
    const dark = (s) => `html[data-theme="dark"] ${s}`;

    expect(rules.get('body.printing-entry-student')).toBe(rules.get(dark('body.printing-entry-student')));
    expect(rules.get('body.printing-entry-student')).toContain('background: #ffffff !important');
    expect(rules.get('body.printing-entry-student')).toContain('color: #000000 !important');
    expect(rules.get('body.printing-entry-student #root')).toBe(rules.get(dark('body.printing-entry-student #root')));
    expect(rules.get('body.printing-entry-student #print-portal-root')).toBe(rules.get(dark('body.printing-entry-student #print-portal-root')));
    expect(rules.get('body.printing-entry-student #print-portal-root')).toContain('position: static !important');

    for (const suffix of ['', ' thead', ' tbody', ' tr', ' th', ' td', ' tbody tr:nth-child(even) td', ' tbody tr:hover td']) {
      const lightSel = tableSel + suffix;
      expect(rules.has(lightSel)).toBe(true);
      expect(rules.has(dark(lightSel))).toBe(true);
      expect(rules.get(dark(lightSel))).toBe(rules.get(lightSel));
    }

    const tableDecls = rules.get(tableSel);
    expect(tableDecls).toContain('width: 100% !important');
    expect(tableDecls).toContain('table-layout: fixed !important');
    expect(tableDecls).toContain('border-collapse: collapse !important');
    expect(tableDecls).toContain('min-width: 0 !important');
    expect(tableDecls).toContain('direction: rtl !important');
    expect(tableDecls).toContain('font-size: var(--a4-td) !important');
    expect(tableDecls).toContain('line-height: var(--a4-line) !important');
    expect(tableDecls).toContain('text-align: center !important');
    expect(tableDecls).toContain('background: #ffffff !important');
    expect(tableDecls).toContain('color: #000000 !important');
    expect(tableDecls).not.toContain('dense');

    expect(rules.get(tableSel + ' thead')).toContain('display: table-header-group !important');
    expect(rules.get(tableSel + ' tr')).toContain('page-break-inside: avoid !important');
    expect(rules.get(tableSel + ' th')).toContain('font-size: var(--a4-th) !important');
    expect(rules.get(tableSel + ' th')).toContain('text-align: center !important');
    expect(rules.get(tableSel + ' th')).toContain('border: 1px solid #bdbdbd !important');
    expect(rules.get(tableSel + ' th')).toContain('overflow: visible !important');
    expect(rules.get(tableSel + ' td')).toContain('font-size: var(--a4-td) !important');
    expect(rules.get(tableSel + ' td')).toContain('line-height: var(--a4-line) !important');
    expect(rules.get(tableSel + ' td')).toContain('text-align: center !important');
    expect(rules.get(tableSel + ' td')).toContain('border: 1px solid #bdbdbd !important');
    expect(rules.get(tableSel + ' td')).toContain('overflow: visible !important');
    expect(rules.get(tableSel + ' td')).toContain('text-overflow: clip !important');
    expect(rules.get(tableSel + ' td')).toContain('padding: var(--a4-pad-y) var(--a4-pad-x) !important');

    const studentDump = Array.from(rules.entries())
      .filter(([sel]) => sel.includes('entry-print-table--student'))
      .map(([, decls]) => decls)
      .join(';');
    expect(studentDump).not.toContain('dense');
    expect(studentDump).not.toContain('ellipsis');

    for (const m of cleanCss.matchAll(/#[0-9a-fA-F]{3,6}/g)) {
      expect(['#ffffff', '#fff', '#000000', '#bdbdbd']).toContain(m[0].toLowerCase());
    }
  });

  it('student individual report print renders 11 RTL normal-tier landscape columns, Urdu-only text, رجسٹریشن نمبر meta, zero controls, and prints once with cleanup on afterprint, Escape and unmount', async () => {
    const view = render(<Entry />);
    const sec = await viewStudentReport('101');

    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const printBtn = sec.querySelector('.report-result-card button');
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const sheet = portal.querySelector('.print-a4-sheet');
    expect(sheet.classList.contains('print-a4-sheet--landscape')).toBe(true);
    expect(sheet.classList.contains('entry-print-sheet')).toBe(true);
    expect(sheet.getAttribute('dir')).toBe('rtl');
    expect(portal.querySelector('.print-a4-title').textContent).toBe(MADRASA_NAME);

    const heading = portal.querySelector('.print-a4-heading');
    expect(heading.tagName).toBe('DIV');
    expect(heading.textContent).toBe('انفرادی رپورٹ');

    const meta = portal.querySelector('.print-a4-meta').textContent;
    expect(meta).toContain('رجسٹریشن نمبر');
    expect(meta).toContain('محمد ابراہیم');
    expect(meta).toContain('کلاس: درجہ اول حفظ');
    expect(meta).toContain('تاریخ:');

    expect(portal.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal.querySelectorAll('input, button, select, textarea').length).toBe(0);

    const table = portal.querySelector('table');
    expect(table.classList.contains('print-a4-table')).toBe(true);
    expect(table.classList.contains('entry-print-table--student')).toBe(true);
    expect(table.classList.contains('print-a4-table--dense')).toBe(false);
    expect(table.getAttribute('dir')).toBe('rtl');

    const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
    expect(headers).toEqual([
      'مہینہ',
      'کلاس',
      'حاضری',
      'منزل',
      'تجوید',
      'اسلامیات',
      'اعتماد',
      'پارہ',
      'رکوع',
      'کل',
      'فیصد'
    ]);
    expect(headers.length).toBe(11);

    const colWidths = Array.from(table.querySelectorAll('colgroup col')).map((c) => c.style.width || 'auto');
    expect(colWidths).toEqual([
      '30mm',
      '45mm',
      '20mm',
      '22mm',
      '20mm',
      '20mm',
      '20mm',
      '18mm',
      '18mm',
      '16mm',
      '35mm'
    ]);

    const rows = table.querySelectorAll('tbody tr');
    expect(rows.length).toBe(1);
    const cells = Array.from(rows[0].querySelectorAll('td')).map((td) => td.textContent.trim());
    expect(cells.length).toBe(11);
    expect(cells[0]).toBe('اپریل 2026');
    expect(cells[1]).toBe('درجہ اول حفظ');
    expect(cells[2]).toBe('9/10');
    expect(cells[9]).toBe('95');
    expect(cells[10]).toBe('95% (ممتاز)');

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-entry-student')).toBe(true);
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    const clearCallsBeforeAfterprint = clearTimeoutSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(clearCallsBeforeAfterprint);

    // Escape cleanup
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(2);
    expect(document.body.classList.contains('printing-entry-student')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

    // Unmount cleanup
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(3);
    expect(document.body.classList.contains('printing-entry-student')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    view.unmount();
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
  });

  it('student report shows role="alert" Urdu notices and never calls window.print when no student is selected or no data exists', async () => {
    const view = render(<Entry />);
    const sec = await viewStudentReport('101');
    const input = sec.querySelector('.search-container input');
    const printBtn = () => sec.querySelector('.report-result-card button');

    // Clear the selected student while the previously viewed report (and its print button) is still on screen
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(printBtn());
    const alert1 = await screen.findByRole('alert');
    expect(alert1.textContent).toBe('پرنٹ کرنے سے پہلے براہِ کرم طالب علم منتخب کریں۔');
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .entry-print-sheet')).toBeNull();

    // Re-select the student but remove all monthly exam data
    fireEvent.change(input, { target: { value: '101' } });
    currentMonthlyExams.length = 0;
    fireEvent.click(printBtn());

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('اس طالب علم کا کوئی ماہانہ جائزہ ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .entry-print-sheet')).toBeNull();
    expect(window.alert).not.toHaveBeenCalled();

    view.unmount();
  });

  it('student report print always recomputes from the CURRENT monthlyExams instead of reusing cached srResultsData', async () => {
    currentMonthlyExams = [makeExam([makeReportStudent(1, 95)])];
    const view = render(<Entry />);
    const sec = await viewStudentReport('101');
    expect(sec.querySelectorAll('.report-result-card tbody tr').length).toBe(1);

    // Push a brand new exam row after the report was already viewed (not part of the cached results array)
    currentMonthlyExams.push(makeExam([
      makeReportStudent(1, 55, { attendance: 4, manzil: 30, tajweed: 5, islamiat: 6, itmaad: 7, para: 5, tarkoo: 6, total: 55 })
    ], { id: 'exam-2', month: 'مئی', className: 'درجہ دوم حفظ' }));

    fireEvent.click(sec.querySelector('.report-result-card button'));
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const rows = portal.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(portal.textContent).toContain('مئی 2026');
    expect(portal.textContent).toContain('درجہ دوم حفظ');
    expect(portal.textContent).toContain('55% (فیل)');
    expect(portal.textContent).toContain('95% (ممتاز)');
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('produces identical computed textAlign, direction, fontWeight, padding, width, and backgroundColor under light and dark data-theme for every cell in the student print table', async () => {
    const unwrapMediaPrint = (rawCss) => {
      const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
      let out = '';
      let i = 0;
      while (i < css.length) {
        if (css.startsWith('@media print', i)) {
          const braceOpen = css.indexOf('{', i);
          if (braceOpen === -1) break;
          let depth = 1;
          let j = braceOpen + 1;
          while (j < css.length && depth > 0) {
            if (css[j] === '{') depth += 1;
            else if (css[j] === '}') depth -= 1;
            j += 1;
          }
          out += css.slice(braceOpen + 1, j - 1);
          i = j;
        } else {
          out += css[i];
          i += 1;
        }
      }
      return out.replace(/@page\s*\{[^}]*\}/g, '');
    };

    const injectedStyles = [];
    const addStyle = (cssText) => {
      const styleEl = document.createElement('style');
      styleEl.textContent = cssText;
      document.head.appendChild(styleEl);
      injectedStyles.push(styleEl);
    };

    try {
      addStyle(fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8'));
      addStyle(fs.readFileSync(path.resolve(__dirname, '../dark-mode.css'), 'utf8'));
      addStyle(fs.readFileSync(path.resolve(__dirname, './Entry.css'), 'utf8'));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8')));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, './EntryPrint.css'), 'utf8')));

      const snapshotCellStyles = (portal) => {
        const table = portal.querySelector('.entry-print-table--student');
        const cols = Array.from(table.querySelectorAll('colgroup col')).map((c) => c.style.width || '');
        const cells = Array.from(table.querySelectorAll('th, td')).map((el, idx) => {
          const cs = getComputedStyle(el);
          return {
            idx,
            tag: el.tagName,
            className: el.className,
            textAlign: cs.textAlign,
            direction: cs.direction,
            fontWeight: cs.fontWeight,
            paddingTop: cs.paddingTop,
            paddingRight: cs.paddingRight,
            paddingBottom: cs.paddingBottom,
            paddingLeft: cs.paddingLeft,
            width: cs.width,
            backgroundColor: cs.backgroundColor
          };
        });
        return { cols, cells };
      };

      currentMonthlyExams = [
        makeExam([makeReportStudent(1, 90)]),
        makeExam([makeReportStudent(1, 75)], { id: 'exam-2', month: 'مئی' })
      ];
      const view = render(<Entry />);
      const sec = await viewStudentReport('101');
      fireEvent.click(sec.querySelector('.report-result-card button'));

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
      });
      const portal = document.getElementById('print-portal-root');
      const table = portal.querySelector('.entry-print-table--student');
      expect(table.querySelectorAll('tbody tr').length).toBe(2);
      expect(table.querySelectorAll('thead th').length).toBe(11);
      expect(portal.querySelector('.print-a4-table--dense')).toBeNull();
      expect(getComputedStyle(table).minWidth).toBe('0px');

      document.documentElement.setAttribute('data-theme', 'light');
      const lightSnapshot = snapshotCellStyles(portal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const darkSnapshot = snapshotCellStyles(portal);

      expect(darkSnapshot).toEqual(lightSnapshot);
      expect(lightSnapshot.cols).toEqual(['30mm', '45mm', '20mm', '22mm', '20mm', '20mm', '20mm', '18mm', '18mm', '16mm', '35mm']);
      expect(darkSnapshot.cells.length).toBe(33);
      expect(darkSnapshot.cells.every((c) => c.backgroundColor === 'rgb(255, 255, 255)')).toBe(true);
      expect(darkSnapshot.cells.every((c) => c.textAlign === 'center')).toBe(true);
      expect(darkSnapshot.cells.every((c) => c.direction === 'rtl')).toBe(true);

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(printSpy).toHaveBeenCalledTimes(1);
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view.unmount();
    } finally {
      document.documentElement.removeAttribute('data-theme');
      injectedStyles.forEach((s) => s.remove());
    }
  }, 60000);

  it('class report print still works after the student report print was added, and only one body class is active at a time', async () => {
    const view = render(<Entry />);
    const sec = await openClassReportTabAndSetFields();
    const buttons = sec.querySelectorAll('.btn-container button');
    fireEvent.click(buttons[0]);
    await screen.findByText('طالب علم 1');
    fireEvent.click(buttons[1]);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });
    const portal = document.getElementById('print-portal-root');
    expect(portal.querySelector('.entry-print-table--student')).toBeNull();
    expect(portal.querySelectorAll('thead th').length).toBe(12);
    expect(portal.querySelector('.print-a4-table--dense')).toBeTruthy();

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-entry-class')).toBe(true);
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    view.unmount();
  });

  const openInstituteTab = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'نتیجہ ماہانہ جائزہ — پورا ادارہ' }));
    const sec = document.getElementById('entrySection-instituteresult');
    await waitFor(() => {
      expect(sec.querySelectorAll('select').length).toBe(2);
    });
    const [monthSelect, yearSelect] = sec.querySelectorAll('select');
    fireEvent.change(monthSelect, { target: { value: 'اپریل' } });
    fireEvent.change(yearSelect, { target: { value: '2026' } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    return sec;
  };

  const makeInstituteExams = () => [
    makeExam(makeYearAClassReportStudents(), {
      id: 'exam-1',
      classId: CLASS_UUID,
      className: 'درجہ اول حفظ'
    }),
    makeExam(makeYearBClassReportStudents(), {
      id: 'exam-2',
      classId: '33333333-3333-4333-8333-333333333333',
      className: 'درجہ دوم حفظ'
    })
  ];

  it('CSS guard: institute result rules are normal tier, RTL, white/black, no nowrap on data cells, and mirrored identically in dark mode', () => {
    const css = fs.readFileSync(path.resolve(__dirname, './EntryPrint.css'), 'utf8');
    const a4Css = fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8');

    // a4-print.css resets (verified, not edited)
    expect(a4Css).toContain('body.printing-entry-institute::before');
    expect(a4Css).toContain('body.printing-entry-institute::after');

    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(cleanCss.toLowerCase()).not.toContain('gradient');
    expect(cleanCss).toContain('body.printing-entry-institute #root');
    expect(cleanCss).toContain('body.printing-entry-institute #print-portal-root');

    const unwrapMediaPrint = (rawCss) => {
      let out = '';
      let i = 0;
      while (i < rawCss.length) {
        if (rawCss.startsWith('@media print', i)) {
          const braceOpen = rawCss.indexOf('{', i);
          if (braceOpen === -1) break;
          let depth = 1;
          let j = braceOpen + 1;
          while (j < rawCss.length && depth > 0) {
            if (rawCss[j] === '{') depth += 1;
            else if (rawCss[j] === '}') depth -= 1;
            j += 1;
          }
          out += rawCss.slice(braceOpen + 1, j - 1);
          i = j;
        } else {
          out += rawCss[i];
          i += 1;
        }
      }
      return out.replace(/@page\s*\{[^}]*\}/g, '');
    };

    const unwrapped = unwrapMediaPrint(cleanCss);
    const rules = new Map();
    {
      let i = 0;
      while (i < unwrapped.length) {
        const open = unwrapped.indexOf('{', i);
        if (open === -1) break;
        const selText = unwrapped.slice(i, open).trim();
        let depth = 1;
        let j = open + 1;
        while (j < unwrapped.length && depth > 0) {
          if (unwrapped[j] === '{') depth += 1;
          else if (unwrapped[j] === '}') depth -= 1;
          j += 1;
        }
        const body = unwrapped.slice(open + 1, j - 1);
        const decls = body.split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter(Boolean).sort().join(';');
        for (const sel of selText.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
          rules.set(sel, decls);
        }
        i = j;
      }
    }

    const tableSel = '#print-portal-root .entry-print-table--institute';
    const dark = (s) => `html[data-theme="dark"] ${s}`;

    expect(rules.get('body.printing-entry-institute')).toBe(rules.get(dark('body.printing-entry-institute')));
    expect(rules.get('body.printing-entry-institute')).toContain('background: #ffffff !important');
    expect(rules.get('body.printing-entry-institute')).toContain('color: #000000 !important');
    expect(rules.get('body.printing-entry-institute #root')).toBe(rules.get(dark('body.printing-entry-institute #root')));
    expect(rules.get('body.printing-entry-institute #print-portal-root')).toBe(rules.get(dark('body.printing-entry-institute #print-portal-root')));
    expect(rules.get('body.printing-entry-institute #print-portal-root')).toContain('position: static !important');

    for (const suffix of [
      '',
      ' thead',
      ' tbody',
      ' tr',
      ' th',
      ' td',
      ' tbody tr:nth-child(even) td',
      ' tbody tr:hover td',
      ' td.entry-print-class-cell',
      ' tbody tr:nth-child(even) td.entry-print-class-cell',
      ' tbody tr:hover td.entry-print-class-cell',
      ' td.entry-print-best-cell',
      ' tbody tr:nth-child(even) td.entry-print-best-cell',
      ' tbody tr:hover td.entry-print-best-cell'
    ]) {
      const lightSel = tableSel + suffix;
      expect(rules.has(lightSel)).toBe(true);
      expect(rules.has(dark(lightSel))).toBe(true);
      expect(rules.get(dark(lightSel))).toBe(rules.get(lightSel));
    }

    const tableDecls = rules.get(tableSel);
    expect(tableDecls).toContain('width: 100% !important');
    expect(tableDecls).toContain('table-layout: fixed !important');
    expect(tableDecls).toContain('border-collapse: collapse !important');
    expect(tableDecls).toContain('min-width: 0 !important');
    expect(tableDecls).toContain('direction: rtl !important');
    expect(tableDecls).toContain('font-size: var(--a4-td) !important');
    expect(tableDecls).toContain('line-height: var(--a4-line) !important');
    expect(tableDecls).toContain('text-align: center !important');
    expect(tableDecls).toContain('background: #ffffff !important');
    expect(tableDecls).toContain('color: #000000 !important');
    expect(tableDecls).not.toContain('dense');

    expect(rules.get(tableSel + ' thead')).toContain('display: table-header-group !important');
    expect(rules.get(tableSel + ' tr')).toContain('page-break-inside: avoid !important');
    expect(rules.get(tableSel + ' th')).toContain('font-size: var(--a4-th) !important');
    expect(rules.get(tableSel + ' th')).toContain('text-align: center !important');
    expect(rules.get(tableSel + ' th')).toContain('border: 1px solid #bdbdbd !important');
    expect(rules.get(tableSel + ' th')).toContain('white-space: normal !important');
    expect(rules.get(tableSel + ' td')).toContain('font-size: var(--a4-td) !important');
    expect(rules.get(tableSel + ' td')).toContain('line-height: var(--a4-line) !important');
    expect(rules.get(tableSel + ' td')).toContain('text-align: center !important');
    expect(rules.get(tableSel + ' td')).toContain('border: 1px solid #bdbdbd !important');
    expect(rules.get(tableSel + ' td')).toContain('white-space: normal !important');
    expect(rules.get(tableSel + ' td')).toContain('overflow: visible !important');
    expect(rules.get(tableSel + ' td')).toContain('text-overflow: clip !important');
    expect(rules.get(tableSel + ' td')).toContain('padding: var(--a4-pad-y) var(--a4-pad-x) !important');
    expect(rules.get(tableSel + ' th')).not.toContain('nowrap');
    expect(rules.get(tableSel + ' td')).not.toContain('nowrap');
    expect(rules.get(tableSel + ' td')).not.toContain('ellipsis');

    expect(rules.get(tableSel + ' td.entry-print-class-cell')).toContain('text-align: right !important');
    expect(rules.get(tableSel + ' td.entry-print-class-cell')).toContain('font-weight: 700 !important');
    expect(rules.get(tableSel + ' td.entry-print-best-cell')).toContain('text-align: right !important');

    const instituteDump = Array.from(rules.entries())
      .filter(([sel]) => sel.includes('entry-print-table--institute') || sel.includes('printing-entry-institute') || sel.includes('entry-print-class-cell') || sel.includes('entry-print-best-cell'))
      .map(([, decls]) => decls)
      .join(';');
    expect(instituteDump).not.toContain('dense');

    for (const m of cleanCss.matchAll(/#[0-9a-fA-F]{3,6}/g)) {
      expect(['#ffffff', '#fff', '#000000', '#bdbdbd']).toContain(m[0].toLowerCase());
    }
  });

  it('institute result print renders 8 RTL normal-tier landscape columns, summary chips, Urdu-only text, zero controls, and prints once with cleanup on afterprint, Escape and unmount', async () => {
    currentMonthlyExams = makeInstituteExams();
    const view = render(<Entry />);
    const sec = await openInstituteTab();
    const printBtn = sec.querySelectorAll('.form-section-card button')[1];

    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const sheet = portal.querySelector('.print-a4-sheet');
    expect(sheet.classList.contains('print-a4-sheet--landscape')).toBe(true);
    expect(sheet.classList.contains('entry-print-sheet')).toBe(true);
    expect(sheet.getAttribute('dir')).toBe('rtl');
    expect(portal.querySelector('.print-a4-title').textContent).toBe(MADRASA_NAME);

    const heading = portal.querySelector('.print-a4-heading');
    expect(heading.tagName).toBe('DIV');
    expect(heading.textContent).toBe('نتیجہ ماہانہ جائزہ');

    const meta = portal.querySelector('.print-a4-meta').textContent;
    expect(meta).toContain('اپریل 2026');
    expect(meta).toContain('پورا ادارہ');
    expect(meta).toContain('کل کلاسز: 2');
    expect(meta).toContain('تاریخ:');

    const chips = Array.from(portal.querySelectorAll('.entry-print-summary-row .entry-print-chip')).map((c) => c.textContent.replace(/\s+/g, ' ').trim());
    expect(chips.length).toBe(7);
    expect(chips[0]).toBe('کل کلاسز: 2');
    expect(chips[1]).toBe('کل طلباء: 20');
    expect(chips[2]).toBe('مجموعی اوسط: 87.0%');
    expect(chips[3]).toBe('ادارے کا مجموعی درجہ: اعلیٰ (الف)');
    expect(chips[4]).toBe('اعلیٰ کلاسیں (اعلیٰ (الف) اور اعلیٰ (ب)): 2 (100%)');
    expect(chips[5]).toBe('اوسط کلاسیں: 0 (0%)');
    expect(chips[6]).toBe('کمزور کلاسیں: 0 (0%)');

    expect(portal.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal.querySelectorAll('input, button, select, textarea').length).toBe(0);

    const table = portal.querySelector('table');
    expect(table.classList.contains('print-a4-table')).toBe(true);
    expect(table.classList.contains('entry-print-table--institute')).toBe(true);
    expect(table.classList.contains('print-a4-table--dense')).toBe(false);
    expect(table.getAttribute('dir')).toBe('rtl');

    const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
    expect(headers).toEqual([
      'کلاس',
      'طلباء',
      'اوسط',
      'درجہ کلاس',
      'اعلیٰ طلبہ (80٪+)',
      'اوسط طلبہ (60-79٪)',
      'کمزور طلبہ (60٪ سے کم)',
      'نمایاں طالب علم'
    ]);
    expect(headers.length).toBe(8);

    const colWidths = Array.from(table.querySelectorAll('colgroup col')).map((c) => c.style.width || 'auto');
    expect(colWidths).toEqual(['auto', '18mm', '22mm', '32mm', '32mm', '34mm', '36mm', '52mm']);

    const rows = table.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    const row1 = Array.from(rows[0].querySelectorAll('td')).map((td) => td.textContent.trim());
    const row2 = Array.from(rows[1].querySelectorAll('td')).map((td) => td.textContent.trim());
    expect(row1).toEqual(['درجہ اول حفظ', '10', '88.0%', 'اعلیٰ (الف)', '8 (80%)', '1 (10%)', '1 (10%)', 'طالب علم 1 (95%)']);
    expect(row2).toEqual(['درجہ دوم حفظ', '10', '86.0%', 'اعلیٰ (ب)', '8 (80%)', '0 (0%)', '2 (20%)', 'طالب علم 1 (95%)']);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-entry-institute')).toBe(true);
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    const clearCallsBeforeAfterprint = clearTimeoutSpy.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-institute')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(clearCallsBeforeAfterprint);

    // Escape cleanup
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeTruthy();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(2);
    expect(document.body.classList.contains('printing-entry-institute')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.body.classList.contains('printing-entry-institute')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

    // Unmount cleanup
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeTruthy();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(3);
    expect(document.body.classList.contains('printing-entry-institute')).toBe(true);
    expect(document.querySelector('style[data-print-page="a4-landscape"]')).toBeTruthy();

    view.unmount();
    expect(document.body.classList.contains('printing-entry-institute')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
  });

  it('institute result shows role="alert" Urdu notices and never calls window.print when month/year selection is missing or no data exists', async () => {
    currentMonthlyExams = makeInstituteExams();
    const view = render(<Entry />);
    const sec = await openInstituteTab();
    const [monthSelect] = sec.querySelectorAll('select');
    const printBtn = sec.querySelectorAll('.form-section-card button')[1];

    // Missing selection
    fireEvent.change(monthSelect, { target: { value: '' } });
    fireEvent.click(printBtn);
    const alert1 = await screen.findByRole('alert');
    expect(alert1.textContent).toBe('پرنٹ کرنے سے پہلے براہِ کرم مہینہ اور سال منتخب کریں۔');
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .entry-print-sheet')).toBeNull();
    expect(window.alert).not.toHaveBeenCalled();
    view.unmount();

    // No data for the selected month/year
    currentMonthlyExams = [];
    const view2 = render(<Entry />);
    const sec2 = await openInstituteTab();
    fireEvent.click(sec2.querySelectorAll('.form-section-card button')[1]);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('اس مہینے کا کوئی ماہانہ جائزہ ریکارڈ موجود نہیں ہے، اس لیے پرنٹ نہیں کیا جا سکتا۔');
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .entry-print-sheet')).toBeNull();
    expect(window.alert).not.toHaveBeenCalled();
    view2.unmount();
  });

  it('institute result print always recomputes from the CURRENT monthlyExams instead of reusing cached irResultsData', async () => {
    currentMonthlyExams = makeInstituteExams();
    const view = render(<Entry />);
    const sec = await openInstituteTab();
    const [viewBtn, printBtn] = sec.querySelectorAll('.form-section-card button');

    fireEvent.click(viewBtn);
    await waitFor(() => {
      expect(sec.querySelectorAll('.report-result-card tbody tr').length).toBe(2);
    });

    // Add a brand new class exam row after the report was already viewed (not part of the cached results array)
    currentMonthlyExams.push(makeExam(
      [makeReportStudent(1, 95, { name: 'طالب علم تازہ', regNo: '901' })],
      { id: 'exam-3', classId: '44444444-4444-4444-8444-444444444444', className: 'درجہ سوم حفظ' }
    ));

    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const rows = portal.querySelectorAll('tbody tr');
    expect(rows.length).toBe(3);
    expect(portal.textContent).toContain('درجہ سوم حفظ');
    expect(portal.textContent).toContain('طالب علم تازہ (95%)');
    expect(portal.textContent).toContain('کل کلاسز: 3');
    expect(portal.textContent).toContain('کل طلباء: 21');
    expect(portal.textContent).toContain('مجموعی اوسط: 87.4%');
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('produces identical computed textAlign, direction, fontWeight, padding, width, and backgroundColor under light and dark data-theme for every cell in the institute print table', async () => {
    const unwrapMediaPrint = (rawCss) => {
      const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
      let out = '';
      let i = 0;
      while (i < css.length) {
        if (css.startsWith('@media print', i)) {
          const braceOpen = css.indexOf('{', i);
          if (braceOpen === -1) break;
          let depth = 1;
          let j = braceOpen + 1;
          while (j < css.length && depth > 0) {
            if (css[j] === '{') depth += 1;
            else if (css[j] === '}') depth -= 1;
            j += 1;
          }
          out += css.slice(braceOpen + 1, j - 1);
          i = j;
        } else {
          out += css[i];
          i += 1;
        }
      }
      return out.replace(/@page\s*\{[^}]*\}/g, '');
    };

    const injectedStyles = [];
    const addStyle = (cssText) => {
      const styleEl = document.createElement('style');
      styleEl.textContent = cssText;
      document.head.appendChild(styleEl);
      injectedStyles.push(styleEl);
    };

    try {
      addStyle(fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8'));
      addStyle(fs.readFileSync(path.resolve(__dirname, '../dark-mode.css'), 'utf8'));
      addStyle(fs.readFileSync(path.resolve(__dirname, './Entry.css'), 'utf8'));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8')));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, './EntryPrint.css'), 'utf8')));

      const snapshotCellStyles = (portal) => {
        const table = portal.querySelector('.entry-print-table--institute');
        const cols = Array.from(table.querySelectorAll('colgroup col')).map((c) => c.style.width || '');
        const cells = Array.from(table.querySelectorAll('th, td')).map((el, idx) => {
          const cs = getComputedStyle(el);
          return {
            idx,
            tag: el.tagName,
            className: el.className,
            textAlign: cs.textAlign,
            direction: cs.direction,
            fontWeight: cs.fontWeight,
            paddingTop: cs.paddingTop,
            paddingRight: cs.paddingRight,
            paddingBottom: cs.paddingBottom,
            paddingLeft: cs.paddingLeft,
            width: cs.width,
            backgroundColor: cs.backgroundColor
          };
        });
        return { cols, cells };
      };

      currentMonthlyExams = makeInstituteExams();
      const view = render(<Entry />);
      const sec = await openInstituteTab();
      fireEvent.click(sec.querySelectorAll('.form-section-card button')[1]);

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeTruthy();
      });
      const portal = document.getElementById('print-portal-root');
      const table = portal.querySelector('.entry-print-table--institute');
      expect(table.querySelectorAll('tbody tr').length).toBe(2);
      expect(table.querySelectorAll('thead th').length).toBe(8);
      expect(portal.querySelector('.print-a4-table--dense')).toBeNull();
      expect(getComputedStyle(table).minWidth).toBe('0px');

      document.documentElement.setAttribute('data-theme', 'light');
      const lightSnapshot = snapshotCellStyles(portal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const darkSnapshot = snapshotCellStyles(portal);

      expect(darkSnapshot).toEqual(lightSnapshot);
      expect(lightSnapshot.cols).toEqual(['', '18mm', '22mm', '32mm', '32mm', '34mm', '36mm', '52mm']);
      // 2 rows x 8 cells + 8 headers = 24 cells
      expect(darkSnapshot.cells.length).toBe(24);
      expect(darkSnapshot.cells.every((c) => c.backgroundColor === 'rgb(255, 255, 255)')).toBe(true);
      expect(darkSnapshot.cells.every((c) => c.direction === 'rtl')).toBe(true);

      const classCells = darkSnapshot.cells.filter((c) => String(c.className).includes('entry-print-class-cell'));
      expect(classCells.length).toBe(2);
      for (const c of classCells) {
        expect(c.textAlign).toBe('right');
        expect(c.direction).toBe('rtl');
        expect(c.fontWeight).toBe('700');
        expect(c.backgroundColor).toBe('rgb(255, 255, 255)');
      }

      const bestCells = darkSnapshot.cells.filter((c) => String(c.className).includes('entry-print-best-cell'));
      expect(bestCells.length).toBe(2);
      for (const c of bestCells) {
        expect(c.textAlign).toBe('right');
        expect(c.direction).toBe('rtl');
        expect(c.backgroundColor).toBe('rgb(255, 255, 255)');
      }

      const otherCells = darkSnapshot.cells.filter((c) => !String(c.className).includes('entry-print-class-cell') && !String(c.className).includes('entry-print-best-cell'));
      expect(otherCells.length).toBe(20);
      for (const c of otherCells) {
        expect(c.textAlign).toBe('center');
        expect(c.direction).toBe('rtl');
      }

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(printSpy).toHaveBeenCalledTimes(1);
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view.unmount();
    } finally {
      document.documentElement.removeAttribute('data-theme');
      injectedStyles.forEach((s) => s.remove());
    }
  }, 60000);

  it('class report and student report prints still work after the institute print was added, with only one body class active at a time', async () => {
    // Class report
    const classView = render(<Entry />);
    const classSec = await openClassReportTabAndSetFields();
    const classButtons = classSec.querySelectorAll('.btn-container button');
    fireEvent.click(classButtons[0]);
    await screen.findByText('طالب علم 1');
    fireEvent.click(classButtons[1]);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeTruthy();
    });
    expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeNull();
    expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeNull();
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-entry-class')).toBe(true);
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.body.classList.contains('printing-entry-institute')).toBe(false);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    classView.unmount();

    // Student report
    const studentView = render(<Entry />);
    const studentSec = await viewStudentReport('101');
    fireEvent.click(studentSec.querySelector('.report-result-card button'));
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });
    expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeNull();
    expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeNull();
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(2);
    expect(document.body.classList.contains('printing-entry-student')).toBe(true);
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.body.classList.contains('printing-entry-institute')).toBe(false);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    studentView.unmount();

    // Institute result
    currentMonthlyExams = makeInstituteExams();
    const instituteView = render(<Entry />);
    const instituteSec = await openInstituteTab();
    fireEvent.click(instituteSec.querySelectorAll('.form-section-card button')[1]);
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--institute')).toBeTruthy();
    });
    expect(document.querySelector('#print-portal-root .entry-print-table--class')).toBeNull();
    expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeNull();
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(3);
    expect(document.body.classList.contains('printing-entry-institute')).toBe(true);
    expect(document.body.classList.contains('printing-entry-class')).toBe(false);
    expect(document.body.classList.contains('printing-entry-student')).toBe(false);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-entry-institute')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    instituteView.unmount();
  });

  const getScreenStudentAverageText = (sec) => {
    const line = Array.from(sec.querySelectorAll('.report-result-card div'))
      .find((d) => d.textContent.trim().startsWith('مجموعی اوسط:'));
    return line ? line.textContent.replace(/\s+/g, ' ').trim() : null;
  };

  const getPrintChipTexts = (portal) => Array.from(portal.querySelectorAll('.entry-print-summary-row .entry-print-chip'))
    .map((c) => c.textContent.replace(/\s+/g, ' ').trim());

  it('student report matches rows and overall average when the stored regNo is a NUMBER and the typed id is the matching string', async () => {
    const originalAdmRegNo = fixtureStudentRecords[0].admRegNo;
    fixtureStudentRecords[0].admRegNo = '7';
    try {
      currentMonthlyExams = [makeExam([makeReportStudent(1, 95, { regNo: 7 })])];
      const view = render(<Entry />);
      const sec = await viewStudentReport('7');

      const rows = sec.querySelectorAll('.report-result-card tbody tr');
      expect(rows.length).toBe(1);
      const cells = Array.from(rows[0].querySelectorAll('td')).map((td) => td.textContent.trim());
      expect(cells[2]).toBe('9/10');
      expect(cells[9]).toBe('95');
      expect(cells[10]).toBe('95% (ممتاز)');
      expect(getScreenStudentAverageText(sec)).toBe('مجموعی اوسط: 95.0% (ممتاز)');

      fireEvent.click(sec.querySelector('.report-result-card button'));
      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
      });

      const portal = document.getElementById('print-portal-root');
      const printCells = Array.from(portal.querySelectorAll('.entry-print-table--student tbody tr td')).map((td) => td.textContent.trim());
      expect(printCells.length).toBe(11);
      expect(printCells[2]).toBe('9/10');
      expect(printCells[9]).toBe('95');
      expect(printCells[10]).toBe('95% (ممتاز)');
      expect(getPrintChipTexts(portal)).toEqual(['مجموعی اوسط: 95.0% (ممتاز)']);
      expect(portal.textContent).not.toMatch(/[A-Za-z]/);

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(printSpy).toHaveBeenCalledTimes(1);
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view.unmount();
    } finally {
      fixtureStudentRecords[0].admRegNo = originalAdmRegNo;
    }
  });

  it('student report matches rows and overall average when the typed id has leading/trailing spaces', async () => {
    currentMonthlyExams = [makeExam([makeReportStudent(1, 95)])];
    const view = render(<Entry />);
    const sec = await viewStudentReport(' 101 ');

    const rows = sec.querySelectorAll('.report-result-card tbody tr');
    expect(rows.length).toBe(1);
    const cells = Array.from(rows[0].querySelectorAll('td')).map((td) => td.textContent.trim());
    expect(cells[2]).toBe('9/10');
    expect(cells[9]).toBe('95');
    expect(cells[10]).toBe('95% (ممتاز)');
    expect(getScreenStudentAverageText(sec)).toBe('مجموعی اوسط: 95.0% (ممتاز)');

    fireEvent.click(sec.querySelector('.report-result-card button'));
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const printCells = Array.from(portal.querySelectorAll('.entry-print-table--student tbody tr td')).map((td) => td.textContent.trim());
    expect(printCells.length).toBe(11);
    expect(printCells[2]).toBe('9/10');
    expect(printCells[9]).toBe('95');
    expect(printCells[10]).toBe('95% (ممتاز)');
    expect(getPrintChipTexts(portal)).toEqual(['مجموعی اوسط: 95.0% (ممتاز)']);
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('student report print contains one overall-average chip with the exact same number and grade text as the screen and zero Latin letters', async () => {
    currentMonthlyExams = [
      makeExam([makeReportStudent(1, 95)]),
      makeExam([
        makeReportStudent(1, 55, { attendance: 4, manzil: 30, tajweed: 5, islamiat: 6, itmaad: 7, para: 5, tarkoo: 6, total: 55 })
      ], { id: 'exam-2', month: 'مئی', className: 'درجہ دوم حفظ' })
    ];
    const view = render(<Entry />);
    const sec = await viewStudentReport('101');

    const screenAverage = getScreenStudentAverageText(sec);
    expect(screenAverage).toBe('مجموعی اوسط: 75.0% (جید)');

    fireEvent.click(sec.querySelector('.report-result-card button'));
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const chipTexts = getPrintChipTexts(portal);
    expect(chipTexts.length).toBe(1);
    expect(chipTexts[0]).toBe(screenAverage);
    expect(portal.querySelectorAll('.entry-print-header .entry-print-summary-row').length).toBe(1);
    expect(portal.querySelectorAll('.entry-print-table--student tbody tr').length).toBe(2);
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('student report print overall-average chip recomputes from the CURRENT monthlyExams instead of the cached srResultsData', async () => {
    currentMonthlyExams = [makeExam([makeReportStudent(1, 95)])];
    const view = render(<Entry />);
    const sec = await viewStudentReport('101');
    expect(getScreenStudentAverageText(sec)).toBe('مجموعی اوسط: 95.0% (ممتاز)');

    // Add a brand new exam row after the report was already viewed (not part of the cached results array)
    currentMonthlyExams.push(makeExam([
      makeReportStudent(1, 55, { attendance: 4, manzil: 30, tajweed: 5, islamiat: 6, itmaad: 7, para: 5, tarkoo: 6, total: 55 })
    ], { id: 'exam-2', month: 'مئی', className: 'درجہ دوم حفظ' }));

    fireEvent.click(sec.querySelector('.report-result-card button'));
    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .entry-print-table--student')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    expect(portal.querySelectorAll('.entry-print-table--student tbody tr').length).toBe(2);
    const chipTexts = getPrintChipTexts(portal);
    expect(chipTexts.length).toBe(1);
    expect(chipTexts[0]).toBe('مجموعی اوسط: 75.0% (جید)');
    expect(portal.textContent).toContain('55% (فیل)');
    expect(portal.textContent).not.toContain('95.0%');
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);
    // The cached value viewed earlier was 95.0%; print produced the recomputed 75.0%
    expect(getScreenStudentAverageText(sec)).toBe('مجموعی اوسط: 75.0% (جید)');

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });
});
