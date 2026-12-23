import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MainLayout } from './App';

const LOCKED_MESSAGE = 'یہ سہولت معیاری پلان یا اس سے اوپر دستیاب ہے';

const mockAuthState = {
  user: { id: 'user-1', email: 'user@madrasa.com' },
  profile: { full_name: 'صارف', role: 'admin' },
  role: 'admin',
  isAuthenticated: true,
  loading: false,
  signOut: vi.fn(),
};

const mockMadrasaState = {
  activeMadrasa: { id: 'm-1', name: 'جامعہ حفظ القرآن', status: 'active' },
  activeLogo: null,
  uploadLogo: vi.fn(),
  removeLogo: vi.fn(),
  activeStudentsCount: 10,
  maxStudents: 50,
  planName: 'free_maktab',
  madrasaLoading: false,
  madrasaError: null,
  pendingSyncCount: 0,
  loadMadrasaData: vi.fn(),
};

vi.mock('./context/AuthContext', () => ({
  useAuth: () => mockAuthState,
  AuthProvider: ({ children }) => <div>{children}</div>,
}));

vi.mock('./context/MadrasaContext', () => ({
  useMadrasa: () => mockMadrasaState,
  MadrasaProvider: ({ children }) => <div>{children}</div>,
}));

vi.mock('./pages/Dashboard', () => ({
  default: () => <div data-testid="dashboard-page">ڈیش بورڈ صفحہ</div>,
}));

vi.mock('./pages/Admissions', () => ({
  default: () => <div data-testid="admissions-page">داخلہ جات صفحہ</div>,
}));

vi.mock('./pages/Entry', () => ({
  default: () => <div data-testid="entry-page">جائزہ جات صفحہ</div>,
}));

vi.mock('./pages/Records', () => ({
  default: () => <div data-testid="records-page">تعلیمی ریکارڈز صفحہ</div>,
}));

vi.mock('./pages/Staff', () => ({
  default: () => <div data-testid="staff-page">اسٹاف صفحہ</div>,
}));

vi.mock('./pages/Exams', () => ({
  default: () => <div data-testid="exams-page">امتحانات صفحہ</div>,
}));

vi.mock('./pages/AiListen', () => ({
  default: () => <div data-testid="ai-listen-page">اے آئی استاد صفحہ</div>,
}));

vi.mock('./pages/Fees', () => ({
  default: () => <div data-testid="fees-page">فیس صفحہ</div>,
}));

vi.mock('./pages/Attendance', () => ({
  default: () => <div data-testid="attendance-page">حاضری صفحہ</div>,
}));

vi.mock('./pages/Payroll', () => ({
  default: () => <div data-testid="payroll-page">تنخواہ صفحہ</div>,
}));

vi.mock('./pages/TasksReminders', () => ({
  default: () => <div data-testid="tasks-page">یادداشت صفحہ</div>,
}));

vi.mock('./pages/SuperAdmin', () => ({
  default: () => <div data-testid="super-admin-page">سپر ایڈمن صفحہ</div>,
}));

vi.mock('./pages/Login', () => ({
  default: () => <div data-testid="login-page">لاگ ان صفحہ</div>,
}));

vi.mock('./pages/ForgotPassword', () => ({
  default: () => <div data-testid="forgot-password-page">پاسورڈ صفحہ</div>,
}));

vi.mock('./pages/ResetPassword', () => ({
  default: () => <div data-testid="reset-password-page">پاسورڈ تبدیل صفحہ</div>,
}));

function setSession({ role, planName, loading = false, madrasaLoading = false }) {
  mockAuthState.role = role;
  mockAuthState.profile = { ...mockAuthState.profile, role };
  mockAuthState.loading = loading;
  mockMadrasaState.planName = planName;
  mockMadrasaState.madrasaLoading = madrasaLoading;
  mockMadrasaState.activeMadrasa = {
    ...mockMadrasaState.activeMadrasa,
    plan_name: planName,
    status: 'active',
  };
}

function renderLayout(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MainLayout theme="light" toggleTheme={vi.fn()} />
    </MemoryRouter>
  );
}

