import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('A4PrintStandard - Shared A4 Foundation & Specifications', () => {
  const a4PrintCssPath = path.resolve(__dirname, 'a4-print.css');
  const payrollPrintCssPath = path.resolve(__dirname, '../pages/PayrollPrint.css');

  const a4PrintCss = fs.readFileSync(a4PrintCssPath, 'utf8');
  const payrollPrintCss = fs.readFileSync(payrollPrintCssPath, 'utf8');

  it('asserts both named pages exist with size A4 and margin 12mm 15mm', () => {
    // a4-portrait named page
    expect(a4PrintCss).toMatch(/@page\s+a4-portrait\s*\{[^}]*size:\s*A4\s+portrait;[^}]*margin:\s*12mm\s+15mm;/);

    // a4-landscape named page
    expect(a4PrintCss).toMatch(/@page\s+a4-landscape\s*\{[^}]*size:\s*A4\s+landscape;[^}]*margin:\s*12mm\s+15mm;/);
  });

  it('asserts no margin: 0 appears in a4-print.css', () => {
    // Specifically test that @page margin is not 0
    expect(a4PrintCss).not.toMatch(/@page[^{]*\{[^}]*margin:\s*0/i);
    // And no page-level zero margin rule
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

  it('asserts PayrollPrint.css contains no @page and uses the a4 classes/variables', () => {
    // Must NOT contain @page
    expect(payrollPrintCss).not.toContain('@page');

    // Must use a4 classes or custom properties
    expect(payrollPrintCss).toMatch(/var\(--a4-|a4-sheet|a4-table|a4-title|a4-heading|a4-meta/);
  });
});
