import { useState, useEffect, useRef, useCallback } from 'react';
import { applyPrintPage } from './printPage';

/**
 * Shared A4 PrintPortal lifecycle hook.
 * Manages body class, dynamic @page style injection via applyPrintPage,
 * StrictMode-safe print-once execution, Escape/afterprint cleanup,
 * and fallback timer clearing on afterprint, cleanup, and unmount.
 */
export default function useA4PrintPortal(
  bodyClass,
  orientation = 'portrait',
  { fallbackMs = 3000, pageMargin } = {}
) {
  const [isPrinting, setIsPrinting] = useState(false);
  const pageCleanupRef = useRef(null);
  const printedRef = useRef(false);
  const fallbackTimerRef = useRef(null);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const cleanupPageStyle = useCallback(() => {
    if (typeof pageCleanupRef.current === 'function') {
      pageCleanupRef.current();
      pageCleanupRef.current = null;
    }
  }, []);

  const cleanupDomState = useCallback(() => {
    clearFallbackTimer();
    if (typeof document !== 'undefined' && bodyClass) {
      document.body.classList.remove(bodyClass);
    }
    cleanupPageStyle();
  }, [bodyClass, clearFallbackTimer, cleanupPageStyle]);

  useEffect(() => {
    return () => {
      cleanupDomState();
      printedRef.current = false;
    };
  }, [cleanupDomState]);

  useEffect(() => {
    if (!isPrinting) return undefined;

    const cleanup = () => {
      cleanupDomState();
      window.removeEventListener('afterprint', cleanup);
      window.removeEventListener('keydown', handleEscape);
      setIsPrinting(false);
      printedRef.current = false;
    };

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        cleanup();
      }
    };

    window.addEventListener('afterprint', cleanup);
    window.addEventListener('keydown', handleEscape);

    const frameId = requestAnimationFrame(() => {
      if (printedRef.current) return;
      printedRef.current = true;

      cleanupPageStyle();
      pageCleanupRef.current = applyPrintPage(orientation, pageMargin);
      if (typeof document !== 'undefined' && bodyClass) {
        document.body.classList.add(bodyClass);
      }
      window.print();
      clearFallbackTimer();
      fallbackTimerRef.current = setTimeout(cleanup, fallbackMs);
    });

    return () => {
      cancelAnimationFrame(frameId);
      cleanupDomState();
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('afterprint', cleanup);
    };
  }, [isPrinting, bodyClass, orientation, pageMargin, fallbackMs, cleanupDomState, cleanupPageStyle, clearFallbackTimer]);

  const startPrint = useCallback(() => {
    printedRef.current = false;
    setIsPrinting(true);
  }, []);

  const stopPrint = useCallback(() => {
    cleanupDomState();
    setIsPrinting(false);
    printedRef.current = false;
  }, [cleanupDomState]);

  return {
    isPrinting,
    startPrint,
    stopPrint
  };
}
