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
