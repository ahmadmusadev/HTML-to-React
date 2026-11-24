import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { applyPrintPage } from '../utils/printPage';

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

  it('asserts print lifecycle for each migrated print: applyPrintPage("portrait") and cleanup', () => {
    const prints = [
      { name: 'class list', bodyClass: 'printing-class-sheet' },
      { name: 'hifz completion', bodyClass: 'printing-hifz-completion' },
      { name: 'subject analysis', bodyClass: 'printing-subject-analysis' },
      { name: 'para records', bodyClass: 'printing-para-records' }
    ];

    for (const p of prints) {
      document.body.classList.add(p.bodyClass);
      expect(document.body.classList.contains(p.bodyClass)).toBe(true);

      const cleanup = applyPrintPage('portrait');
      const styleEl = document.querySelector('style[data-print-page="a4-portrait"]');
      expect(styleEl).not.toBeNull();
      expect(styleEl.textContent).toContain('size: A4 portrait');
      expect(styleEl.textContent).toContain('margin: 12mm 15mm');

      cleanup();
      expect(document.querySelector('style[data-print-page="a4-portrait"]')).toBeNull();

      document.body.classList.remove(p.bodyClass);
      expect(document.body.classList.contains(p.bodyClass)).toBe(false);
    }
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

  it('asserts StudentParaRecords has no forced page breaks and PrintPortal contains no interactive inputs or buttons', () => {
    expect(paraCss).not.toMatch(/page-break-after\s*:\s*always/i);
    expect(paraCss).not.toMatch(/break-after\s*:\s*page/i);

    const printPortalIdx = paraJsx.indexOf('<PrintPortal>');
    expect(printPortalIdx).toBeGreaterThan(-1);
    const printPortalContent = paraJsx.substring(printPortalIdx, paraJsx.indexOf('</PrintPortal>'));
    expect(printPortalContent).not.toMatch(/<input\b/i);
    expect(printPortalContent).not.toMatch(/<button\b/i);
    expect(printPortalContent).not.toMatch(/<select\b/i);
    expect(printPortalContent).not.toMatch(/<textarea\b/i);
  });
});

