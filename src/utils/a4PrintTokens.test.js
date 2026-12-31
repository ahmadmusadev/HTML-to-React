import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  A4_STANDARD_TOKENS,
  A4_DENSE_TOKENS,
  A4_PRINT_TOKENS,
  A4_BORDER_COLOR,
  A4_PAGE_MARGIN,
  buildA4TokensRootCss
} from './a4PrintTokens';

function parseRootCustomProperties(cssText) {
  const rootMatch = cssText.match(/:root\s*\{([^}]*)\}/);
  if (!rootMatch) {
    throw new Error('Could not find :root block in src/styles/a4-print.css');
  }
  const cleaned = rootMatch[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens = {};
  const declRegex = /(--[\w-]+)\s*:\s*([^;]+);/g;
  let match;
  while ((match = declRegex.exec(cleaned)) !== null) {
    tokens[match[1].trim()] = match[2].trim();
  }
  return tokens;
}

describe('a4PrintTokens guard against a4-print.css and printPage.js', () => {
  const a4CssPath = path.resolve(__dirname, '../styles/a4-print.css');
  const printPagePath = path.resolve(__dirname, './printPage.js');
  const tokensSourcePath = path.resolve(__dirname, './a4PrintTokens.js');

  const a4Css = fs.readFileSync(a4CssPath, 'utf8');
  const printPageSource = fs.readFileSync(printPagePath, 'utf8');
  const tokensSource = fs.readFileSync(tokensSourcePath, 'utf8');

  it('uses constants only and never calls getComputedStyle', () => {
    expect(tokensSource).not.toMatch(/getComputedStyle/);
  });

  it('matches every custom property in :root of src/styles/a4-print.css with zero missing or mismatched tokens', () => {
    const cssRootTokens = parseRootCustomProperties(a4Css);
    expect(Object.keys(cssRootTokens).sort()).toEqual(Object.keys(A4_PRINT_TOKENS).sort());

    for (const [tokenName, cssValue] of Object.entries(cssRootTokens)) {
      expect(A4_PRINT_TOKENS[tokenName], `Mismatch for token ${tokenName}`).toBe(cssValue);
    }

    expect(Object.keys(A4_STANDARD_TOKENS)).toHaveLength(8);
    expect(Object.keys(A4_DENSE_TOKENS)).toHaveLength(5);
  });

  it('matches the @page margin in src/utils/printPage.js and the border color in a4-print.css', () => {
    const marginMatch = printPageSource.match(/pageMargin\s*=\s*'([^']+)'/);
    expect(marginMatch).not.toBeNull();
    expect(marginMatch[1]).toBe(A4_PAGE_MARGIN);
    expect(printPageSource).toContain('margin: ${safeMargin};');

    expect(a4Css).toContain(`border: 1px solid ${A4_BORDER_COLOR}`);
    expect(a4Css).toContain(`border-color: ${A4_BORDER_COLOR}`);
  });

  it('builds a valid :root CSS block containing every shared token', () => {
    const rootCss = buildA4TokensRootCss();
    for (const [tokenName, value] of Object.entries(A4_PRINT_TOKENS)) {
      expect(rootCss).toContain(`${tokenName}: ${value};`);
    }
  });
});
