import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import Admissions from './Admissions';
import * as MadrasaContextModule from '../context/MadrasaContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

const MADRASA_ID = '11111111-1111-1111-1111-111111111111';

const FULL_STUDENT = {
  id: 'std-full',
  name: 'محمد ابراہیم',
  admName: 'محمد ابراہیم',
  roll_number: '101',
  admRegNo: '101',
  father_name: 'محمد شاہد',
  admFatherName: 'محمد شاہد',
  admission_date: '2024-04-10',
  admDate: '2024-04-10',
  date_of_birth: '2014-05-12',
  admDOB: '2014-05-12',
  admDepartment: 'حفظ',
  class_id: 'cls-1',
  admClass: 'cls-1',
  address: 'ماڈل ٹاؤن لاہور',
  admAddress: 'ماڈل ٹاؤن لاہور',
  admPrevMadrasa: 'جامعہ دارالعلوم حقانیہ',
  admPrevEducation: 'ناظرہ مکمل',
  admPrevLeavingReason: 'رہائش منتقلی',
  fatherCnic: '35202-1234567-1',
  father_cnic: '35202-1234567-1',
  fatherMobile: '0300-1234567',
  fatherWhatsapp: '0300-1234567',
  fatherOcc: 'تجارت',
  motherName: 'عائشہ بی بی',
  motherCnic: '35202-7654321-2',
  mother_cnic: '35202-7654321-2',
  motherMobile: '0321-7654321',
  motherWhatsapp: '0321-7654321',
  motherOcc: 'خاتون خانہ',
  status: 'active',
  isAdmissionProfile: true
};

const CLASSES = [
  { id: 'cls-1', name: 'حفظِ قرآن — سال اول', class_name: 'حفظِ قرآن — سال اول', teacher: 'مولانا عبدالرحمن' }
];

