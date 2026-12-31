import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ExamBlankForm, { detectClassKind, paginateExamRows } from './ExamBlankForm';

describe('ExamBlankForm - shared Shashmahi/Salana A4 landscape form', () => {
  const classesList = [
    { id: 'c-hifz', name: 'حفظ اول', class_name: 'حفظ اول' },
    { id: 'c-nazra', name: 'ناظرہ دوم', class_name: 'ناظرہ دوم' }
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

  it('detects class kind automatically for Hifz vs Nazra', () => {
    expect(detectClassKind({ name: 'حفظ الف' })).toBe('حفظ');
    expect(detectClassKind({ name: 'ناظرہ ب' })).toBe('ناظرہ');
    expect(detectClassKind({ name: 'Nazra Level 1' })).toBe('ناظرہ');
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

  it('auto-updates حفظ / ناظرہ headers when selecting a Nazra class and excludes ممتاز مع الشرف', () => {
    const { container } = render(
      <ExamBlankForm
        activeMadrasa={{ name: 'جامعہ نمونہ' }}
        classesList={classesList}
        records={[]}
        defaultYear="2026"
      />
    );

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
});
