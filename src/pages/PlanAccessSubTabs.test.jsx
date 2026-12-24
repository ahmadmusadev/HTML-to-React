import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Admissions from './Admissions';
import Fees from './Fees';
import Entry from './Entry';
import Attendance from './Attendance';
import Exams from './Exams';
import Records from './Records';

const LOCKED_MESSAGE = 'یہ سہولت معیاری پلان یا اس سے اوپر دستیاب ہے';

const mockAuthState = {
  role: 'admin',
  loading: false,
};

const mockMadrasaState = {
  activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن', plan_name: 'free_maktab' },
  activeMadrasaId: 'm-1',
  activeLogo: null,
  planName: 'free_maktab',
  madrasaLoading: false,
  classesList: [],
  setClassesList: vi.fn(),
  loadMadrasaData: vi.fn().mockReturnValue({}),
  saveMadrasaData: vi.fn(),
  fetchStudentsFromSupabase: vi.fn().mockResolvedValue([]),
  fetchClassesFromSupabase: vi.fn().mockResolvedValue([]),
  fetchExamMiqdarFromSupabase: vi.fn().mockResolvedValue([]),
  fetchExamResultsFromSupabase: vi.fn().mockResolvedValue([]),
  fetchMonthlyLiteracyFromSupabase: vi.fn().mockResolvedValue([]),
  fetchMonthlyEvaluationsFromSupabase: vi.fn().mockResolvedValue([]),
  fetchFeesFromSupabase: vi.fn().mockResolvedValue([]),
  fetchStudentAttendanceFromSupabase: vi.fn().mockResolvedValue([]),
  fetchStaffFromSupabase: vi.fn().mockResolvedValue([]),
  fetchStaffAttendanceFromSupabase: vi.fn().mockResolvedValue([]),
  fetchStaffAttendancePendingDate: vi.fn().mockResolvedValue(null),
  fetchHifzHalfYearRecordsFromSupabase: vi.fn().mockResolvedValue([]),
  fetchRecordsFromSupabase: vi.fn().mockResolvedValue([]),
  seedDefaultClassesForMadrasa: vi.fn().mockResolvedValue([]),
  addClassToSupabase: vi.fn(),
  updateClassInSupabase: vi.fn(),
  deleteClassFromSupabase: vi.fn(),
  deleteStudentFromSupabase: vi.fn(),
  addStudentToSupabase: vi.fn(),
  addBulkStudentsToSupabase: vi.fn(),
  updateStudentInSupabase: vi.fn(),
  withdrawStudentInSupabase: vi.fn(),
  addFeeToSupabase: vi.fn(),
  saveStudentAttendanceToSupabase: vi.fn(),
  upsertStaffAttendanceCheckIn: vi.fn(),
  upsertStaffAttendanceCheckOut: vi.fn(),
  deleteHifzHalfYearRecordFromSupabase: vi.fn().mockResolvedValue(true),
  saveHifzHalfYearRecordToSupabase: vi.fn(),
  updateStudentHifzStartDate: vi.fn(),
  saveMonthlyEvaluationToSupabase: vi.fn(),
  deleteMonthlyEvaluationFromSupabase: vi.fn(),
  saveMonthlyLiteracyToSupabase: vi.fn(),
  deleteMonthlyLiteracyFromSupabase: vi.fn(),
  upsertExamMiqdarToSupabase: vi.fn(),
  upsertExamMiqdarSingle: vi.fn(),
  upsertExamResultsToSupabase: vi.fn(),
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
  AuthProvider: ({ children }) => <>{children}</>,
}));

vi.mock('../context/MadrasaContext', () => ({
  useMadrasa: () => mockMadrasaState,
  MadrasaProvider: ({ children }) => <>{children}</>,
}));

vi.mock('../lib/payrollApi', () => ({
  fetchPayrollSettings: vi.fn().mockResolvedValue(null),
  fetchHolidays: vi.fn().mockResolvedValue([]),
}));

vi.mock('../components/StudentParaRecords', () => ({
  default: ({ canEdit, canDelete }) => (
    <div
      data-testid="mock-para-records"
      data-can-edit={String(canEdit)}
      data-can-delete={String(canDelete)}
    >
      پارہ بہ پارہ ریکارڈز اسکرین
    </div>
  ),
}));