describe('Plan access navigation and route guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.user = { id: 'user-1', email: 'user@madrasa.com' };
    mockAuthState.profile = { full_name: 'صارف', role: 'admin' };
    mockAuthState.isAuthenticated = true;
    mockAuthState.loading = false;
    mockMadrasaState.madrasaLoading = false;
    mockMadrasaState.madrasaError = null;
    mockMadrasaState.pendingSyncCount = 0;
  });

  it('teacher navigation hides fees, staff, payroll and tasks on free and paid plans', () => {
    for (const planName of ['free_maktab', 'standard_madrasa']) {
      setSession({ role: 'teacher', planName });
      const { unmount } = renderLayout('/');

      expect(screen.getByRole('link', { name: 'ڈیش بورڈ' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'داخلہ جات' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'جائزہ جات' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'حاضری' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'امتحانات' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'تعلیمی ریکارڈز' })).toBeInTheDocument();

      expect(screen.queryByRole('link', { name: 'فیس ریکارڈ' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'اسٹاف' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'تنخواہ' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'زیرِ غور و یادداشت' })).toBeNull();

      unmount();
    }
  });

  it('teacher direct link to a hidden route redirects to dashboard without mounting the page', () => {
    setSession({ role: 'teacher', planName: 'standard_madrasa' });
    renderLayout('/fees');

    expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    expect(screen.queryByTestId('fees-page')).toBeNull();
  });

  it('free admin keeps locked items visible in navigation and sees the locked page on direct link', () => {
    setSession({ role: 'admin', planName: 'free_maktab' });
    const { unmount } = renderLayout('/payroll');

    expect(screen.getByRole('link', { name: 'تنخواہ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'زیرِ غور و یادداشت' })).toBeInTheDocument();
    expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByTestId('payroll-page')).toBeNull();

    unmount();

    setSession({ role: 'admin', planName: 'free_maktab' });
    renderLayout('/tasks-reminders');
    expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByTestId('tasks-page')).toBeNull();
  });

  it('free admin chatbot stays visible and shows the locked message when clicked', () => {
    setSession({ role: 'admin', planName: 'free_maktab' });
    renderLayout('/');

    const trigger = screen.getByRole('button', { name: 'اے آئی رہنما کھولیں یا بند کریں' });
    expect(trigger).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.getByText(LOCKED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('اپنا سوال یہاں لکھیں...')).toBeNull();
  });

  it('paid admin opens previously locked routes', () => {
    setSession({ role: 'admin', planName: 'standard_madrasa' });
    const { unmount } = renderLayout('/payroll');

    expect(screen.getByTestId('payroll-page')).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_MESSAGE)).toBeNull();

    unmount();

    setSession({ role: 'admin', planName: 'large_jamia' });
    renderLayout('/tasks-reminders');
    expect(screen.getByTestId('tasks-page')).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_MESSAGE)).toBeNull();
  });

  it('super_admin sees all navigation and opens any route even on the free plan', () => {
    setSession({ role: 'super_admin', planName: 'free_maktab' });
    const { unmount } = renderLayout('/payroll');

    expect(screen.getByRole('link', { name: 'سپر ایڈمن' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'فیس ریکارڈ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'اسٹاف' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'تنخواہ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'زیرِ غور و یادداشت' })).toBeInTheDocument();
    expect(screen.getByTestId('payroll-page')).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_MESSAGE)).toBeNull();

    unmount();

    renderLayout('/super-admin');
    expect(screen.getByTestId('super-admin-page')).toBeInTheDocument();
  });

  it('shows neither locked page nor protected content while auth or madrasa data is loading', () => {
    setSession({ role: 'admin', planName: 'free_maktab', madrasaLoading: true });
    const { unmount } = renderLayout('/payroll');

    expect(screen.getByText(/انتظار فرمائیں/)).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_MESSAGE)).toBeNull();
    expect(screen.queryByTestId('payroll-page')).toBeNull();

    unmount();

    setSession({ role: 'admin', planName: 'free_maktab', loading: true });
    renderLayout('/payroll');

    expect(screen.getByText(/انتظار فرمائیں/)).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_MESSAGE)).toBeNull();
    expect(screen.queryByTestId('payroll-page')).toBeNull();
  });
});