describe('AdmissionFormPrint - A4 Portrait Standard & Lifecycle', () => {
  let printSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: MADRASA_ID,
      activeMadrasa: { id: MADRASA_ID, name: 'جامعہ حفظ القرآن الکریم', name_english: 'ENGLISH SHOULD NEVER PRINT' },
      activeLogo: '',
      loadMadrasaData: () => ({ records: [FULL_STUDENT], classes: CLASSES }),
      saveMadrasaData: () => {},
      fetchClassesFromSupabase: vi.fn().mockResolvedValue(CLASSES),
      seedDefaultClassesForMadrasa: vi.fn().mockResolvedValue(CLASSES),
      fetchStudentsFromSupabase: vi.fn().mockResolvedValue([FULL_STUDENT]),
      addClassToSupabase: vi.fn(),
      updateClassInSupabase: vi.fn(),
      deleteClassFromSupabase: vi.fn(),
      addStudentToSupabase: vi.fn(),
      updateStudentInSupabase: vi.fn(),
      deleteStudentFromSupabase: vi.fn(),
      bulkImportStudentsToSupabase: vi.fn()
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const portalRoot = document.getElementById('print-portal-root');
    if (portalRoot && portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  it('manages printing-admission-form, single style[data-print-page], StrictMode-safe print-once, and cleanup on afterprint and unmount', async () => {
    const view1 = render(
      <React.StrictMode>
        <Admissions />
      </React.StrictMode>
    );

    fireEvent.click(screen.getByRole('button', { name: 'پرنٹیبل داخلہ فارم' }));
    await screen.findByText(/101 — محمد ابراہیم/);

    const selectEl = document.querySelector('.adm-student-select');
    fireEvent.change(selectEl, { target: { value: '101' } });
    await waitFor(() => {
      expect(document.querySelectorAll('#printableAdmissionFormArea table tbody tr').length).toBe(14);
    });

    expect(document.body.classList.contains('printing-admission-form')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'فارم پرنٹ کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-admission-form')).toBe(true);

    const activeStyles = document.querySelectorAll('style[data-print-page]');
    expect(activeStyles.length).toBe(1);
    expect(activeStyles[0].getAttribute('data-print-page')).toBe('a4-portrait');
    expect(activeStyles[0].textContent).toBe('@page { size: A4 portrait; margin: 12mm 15mm; }');

    const portalSheet = document.querySelector('#print-portal-root .admission-print-portal-sheet');
    expect(portalSheet).not.toBeNull();
    expect(portalSheet.querySelectorAll('.a4-table tbody tr').length).toBe(14);
    expect(portalSheet.textContent).toContain('داخلہ فارم');
    expect(portalSheet.textContent).toContain('شناختی کارڈ نمبر');
    expect(portalSheet.textContent).toContain('والدین کی معلومات');
    expect([...portalSheet.querySelectorAll('.a4-parents-table .a4-col-head')].map((el) => el.textContent)).toEqual(['والد', 'والدہ']);
    expect(portalSheet.textContent).toContain('دستخط سرپرست');
    expect(portalSheet.textContent).not.toContain('دستخط ادارہ');
    expect(portalSheet.textContent).toContain('سابقہ ادارہ');
    expect(portalSheet.textContent).toContain('سابقہ تعلیم و دورانیہ');
    expect(portalSheet.textContent).toContain('چھوڑنے کی وجہ');
    expect(portalSheet.textContent).toContain('جامعہ دارالعلوم حقانیہ');
    expect(portalSheet.textContent).toContain('ناظرہ مکمل');
    expect(portalSheet.textContent).toContain('رہائش منتقلی');

    const officeLabels = [...portalSheet.querySelectorAll('.a4-office-label')].map((el) => el.textContent);
    expect(officeLabels).toContain('فیصلہ (منظور / نامنظور)');
    expect(officeLabels).not.toContain('سابقہ ادارہ و تعلیم');

    // Pass 1 cleanup via afterprint
    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    expect(document.body.classList.contains('printing-admission-form')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    expect(document.querySelector('#print-portal-root .admission-print-portal-sheet')).toBeNull();
    view1.unmount();

    // Pass 2: active print cleaned on unmount without afterprint
    printSpy.mockClear();
    const view2 = render(<Admissions />);
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹیبل داخلہ فارم' }));
    await screen.findByRole('button', { name: 'فارم پرنٹ کریں' });
    fireEvent.click(screen.getByRole('button', { name: 'فارم پرنٹ کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    expect(document.body.classList.contains('printing-admission-form')).toBe(true);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

    view2.unmount();
    expect(document.body.classList.contains('printing-admission-form')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
  }, 20000);

  it('contains zero Latin letters in rendered static labels and alt/title/aria-label/placeholder attributes and no ornamental glyphs', async () => {
    const view = render(<Admissions />);
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹیبل داخلہ فارم' }));
    await screen.findByText(/101 — محمد ابراہیم/);
    fireEvent.change(document.querySelector('.adm-student-select'), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: 'فارم پرنٹ کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    const portalSheet = document.querySelector('#print-portal-root .admission-print-portal-sheet');
    expect(portalSheet).not.toBeNull();
    expect(portalSheet.textContent).not.toMatch(/[A-Za-z]/);
    expect(portalSheet.textContent).not.toMatch(/[•━]/);

    portalSheet.querySelectorAll('*').forEach((el) => {
      ['alt', 'title', 'aria-label', 'placeholder'].forEach((attr) => {
        const val = el.getAttribute(attr);
        if (val) {
          expect(val, `Attribute ${attr} must contain no Latin letters`).not.toMatch(/[A-Za-z]/);
          expect(val, `Attribute ${attr} must contain no ornamental glyphs`).not.toMatch(/[•━]/);
        }
      });
    });

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  }, 20000);

  it('always renders previous-education rows empty on blank print form and fixes office decision label', async () => {
    const view = render(<Admissions />);
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹیبل داخلہ فارم' }));
    await screen.findByRole('button', { name: 'فارم پرنٹ کریں' });
    fireEvent.click(screen.getByRole('button', { name: 'فارم پرنٹ کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    const portalSheet = document.querySelector('#print-portal-root .admission-print-portal-sheet');
    expect(portalSheet).not.toBeNull();
    expect(portalSheet.querySelectorAll('.a4-table tbody tr').length).toBe(14);

    const studentRows = [...portalSheet.querySelectorAll('.a4-table')[0].querySelectorAll('tbody tr')];
    const prevRow = studentRows.find((tr) => tr.querySelector('td')?.textContent === 'سابقہ ادارہ');
    expect(prevRow).toBeDefined();
    expect([...prevRow.querySelectorAll('td')].map((td) => td.textContent)).toEqual([
      'سابقہ ادارہ',
      '',
      'سابقہ تعلیم و دورانیہ',
      ''
    ]);

    const leavingRow = studentRows.find((tr) => tr.querySelector('td')?.textContent === 'چھوڑنے کی وجہ');
    expect(leavingRow).toBeDefined();
    expect([...leavingRow.querySelectorAll('td')].map((td) => td.textContent)).toEqual([
      'چھوڑنے کی وجہ',
      ''
    ]);

    const officeLabels = [...portalSheet.querySelectorAll('.a4-office-label')].map((el) => el.textContent);
    expect(officeLabels).toContain('فیصلہ (منظور / نامنظور)');
    expect(officeLabels).not.toContain('سابقہ ادارہ و تعلیم');
    expect(portalSheet.textContent).not.toContain('—');

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
    view.unmount();
  }, 20000);

  it('static CSS guard: admission print sheet fills one A4 page with flex-distributed tables, declaration, and office-use rows', () => {
    const admCss = fs.readFileSync(path.resolve(__dirname, './Admissions.css'), 'utf8');
    const printStart = admCss.indexOf('/* Admission form print overrides (A4 portrait single page) */');
    const printEnd = admCss.indexOf('/* Admission form print rules are scoped under body.printing-admission-form in AdmissionFormPrint.css */');
    expect(printStart).toBeGreaterThan(-1);
    expect(printEnd).toBeGreaterThan(printStart);
    const printBlock = admCss.slice(printStart, printEnd);

    expect(printBlock).toMatch(/\.admission-print-portal-sheet\.print-a4-sheet \{\s*display: flex !important;[\s\S]*?height: 272\.8mm !important;[\s\S]*?overflow: hidden !important;/);
    expect(printBlock).toMatch(/\.a4-table-container \{\s*display: flex !important;[\s\S]*?flex: 1 1 auto !important;/);
    expect(printBlock).toMatch(/\.a4-table-container \.a4-table \{\s*flex: 1 1 auto !important;[\s\S]*?height: 100% !important;/);
    expect(printBlock).toMatch(/\.a4-declaration \{\s*display: flex !important;[\s\S]*?flex: 1 1 auto !important;/);
    expect(printBlock).toMatch(/\.a4-office-box \{\s*display: flex !important;[\s\S]*?flex: 1 1 auto !important;/);
    expect(printBlock).toMatch(/\.a4-office-grid \{\s*display: grid !important;[\s\S]*?grid-auto-rows: 1fr !important;/);
  });

  it('static CSS/JSX guard: AdmissionFormPrint.css has >=10pt fonts, plain white backgrounds, no gradients, no @page, and a4-print.css resets body::before/after', () => {
    const a4Css = fs.readFileSync(path.resolve(__dirname, '../styles/a4-print.css'), 'utf8');
    const admFormPrintCss = fs.readFileSync(path.resolve(__dirname, './AdmissionFormPrint.css'), 'utf8');
    const admCss = fs.readFileSync(path.resolve(__dirname, './Admissions.css'), 'utf8');
    const admJsx = fs.readFileSync(path.resolve(__dirname, './Admissions.jsx'), 'utf8');

    // Reset list in a4-print.css must neutralize body::before and body::after for printing-admission-form
    expect(a4Css).toContain('body.printing-admission-form::before');
    expect(a4Css).toContain('body.printing-admission-form::after');

    // Resolve --a4-* CSS tokens
    const rootMatch = a4Css.match(/:root\s*\{([^}]+)\}/);
    const vars = {};
    for (const m of rootMatch[1].matchAll(/(--a4-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      vars[m[1]] = m[2].trim();
    }

    // AdmissionFormPrint.css checks
    expect(admFormPrintCss).not.toContain('@page');
    expect(admFormPrintCss).not.toMatch(/print-color-adjust/i);
    expect(admFormPrintCss).not.toMatch(/gradient\s*\(/i);
    expect(admFormPrintCss).not.toMatch(/url\s*\(/i);
    expect(admFormPrintCss).not.toContain('#ededed');

    for (const m of admFormPrintCss.matchAll(/font-size\s*:\s*([^;!}]+)/gi)) {
      const val = m[1].trim();
      const varRef = val.match(/^var\((--a4-[a-z0-9-]+)\)$/i);
      const resolved = varRef ? vars[varRef[1]] : val;
      expect(resolved, `Unexpected font-size "${val}"`).toBeDefined();
      expect(resolved).not.toMatch(/em$|rem$/i);
      const ptMatch = resolved.match(/^([\d.]+)pt$/i);
      expect(ptMatch && parseFloat(ptMatch[1]) >= 10, `Font size "${resolved}" must be >= 10pt`).toBe(true);
    }

    for (const m of admFormPrintCss.matchAll(/(?:background|background-color|background-image)\s*:\s*([^;!]+)/gi)) {
      const val = m[1].trim().toLowerCase();
      const allowed = val === 'none' || val === 'transparent' || val === 'white' || val === '#fff' || val === '#ffffff';
      expect(allowed, `Background "${val}" in AdmissionFormPrint.css must be white/transparent/none`).toBe(true);
    }

    // Admissions.css must no longer contain the page-level @page or height: 295mm for admission form
    expect(admCss).not.toContain('@page');
    expect(admCss).not.toContain('295mm');
    expect(admCss).not.toContain('#ededed');

    // Print block JSX source scan for zero English text & zero decorative glyphs (strip JSX comments first)
    const printBlockStart = admJsx.indexOf('const renderAdmissionFormInner');
    const printBlockEnd = admJsx.indexOf('return (', printBlockStart);
    const portalBlock = admJsx.substring(printBlockStart, printBlockEnd).replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');
    expect(portalBlock).not.toContain('Admission Form');
    expect(portalBlock).not.toContain('CNIC');
    expect(portalBlock).not.toContain('Guardian Signature');
    expect(portalBlock).not.toContain('Institute Signature');
    expect(portalBlock).not.toMatch(/[•━]/);
  });

  it('LegacyPrintShell.css exists with hide/wrapper rules, contains no .a4-/#printableAdmissionFormArea selectors, and is imported after Admissions.css before AdmissionFormPrint.css', () => {
    const legacyCssPath = path.resolve(__dirname, '../styles/LegacyPrintShell.css');
    expect(fs.existsSync(legacyCssPath)).toBe(true);
    const legacyCss = fs.readFileSync(legacyCssPath, 'utf8');
    const admJsx = fs.readFileSync(path.resolve(__dirname, './Admissions.jsx'), 'utf8');

    // Contains the global hide list and wrapper reset
    expect(legacyCss).toContain('.no-print');
    expect(legacyCss).toContain('.card-header-top');
    expect(legacyCss).toContain('.header-main-flex');
    expect(legacyCss).toContain('.tabs');
    expect(legacyCss).toContain('.adm-type-grid');
    expect(legacyCss).toContain('.ai-chatbot');
    expect(legacyCss).toContain('.ai-chatbot-root');
    expect(legacyCss).toContain('.branch-rename-modal-overlay');
    expect(legacyCss).toContain('body:not(.printing-fee-receipt) #root');
    expect(legacyCss).toContain('body:not(.printing-fee-receipt) .app-container');
    expect(legacyCss).toContain('body:not(.printing-fee-receipt) .wrap');
    expect(legacyCss).toContain('body:not(.printing-fee-receipt) .card');
    expect(legacyCss).toContain('body:not(.printing-fee-receipt) .tab-content');
    expect(legacyCss).toContain('body:not(.printing-fee-receipt) #printFormContainer');

    // Must NOT contain admission-specific rules
    expect(legacyCss).not.toContain('.a4-');
    expect(legacyCss).not.toContain('#printableAdmissionFormArea');

    // Imported after Admissions.css and before AdmissionFormPrint.css in Admissions.jsx
    const idxAdmCss = admJsx.indexOf("import './Admissions.css';");
    const idxLegacyCss = admJsx.indexOf("import '../styles/LegacyPrintShell.css';");
    const idxAdmFormPrintCss = admJsx.indexOf("import './AdmissionFormPrint.css';");
    expect(idxAdmCss).toBeGreaterThan(-1);
    expect(idxLegacyCss).toBeGreaterThan(idxAdmCss);
    expect(idxAdmFormPrintCss).toBeGreaterThan(idxLegacyCss);
  });
});
