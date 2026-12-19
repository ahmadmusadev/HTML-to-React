import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Entry from './Entry';
import * as MadrasaContextModule from '../context/MadrasaContext';
import { A4_PRINT_TOKENS } from '../utils/a4PrintTokens';
import { calculateClassGrading } from '../utils/classGrading';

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
});
