import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, act } from '@testing-library/react';
import useA4PrintPortal from './useA4PrintPortal';

function TestPrintHarness({ bodyClass = 'printing-test-sheet', orientation = 'portrait' }) {
  const { isPrinting, startPrint, stopPrint } = useA4PrintPortal(bodyClass, orientation);
  return React.createElement(
    'div',
    null,
    React.createElement('button', { type: 'button', onClick: startPrint }, 'پرنٹ شروع کریں'),
    React.createElement('button', { type: 'button', onClick: stopPrint }, 'بند کریں'),
    isPrinting ? React.createElement('div', { 'data-testid': 'portal-active' }, 'پرنٹ جاری ہے') : null
  );
}

describe('useA4PrintPortal', () => {
  beforeEach(() => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  it('adds bodyClass and @page style on print, prints once under StrictMode, and cleans up on afterprint and Escape', async () => {
    render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(TestPrintHarness, {
          bodyClass: 'printing-exam-class-result',
          orientation: 'portrait'
        })
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ شروع کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });

    expect(window.print).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
    expect(document.querySelectorAll('style[data-print-page="a4-portrait"]').length).toBe(1);
    expect(screen.getByTestId('portal-active')).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });

    expect(document.body.classList.contains('printing-exam-class-result')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
    expect(screen.queryByTestId('portal-active')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'پرنٹ شروع کریں' }));
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.body.classList.contains('printing-exam-class-result')).toBe(false);
    expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);
  });

  it('clears the 3s fallback timer on unmount so it never clears a subsequent active print', async () => {
    const view1 = render(
      React.createElement(TestPrintHarness, {
        bodyClass: 'printing-exam-class-result',
        orientation: 'portrait'
      })
    );

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ شروع کریں' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      view1.unmount();
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(false);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(0);

      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      const view2 = render(
        React.createElement(TestPrintHarness, {
          bodyClass: 'printing-exam-class-result',
          orientation: 'portrait'
        })
      );
      fireEvent.click(screen.getByRole('button', { name: 'پرنٹ شروع کریں' }));
      await act(async () => {
        await new Promise((r) => requestAnimationFrame(r));
      });
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(2700);
      });
      expect(document.body.classList.contains('printing-exam-class-result')).toBe(true);
      expect(document.querySelectorAll('style[data-print-page]').length).toBe(1);

      await act(async () => {
        window.dispatchEvent(new Event('afterprint'));
      });
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
