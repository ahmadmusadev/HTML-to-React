import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyPrintPage } from './printPage';

describe('applyPrintPage utility', () => {
  beforeEach(() => {
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  afterEach(() => {
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  it('nothing in the document when idle', () => {
    expect(document.querySelector('style[data-print-page]')).toBeNull();
  });

  it('injects style element for portrait with exact @page text', () => {
    const cleanup = applyPrintPage('portrait');
    const el = document.querySelector('style[data-print-page="a4-portrait"]');
    expect(el).not.toBeNull();
    expect(el?.textContent).toBe('@page { size: A4 portrait; margin: 12mm 15mm; }');
    cleanup();
  });

  it('injects style element for landscape with exact @page text', () => {
    const cleanup = applyPrintPage('landscape');
    const el = document.querySelector('style[data-print-page="a4-landscape"]');
    expect(el).not.toBeNull();
    expect(el?.textContent).toBe('@page { size: A4 landscape; margin: 12mm 15mm; }');
    cleanup();
  });

  it('only one such element exists at a time when called repeatedly', () => {
    applyPrintPage('portrait');
    applyPrintPage('landscape');
    applyPrintPage('portrait');

    const elements = document.querySelectorAll('style[data-print-page]');
    expect(elements.length).toBe(1);
    expect(elements[0].getAttribute('data-print-page')).toBe('a4-portrait');
  });

  it('is the last element in document.head style sequence', () => {
    // Append dummy styles to head
    const style1 = document.createElement('style');
    style1.textContent = '.dummy1 { color: red; }';
    document.head.appendChild(style1);

    const cleanup = applyPrintPage('portrait');

    const styles = Array.from(document.head.querySelectorAll('style'));
    expect(styles[styles.length - 1].getAttribute('data-print-page')).toBe('a4-portrait');

    cleanup();
    style1.remove();
  });

  it('cleanup removes the style element', () => {
    const cleanup = applyPrintPage('portrait');
    expect(document.querySelector('style[data-print-page]')).not.toBeNull();

    cleanup();
    expect(document.querySelector('style[data-print-page]')).toBeNull();
  });
});
