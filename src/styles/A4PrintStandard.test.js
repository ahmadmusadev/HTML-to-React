import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor, act, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { applyPrintPage } from '../utils/printPage';
import PayrollPrint from '../pages/PayrollPrint';
import SubjectAnalysisModal from '../components/SubjectAnalysisModal';
import CumulativeHifzForm from '../components/CumulativeHifzForm';
import StudentParaRecords from '../components/StudentParaRecords';
import Admissions from '../pages/Admissions';
import * as MadrasaContextModule from '../context/MadrasaContext';
import * as AuthContextModule from '../context/AuthContext';

describe('A4PrintStandard - Shared A4 Foundation & Specifications', () => {
  const a4PrintCssPath = path.resolve(__dirname, 'a4-print.css');
  const payrollPrintCssPath = path.resolve(__dirname, '../pages/PayrollPrint.css');

  const a4PrintCss = fs.readFileSync(a4PrintCssPath, 'utf8');
  const payrollPrintCss = fs.readFileSync(payrollPrintCssPath, 'utf8');

  it('asserts no named pages or page: declarations exist in a4-print.css (dynamic injection replaces them)', () => {
    expect(a4PrintCss).not.toContain('@page a4-portrait');
    expect(a4PrintCss).not.toContain('@page a4-landscape');
    expect(a4PrintCss).not.toMatch(/\bpage:\s*a4-/);
  });

  it('asserts applyPrintPage injects size A4 and margin 12mm 15mm for both portrait and landscape', () => {
    const cleanupPortrait = applyPrintPage('portrait');
    const portraitEl = document.querySelector('style[data-print-page="a4-portrait"]');
    expect(portraitEl?.textContent).toBe('@page { size: A4 portrait; margin: 12mm 15mm; }');
    cleanupPortrait();

    const cleanupLandscape = applyPrintPage('landscape');
    const landscapeEl = document.querySelector('style[data-print-page="a4-landscape"]');
    expect(landscapeEl?.textContent).toBe('@page { size: A4 landscape; margin: 12mm 15mm; }');
    cleanupLandscape();
  });

  it('asserts no margin: 0 appears in a4-print.css', () => {
    expect(a4PrintCss).not.toMatch(/@page[^{]*\{[^}]*margin:\s*0/i);
    expect(a4PrintCss).not.toMatch(/margin:\s*0\s*;?\s*\}\s*$/m);
  });

  it('asserts no print-color-adjust appears anywhere in a4-print.css', () => {
    expect(a4PrintCss).not.toMatch(/print-color-adjust/i);
  });

  it('asserts every font-size in standard-tier rules is >= 12pt and dense-tier rules is >= 10pt', () => {
    // 1. Check standard tier custom properties
    const standardMatches = a4PrintCss.matchAll(/--a4-(title|heading|th|td|meta)\s*:\s*([\d.]+)pt/g);
    let standardCount = 0;
    for (const match of standardMatches) {
      standardCount++;
      const prop = match[1];
      const val = parseFloat(match[2]);
      expect(val, `Standard tier prop --a4-${prop} (${val}pt) must be >= 12pt`).toBeGreaterThanOrEqual(12);
    }
    expect(standardCount).toBe(5);

    // 2. Check dense tier custom properties
    const denseMatches = a4PrintCss.matchAll(/--a4-dense-(th|td)\s*:\s*([\d.]+)pt/g);
    let denseCount = 0;
    for (const match of denseMatches) {
      denseCount++;
      const prop = match[1];
      const val = parseFloat(match[2]);
      expect(val, `Dense tier prop --a4-dense-${prop} (${val}pt) must be >= 10pt`).toBeGreaterThanOrEqual(10);
    }
    expect(denseCount).toBe(2);

    // 3. Ensure no literal pt font-size in rules is below 10pt
    const allPtSizes = a4PrintCss.matchAll(/font-size\s*:\s*([\d.]+)pt/g);
    for (const match of allPtSizes) {
      const val = parseFloat(match[1]);
      expect(val, `Explicit font-size (${val}pt) must be >= 10pt`).toBeGreaterThanOrEqual(10);
    }
  });

  it('asserts backgrounds are strictly white or transparent', () => {
    const rawBlocks = a4PrintCss.split('}');
    for (const block of rawBlocks) {
      const parts = block.split('{');
      if (parts.length < 2) continue;
      const declarations = parts[1].trim();

      const declList = declarations.split(';').map((d) => d.trim()).filter(Boolean);
      for (const decl of declList) {
        const colonIdx = decl.indexOf(':');
        if (colonIdx === -1) continue;
        const prop = decl.substring(0, colonIdx).trim().toLowerCase();
        const val = decl.substring(colonIdx + 1).trim().toLowerCase();

        if (prop === 'background' || prop === 'background-color') {
          const isAllowedBg =
            val.includes('#ffffff') ||
            val.includes('#fff') ||
            val.includes('white') ||
            val.includes('transparent') ||
            val.includes('none');
          expect(
            isAllowedBg,
            `Background value "${val}" must be white/transparent/none`
          ).toBe(true);
        }
      }
    }
  });

  it('asserts PayrollPrint.css contains no @page and uses the print-a4 classes/variables', () => {
    expect(payrollPrintCss).not.toContain('@page');
    expect(payrollPrintCss).toMatch(/var\(--a4-|print-a4-sheet|print-a4-table|print-a4-title|print-a4-heading|print-a4-meta/);
  });

  it('asserts a4-print.css contains text-overflow: clip override and does NOT contain ellipsis', () => {
    expect(a4PrintCss).toContain('text-overflow: clip !important');
    expect(a4PrintCss).not.toContain('ellipsis');
  });

  it('asserts shared classes in a4-print.css use the print-a4- prefix and avoid collision with Admissions .a4-table', () => {
    expect(a4PrintCss).toContain('.print-a4-sheet');
    expect(a4PrintCss).toContain('.print-a4-sheet--portrait');
    expect(a4PrintCss).toContain('.print-a4-sheet--landscape');
    expect(a4PrintCss).toContain('.print-a4-title');
    expect(a4PrintCss).toContain('.print-a4-heading');
    expect(a4PrintCss).toContain('.print-a4-meta');
    expect(a4PrintCss).toContain('.print-a4-section');
    expect(a4PrintCss).toContain('.print-a4-signatures');
    expect(a4PrintCss).toContain('.print-a4-table');
    expect(a4PrintCss).toContain('.print-a4-table--dense');
    expect(a4PrintCss).toContain('.print-a4-num');

    // Unprefixed classes must NOT be declared in a4-print.css
    expect(a4PrintCss).not.toMatch(/^\.a4-table\b/m);
    expect(a4PrintCss).not.toMatch(/^\.a4-sheet\b/m);
    expect(a4PrintCss).not.toMatch(/^\.a4-num\b/m);
  });
});

describe('A4PrintStandard - Batch 1 Migrated Prints Guard Tests', () => {
  const admissionsCssPath = path.resolve(__dirname, '../pages/Admissions.css');
  const admissionsJsxPath = path.resolve(__dirname, '../pages/Admissions.jsx');
  const hifzCssPath = path.resolve(__dirname, '../components/CumulativeHifzForm.css');
  const hifzJsxPath = path.resolve(__dirname, '../components/CumulativeHifzForm.jsx');
  const subjectCssPath = path.resolve(__dirname, '../components/SubjectAnalysisModal.css');
  const subjectJsxPath = path.resolve(__dirname, '../components/SubjectAnalysisModal.jsx');
  const paraCssPath = path.resolve(__dirname, '../components/StudentParaRecords.css');
  const paraJsxPath = path.resolve(__dirname, '../components/StudentParaRecords.jsx');

  const admissionsCss = fs.readFileSync(admissionsCssPath, 'utf8');
  const admissionsJsx = fs.readFileSync(admissionsJsxPath, 'utf8');
  const hifzCss = fs.readFileSync(hifzCssPath, 'utf8');
  const hifzJsx = fs.readFileSync(hifzJsxPath, 'utf8');
  const subjectCss = fs.readFileSync(subjectCssPath, 'utf8');
  const subjectJsx = fs.readFileSync(subjectJsxPath, 'utf8');
  const paraCss = fs.readFileSync(paraCssPath, 'utf8');
  const paraJsx = fs.readFileSync(paraJsxPath, 'utf8');

  it('asserts none of the migrated stylesheets or JSX inline styles contain @page declarations', () => {
    // Check class print part of Admissions.css
    const classPrintSection = admissionsCss.substring(admissionsCss.indexOf('.class-print-sheet'));
    expect(classPrintSection).not.toContain('@page');

    // Admissions.jsx class print portal inline styles
    const admissionsPrintPortal = admissionsJsx.substring(admissionsJsx.indexOf('printClassData &&'));
    expect(admissionsPrintPortal).not.toContain('@page');

    // CumulativeHifzForm.css & JSX
    expect(hifzCss).not.toContain('@page');
    expect(hifzJsx).not.toContain('@page');

    // SubjectAnalysisModal.css & JSX
    expect(subjectCss).not.toContain('@page');
    expect(subjectJsx).not.toContain('@page');

    // StudentParaRecords.css & JSX
    expect(paraCss).not.toContain('@page');
    expect(paraJsx).not.toContain('@page');
  });

  it('asserts none of the migrated print rules contain print-color-adjust', () => {
    const classPrintSection = admissionsCss.substring(admissionsCss.indexOf('.class-print-sheet'));
    expect(classPrintSection).not.toMatch(/print-color-adjust/i);

    const hifzPrintSection = hifzCss.substring(hifzCss.indexOf('.a4-section-banner'));
    expect(hifzPrintSection).not.toMatch(/print-color-adjust/i);

    const subjectPrintSection = subjectCss.substring(subjectCss.indexOf('.subject-analysis-print-sheet'));
    expect(subjectPrintSection).not.toMatch(/print-color-adjust/i);

    const paraPrintSection = paraCss.substring(paraCss.indexOf('.para-records-print-sheet'));
    expect(paraPrintSection).not.toMatch(/print-color-adjust/i);
  });

  it('asserts background colors in migrated print rules are strictly white, transparent, or none', () => {
    const checkBgRules = (cssText) => {
      const mediaPrintMatch = cssText.match(/@media\s+print\s*\{([\s\S]*)\}/);
      const printBlock = mediaPrintMatch ? mediaPrintMatch[1] : cssText;
      const bgMatches = printBlock.matchAll(/(?:background|background-color)\s*:\s*([^;!]+)/gi);
      for (const m of bgMatches) {
        const val = m[1].trim().toLowerCase();
        const allowed =
          val.includes('#ffffff') ||
          val.includes('#fff') ||
          val.includes('white') ||
          val.includes('transparent') ||
          val.includes('none');
        expect(allowed, `Background "${val}" must be white/transparent/none in print styles`).toBe(true);
      }
    };

    checkBgRules(admissionsCss.substring(admissionsCss.indexOf('.class-print-sheet')));
    checkBgRules(hifzCss.substring(hifzCss.indexOf('.a4-hifz-print-page')));
    checkBgRules(subjectCss.substring(subjectCss.indexOf('.subject-analysis-print-sheet')));
    checkBgRules(paraCss.substring(paraCss.indexOf('.para-records-print-sheet')));
  });

  it('asserts font sizes in migrated print rules are >= 10pt or use standard --a4-* variables', () => {
    const checkFontSizes = (cssText, name) => {
      const ptMatches = cssText.matchAll(/font-size\s*:\s*([\d.]+)pt/gi);
      for (const m of ptMatches) {
        const size = parseFloat(m[1]);
        expect(size, `${name} font size ${size}pt must be >= 10pt`).toBeGreaterThanOrEqual(10);
      }
    };

    checkFontSizes(admissionsCss.substring(admissionsCss.indexOf('.class-print-sheet')), 'Admissions class list print');
    checkFontSizes(hifzCss.substring(hifzCss.indexOf('.a4-hifz-print-page')), 'Hifz completion form print');
    checkFontSizes(subjectCss.substring(subjectCss.indexOf('.subject-analysis-print-sheet')), 'Subject analysis print');
    checkFontSizes(paraCss.substring(paraCss.indexOf('.para-records-print-sheet')), 'Para records print');
  });

  it('asserts no text-overflow: ellipsis exists in the migrated print rules', () => {
    const classPrintSection = admissionsCss.substring(admissionsCss.indexOf('.class-print-sheet'));
    expect(classPrintSection).not.toContain('text-overflow: ellipsis');

    const hifzPrintSection = hifzCss.substring(hifzCss.indexOf('.a4-hifz-print-page'));
    expect(hifzPrintSection).not.toContain('text-overflow: ellipsis');

    const subjectPrintSection = subjectCss.substring(subjectCss.indexOf('.subject-analysis-print-sheet'));
    expect(subjectPrintSection).not.toContain('text-overflow: ellipsis');

    const paraPrintSection = paraCss.substring(paraCss.indexOf('.para-records-print-sheet'));
    expect(paraPrintSection).not.toContain('text-overflow: ellipsis');
  });

  it('asserts no margin: 0 is set on the print sheet containers in print media', () => {
    expect(admissionsCss.substring(admissionsCss.indexOf('@media print'))).not.toMatch(/\.class-print-sheet[^{]*\{[^}]*margin:\s*0/i);
    expect(hifzCss.substring(hifzCss.indexOf('@media print'))).not.toMatch(/\.a4-hifz-print-page[^{]*\{[^}]*margin:\s*0/i);
    expect(subjectCss.substring(subjectCss.indexOf('@media print'))).not.toMatch(/\.subject-analysis-print-sheet[^{]*\{[^}]*margin:\s*0/i);
    expect(paraCss.substring(paraCss.indexOf('@media print'))).not.toMatch(/\.para-records-print-sheet[^{]*\{[^}]*margin:\s*0/i);
  });

  it('asserts every var(--a4-...) in print stylesheets is declared in :root of a4-print.css', () => {
    const a4PrintCssPath = path.resolve(__dirname, 'a4-print.css');
    const a4PrintCss = fs.readFileSync(a4PrintCssPath, 'utf8');

    // Extract all --a4-* declared in :root
    const rootMatch = a4PrintCss.match(/:root\s*\{([^}]+)\}/);
    expect(rootMatch).not.toBeNull();
    const declaredVars = new Set();
    const declMatches = rootMatch[1].matchAll(/(--a4-[a-zA-Z0-9_-]+)\s*:/g);
    for (const m of declMatches) {
      declaredVars.add(m[1]);
    }
    expect(declaredVars.size).toBeGreaterThan(0);

    // Collect all var(--a4-...) usages from migrated print stylesheets
    const stylesheets = [
      { name: 'Admissions.css', content: admissionsCss },
      { name: 'CumulativeHifzForm.css', content: hifzCss },
      { name: 'SubjectAnalysisModal.css', content: subjectCss },
      { name: 'StudentParaRecords.css', content: paraCss },
      { name: 'PayrollPrint.css', content: fs.readFileSync(path.resolve(__dirname, '../pages/PayrollPrint.css'), 'utf8') },
      { name: 'a4-print.css', content: a4PrintCss }
    ];

    for (const sheet of stylesheets) {
      const varMatches = sheet.content.matchAll(/var\((--a4-[a-zA-Z0-9_-]+)/g);
      for (const vm of varMatches) {
        const varName = vm[1];
        expect(
          declaredVars.has(varName),
          `CSS variable "${varName}" in ${sheet.name} must be declared in :root of a4-print.css`
        ).toBe(true);
      }
    }
  });

  it('asserts StudentParaRecords splits into two 15-para sections with one forced page break between them and no inputs in PrintPortal', async () => {
    const forcedBreakMatches = paraCss.match(/break-after\s*:\s*page|page-break-after\s*:\s*always/gi) || [];
    expect(forcedBreakMatches.length).toBe(1);
    expect(paraCss).toMatch(/\.para-print-section-1\s*\{[^}]*break-after\s*:\s*page/i);
    expect(paraCss).not.toMatch(/\.para-print-table\s+tbody\s+tr[^{]*\{[^}]*break-after\s*:\s*page/i);
    expect(paraCss).not.toMatch(/page-break-before\s*:\s*always|break-before\s*:\s*page/i);
    expect(paraCss.substring(paraCss.indexOf('.para-records-print-sheet'))).not.toMatch(/max-height\s*:/i);

    const printPortalIdx = paraJsx.lastIndexOf('<PrintPortal>');
    expect(printPortalIdx).toBeGreaterThan(-1);
    const printPortalContent = paraJsx.substring(printPortalIdx, paraJsx.indexOf('</PrintPortal>', printPortalIdx));
    expect(printPortalContent).not.toMatch(/<input\b/i);
    expect(printPortalContent).not.toMatch(/<button\b/i);
    expect(printPortalContent).not.toMatch(/<select\b/i);
    expect(printPortalContent).not.toMatch(/<textarea\b/i);

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const spy = vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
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
    await waitFor(() => {
      expect(screen.getByText('عبداللہ (1)')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 's-1' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' }));

    const portal = document.getElementById('print-portal-root');
    const sec1 = portal?.querySelector('.para-print-section-1');
    const sec2 = portal?.querySelector('.para-print-section-2');
    expect(sec1).not.toBeNull();
    expect(sec2).not.toBeNull();

    // Section 1: own header, serials 1-15, reviews 1-3
    expect(sec1?.querySelectorAll('thead th').length).toBe(8);
    expect(sec1?.querySelectorAll('tbody tr:not(.para-print-review-row)').length).toBe(15);
    expect(sec1?.querySelectorAll('tbody tr.para-print-review-row').length).toBe(3);

    // Section 2: own header, serials 16-30, reviews 4-6, and signature block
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
    rendered.unmount();
    spy.mockRestore();
    printSpy.mockRestore();
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });
});

describe('A4PrintStandard - Urdu-Only Static Labels Guard (Rule 13)', () => {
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
      classesList: [fixtureClass]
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
    await waitFor(() => {
      expect(screen.getByDisplayValue('محمد ابراہیم')).toBeInTheDocument();
    });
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
    await waitFor(() => {
      expect(screen.getByText('محمد ابراہیم (101)')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 'std-1' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' }));
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).toContain('پارہ بہ پارہ تکمیلِ حفظ و تفصیلی جائزہ');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    u5.unmount();

    // 6. Class List Register in Admissions
    const u6 = render(React.createElement(Admissions));
    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));
    await waitFor(() => {
      expect(screen.getByText('حفظ اول')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ لسٹ' }));
    await waitFor(() => {
      expect(document.getElementById('print-portal-root')?.textContent).toContain('تعلیمی ریکارڈ و باضابطہ فہرستِ طلباء');
    });
    portal = document.getElementById('print-portal-root');
    expect(portal?.textContent).not.toMatch(/[A-Za-z]/);
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    u6.unmount();
  });

  it('source scan of all A4 print JSX templates contains zero static English labels', () => {
    const extractStaticTextBetweenTags = (jsxSegment) => {
      const noComments = jsxSegment
        .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
        .replace(/\/\/[^\n]*/g, '');
      const textSegments = [];
      let inTag = false;
      let braceDepth = 0;
      let quoteChar = null;
      let buf = '';

      for (let i = 0; i < noComments.length; i++) {
        const ch = noComments[i];
        const prev = i > 0 ? noComments[i - 1] : '';

        if (quoteChar) {
          if (ch === quoteChar && prev !== '\\') quoteChar = null;
          continue;
        }
        if (braceDepth > 0) {
          if (ch === '"' || ch === "'" || ch === '`') {
            quoteChar = ch;
          } else if (ch === '{') {
            braceDepth++;
          } else if (ch === '}') {
            braceDepth--;
          }
          continue;
        }
        if (inTag) {
          if (ch === '"' || ch === "'" || ch === '`') {
            quoteChar = ch;
          } else if (ch === '{') {
            braceDepth++;
          } else if (ch === '>') {
            inTag = false;
          }
          continue;
        }

        if (ch === '<') {
          if (buf.trim()) textSegments.push(buf.trim());
          buf = '';
          inTag = true;
        } else if (ch === '{') {
          if (buf.trim()) textSegments.push(buf.trim());
          buf = '';
          braceDepth = 1;
        } else {
          buf += ch;
        }
      }
      if (buf.trim()) textSegments.push(buf.trim());
      return textSegments;
    };

    const sources = [
      {
        name: 'PayrollPrint.jsx (<PrintPortal>)',
        file: '../pages/PayrollPrint.jsx',
        startMarker: '<PrintPortal>',
        endMarker: '</PrintPortal>'
      },
      {
        name: 'Admissions.jsx (class-print-sheet <PrintPortal>)',
        file: '../pages/Admissions.jsx',
        startMarker: '{printClassData && (',
        endMarker: '</PrintPortal>'
      },
      {
        name: 'CumulativeHifzForm.jsx (HifzCompletionPrintDocument)',
        file: '../components/CumulativeHifzForm.jsx',
        startMarker: 'function HifzCompletionPrintDocument',
        endMarker: null
      },
      {
        name: 'SubjectAnalysisModal.jsx (<PrintPortal>)',
        file: '../components/SubjectAnalysisModal.jsx',
        startMarker: '<PrintPortal>',
        endMarker: '</PrintPortal>'
      },
      {
        name: 'StudentParaRecords.jsx (<PrintPortal>)',
        file: '../components/StudentParaRecords.jsx',
        startMarker: '<PrintPortal>',
        endMarker: '</PrintPortal>'
      }
    ];

    for (const s of sources) {
      const rawContent = fs.readFileSync(path.resolve(__dirname, s.file), 'utf8');
      const content = rawContent.replace(/\/\*[\s\S]*?\*\//g, '');
      const startIdx = content.indexOf(s.startMarker);
      expect(startIdx, `${s.name} start marker missing`).toBeGreaterThan(-1);
      const endIdx = s.endMarker ? content.indexOf(s.endMarker, startIdx) : content.length;
      const chunk = content.substring(startIdx, endIdx);

      // Extract JSX markup starting from return ( ... ) or first <
      const jsxStart = chunk.indexOf('<');
      const jsxBody = chunk.substring(jsxStart);
      const segments = extractStaticTextBetweenTags(jsxBody);

      for (const seg of segments) {
        expect(
          seg,
          `Static print label in ${s.name} must not contain Latin letters: "${seg}"`
        ).not.toMatch(/[A-Za-z]/);
      }

      // Also verify there are no static English alt attributes or English title blocks remaining
      const altMatches = chunk.matchAll(/\balt="([^"]*)"/g);
      for (const m of altMatches) {
        expect(m[1], `Static alt text in ${s.name} must not contain Latin letters`).not.toMatch(/[A-Za-z]/);
      }
      expect(chunk).not.toMatch(/eng-title-line|madrasaNameEnglish|Official Class Register|Mizan Analysis Report|TRUST\s*\/\s*FOUNDATION/i);
    }
  });
});

describe('A4PrintStandard - Real Component Print Lifecycle Tests', () => {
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
      classesList: [fixtureClass]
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
  });

  it('CumulativeHifzForm manages printing-hifz-completion and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-hifz-completion',
      mountAndPrepare: async () => {
        const view = render(React.createElement(CumulativeHifzForm, { initialStudentId: 'std-1' }));
        await waitFor(() => {
          expect(screen.getByDisplayValue('محمد ابراہیم')).toBeInTheDocument();
        });
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف ڈاؤن لوڈ' }));
      }
    });
  });

  it('StudentParaRecords manages printing-para-records and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-para-records',
      mountAndPrepare: async () => {
        const view = render(React.createElement(StudentParaRecords));
        await waitFor(() => {
          expect(screen.getByText('محمد ابراہیم (101)')).toBeInTheDocument();
        });
        fireEvent.change(screen.getByLabelText('نام سے طالب علم منتخب کریں'), { target: { value: 'std-1' } });
        await waitFor(() => {
          expect(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' })).toBeInTheDocument();
        });
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ / پی ڈی ایف' }));
      }
    });
  });

  it('Admissions class list manages printing-class-sheet and style[data-print-page] across afterprint and unmount', async () => {
    await verifyRealComponentLifecycle({
      expectedBodyClass: 'printing-class-sheet',
      mountAndPrepare: async () => {
        const view = render(React.createElement(Admissions));
        fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));
        await waitFor(() => {
          expect(screen.getByRole('button', { name: 'پرنٹ لسٹ' })).toBeInTheDocument();
        });
        return view;
      },
      triggerPrint: () => {
        fireEvent.click(screen.getByRole('button', { name: 'پرنٹ لسٹ' }));
      }
    });
  });
});

