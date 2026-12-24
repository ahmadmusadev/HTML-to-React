import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Attendance from './Attendance';
import * as MadrasaContextModule from '../context/MadrasaContext';
import { A4_PRINT_TOKENS } from '../utils/a4PrintTokens';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

vi.mock('../lib/payrollApi', () => ({
  fetchPayrollSettings: vi.fn().mockResolvedValue(null),
  fetchHolidays: vi.fn().mockResolvedValue([])
}));

describe('AttendancePrint - Student & Class Monthly A4 PrintPortal Guards', () => {
  const CLASS_UUID = '22222222-2222-4222-8222-222222222222';
  const STU1_UUID = '33333333-3333-4333-8333-000000000001';
  const STU2_UUID = '33333333-3333-4333-8333-000000000002';

  const makeAttendanceRows = (daysCount, studentId = STU1_UUID) => {
    const statuses = ['present', 'present', 'absent', 'leave', 'late'];
    const list = [];
    for (let d = 1; d <= daysCount; d += 1) {
      const dd = String(d).padStart(2, '0');
      const status = statuses[(d - 1) % statuses.length];
      list.push({
        id: `att-${studentId}-${dd}`,
        student_id: studentId,
        date: `2026-11-${dd}`,
        status,
        remarks: status === 'leave' ? 'بیماری کی درخواست' : ''
      });
    }
    return list;
  };

  const fixtureClass = {
    id: CLASS_UUID,
    class_name: 'درجہ اول حفظ',
    status: 'active'
  };

  const fixtureStudent1 = {
    id: STU1_UUID,
    roll_number: '101',
    admRegNo: '101',
    name: 'محمد ابراہیم بن قاری یوسف',
    admName: 'محمد ابراہیم بن قاری یوسف',
    father_name: 'قاری محمد یوسف',
    admFatherName: 'قاری محمد یوسف',
    class_id: CLASS_UUID,
    admClass: CLASS_UUID,
    isAdmissionProfile: true,
    status: 'active'
  };

  const fixtureStudentUuidOnly = {
    id: STU2_UUID,
    roll_number: '',
    admRegNo: '',
    name: 'عبداللہ بن عمر',
    admName: 'عبداللہ بن عمر',
    father_name: 'حاجی محمد عمر',
    admFatherName: 'حاجی محمد عمر',
    class_id: CLASS_UUID,
    admClass: CLASS_UUID,
    isAdmissionProfile: true,
    status: 'active'
  };

  let printSpy;

  beforeEach(() => {
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: 'm-1',
      activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن الکریم' },
      classesList: [fixtureClass],
      setClassesList: vi.fn(),
      loadMadrasaData: () => ({
        records: [fixtureStudent1, fixtureStudentUuidOnly],
        classes: [fixtureClass],
        studentAttendance: []
      }),
      saveMadrasaData: vi.fn(),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([fixtureStudent1, fixtureStudentUuidOnly]),
      fetchClassesFromSupabase: vi.fn().mockResolvedValue([fixtureClass]),
      fetchStudentAttendanceFromSupabase: vi.fn().mockResolvedValue(makeAttendanceRows(30)),
      saveStudentAttendanceToSupabase: vi.fn().mockResolvedValue({}),
      fetchStaffFromSupabase: vi.fn().mockResolvedValue([]),
      fetchStaffAttendanceFromSupabase: vi.fn().mockResolvedValue([]),
      fetchStaffAttendancePendingDate: vi.fn().mockResolvedValue(null)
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

  it('CSS guard: AttendancePrint.css allows only white/transparent backgrounds, background-image none, and resolved font-size >= 10pt', () => {
    const css = fs.readFileSync(path.resolve(__dirname, './AttendancePrint.css'), 'utf8');
    const a4Css = fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8');

    expect(a4Css).toContain('body.printing-attendance-student::before');
    expect(a4Css).toContain('body.printing-attendance-student::after');
    expect(a4Css).toContain('body.printing-attendance-class::before');
    expect(a4Css).toContain('body.printing-attendance-class::after');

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
    expect(checkedCount).toBeGreaterThanOrEqual(8);
  });

  it('student monthly print chooses normal tier (< 25 rows) vs dense tier (>= 25 rows), emits Urdu-only labels, and zero controls inside portal', async () => {
    const view = render(<Attendance />);
    fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));

    const sec = document.getElementById('attSection-studentreport');
    const txtInput = sec.querySelector('input[type="text"]');
    const dateInputs = sec.querySelectorAll('input[type="date"]');

    // Case 1: 20 rows -> normal tier
    fireEvent.change(txtInput, { target: { value: '101' } });
    fireEvent.change(dateInputs[0], { target: { value: '2026-11-01' } });
    fireEvent.change(dateInputs[1], { target: { value: '2026-11-20' } });

    const printBtn = sec.querySelectorAll('.btn-container button')[1];
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .attendance-print-table--student-normal')).toBeTruthy();
    });

    let portal = document.getElementById('print-portal-root');
    let tbl = portal.querySelector('table');
    expect(tbl.classList.contains('print-a4-table--dense')).toBe(false);
    expect(tbl.classList.contains('attendance-print-table--student-normal')).toBe(true);
    expect(tbl.querySelectorAll('tbody tr').length).toBe(20);
    expect(portal.textContent).toContain('رجسٹریشن نمبر: 101');
    expect(portal.textContent).toContain('01-11-2026 تا 20-11-2026');
    const firstRowDateEl = tbl.querySelector('tbody tr td:first-child .attendance-print-date');
    expect(firstRowDateEl?.getAttribute('dir')).toBe('ltr');
    expect(firstRowDateEl?.textContent).toBe('01-11-2026');
    expect(tbl.querySelectorAll('tbody tr')[19].querySelector('td:first-child')?.textContent).toBe('20-11-2026');
    expect(portal.textContent).not.toMatch(/2026-\d{2}-\d{2}/);
    expect(portal.textContent).toContain('حاضر:');
    expect(portal.textContent).toContain('غیر حاضر:');
    expect(portal.textContent).toContain('رخصت:');
    expect(portal.textContent).toContain('لیٹ:');
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal.querySelectorAll('input, button, select, textarea').length).toBe(0);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-attendance-student')).toBe(true);

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-attendance-student')).toBe(false);

    // Case 2: 30 rows -> dense tier
    fireEvent.change(dateInputs[1], { target: { value: '2026-11-30' } });
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .attendance-print-table--student-dense')).toBeTruthy();
    });

    portal = document.getElementById('print-portal-root');
    tbl = portal.querySelector('table');
    expect(tbl.classList.contains('print-a4-table--dense')).toBe(true);
    expect(tbl.querySelectorAll('tbody tr').length).toBe(30);
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(2);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.body.classList.contains('printing-attendance-student')).toBe(false);
    view.unmount();
  });

  it('class monthly print uses 7 summary columns (dense), resolves cls.class_name fallback, replaces UUIDs with "—", and emits zero Latin letters', async () => {
    const clsWithoutNameOnlyClassName = { id: CLASS_UUID, class_name: 'درجہ اول حفظ' };
    const clsUuidFallbackTest = { id: '55555555-5555-4555-8555-555555555555' };
    const ctx = MadrasaContextModule.useMadrasa();
    ctx.classesList = [clsWithoutNameOnlyClassName, clsUuidFallbackTest];
    ctx.fetchClassesFromSupabase = vi.fn().mockResolvedValue([clsWithoutNameOnlyClassName, clsUuidFallbackTest]);
    ctx.fetchStudentAttendanceFromSupabase = vi.fn().mockResolvedValue(makeAttendanceRows(26, STU1_UUID));

    const view = render(<Attendance />);
    fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));

    const sec = document.getElementById('attSection-classreport');
    const select = sec.querySelector('select');
    const monthInp = sec.querySelector('input[type="month"]');
    await waitFor(() => {
      expect(select.options.length).toBeGreaterThan(2);
    });

    fireEvent.change(select, { target: { value: CLASS_UUID } });
    fireEvent.change(monthInp, { target: { value: '2026-11' } });

    const printBtn = sec.querySelectorAll('.btn-container button')[1];
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .attendance-print-table--class')).toBeTruthy();
    });

    const portal = document.getElementById('print-portal-root');
    const tbl = portal.querySelector('table');
    expect(tbl.classList.contains('print-a4-table--dense')).toBe(true);

    const headers = Array.from(tbl.querySelectorAll('thead th')).map((th) => th.textContent.trim());
    expect(headers).toEqual(['نام طالب علم', 'رجسٹریشن نمبر', 'حاضر', 'غیر حاضر', 'رخصت', 'لیٹ', '% حاضری']);
    expect(headers.length).toBe(7);

    // Fallback class_name resolved, UUID for stu2 regNo replaced with "—", zero Latin letters
    expect(portal.textContent).toContain('کلاس: درجہ اول حفظ');
    expect(portal.textContent).toContain('—');
    expect(portal.textContent).not.toContain(STU2_UUID);
    expect(portal.textContent).not.toContain(CLASS_UUID);
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);
    expect(portal.querySelectorAll('input, button, select, textarea').length).toBe(0);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-attendance-class')).toBe(true);

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(document.body.classList.contains('printing-attendance-class')).toBe(false);
    view.unmount();
  });

  it('never prints class UUID when class has no name/class_name field (uses "—")', async () => {
    const NO_NAME_UUID = '66666666-6666-4666-8666-666666666666';
    const stuInNoNameClass = {
      ...fixtureStudent1,
      id: '77777777-7777-4777-8777-777777777777',
      class_id: NO_NAME_UUID,
      admClass: NO_NAME_UUID,
      roll_number: '201',
      admRegNo: '201'
    };
    const ctx = MadrasaContextModule.useMadrasa();
    ctx.classesList = [{ id: NO_NAME_UUID }];
    ctx.fetchClassesFromSupabase = vi.fn().mockResolvedValue([{ id: NO_NAME_UUID }]);
    ctx.fetchStudentsFromSupabase = vi.fn().mockResolvedValue([stuInNoNameClass]);
    ctx.fetchStudentAttendanceFromSupabase = vi.fn().mockResolvedValue([]);

    const view = render(<Attendance />);
    fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
    const sec = document.getElementById('attSection-classreport');
    const select = sec.querySelector('select');
    await waitFor(() => {
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(select, { target: { value: NO_NAME_UUID } });
    fireEvent.change(sec.querySelector('input[type="month"]'), { target: { value: '2026-11' } });
    fireEvent.click(sec.querySelectorAll('.btn-container button')[1]);

    await waitFor(() => {
      expect(document.querySelector('#print-portal-root .attendance-print-table--class')).toBeTruthy();
    });
    const portal = document.getElementById('print-portal-root');
    expect(portal.textContent).toContain('کلاس: —');
    expect(portal.textContent).not.toContain(NO_NAME_UUID);
    expect(portal.textContent).not.toMatch(/[A-Za-z]/);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('shows clear Urdu alert notice and does not call window.print when fields are missing or report has no data', async () => {
    const ctx = MadrasaContextModule.useMadrasa();
    ctx.fetchStudentAttendanceFromSupabase = vi.fn().mockResolvedValue([]);

    const view = render(<Attendance />);

    // Student monthly: missing registration number
    fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
    const stuSec = document.getElementById('attSection-studentreport');
    const stuPrintBtn = stuSec.querySelectorAll('.btn-container button')[1];
    fireEvent.click(stuPrintBtn);
    const alert1 = await screen.findByRole('alert');
    expect(alert1.textContent).toContain('رجسٹریشن نمبر');
    expect(printSpy).not.toHaveBeenCalled();

    // Student monthly: empty rows for valid student
    fireEvent.change(stuSec.querySelector('input[type="text"]'), { target: { value: '101' } });
    fireEvent.click(stuPrintBtn);
    const alert2 = await screen.findByRole('alert');
    expect(alert2.textContent).toContain('کوئی ریکارڈ موجود نہیں');
    expect(printSpy).not.toHaveBeenCalled();

    // Class monthly: missing class selection
    fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
    const clsSec = document.getElementById('attSection-classreport');
    const clsPrintBtn = clsSec.querySelectorAll('.btn-container button')[1];
    fireEvent.click(clsPrintBtn);
    const alert3 = await screen.findByRole('alert');
    expect(alert3.textContent).toContain('کلاس اور مہینہ منتخب کریں');
    expect(printSpy).not.toHaveBeenCalled();

    view.unmount();
  });

  it('async race guard: never calls window.print until pending fetchStudentAttendanceFromSupabase resolves (student & class)', async () => {
    let resolveStuFetch;
    const stuPending = new Promise((res) => {
      resolveStuFetch = res;
    });
    let resolveClsFetch;
    const clsPending = new Promise((res) => {
      resolveClsFetch = res;
    });

    const ctx = MadrasaContextModule.useMadrasa();
    let callIdx = 0;
    ctx.fetchStudentAttendanceFromSupabase = vi.fn().mockImplementation((filters) => {
      callIdx += 1;
      if (filters && filters.studentId) return stuPending;
      if (filters && filters.month) return clsPending;
      return Promise.resolve([]);
    });

    const view = render(<Attendance />);

    // Student async race guard
    fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
    const stuSec = document.getElementById('attSection-studentreport');
    const dates = stuSec.querySelectorAll('input[type="date"]');
    fireEvent.change(stuSec.querySelector('input[type="text"]'), { target: { value: '101' } });
    fireEvent.change(dates[0], { target: { value: '2026-11-01' } });
    fireEvent.change(dates[1], { target: { value: '2026-11-10' } });

    fireEvent.click(stuSec.querySelectorAll('.btn-container button')[1]);
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .attendance-print-sheet')).toBeNull();

    await act(async () => {
      resolveStuFetch(makeAttendanceRows(10));
      await stuPending;
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById('print-portal-root')?.textContent).toContain('01-11-2026 تا 10-11-2026');
    expect(document.getElementById('print-portal-root')?.textContent).toContain('10-11-2026');

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // Class async race guard
    printSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
    const clsSec = document.getElementById('attSection-classreport');
    const select = clsSec.querySelector('select');
    await waitFor(() => {
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(select, { target: { value: CLASS_UUID } });
    fireEvent.change(clsSec.querySelector('input[type="month"]'), { target: { value: '2026-11' } });

    fireEvent.click(clsSec.querySelectorAll('.btn-container button')[1]);
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector('#print-portal-root .attendance-print-sheet')).toBeNull();

    await act(async () => {
      resolveClsFetch(makeAttendanceRows(20));
      await clsPending;
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById('print-portal-root')?.textContent).toContain('درجہ اول حفظ');
    expect(callIdx).toBeGreaterThanOrEqual(2);

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });

  it('produces identical computed textAlign, direction, fontWeight, padding, width, and backgroundColor under light and dark data-theme for every cell in student and class print tables', async () => {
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
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8')));
      addStyle(unwrapMediaPrint(fs.readFileSync(path.resolve(__dirname, './AttendancePrint.css'), 'utf8')));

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

      const view = render(<Attendance />);

      // 1) Student monthly (normal tier < 25)
      fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
      const stuSec = document.getElementById('attSection-studentreport');
      const dates = stuSec.querySelectorAll('input[type="date"]');
      fireEvent.change(stuSec.querySelector('input[type="text"]'), { target: { value: '101' } });
      fireEvent.change(dates[0], { target: { value: '2026-11-01' } });
      fireEvent.change(dates[1], { target: { value: '2026-11-10' } });
      fireEvent.click(stuSec.querySelectorAll('.btn-container button')[1]);

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .attendance-print-table--student-normal')).toBeTruthy();
      });
      const stuNormalPortal = document.getElementById('print-portal-root');
      document.documentElement.setAttribute('data-theme', 'light');
      const stuNormalLight = snapshotCellStyles(stuNormalPortal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const stuNormalDark = snapshotCellStyles(stuNormalPortal);
      expect(stuNormalDark).toEqual(stuNormalLight);
      expect(stuNormalDark.cells.every((c) => c.backgroundColor === 'rgb(255, 255, 255)')).toBe(true);

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });

      // 2) Student monthly (dense tier >= 25)
      fireEvent.change(dates[1], { target: { value: '2026-11-30' } });
      fireEvent.click(stuSec.querySelectorAll('.btn-container button')[1]);
      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .attendance-print-table--student-dense')).toBeTruthy();
      });
      const stuDensePortal = document.getElementById('print-portal-root');
      document.documentElement.setAttribute('data-theme', 'light');
      const stuDenseLight = snapshotCellStyles(stuDensePortal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const stuDenseDark = snapshotCellStyles(stuDensePortal);
      expect(stuDenseDark).toEqual(stuDenseLight);
      expect(stuDenseDark.cells.every((c) => c.backgroundColor === 'rgb(255, 255, 255)')).toBe(true);

      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });

      // 3) Class monthly (7 columns dense)
      fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
      const clsSec = document.getElementById('attSection-classreport');
      const select = clsSec.querySelector('select');
      await waitFor(() => {
        expect(select.options.length).toBeGreaterThan(1);
      });
      fireEvent.change(select, { target: { value: CLASS_UUID } });
      fireEvent.change(clsSec.querySelector('input[type="month"]'), { target: { value: '2026-11' } });
      fireEvent.click(clsSec.querySelectorAll('.btn-container button')[1]);

      await waitFor(() => {
        expect(document.querySelector('#print-portal-root .attendance-print-table--class')).toBeTruthy();
      });
      const clsPortal = document.getElementById('print-portal-root');
      document.documentElement.setAttribute('data-theme', 'light');
      const clsLight = snapshotCellStyles(clsPortal);
      document.documentElement.setAttribute('data-theme', 'dark');
      const clsDark = snapshotCellStyles(clsPortal);
      expect(clsDark).toEqual(clsLight);
      const clsNameCells = clsDark.cells.filter((c) => c.className.includes('attendance-print-name-cell'));
      expect(clsNameCells.length).toBe(2);
      for (const c of clsNameCells) {
        expect(c.textAlign).toBe('right');
        expect(c.direction).toBe('rtl');
        expect(c.fontWeight).toBe('700');
        expect(c.backgroundColor).toBe('rgb(255, 255, 255)');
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
  }, 60000);

  it('stale data guard: handlePrintStudentAttReport and handlePrintClassAttReport always re-fetch fresh attendance after viewing the report', async () => {
    let currentStuRows = [
      { id: 's-1', student_id: STU1_UUID, date: '2026-11-01', status: 'present', remarks: 'پرانا ریکارڈ' }
    ];
    let currentClsRows = [
      { id: 'c-1', student_id: STU1_UUID, date: '2026-11-01', status: 'present', remarks: '' },
      { id: 'c-2', student_id: STU1_UUID, date: '2026-11-02', status: 'present', remarks: '' }
    ];

    const ctx = MadrasaContextModule.useMadrasa();
    const fetchMock = vi.fn().mockImplementation((filters) => {
      if (filters && filters.studentId) return Promise.resolve(currentStuRows);
      if (filters && filters.month) return Promise.resolve(currentClsRows);
      return Promise.resolve([]);
    });
    ctx.fetchStudentAttendanceFromSupabase = fetchMock;

    const view = render(<Attendance />);

    // 1) Student report: view first, then change mocked attendance and click Print
    fireEvent.click(screen.getByRole('button', { name: 'طالب علم کی رپورٹ' }));
    const stuSec = document.getElementById('attSection-studentreport');
    const dates = stuSec.querySelectorAll('input[type="date"]');
    fireEvent.change(stuSec.querySelector('input[type="text"]'), { target: { value: '101' } });
    fireEvent.change(dates[0], { target: { value: '2026-11-01' } });
    fireEvent.change(dates[1], { target: { value: '2026-11-05' } });

    const stuButtons = stuSec.querySelectorAll('.btn-container button');
    const callsBeforeStuView = fetchMock.mock.calls.length;
    fireEvent.click(stuButtons[0]); // View report -> populates srPrintData
    await screen.findByText('پرانا ریکارڈ');
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeStuView + 1);

    currentStuRows = [
      { id: 's-1', student_id: STU1_UUID, date: '2026-11-01', status: 'absent', remarks: 'تازہ اپڈیٹ شدہ غیر حاضری' },
      { id: 's-2', student_id: STU1_UUID, date: '2026-11-02', status: 'late', remarks: 'تاخیر کا نیا ریکارڈ' }
    ];

    const callsBeforeStuPrint = fetchMock.mock.calls.length;
    fireEvent.click(stuButtons[1]); // Print -> must NOT reuse stale srPrintData
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(callsBeforeStuPrint + 1);
      expect(document.querySelector('#print-portal-root .attendance-print-sheet')).toBeTruthy();
    });

    const stuPortal = document.getElementById('print-portal-root');
    expect(stuPortal.textContent).toContain('تازہ اپڈیٹ شدہ غیر حاضری');
    expect(stuPortal.textContent).toContain('تاخیر کا نیا ریکارڈ');
    expect(stuPortal.textContent).toContain('01-11-2026');
    expect(stuPortal.textContent).toContain('02-11-2026');
    expect(stuPortal.textContent).not.toContain('پرانا ریکارڈ');

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // 2) Class report: view first, then change mocked attendance and click Print
    fireEvent.click(screen.getByRole('button', { name: 'کلاس رپورٹ' }));
    const clsSec = document.getElementById('attSection-classreport');
    const select = clsSec.querySelector('select');
    await waitFor(() => {
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(select, { target: { value: CLASS_UUID } });
    fireEvent.change(clsSec.querySelector('input[type="month"]'), { target: { value: '2026-11' } });

    const clsButtons = clsSec.querySelectorAll('.btn-container button');
    const callsBeforeClsView = fetchMock.mock.calls.length;
    fireEvent.click(clsButtons[0]); // View report -> populates crPrintData (P=2, A=0, 100%)
    await waitFor(() => {
      expect(document.getElementById('classAttReportArea')?.textContent).toContain('100%');
    });
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeClsView + 1);

    currentClsRows = [
      { id: 'c-1', student_id: STU1_UUID, date: '2026-11-01', status: 'absent', remarks: '' },
      { id: 'c-2', student_id: STU1_UUID, date: '2026-11-02', status: 'absent', remarks: '' },
      { id: 'c-3', student_id: STU1_UUID, date: '2026-11-03', status: 'absent', remarks: '' },
      { id: 'c-4', student_id: STU1_UUID, date: '2026-11-04', status: 'present', remarks: '' }
    ]; // Updated: P=1, A=3, pct=25%

    const callsBeforeClsPrint = fetchMock.mock.calls.length;
    fireEvent.click(clsButtons[1]); // Print -> must NOT reuse stale crPrintData
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(callsBeforeClsPrint + 1);
      expect(document.querySelector('#print-portal-root .attendance-print-table--class')).toBeTruthy();
    });

    const clsPortal = document.getElementById('print-portal-root');
    const firstStuRowCells = Array.from(clsPortal.querySelectorAll('tbody tr')[0].querySelectorAll('td')).map((td) => td.textContent.trim());
    // Columns: [نام طالب علم, رجسٹریشن نمبر, حاضر, غیر حاضر, رخصت, لیٹ, % حاضری]
    expect(firstStuRowCells.slice(2)).toEqual(['1', '3', '0', '0', '25%']);

    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(printSpy).toHaveBeenCalledTimes(2);
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  });
});
