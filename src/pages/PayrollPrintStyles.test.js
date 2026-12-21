import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { applyPrintPage } from '../utils/printPage';

describe('PayrollPrintStyles - AGENTS.md Print & Report Printing Rules Verification', () => {
  const payrollPrintCssPath = path.resolve(__dirname, 'PayrollPrint.css');
  const printCssPath = path.resolve(__dirname, '../styles/print.css');
  const a4PrintCssPath = path.resolve(__dirname, '../styles/a4-print.css');

  const payrollPrintCss = fs.readFileSync(payrollPrintCssPath, 'utf8');
  const printCss = fs.readFileSync(printCssPath, 'utf8');
  const a4PrintCss = fs.readFileSync(a4PrintCssPath, 'utf8');

  it('asserts print.css contains the global @page A5 landscape line, and no named pages or page: in a4-print.css', () => {
    // print.css retains global A5 for fee receipt
    expect(printCss).toContain('size: A5 landscape;');
    expect(printCss).not.toContain('@page payroll-slip');
    expect(printCss).not.toContain('@page payroll-report');
    expect(printCss).toContain('body.printing-payroll');

    // a4-print.css does NOT contain named pages or page: (relying on dynamic injection via applyPrintPage)
    expect(a4PrintCss).not.toContain('@page a4-portrait');
    expect(a4PrintCss).not.toContain('@page a4-landscape');
    expect(a4PrintCss).not.toMatch(/\bpage:\s*a4-/);

    // Verify applyPrintPage injects A4 with margin 12mm 15mm
    const cleanup = applyPrintPage('portrait');
    const portraitStyle = document.querySelector('style[data-print-page="a4-portrait"]');
    expect(portraitStyle?.textContent).toContain('size: A4 portrait;');
    expect(portraitStyle?.textContent).toContain('margin: 12mm 15mm;');
    cleanup();
  });

  it('asserts all printable rules in PayrollPrint.css follow AGENTS.md black and white rules', () => {
    const rawBlocks = payrollPrintCss.split('}');

    const printableRuleBlocks = [];
    for (const block of rawBlocks) {
      const parts = block.split('{');
      if (parts.length < 2) continue;
      const selector = parts[0].trim();
      const declarations = parts[1].trim();

      const isPrintable = selector
        .split(',')
        .some((s) => {
          const trimmed = s.trim();
          return (
            trimmed.startsWith('.payroll-print-document') ||
            trimmed.startsWith('.payroll-slip-') ||
            trimmed.startsWith('.payroll-report-')
          );
        });

      if (isPrintable) {
        printableRuleBlocks.push({ selector, declarations });
      }
    }

    expect(printableRuleBlocks.length).toBeGreaterThan(0);

    for (const { selector, declarations } of printableRuleBlocks) {
      expect(
        declarations,
        `Selector "${selector}" must not contain print-color-adjust`
      ).not.toMatch(/print-color-adjust/i);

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
            `Selector "${selector}" has background "${val}", but must be white/transparent/none`
          ).toBe(true);
        }

        if (prop === 'color') {
          const isBlackText =
            val.includes('#000000') ||
            val.includes('#000') ||
            val.includes('black') ||
            val.includes('inherit');
          expect(
            isBlackText,
            `Selector "${selector}" has text color "${val}", but must be black`
          ).toBe(true);
        }

        if (
          prop === 'border' ||
          prop === 'border-color' ||
          prop === 'border-top' ||
          prop === 'border-bottom' ||
          prop === 'border-left' ||
          prop === 'border-right'
        ) {
          if (val === 'none') continue;

          expect(
            val,
            `Selector "${selector}" has black border "${val}", but must be light gray (#bdbdbd)`
          ).not.toMatch(/(#000000|#000\b|black)/i);

          if (val.includes('#')) {
            expect(
              val,
              `Selector "${selector}" border color must be #bdbdbd (light gray)`
            ).toContain('#bdbdbd');
          }
        }
      }
    }
  });

  it('asserts no page: declarations exist in PayrollPrint.css or a4-print.css', () => {
    expect(a4PrintCss).not.toMatch(/\bpage:\s*/);
    expect(payrollPrintCss).not.toMatch(/\bpage:\s*/);
    expect(payrollPrintCss).not.toContain('@page');
  });

  it('asserts print.css contains scoped print isolation rules for payroll printing (Stage 6f) and gray haze suppression', () => {
    expect(printCss).toContain('body.printing-payroll #print-portal-root');
    expect(printCss).toContain('body.printing-payroll #print-portal-root *');

    expect(printCss).toContain('background: transparent !important');
    expect(printCss).toContain('color: #000000 !important');

    expect(printCss).toContain('width: 100% !important');
    expect(printCss).toContain('min-width: 0 !important');
    expect(printCss).toContain('display: table !important');
    expect(printCss).toContain('border-color: #bdbdbd !important');

    // Gray haze neutralization (additive rules)
    expect(printCss).toContain('body.printing-payroll::before');
    expect(printCss).toContain('body.printing-payroll::after');
    expect(printCss).toContain('background-image: none !important');

    // Must still contain the original global @page A5 landscape
    expect(printCss).toContain('@page {');
    expect(printCss).toContain('size: A5 landscape;');
  });
});