vi.mock('../components/CumulativeHifzForm', () => ({
  default: ({ canEdit, canDelete }) => (
    <div
      data-testid="mock-cumulative-form"
      data-can-edit={String(canEdit)}
      data-can-delete={String(canDelete)}
    >
      مجموعی حفظ کارکردگی فارم اسکرین
    </div>
  ),
}));

vi.mock('../components/DailyAcademicPerformance', () => ({
  default: ({ initialView, canEdit, canDelete }) => (
    <div
      data-testid="mock-daily-perf"
      data-can-edit={String(canEdit)}
      data-can-delete={String(canDelete)}
    >
      روزانی کارکردگی اسکرین ({initialView})
    </div>
  ),
}));

function setSession({ role = 'admin', planName = 'free_maktab', loading = false, madrasaLoading = false }) {
  mockAuthState.role = role;
  mockAuthState.loading = loading;
  mockMadrasaState.planName = planName;
  mockMadrasaState.madrasaLoading = madrasaLoading;
  mockMadrasaState.activeMadrasa = {
    ...mockMadrasaState.activeMadrasa,
    plan_name: planName,
  };
}

const isActive = (button) => button.classList.contains('active');

describe('Plan and role access on sub-tabs and direct entry points', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setSession({ role: 'admin', planName: 'free_maktab' });
  });

  afterEach(() => {
    if (typeof window !== 'undefined' && window.history) {
      window.history.replaceState({}, '', '/');
    }
  });

  describe('Admissions', () => {
    it('free admin sees all tabs, defaults to new admission, and bulk import is locked while export stays open', () => {
      render(<Admissions />);

      expect(screen.getByRole('button', { name: 'نیا داخلہ' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'تمام کلاسز' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'بلک امپورٹ و ایکسپورٹ' })).toBeInTheDocument();
      expect(isActive(screen.getByRole('button', { name: 'نیا داخلہ' }))).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: 'بلک امپورٹ و ایکسپورٹ' }));

      expect(screen.getByRole('button', { name: 'طلباء امپورٹ کریں (فائل اپلوڈ)' })).toBeInTheDocument();
      const exportTab = screen.getByRole('button', { name: 'طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)' });
      expect(screen.getByRole('button', { name: 'طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)' })).toBeInTheDocument();
      expect(isActive(exportTab)).toBe(true);
      expect(screen.getByText('طلباء کی لسٹ ایکسپورٹ کریں')).toBeInTheDocument();
      expect(screen.queryByText('کلاس و فائل کا انتخاب')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'طلباء امپورٹ کریں (فائل اپلوڈ)' }));

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByText('کلاس و فائل کا انتخاب')).not.toBeInTheDocument();
      expect(screen.queryByText('طلباء کی لسٹ ایکسپورٹ کریں')).not.toBeInTheDocument();
    });

    it('paid admin can open both bulk import and export', () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Admissions />);

      fireEvent.click(screen.getByRole('button', { name: 'بلک امپورٹ و ایکسپورٹ' }));

      const importTab = screen.getByRole('button', { name: 'طلباء امپورٹ کریں (فائل اپلوڈ)' });
      expect(isActive(importTab)).toBe(true);
      expect(screen.getByText('کلاس و فائل کا انتخاب')).toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)' }));
      expect(screen.getByText('طلباء کی لسٹ ایکسپورٹ کریں')).toBeInTheDocument();
    });

    it('teacher does not see management or bulk tabs and defaults to search', () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      render(<Admissions />);

      expect(screen.getByRole('button', { name: 'طالب علم تلاش' })).toBeInTheDocument();
      expect(isActive(screen.getByRole('button', { name: 'طالب علم تلاش' }))).toBe(true);
      expect(screen.queryByRole('button', { name: 'نیا داخلہ' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'تمام کلاسز' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'اخراج / روانگی' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'بلک امپورٹ و ایکسپورٹ' })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
    });

    it('shows neither protected content nor locked message while auth is loading', () => {
      setSession({ role: 'admin', planName: 'free_maktab', loading: true });
      render(<Admissions />);

      expect(screen.getByText('براہ کرم انتظار فرمائیں...')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'نیا داخلہ' })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('newAdmissionFormContainer')).toBeNull();
    });

    it('teacher profile modal is read-only with no save button while search and print stay available', async () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      mockMadrasaState.fetchClassesFromSupabase.mockResolvedValueOnce([
        { id: 'c1', name: 'حفظ اول', teacher: 'استاد احمد' }
      ]);
      mockMadrasaState.fetchStudentsFromSupabase.mockResolvedValueOnce([
        {
          id: 's1',
          name: 'محمد ابراہیم',
          roll_number: '101',
          class_id: 'c1',
          status: 'active',
          father_name: 'محمد شاہد',
          admission_date: '2024-04-10'
        }
      ]);

      const { container } = render(<Admissions />);

      expect(screen.getByRole('button', { name: 'طالب علم تلاش' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'پرنٹیبل داخلہ فارم' })).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'پروفائل' }));

      expect(screen.getByText('طالب علم کی پروفائل (ترمیم)')).toBeInTheDocument();
      expect(container.querySelector('input[name="name"]')).toHaveAttribute('readonly');
      expect(container.querySelector('input[name="admFatherName"]')).toHaveAttribute('readonly');
      expect(container.querySelector('select[name="admClass"]')).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'محفوظ کریں' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'منسوخ کریں' })).toBeInTheDocument();
    });

    it('admin profile modal stays editable with save button visible', async () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      mockMadrasaState.fetchClassesFromSupabase.mockResolvedValueOnce([
        { id: 'c1', name: 'حفظ اول', teacher: 'استاد احمد' }
      ]);
      mockMadrasaState.fetchStudentsFromSupabase.mockResolvedValueOnce([
        {
          id: 's1',
          name: 'محمد ابراہیم',
          roll_number: '101',
          class_id: 'c1',
          status: 'active',
          father_name: 'محمد شاہد',
          admission_date: '2024-04-10'
        }
      ]);

      const { container } = render(<Admissions />);

      fireEvent.click(screen.getByRole('button', { name: 'طالب علم تلاش' }));
      fireEvent.click(await screen.findByRole('button', { name: 'پروفائل' }));

      expect(screen.getByText('طالب علم کی پروفائل (ترمیم)')).toBeInTheDocument();
      expect(container.querySelector('input[name="name"]')).not.toHaveAttribute('readonly');
      expect(container.querySelector('select[name="admClass"]')).not.toBeDisabled();
      expect(screen.getByRole('button', { name: 'محفوظ کریں' })).toBeInTheDocument();
    });
  });

  describe('Fees', () => {
    it('free admin sees reports tab but selecting it shows the locked message without mounting analytics', () => {
      render(<Fees />);

      expect(isActive(screen.getByRole('button', { name: 'فیس وصول کریں' }))).toBe(true);
      const reportsButton = screen.getByRole('button', { name: 'رپورٹس' });
      fireEvent.click(reportsButton);

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('feeAnalyticsContainer')).toBeNull();
      expect(screen.queryByRole('button', { name: 'تمام ادائیگیاں' })).not.toBeInTheDocument();
    });

    it('paid admin can open reports', () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Fees />);

      fireEvent.click(screen.getByRole('button', { name: 'رپورٹس' }));

      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('feeAnalyticsContainer')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'تمام ادائیگیاں' })).toBeInTheDocument();
    });

    it('teacher does not see hidden reports tab', () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      render(<Fees />);

      expect(screen.queryByRole('button', { name: 'رپورٹس' })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(isActive(screen.getByRole('button', { name: 'فیس وصول کریں' }))).toBe(true);
    });
  });

  describe('Entry', () => {
    const instituteTab = 'نتیجہ ماہانہ جائزہ — پورا ادارہ';

    it('free admin sees institution result tab locked and does not mount its content', () => {
      render(<Entry />);

      expect(isActive(screen.getByRole('button', { name: 'اندراج ماہانہ جائزہ' }))).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: instituteTab }));

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('entrySection-instituteresult')).toBeNull();
      expect(screen.queryByRole('button', { name: 'خلاصہ دیکھیں' })).not.toBeInTheDocument();
    });

    it('free admin direct entry to institution result shows locked message and not the section', () => {
      render(<Entry initialTab="instituteresult" />);

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('entrySection-instituteresult')).toBeNull();
      expect(document.getElementById('entrySection-monthly')).toBeNull();
    });

    it('free admin query parameter direct entry to institution result is locked', () => {
      window.history.replaceState({}, '', '/?tab=instituteresult');
      render(<Entry />);

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('entrySection-instituteresult')).toBeNull();
    });

    it('paid admin can open institution result', () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Entry />);

      fireEvent.click(screen.getByRole('button', { name: instituteTab }));

      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('entrySection-instituteresult')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'خلاصہ دیکھیں' })).toBeInTheDocument();
    });

    it('shows loading state and no protected content while madrasa is loading', () => {
      setSession({ role: 'admin', planName: 'free_maktab', madrasaLoading: true });
      render(<Entry />);

      expect(screen.getByText('براہ کرم انتظار فرمائیں...')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'اندراج ماہانہ جائزہ' })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
    });

    const monthlyExamFixture = {
      id: 'exam-1',
      classId: 'c1',
      className: 'حفظ اول',
      month: 'اپریل',
      year: '2026',
      students: [
        {
          student_id: 's1',
          regNo: '101',
          name: 'محمد ابراہیم',
          total: 95,
          pct: 95,
          grade: 'A+'
        }
      ],
      savedAt: '2026-04-10T12:00:00.000Z'
    };

    const literacyFixture = {
      id: 'lit-1',
      classId: 'c1',
      className: 'حفظ اول',
      month: 'اپریل',
      year: '2026',
      students: [{ student_id: 's1', regNo: '101', name: 'محمد ابراہیم', pages: 5 }],
      savedAt: '2026-04-10T12:00:00.000Z'
    };

    it('teacher can view monthly and literacy history but delete buttons stay hidden', async () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      mockMadrasaState.fetchMonthlyEvaluationsFromSupabase.mockResolvedValueOnce([monthlyExamFixture]);
      mockMadrasaState.fetchMonthlyLiteracyFromSupabase.mockResolvedValueOnce([literacyFixture]);

      render(<Entry />);

      await waitFor(() => {
        const historyArea = document.getElementById('meHistoryArea');
        expect(historyArea).toBeTruthy();
        expect(within(historyArea).getByText('حفظ اول')).toBeInTheDocument();
      });
      const monthlyHistory = document.getElementById('meHistoryArea');
      expect(within(monthlyHistory).queryByRole('button', { name: 'حذف' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'اندراج ماہانہ خواندگی' }));

      await waitFor(() => {
        const literacyHistory = document.getElementById('mlHistoryArea');
        expect(literacyHistory).toBeTruthy();
        expect(within(literacyHistory).getByText(/کل صفحات/)).toBeInTheDocument();
      });
      const literacyHistory = document.getElementById('mlHistoryArea');
      expect(within(literacyHistory).queryByRole('button', { name: 'حذف کریں' })).not.toBeInTheDocument();
    });

    it('admin keeps monthly and literacy delete buttons visible', async () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      mockMadrasaState.fetchMonthlyEvaluationsFromSupabase.mockResolvedValueOnce([monthlyExamFixture]);
      mockMadrasaState.fetchMonthlyLiteracyFromSupabase.mockResolvedValueOnce([literacyFixture]);

      render(<Entry />);

      await waitFor(() => {
        const historyArea = document.getElementById('meHistoryArea');
        expect(historyArea).toBeTruthy();
        expect(within(historyArea).getByText('حفظ اول')).toBeInTheDocument();
      });
      expect(within(document.getElementById('meHistoryArea')).getByRole('button', { name: 'حذف' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'اندراج ماہانہ خواندگی' }));

      await waitFor(() => {
        const literacyHistory = document.getElementById('mlHistoryArea');
        expect(literacyHistory).toBeTruthy();
        expect(within(literacyHistory).getByText(/کل صفحات/)).toBeInTheDocument();
      });
      expect(within(document.getElementById('mlHistoryArea')).getByRole('button', { name: 'حذف کریں' })).toBeInTheDocument();
    });
  });

  describe('Attendance', () => {
    it('free admin sees summary tab locked without mounting it, while staff attendance remains open', () => {
      render(<Attendance />);

      expect(isActive(screen.getByRole('button', { name: 'اندراج کلاس' }))).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'خلاصہ رپورٹ' }));

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('attSection-summary')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'عملے کی حاضری' }));
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('staffAttendanceContainer')).toBeTruthy();
    });

    it('paid admin can open summary report', () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Attendance />);

      fireEvent.click(screen.getByRole('button', { name: 'خلاصہ رپورٹ' }));

      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('attSection-summary')).toBeTruthy();
    });

    it('teacher does not see hidden staff attendance tab', () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      render(<Attendance />);

      expect(screen.queryByRole('button', { name: 'عملے کی حاضری' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'خلاصہ رپورٹ' })).toBeInTheDocument();
      expect(isActive(screen.getByRole('button', { name: 'اندراج کلاس' }))).toBe(true);
    });
  });

  describe('Exams', () => {
    it('free admin sees result tabs locked and they do not mount content', () => {
      render(<Exams />);

      expect(isActive(screen.getByRole('button', { name: 'اندراج مقدار خواندگی کلاس' }))).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('examSection-class-result')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(document.getElementById('examSection-individual-result')).toBeNull();
    });

    it('paid admin can open class result and individual result', () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Exams />);

      fireEvent.click(screen.getByRole('button', { name: 'کلاس کا رزلٹ' }));
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('examSection-class-result')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'انفرادی رزلٹ' }));
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(document.getElementById('examSection-individual-result')).toBeTruthy();
    });
  });

  describe('Records', () => {
    it('free admin defaults to daily performance, and locked tabs show message without mounting content or fetching records', () => {
      render(<Records />);

      expect(isActive(screen.getByRole('button', { name: /روزانہ و میعادی تعلیمی کارکردگی/ }))).toBe(true);
      expect(screen.getByTestId('mock-daily-perf')).toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();
      expect(mockMadrasaState.fetchStudentsFromSupabase).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /پارہ بہ پارہ تکمیلِ حفظ/ }));
      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByTestId('mock-para-records')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /ششماہی تعلیمی ریکارڈز و خلاصہ/ }));
      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByText('اکیڈمک ریکارڈ تلاش کریں')).not.toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();
      expect(mockMadrasaState.fetchStudentsFromSupabase).not.toHaveBeenCalled();
    });

    it('free admin direct entry to a locked subtab shows locked message without loading data', () => {
      render(<Records initialSubTab="paraRecords" />);

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByTestId('mock-para-records')).not.toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();
    });

    it('free admin query parameter direct entry to a locked subtab is locked', () => {
      window.history.replaceState({}, '', '/?subtab=academicRecords');
      render(<Records />);

      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByText('اکیڈمک ریکارڈ تلاش کریں')).not.toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();
    });

    it('paid admin defaults to para records and loads half-year data only when that open tab is selected', async () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Records />);

      expect(isActive(screen.getByRole('button', { name: /پارہ بہ پارہ تکمیلِ حفظ/ }))).toBe(true);
      expect(screen.getByTestId('mock-para-records')).toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /ششماہی تعلیمی ریکارڈز و خلاصہ/ }));
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(screen.getByText('اکیڈمک ریکارڈ تلاش کریں')).toBeInTheDocument();
      await waitFor(() => {
        expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).toHaveBeenCalledWith('m-1');
      });

      fireEvent.click(screen.getByRole('button', { name: /مجموعی حفظ کارکردگی فارم/ }));
      expect(screen.getByTestId('mock-cumulative-form')).toBeInTheDocument();
    });

    it('shows loading state without tabs or data fetch while auth is loading', () => {
      setSession({ role: 'admin', planName: 'free_maktab', loading: true });
      render(<Records />);

      expect(screen.getByText('براہ کرم انتظار فرمائیں...')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /روزانہ و میعادی تعلیمی کارکردگی/ })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED_MESSAGE)).not.toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();
    });

    it('teacher on free plan defaults to daily performance while paid record tabs stay visible and locked', () => {
      setSession({ role: 'teacher', planName: 'free_maktab' });
      render(<Records />);

      expect(screen.getByRole('button', { name: /پارہ بہ پارہ تکمیلِ حفظ/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /ششماہی تعلیمی ریکارڈز و خلاصہ/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /مجموعی حفظ کارکردگی فارم/ })).toBeInTheDocument();
      expect(screen.getByTestId('mock-daily-perf')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /ششماہی تعلیمی ریکارڈز و خلاصہ/ }));
      expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
      expect(mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase).not.toHaveBeenCalled();
    });

    it('teacher receives view-only record tab access while daily performance remains editable', () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      render(<Records initialSubTab="paraRecords" />);

      const paraScreen = screen.getByTestId('mock-para-records');
      expect(paraScreen).toHaveAttribute('data-can-edit', 'false');
      expect(paraScreen).toHaveAttribute('data-can-delete', 'false');

      fireEvent.click(screen.getByRole('button', { name: /مجموعی حفظ کارکردگی فارم/ }));
      const cumulativeScreen = screen.getByTestId('mock-cumulative-form');
      expect(cumulativeScreen).toHaveAttribute('data-can-edit', 'false');
      expect(cumulativeScreen).toHaveAttribute('data-can-delete', 'false');

      fireEvent.click(screen.getByRole('button', { name: /روزانہ و میعادی تعلیمی کارکردگی/ }));
      const dailyScreen = screen.getByTestId('mock-daily-perf');
      expect(dailyScreen).toHaveAttribute('data-can-edit', 'true');
      expect(dailyScreen).toHaveAttribute('data-can-delete', 'false');
    });

    it('admin receives edit and delete access on record tabs', () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      render(<Records initialSubTab="paraRecords" />);

      const paraScreen = screen.getByTestId('mock-para-records');
      expect(paraScreen).toHaveAttribute('data-can-edit', 'true');
      expect(paraScreen).toHaveAttribute('data-can-delete', 'true');

      fireEvent.click(screen.getByRole('button', { name: /مجموعی حفظ کارکردگی فارم/ }));
      const cumulativeScreen = screen.getByTestId('mock-cumulative-form');
      expect(cumulativeScreen).toHaveAttribute('data-can-edit', 'true');
      expect(cumulativeScreen).toHaveAttribute('data-can-delete', 'true');

      fireEvent.click(screen.getByRole('button', { name: /روزانہ و میعادی تعلیمی کارکردگی/ }));
      const dailyScreen = screen.getByTestId('mock-daily-perf');
      expect(dailyScreen).toHaveAttribute('data-can-edit', 'true');
      expect(dailyScreen).toHaveAttribute('data-can-delete', 'true');
    });

    const academicStudentFixture = {
      id: 's1',
      name: 'محمد ابراہیم',
      roll_number: '101',
      status: 'active'
    };

    const halfYearRecordFixture = {
      id: 'h1',
      student_id: 's1',
      hifz_year: 1,
      half_year: 1,
      total_pages: 5,
      pao: 1,
      juz: 0,
      pct: 80,
      score: 80,
      total_working: 20,
      total_present: 18,
      total_absent: 2,
      total_leave: 0,
      attendance_pct: 90,
      updated_at: '2026-01-01T00:00:00.000Z'
    };

    it('teacher academic records tab loads records without delete button', async () => {
      setSession({ role: 'teacher', planName: 'standard_madrasa' });
      mockMadrasaState.fetchStudentsFromSupabase.mockResolvedValueOnce([academicStudentFixture]);
      mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase.mockResolvedValueOnce([halfYearRecordFixture]);

      render(<Records initialSubTab="academicRecords" />);

      await waitFor(() => {
        expect(document.querySelectorAll('#recordsArea tbody tr').length).toBeGreaterThan(0);
      });
      expect(screen.queryByRole('button', { name: 'حذف' })).not.toBeInTheDocument();
    });

    it('admin academic records tab keeps delete button visible', async () => {
      setSession({ role: 'admin', planName: 'standard_madrasa' });
      mockMadrasaState.fetchStudentsFromSupabase.mockResolvedValueOnce([academicStudentFixture]);
      mockMadrasaState.fetchHifzHalfYearRecordsFromSupabase.mockResolvedValueOnce([halfYearRecordFixture]);

      render(<Records initialSubTab="academicRecords" />);

      expect(await screen.findByRole('button', { name: 'حذف' })).toBeInTheDocument();
    });
  });
});
