/**
 * printPage.js - Dynamic @page style injection for A4 printing
 * Injects a <style data-print-page="..."> element into document.head to override
 * any earlier global @page rules (such as the default A5 landscape in print.css).
 */

export function applyPrintPage(orientation = 'portrait', pageMargin = '12mm 15mm') {
  if (typeof document === 'undefined') {
    return () => {};
  }

  // Remove any existing print page style elements first
  const existing = document.querySelectorAll('style[data-print-page]');
  existing.forEach((el) => el.remove());

  const styleEl = document.createElement('style');
  const isLandscape = orientation === 'landscape';
  const pageType = isLandscape ? 'a4-landscape' : 'a4-portrait';
  const sizeValue = isLandscape ? 'A4 landscape' : 'A4 portrait';
  const safeMargin = pageMargin || '12mm 15mm';

  styleEl.setAttribute('data-print-page', pageType);
  styleEl.textContent = `@page { size: ${sizeValue}; margin: ${safeMargin}; }`;

  document.head.appendChild(styleEl);

  return () => {
    if (typeof document !== 'undefined' && styleEl.parentNode) {
      styleEl.remove();
    }
  };
}
