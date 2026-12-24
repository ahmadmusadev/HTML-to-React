import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Exams from './Exams';
import * as MadrasaContextModule from '../context/MadrasaContext';
import { A4_PRINT_TOKENS } from '../utils/a4PrintTokens';
import { calculateClassGrading } from '../utils/classGrading';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

describe('ExamsPrint - A4 PrintPortal Guards & Behavior', () => {
  const currentYear = new Date().getFullYear();
  const fixtureClass = {
    id: 'cls-1',
    name: 'حفظ اول',
    class_name: 'حفظ اول',
    teacher: 'مولانا عبدالرحمن'
  };
  const fixtureStudent = {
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
  const fixtureExamRow = {
    id: 'er-1',
    student_id: 'std-1',
    class_id: 'cls-1',
    term: 'first',
    year: currentYear,
    target_ruku: 100,
    achieved_ruku: 92,
    pct: 92,
    students: { name: 'محمد ابراہیم', roll_number: '101' },
    classes: { class_name: 'حفظ اول' }
  };

  let printSpy;

  beforeEach(() => {
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: 'm-1',
      planName: 'standard_madrasa',
      madrasaLoading: false,
      activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      loadMadrasaData: () => ({
        records: [fixtureStudent],
        classes: [fixtureClass],
        examMiqdar: [],
        examResults: []
      }),
      saveMadrasaData: vi.fn(),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([fixtureStudent]),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      fetchExamMiqdarFromSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarToSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarSingle: vi.fn().mockResolvedValue({}),
      fetchExamResultsFromSupabase: vi.fn().mockResolvedValue([fixtureExamRow]),
      upsertExamResultsToSupabase: vi.fn().mockResolvedValue([]),
      fetchMonthlyLiteracyFromSupabase: vi.fn().mockResolvedValue([])
    });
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

  it('CSS guard: ExamsPrint.css uses only white/transparent backgrounds, no background-image gradients, and resolved font sizes >= 10pt', () => {
    const css = fs.readFileSync(path.resolve(__dirname, './ExamsPrint.css'), 'utf8');

    for (const block of css.split('}')) {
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

    let checkedCount = 0;
    for (const m of css.matchAll(/font-size\s*:\s*([^;]+);/g)) {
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
    expect(checkedCount).toBeGreaterThanOrEqual(6);
  });

  it('renders Urdu-only static labels and zero inputs/buttons/selects inside both class and individual PrintPortals', async () => {
    const view = render(<Exams />);

    // Class result portal
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
    await waitFor(() => {
      expect(document.getElementById('crExamClass').options.length).toBeGreaterThan(1);
    });
    fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await screen.findByText('محمد ابراہیم');
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

    let portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('رجسٹریشن نمبر');
    expect(portal?.textContent).toContain('نمبر شمار');
    expect(portal?.textContent).toContain('اعلیٰ (الف)');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal?.querySelector('.print-a4-heading')?.tagName).toBe('DIV');
    expect(portal?.querySelectorAll('input, button, select, textarea').length).toBe(0);
    expect(portal?.querySelector('table')?.classList.contains('print-a4-table--dense')).toBe(true);
    expect(portal?.querySelectorAll('thead th').length).toBe(8);
    expect(portal?.querySelector('thead th')?.textContent).toBe('نمبر شمار');

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // Individual result portal
    fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
    fireEvent.change(document.getElementById('indExamId'), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await screen.findByText(/سالانہ اوسط/);
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('رجسٹریشن نمبر:');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal?.querySelector('.print-a4-heading')?.tagName).toBe('DIV');
    expect(portal?.querySelectorAll('input, button, select, textarea').length).toBe(0);
    expect(portal?.querySelector('table')?.classList.contains('exams-print-table--individual')).toBe(true);
    expect(portal?.querySelectorAll('thead th').length).toBe(5);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('shows clear Urdu notice and does not call window.print when data is missing or empty', async () => {
    MadrasaContextModule.useMadrasa.mockReturnValue({
      activeMadrasaId: 'm-1',
      planName: 'standard_madrasa',
      madrasaLoading: false,
      activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      loadMadrasaData: () => ({ records: [fixtureStudent], classes: [fixtureClass], examMiqdar: [], examResults: [] }),
      saveMadrasaData: vi.fn(),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([fixtureStudent]),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      fetchExamMiqdarFromSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarToSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarSingle: vi.fn().mockResolvedValue({}),
      fetchExamResultsFromSupabase: vi.fn().mockResolvedValue([]),
      upsertExamResultsToSupabase: vi.fn().mockResolvedValue([])
    });

    const view = render(<Exams />);
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

    const alert1 = await screen.findByRole('alert');
    expect(alert1.textContent).toContain('کلاس منتخب کریں');
    expect(printSpy).not.toHaveBeenCalled();

    fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

    const alert2 = await screen.findByRole('alert');
    expect(alert2.textContent).toContain('کوئی رزلٹ موجود نہیں');
    expect(printSpy).not.toHaveBeenCalled();
    view.unmount();
  });

  it('async race guard: never calls window.print until pending exam fetch resolves and PrintPortal renders rows', async () => {
    let resolveFetch;
    const pendingPromise = new Promise((res) => {
      resolveFetch = res;
    });

    MadrasaContextModule.useMadrasa.mockReturnValue({
      activeMadrasaId: 'm-1',
      planName: 'standard_madrasa',
      madrasaLoading: false,
      activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      loadMadrasaData: () => ({ records: [fixtureStudent], classes: [fixtureClass], examMiqdar: [], examResults: [] }),
      saveMadrasaData: vi.fn(),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([fixtureStudent]),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      fetchExamMiqdarFromSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarToSupabase: vi.fn().mockResolvedValue([]),
      upsertExamMiqdarSingle: vi.fn().mockResolvedValue({}),
      fetchExamResultsFromSupabase: vi.fn().mockImplementation(() => pendingPromise),
      upsertExamResultsToSupabase: vi.fn().mockResolvedValue([])
    });

    const view = render(<Exams />);
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
    await waitFor(() => {
      expect(document.getElementById('crExamClass').options.length).toBeGreaterThan(1);
    });
    fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });

    // Click Print BEFORE data is fetched
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.getElementById('print-portal-root')).toBeNull();

    // Now resolve the async fetch and let portal commit & print
    await act(async () => {
      resolveFetch([fixtureExamRow]);
      await pendingPromise;
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById('print-portal-root')?.textContent).toContain('محمد ابراہیم');

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('maps real classGrading "اعلیٰ A" and "اعلیٰ B" to Urdu labels in print, formats annual subtitle without ششماہی, and emits zero Latin letters', async () => {
    const buildRows = (pctList) => pctList.map((pct, idx) => ({
      id: `er-g-${idx + 1}`,
      student_id: `std-${idx + 1}`,
      class_id: 'cls-1',
      term: 'first',
      year: currentYear,
      target_ruku: 100,
      achieved_ruku: pct,
      pct,
      students: { name: `طالب علم ${idx + 1}`, roll_number: `${200 + idx}` },
      classes: { class_name: 'حفظ اول' }
    }));

    const rowsA = buildRows([95, 92, 90, 88, 86, 84, 82, 80, 70, 50]); // 80% high, 10% weak => اعلیٰ A
    const rowsB = buildRows([95, 92, 90, 88, 86, 84, 82, 70, 50, 45]); // 70% high, 20% weak => اعلیٰ B
    expect(calculateClassGrading(rowsA).classGrade).toBe('اعلیٰ A');
    expect(calculateClassGrading(rowsB).classGrade).toBe('اعلیٰ B');

    const baseCtx = MadrasaContextModule.useMadrasa();
    baseCtx.fetchExamResultsFromSupabase.mockResolvedValue(rowsA);

    const view = render(<Exams />);
    fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
    await waitFor(() => {
      expect(document.getElementById('crExamClass').options.length).toBeGreaterThan(1);
    });
    fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
    fireEvent.change(document.getElementById('crExamTerm'), { target: { value: 'annual' } });
    fireEvent.change(document.getElementById('crExamYear'), { target: { value: String(currentYear) } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await screen.findByText('طالب علم 1');
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

    let portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain(`سالانہ ${currentYear}`);
    expect(portal?.textContent).not.toContain('سالانہ ششماہی');
    expect(portal?.textContent).toContain('اعلیٰ (الف)');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // Switch mock to Class B dataset and re-fetch
    baseCtx.fetchExamResultsFromSupabase.mockResolvedValue(rowsB);
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await waitFor(() => {
      expect(document.getElementById('classExamResultArea')?.textContent).toContain('اعلیٰ B');
    });
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('اعلیٰ (ب)');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('8(c) individual result isolates only selected student rows when context mock returns rows for two students in the same year', async () => {
    const studentA = { ...fixtureStudent, id: 'std-1', roll_number: '101', admRegNo: '101', name: 'محمد ابراہیم' };
    const studentB = { ...fixtureStudent, id: 'std-2', roll_number: '102', admRegNo: '102', name: 'عبد اللہ' };
    const twoStudentRows = [
      { id: 'r-a1', student_id: 'std-1', class_id: 'cls-1', term: 'first', year: currentYear, target_ruku: 120, achieved_ruku: 83, pct: 69, students: { name: 'محمد ابراہیم', roll_number: '101' }, classes: { class_name: 'حفظ اول' } },
      { id: 'r-a2', student_id: 'std-1', class_id: 'cls-1', term: 'second', year: currentYear, target_ruku: 120, achieved_ruku: 83, pct: 69, students: { name: 'محمد ابراہیم', roll_number: '101' }, classes: { class_name: 'حفظ اول' } },
      { id: 'r-b1', student_id: 'std-2', class_id: 'cls-1', term: 'first', year: currentYear, target_ruku: 120, achieved_ruku: 91, pct: 76, students: { name: 'عبد اللہ', roll_number: '102' }, classes: { class_name: 'حفظ اول' } },
      { id: 'r-b2', student_id: 'std-2', class_id: 'cls-1', term: 'second', year: currentYear, target_ruku: 120, achieved_ruku: 89, pct: 74, students: { name: 'عبد اللہ', roll_number: '102' }, classes: { class_name: 'حفظ اول' } }
    ];

    const ctx = MadrasaContextModule.useMadrasa();
    ctx.loadMadrasaData = () => ({ records: [studentA, studentB], classes: [fixtureClass], examMiqdar: [], examResults: [] });
    ctx.fetchStudentsFromSupabase = vi.fn().mockResolvedValue([studentA, studentB]);
    ctx.fetchExamResultsFromSupabase = vi.fn().mockResolvedValue(twoStudentRows);

    const view = render(<Exams />);
    fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
    await waitFor(() => {
      expect(document.getElementById('indExamId')).toBeTruthy();
    });
    fireEvent.change(document.getElementById('indExamId'), { target: { value: '101' } });
    fireEvent.change(document.getElementById('indExamYear'), { target: { value: String(currentYear) } });
    fireEvent.click(screen.getByRole('button', { name: 'رزلٹ دیکھیں' }));
    await screen.findByText(/سالانہ اوسط/);

    const screenRows = document.querySelectorAll('#individualExamResultArea tbody tr');
    expect(screenRows.length).toBe(2);
    expect(document.getElementById('individualExamResultArea')?.textContent).toContain('69.0%');

    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));
    const portal = document.getElementById('print-portal-root');
    const printRows = portal?.querySelectorAll('tbody tr') || [];
    expect(printRows.length).toBe(2);
    expect(portal?.textContent).toContain('69.0%');
    expect(portal?.textContent).not.toContain('91');
    expect(portal?.textContent).not.toContain('89');

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('produces identical computed text-align, direction, font-weight, padding, width, and background under light and dark data-theme for every cell in both print tables', async () => {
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
      const indexCss = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');
      const darkCss = fs.readFileSync(path.resolve(__dirname, '../dark-mode.css'), 'utf8');
      const a4Css = fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8');
      const examsCss = fs.readFileSync(path.resolve(__dirname, './ExamsPrint.css'), 'utf8');

      addStyle(indexCss);
      addStyle(darkCss);
      addStyle(unwrapMediaPrint(a4Css));
      addStyle(unwrapMediaPrint(examsCss));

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

      const twoRows = [
        fixtureExamRow,
        {
          ...fixtureExamRow,
          id: 'er-2',
          student_id: 'std-2',
          term: 'second',
          achieved_ruku: 84,
          pct: 84,
          students: { name: 'عبد اللہ بن مسعود', roll_number: '102' }
        }
      ];
      const ctx = MadrasaContextModule.useMadrasa();
      ctx.fetchExamResultsFromSupabase = vi.fn().mockResolvedValue(twoRows);

      const view = render(<Exams />);
      fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
      await waitFor(() => {
        expect(document.getElementById('crExamClass').options.length).toBeGreaterThan(1);
      });
      fireEvent.change(document.getElementById('crExamClass'), { target: { value: 'cls-1' } });
      fireEvent.change(document.getElementById('crExamTerm'), { target: { value: 'annual' } });
      fireEvent.change(document.getElementById('crExamYear'), { target: { value: String(currentYear) } });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .exams-print-table--class')).toBeTruthy();
      });
      const classPortal = document.getElementById('print-portal-root');
      expect(classPortal.querySelectorAll('tbody tr').length).toBe(2);

      document.documentElement.setAttribute('data-theme', 'light');
      const classLight = snapshotCellStyles(classPortal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const classDark = snapshotCellStyles(classPortal);

      expect(classDark).toEqual(classLight);
      const nameCellsDark = classDark.cells.filter((c) => c.className.includes('exams-print-name-cell'));
      expect(nameCellsDark.length).toBe(2);
      for (const c of nameCellsDark) {
        expect(c.textAlign).toBe('right');
        expect(c.direction).toBe('rtl');
        expect(c.fontWeight).toBe('700');
      }
      const centerCellsDark = classDark.cells.filter((c) => !c.className.includes('exams-print-name-cell'));
      for (const c of centerCellsDark) {
        expect(c.textAlign).toBe('center');
        expect(c.direction).toBe('rtl');
      }

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });

      // Switch to Individual Result with 2 terms for student 101
      const indRows = [
        fixtureExamRow,
        { ...fixtureExamRow, id: 'er-1b', term: 'second', achieved_ruku: 86, pct: 86 }
      ];
      ctx.fetchExamResultsFromSupabase = vi.fn().mockResolvedValue(indRows);

      fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
      await waitFor(() => {
        expect(document.getElementById('indExamId')).toBeTruthy();
      });
      fireEvent.change(document.getElementById('indExamId'), { target: { value: '101' } });
      fireEvent.change(document.getElementById('indExamYear'), { target: { value: String(currentYear) } });
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ کریں' }));

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .exams-print-table--individual')).toBeTruthy();
      });
      const indPortal = document.getElementById('print-portal-root');
      expect(indPortal.querySelectorAll('tbody tr').length).toBe(2);

      document.documentElement.setAttribute('data-theme', 'light');
      const indLight = snapshotCellStyles(indPortal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const indDark = snapshotCellStyles(indPortal);

      expect(indDark).toEqual(indLight);
      for (const c of indDark.cells) {
        expect(c.textAlign).toBe('center');
        expect(c.direction).toBe('rtl');
      }

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view.unmount();
    } finally {
      document.documentElement.removeAttribute('data-theme');
      injectedStyles.forEach((s) => s.remove());
    }
  });

  it('auto-populates starting para/page from April monthly_literacy and calculates end target pages', async () => {
    const ctx = MadrasaContextModule.useMadrasa();
    ctx.fetchExamMiqdarFromSupabase = vi.fn().mockResolvedValue([]);
    ctx.fetchMonthlyLiteracyFromSupabase = vi.fn().mockResolvedValue([
      {
        id: 'ml-1',
        classId: 'cls-1',
        className: 'حفظ اول',
        month: 'اپریل',
        year: String(currentYear),
        students: [
          {
            student_id: 'std-1',
            regNo: '101',
            name: 'محمد ابراہیم',
            start_para: 30,
            start_page: 1
          }
        ]
      }
    ]);

    render(<Exams />);
    fireEvent.change(document.getElementById('mqClassSelect'), { target: { value: 'cls-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'طلباء لوڈ کریں' }));

    await waitFor(() => {
      expect(document.querySelector('.mq-start-para')).toBeTruthy();
    });

    expect(document.querySelector('.mq-start-para').value).toBe('30');
    expect(document.querySelector('.mq-start-ruku').value).toBe('1');
    expect(document.querySelector('.mq-end-para').value).toBe('29');
    expect(document.querySelector('.mq-end-ruku').value).toBe('10');
    expect(document.getElementById('mqTarget-101').textContent).toContain('30 صفحات');
    expect(document.querySelector('.exam-autosync-note').textContent).toContain('اپریل');
  });
});
