/**
 * Shared A4 print design tokens (pure constants, kept in sync with src/styles/a4-print.css
 * and src/utils/printPage.js; verified by src/utils/a4PrintTokens.test.js).
 */

export const A4_STANDARD_TOKENS = Object.freeze({
  '--a4-title': '20pt',
  '--a4-heading': '16pt',
  '--a4-th': '14pt',
  '--a4-td': '13.5pt',
  '--a4-meta': '12pt',
  '--a4-line': '1.35',
  '--a4-pad-y': '2px',
  '--a4-pad-x': '6px'
});

export const A4_DENSE_TOKENS = Object.freeze({
  '--a4-dense-th': '11pt',
  '--a4-dense-td': '10.5pt',
  '--a4-dense-line': '1.3',
  '--a4-dense-pad-y': '1.5px',
  '--a4-dense-pad-x': '3px'
});

export const A4_PRINT_TOKENS = Object.freeze({
  ...A4_STANDARD_TOKENS,
  ...A4_DENSE_TOKENS
});

export const A4_BORDER_COLOR = '#bdbdbd';
export const A4_PAGE_MARGIN = '12mm 15mm';

export const buildA4TokensRootCss = () => {
  const declarations = Object.entries(A4_PRINT_TOKENS)
    .map(([name, value]) => `      ${name}: ${value};`)
    .join('\n');
  return `:root {\n${declarations}\n    }`;
};
