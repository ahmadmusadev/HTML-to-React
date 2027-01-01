import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExamBlankForm, {
  ExamBlankFormSheets,
  detectClassKind,
  paginateExamRows
} from './ExamBlankForm';
import { buildFilledExamPages } from '../utils/examPrintLayout';

describe('ExamBlankForm - shared Shashmahi/Salana A4 landscape form', () => {
  const classesList = [
    { id: 'c-hifz', name: 'حفظ اول', class_name: 'حفظ اول' },
    { id: 'c-nazra', name: 'ناظرہ دوم', class_name: 'ناظرہ دوم' },
    { id: 'c-qaida', name: 'قاعدہ اول', class_name: 'قاعدہ اول' }
  ];

  const makeStudents = (count, classId = 'c-hifz') =>
    Array.from({ length: count }, (_, idx) => ({
      id: `s-${idx + 1}`,
      name: `طالب علم ${idx + 1}`,
      admFatherName: `والد ${idx + 1}`,
      admRegNo: String(1001 + idx),
      admClass: classId,
      isAdmissionProfile: true,
      isWithdrawn: false,
      status: 'active'
    }));

  let printSpy;

  beforeEach(() => {
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const portal = document.getElementById('print-portal-root');
    if (portal && portal.parentNode) {
      portal.parentNode.removeChild(portal);
    }
  });

  it('detects class kind automatically for Qaida, Nazra and Hifz', () => {
    expect(detectClassKind({ name: 'قاعدہ اول' })).toBe('قاعدہ');
    expect(detectClassKind({ name: 'قاعده دوم' })).toBe('قاعدہ');
    expect(detectClassKind({ name: 'Qaida Level 1' })).toBe('قاعدہ');
    expect(detectClassKind({ name: 'Qaeda Level 2' })).toBe('قاعدہ');
    expect(detectClassKind({ name: 'قاعدہ ناظرہ' })).toBe('قاعدہ');
    expect(detectClassKind({ name: 'حفظ الف' })).toBe('حفظ');
    expect(detectClassKind({ name: 'ناظرہ ب' })).toBe('ناظرہ');
    expect(detectClassKind({ name: 'Nazra Level 1' })).toBe('ناظرہ');
    expect(detectClassKind({ name: 'Nazira Level 2' })).toBe('ناظرہ');
    expect(detectClassKind(null)).toBe('حفظ');
  });

  it('paginates rows strictly with fixed default 20 rows per page', () => {
    const makeRows = (n) => Array.from({ length: n }, (_, i) => ({ num: i + 1 }));

    expect(paginateExamRows(makeRows(15), 20).map((c) => c.length)).toEqual([15]);
    expect(paginateExamRows(makeRows(20), 20).map((c) => c.length)).toEqual([20]);
    expect(paginateExamRows(makeRows(25), 20).map((c) => c.length)).toEqual([20, 5]);
    expect(paginateExamRows(makeRows(39), 20).map((c) => c.length)).toEqual([20, 19]);
    expect(paginateExamRows(makeRows(45), 20).map((c) => c.length)).toEqual([20, 20, 5]);
  });

  it('switches title between ششماہی امتحان and سالانہ امتحان on the same form', () => {
    render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={[]}
        defaultYear="2026"
      />
    );

    expect(screen.getByText('امتحانی فارم — ششماہی امتحان')).toBeTruthy();
    fireEvent.change(document.getElementById('ebfExamType'), { target: { value: 'salana' } });
    expect(screen.getByText('امتحانی فارم — سالانہ امتحان')).toBeTruthy();
  });

  it('auto-updates حفظ / ناظرہ / قاعدہ headers for each class kind and excludes ممتاز مع الشرف', () => {
    const { container } = render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={[]}
        defaultYear="2026"
      />
    );

    const kindOptions = Array.from(document.getElementById('ebfClassKind').options)
      .map((o) => o.value);
    expect(kindOptions).toEqual(['حفظ', 'ناظرہ', 'قاعدہ']);
    expect(container.textContent).toContain('حفظ نمبرات (60)');
    expect(container.textContent).toContain('کل حفظ');
    expect(container.textContent).not.toContain('ممتاز مع الشرف');
    expect(container.textContent).not.toContain('صفحہ:');
    expect(container.textContent).toContain('نام مع ولدیت');
    expect(container.textContent).toContain('پارہ');
    expect(container.textContent).toContain('رکوع');

    fireEvent.change(document.getElementById('ebfClassSelect'), { target: { value: 'c-nazra' } });
    expect(container.textContent).toContain('ناظرہ نمبرات (60)');
    expect(container.textContent).toContain('کل ناظرہ');

    fireEvent.change(document.getElementById('ebfClassSelect'), { target: { value: 'c-qaida' } });
    expect(container.textContent).toContain('قاعدہ نمبرات (60)');
    expect(container.textContent).toContain('کل قاعدہ');
  });

  it('shows header ONLY on first page and footer ONLY on last page when spanning multiple pages', () => {
    const students = makeStudents(25, 'c-hifz');
    const { container } = render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={students}
        defaultYear="2026"
      />
    );

    fireEvent.change(document.getElementById('ebfFillMode'), { target: { value: 'students' } });
    fireEvent.change(document.getElementById('ebfClassSelect'), { target: { value: 'c-hifz' } });

    const sheets = container.querySelectorAll('.ebf-sheet');
    expect(sheets.length).toBe(2);

    // Page 1: header YES, footer NO (20 rows)
    expect(sheets[0].querySelector('.ebf-header')).toBeTruthy();
    expect(sheets[0].querySelector('.ebf-footer')).toBeNull();
    expect(sheets[0].querySelectorAll('.ebf-table tbody tr').length).toBe(20);

    // Page 2 (last): header NO, footer YES (5 rows)
    expect(sheets[1].querySelector('.ebf-header')).toBeNull();
    expect(sheets[1].querySelector('.ebf-footer')).toBeTruthy();
    expect(sheets[1].querySelectorAll('.ebf-table tbody tr').length).toBe(5);
  });

  it('blocks printing with Urdu alert when student-names mode has no class selected', () => {
    render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={[]}
        defaultYear="2026"
      />
    );

    fireEvent.change(document.getElementById('ebfFillMode'), { target: { value: 'students' } });
    fireEvent.click(screen.getByRole('button', { name: 'امتحانی فارم پرنٹ کریں' }));

    expect(screen.getByRole('alert').textContent).toContain('پہلے کلاس منتخب کریں');
    expect(printSpy).not.toHaveBeenCalled();
  });

  it('provides every integer print scale option from 90% to 100% and updates --ebf-scale', () => {
    const { container } = render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={[]}
        defaultYear="2026"
      />
    );

    const scaleSelect = document.getElementById('ebfPrintScale');
    expect(scaleSelect).toBeTruthy();
    const optionValues = Array.from(scaleSelect.options).map((o) => Number(o.value));
    expect(optionValues).toEqual([100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90]);

    fireEvent.change(scaleSelect, { target: { value: '94' } });
    expect(container.querySelector('.ebf-print-root').style.getPropertyValue('--ebf-scale')).toBe('0.94');
  });

  it('keeps the blank form blank and unchanged when no filled data is supplied', async () => {
    const { container } = render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={[]}
        defaultYear="2026"
      />
    );

    const root = container.querySelector('.ebf-print-root');
    expect(root.classList.contains('ebf-filled')).toBe(false);
    const firstRowCells = Array.from(root.querySelectorAll('.ebf-table tbody tr:first-child td'));
    expect(firstRowCells.length).toBe(17);
    firstRowCells.slice(3).forEach((cell) => expect(cell.textContent).toBe(''));
    expect(root.querySelector('.ebf-slash-box')).toBeTruthy();
    expect(root.querySelectorAll('.ebf-report-line-row').length).toBe(3);
    const summaryCells = root.querySelectorAll('.ebf-summary-table tbody tr:first-child td');
    expect(summaryCells.length).toBe(8);
    summaryCells.forEach((cell, idx) => {
      if (idx === 0 || idx === 7) return;
      expect(cell.textContent).toBe('');
    });

    fireEvent.click(screen.getByRole('button', { name: 'امتحانی فارم پرنٹ کریں' }));
    await waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1));
    const portalRoot = document.getElementById('print-portal-root').querySelector('.ebf-print-root');
    expect(portalRoot.classList.contains('ebf-filled')).toBe(false);
    expect(portalRoot.querySelector('.ebf-slash-box')).toBeTruthy();
  });

  it('keeps 20 rows on the first filled sheet at full and 90% scale like the blank form', () => {
    const rows = Array.from({ length: 25 }, (_, idx) => ({
      key: `r-${idx + 1}`,
      num: idx + 1,
      regNo: String(100 + idx),
      fullName: `طالب علم ${idx + 1}`,
      remarks: ''
    }));
    [100, 90].forEach((scale) => {
      const pages = buildFilledExamPages({
        rows,
        perPage: 20,
        printScale: scale,
        overallReport: 'رپورٹ',
        examinerName: 'ممتحن',
        classNameLabel: 'حفظ اول',
        madrasaName: 'جامعہ نمونہ'
      });
      expect(pages[0].rows.length).toBe(20);
      expect(pages[1].rows.length).toBe(5);
    });
  });

  it('fits 18 filled rows with summary, report and signatures on one page and moves only the footer when needed', () => {
    const rows = Array.from({ length: 18 }, (_, idx) => ({
      key: `r-${idx + 1}`,
      num: idx + 1,
      regNo: String(100 + idx),
      fullName: `طالب علم ${idx + 1}`,
      remarks: ''
    }));
    const baseArgs = {
      rows,
      perPage: 20,
      printScale: 100,
      examinerName: 'ممتحن صاحب',
      classNameLabel: 'حفظ اول',
      madrasaName: 'جامعہ نمونہ'
    };

    const onePage = buildFilledExamPages({ ...baseArgs, overallReport: 'مختصر مجموعی رپورٹ' });
    expect(onePage).toHaveLength(1);
    expect(onePage[0].rows).toHaveLength(18);
    expect(onePage[0].footer).toBeTruthy();
    expect(onePage[0].footer.summary).toBe(true);
    expect(onePage[0].footer.signatures).toBe(true);

    const longReport = 'یہ مجموعی رپورٹ کا طویل متن ہے جسے مکمل پرنٹ ہونا چاہیے '.repeat(80).trim();
    const withLongReport = buildFilledExamPages({ ...baseArgs, overallReport: longReport });
    expect(withLongReport[0].rows).toHaveLength(18);
    expect(withLongReport[0].footer).toBeNull();
    expect(withLongReport[1].rows).toHaveLength(0);
    expect(withLongReport[1].footer).toBeTruthy();

    const twentyRows = Array.from({ length: 20 }, (_, idx) => ({
      key: `r-${idx + 1}`,
      num: idx + 1,
      regNo: String(100 + idx),
      fullName: `طالب علم ${idx + 1}`,
      remarks: ''
    }));
    const fullPageWithLongFooter = buildFilledExamPages({
      ...baseArgs,
      rows: twentyRows,
      overallReport: longReport
    });
    expect(fullPageWithLongFooter[0].rows).toHaveLength(20);
    expect(fullPageWithLongFooter[0].footer).toBeNull();
    expect(fullPageWithLongFooter[1].rows).toHaveLength(0);
    expect(fullPageWithLongFooter[1].footer).toBeTruthy();

    const summary = {
      counts: { 'ممتاز': 2, 'جید جداً': 0, 'جید': 0, 'مقبول': 0, 'راسب': 0 },
      percentages: { 'ممتاز': 12, 'جید جداً': 0, 'جید': 0, 'مقبول': 0, 'راسب': 0 },
      absent: 0,
      absentPercentage: null,
      participants: 2,
      total: 18
    };
    const { container } = render(
      <ExamBlankFormSheets
        madrasaName="جامعہ نمونہ"
        examLabel="ششماہی امتحان"
        classKind="حفظ"
        classNameLabel="حفظ اول"
        year="2026"
        examinerName="ممتحن صاحب"
        examDate=""
        perPage={20}
        printScale={100}
        filled={{ rows, summary, overallReport: 'مختصر مجموعی رپورٹ', examinerName: 'ممتحن صاحب' }}
      />
    );
    expect(container.querySelectorAll('.ebf-sheet')).toHaveLength(1);
    expect(container.querySelectorAll('.ebf-table tbody tr')).toHaveLength(18);
    const totalLines = Array.from(container.querySelectorAll('.ebf-total-filled .ebf-total-line'))
      .map((line) => line.textContent.trim());
    expect(totalLines).toEqual(['شریک: 2', 'کل: 18']);
    expect(container.querySelector('.ebf-total-filled').textContent).not.toMatch(/\d+\s*\/\s*\d+/);
  });

  it('wraps long names/remarks and paginates long overall reports without losing text', () => {
    const longName = 'محمد عبدالرحمٰن ولد شیخ محمد عبدالستار قاری محمد اسماعیل '.repeat(3).trim();
    const longRemark = 'یہ ایک بہت طویل ریمارکس ہے جسے مکمل پرنٹ ہونا چاہیے '.repeat(8).trim();
    const longReport = 'یہ مجموعی رپورٹ کا طویل متن ہے جسے کاٹا نہیں جائے گا '.repeat(120).trim();
    const rows = Array.from({ length: 22 }, (_, idx) => ({
      key: `r-${idx + 1}`,
      num: idx + 1,
      regNo: String(100 + idx),
      fullName: idx === 0 ? longName : `طالب علم ${idx + 1}`,
      para: 2,
      ruku: 3,
      q1: 15,
      q2: 15,
      q3: 15,
      q4: 15,
      totalHifz: 60,
      tajweed: 10,
      duasNamaz: 10,
      cleanliness: 5,
      confidence: 5,
      totalMarks: 90,
      grade: 'ممتاز',
      remarks: idx === 1 ? longRemark : ''
    }));
    const summary = {
      counts: { 'ممتاز': 22, 'جید جداً': 0, 'جید': 0, 'مقبول': 0, 'راسب': 0 },
      percentages: { 'ممتاز': 100, 'جید جداً': 0, 'جید': 0, 'مقبول': 0, 'راسب': 0 },
      absent: 0,
      absentPercentage: null,
      participants: 22,
      total: 22
    };

    const pages = buildFilledExamPages({
      rows,
      perPage: 20,
      printScale: 100,
      overallReport: longReport,
      examinerName: 'ممتحن صاحب',
      classNameLabel: 'حفظ اول',
      madrasaName: 'جامعہ نمونہ'
    });
    expect(pages.length).toBeGreaterThan(1);
    const combinedReport = pages
      .map((page) => (page.footer ? page.footer.reportText : ''))
      .join(' ')
      .replace(/\s+/g, '');
    expect(combinedReport).toBe(longReport.replace(/\s+/g, ''));

    const { container } = render(
      <ExamBlankFormSheets
        madrasaName="جامعہ نمونہ"
        examLabel="ششماہی امتحان"
        classKind="حفظ"
        classNameLabel="حفظ اول"
        year="2026"
        examinerName="ممتحن صاحب"
        examDate=""
        perPage={20}
        printScale={100}
        filled={{
          rows,
          summary,
          overallReport: longReport,
          examinerName: 'ممتحن صاحب'
        }}
      />
    );
    const normalizedText = container.textContent.replace(/\s+/g, ' ');
    const noWhitespaceText = container.textContent.replace(/\s+/g, '');
    expect(container.querySelector('.ebf-print-root').classList.contains('ebf-filled')).toBe(true);
    expect(container.querySelectorAll('.ebf-sheet').length).toBe(pages.length);
    expect(normalizedText).toContain(longName.replace(/\s+/g, ' '));
    expect(normalizedText).toContain(longRemark.replace(/\s+/g, ' '));
    pages.forEach((page) => {
      if (page.footer && page.footer.reportText) {
        expect(noWhitespaceText).toContain(page.footer.reportText.replace(/\s+/g, ''));
      }
    });
  });
});
