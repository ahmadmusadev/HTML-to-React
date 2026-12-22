import { describe, it, expect } from 'vitest';
import {
  getTermStartMonth,
  getHifzYearForPara,
  getHalfYearTargetPagesForPara,
  calculateTargetPages,
  calculateEndTargetFromStart
} from './ExamsMappers';

describe('ExamsMappers - page-based targets and reverse Hifz calculation', () => {
  it('maps exam terms to their academic starting month', () => {
    expect(getTermStartMonth('first')).toBe('اپریل');
    expect(getTermStartMonth('second')).toBe('اکتوبر');
  });

  it('determines Hifz year and half-year page target from para', () => {
    expect(getHifzYearForPara(30)).toBe(1);
    expect(getHalfYearTargetPagesForPara(30)).toBe(30);

    expect(getHifzYearForPara(27)).toBe(2);
    expect(getHalfYearTargetPagesForPara(27)).toBe(60);

    expect(getHifzYearForPara(15)).toBe(3);
    expect(getHalfYearTargetPagesForPara(15)).toBe(90);

    expect(getHifzYearForPara(1)).toBe(4);
    expect(getHalfYearTargetPagesForPara(1)).toBe(120);

    expect(getHifzYearForPara(0)).toBeNull();
    expect(getHalfYearTargetPagesForPara(31)).toBe(0);
  });

  it('calculates total pages for both reverse (30 -> 1) and forward (1 -> 30) ranges inclusively', () => {
    expect(calculateTargetPages(30, 1, 29, 10)).toBe(30);
    expect(calculateTargetPages(29, 11, 28, 20)).toBe(30);
    expect(calculateTargetPages(1, 1, 2, 10)).toBe(30);
    expect(calculateTargetPages(30, 5, 30, 5)).toBe(1);
    expect(calculateTargetPages('', '', 29, 10)).toBe(0);
  });

  it('auto-computes end para/page and total target from starting para/page', () => {
    expect(calculateEndTargetFromStart(30, 1)).toEqual({
      hifzYear: 1,
      endPara: 29,
      endPage: 10,
      targetPages: 30
    });

    expect(calculateEndTargetFromStart(29, 11)).toEqual({
      hifzYear: 1,
      endPara: 28,
      endPage: 20,
      targetPages: 30
    });

    // Crosses boundary from Year 1 (para 28) into Year 2
    expect(calculateEndTargetFromStart(28, 15)).toEqual({
      hifzYear: 1,
      endPara: 26,
      endPage: 4,
      targetPages: 30
    });

    // Year 2 student gets 60-page half-year target
    expect(calculateEndTargetFromStart(27, 1)).toEqual({
      hifzYear: 2,
      endPara: 25,
      endPage: 20,
      targetPages: 60
    });

    // Clamps cleanly at Para 1, Page 20
    expect(calculateEndTargetFromStart(2, 1)).toEqual({
      hifzYear: 4,
      endPara: 1,
      endPage: 20,
      targetPages: 40
    });

    expect(calculateEndTargetFromStart(30, 25)).toBeNull();
  });
});
