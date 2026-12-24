import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import Admissions from './Admissions';
import * as MadrasaContextModule from '../context/MadrasaContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

const MADRASA_ID = '11111111-1111-1111-1111-111111111111';

const INITIAL_CLASSES = [
  { id: 'cls-1', name: 'حفظِ قرآن — ناظرہ', class_name: 'حفظِ قرآن — ناظرہ', teacher: 'مولانا عبدالرحمن', teacher_name: 'مولانا عبدالرحمن' },
  { id: 'cls-2', name: 'حفظِ قرآن — سال اول', class_name: 'حفظِ قرآن — سال اول', teacher: 'مولانا محمد اسحاق', teacher_name: 'مولانا محمد اسحاق' },
  { id: 'cls-3', name: 'حفظِ قرآن — سال دوم', class_name: 'حفظِ قرآن — سال دوم', teacher: 'مولانا یوسف', teacher_name: 'مولانا یوسف' },
  { id: 'cls-4', name: 'حفظِ قرآن — سال سوم', class_name: 'حفظِ قرآن — سال سوم', teacher: 'مولانا ابراہیم', teacher_name: 'مولانا ابراہیم' },
  { id: 'cls-5', name: 'حفظِ قرآن — سال چہارم', class_name: 'حفظِ قرآن — سال چہارم', teacher: 'مولانا عبداللہ', teacher_name: 'مولانا عبداللہ' }
];

const INITIAL_STUDENTS = [
  {
    id: 'std-1',
    name: 'محمد عثمان',
    roll_number: '01',
    admRegNo: '01',
    father_name: 'فاروق احمد',
    admFatherName: 'فاروق احمد',
    class_id: 'cls-1',
    admClass: 'cls-1',
    status: 'active',
    isAdmissionProfile: true
  }
];

describe('Classes Management in Admissions ("All Classes" tab)', () => {
  let mockFetchClasses;
  let mockSeedDefaultClasses;
  let mockAddClass;
  let mockUpdateClass;
  let mockDeleteClass;
  let mockDeleteStudent;
  let mockFetchStudents;
  let mockAddStudent;
  let mockUpdateStudent;

  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());

    mockFetchClasses = vi.fn().mockResolvedValue([...INITIAL_CLASSES]);
    mockSeedDefaultClasses = vi.fn().mockResolvedValue([...INITIAL_CLASSES]);
    mockAddClass = vi.fn().mockImplementation(async (cls) => ({
      id: 'cls-new',
      name: cls.class_name,
      class_name: cls.class_name,
      teacher: cls.teacher_name,
      teacher_name: cls.teacher_name
    }));
    mockUpdateClass = vi.fn().mockImplementation(async (id, cls) => ({
      id,
      name: cls.class_name,
      class_name: cls.class_name,
      teacher: cls.teacher_name,
      teacher_name: cls.teacher_name
    }));
    mockDeleteClass = vi.fn().mockResolvedValue(true);
    mockDeleteStudent = vi.fn().mockResolvedValue(true);
    mockFetchStudents = vi.fn().mockResolvedValue([...INITIAL_STUDENTS]);
    mockAddStudent = vi.fn().mockImplementation(async (s) => ({
      id: 'std-new',
      name: s.name,
      roll_number: s.roll_number,
      admRegNo: s.roll_number,
      father_name: s.father_name,
      admFatherName: s.father_name,
      class_id: s.class_id,
      admClass: s.class_id,
      status: 'active'
    }));
    mockUpdateStudent = vi.fn().mockImplementation(async (id, s) => ({
      id,
      name: s.name,
      father_name: s.father_name,
      admFatherName: s.father_name,
      class_id: s.class_id,
      status: 'active'
    }));

    vi.spyOn(MadrasaContextModule, 'useMadrasa').mockReturnValue({
      activeMadrasaId: MADRASA_ID,
      fetchClassesFromSupabase: mockFetchClasses,
      seedDefaultClassesForMadrasa: mockSeedDefaultClasses,
      addClassToSupabase: mockAddClass,
      updateClassInSupabase: mockUpdateClass,
      deleteClassFromSupabase: mockDeleteClass,
      deleteStudentFromSupabase: mockDeleteStudent,
      fetchStudentsFromSupabase: mockFetchStudents,
      addStudentToSupabase: mockAddStudent,
      updateStudentInSupabase: mockUpdateStudent,
      withdrawStudentInSupabase: vi.fn()
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const portalRoot = document.getElementById('print-portal-root');
    if (portalRoot && portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
    document.body.className = '';
    document.querySelectorAll('style[data-print-page]').forEach((el) => el.remove());
  });

  it('renders "All Classes" tab and displays all 5 default classes with their teachers', async () => {
    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    // Wait for async fetchClassesFromSupabase to populate all 5 classes
    await screen.findByText('حفظِ قرآن — ناظرہ');
    expect(screen.getByText('حفظِ قرآن — سال اول')).toBeInTheDocument();
    expect(screen.getByText('حفظِ قرآن — سال دوم')).toBeInTheDocument();
    expect(screen.getByText('حفظِ قرآن — سال سوم')).toBeInTheDocument();
    expect(screen.getByText('حفظِ قرآن — سال چہارم')).toBeInTheDocument();

    expect(screen.getByText(/مولانا عبدالرحمن/)).toBeInTheDocument();
    expect(screen.getByText(/مولانا محمد اسحاق/)).toBeInTheDocument();
  });

  it('automatically seeds default classes if madrasa initially has 0 classes', async () => {
    mockFetchClasses.mockResolvedValueOnce([]);

    render(<Admissions />);

    await waitFor(() => {
      expect(mockSeedDefaultClasses).toHaveBeenCalledWith(MADRASA_ID);
    });
  });

  it('allows adding a new class independently', async () => {
    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    await screen.findByText('حفظِ قرآن — ناظرہ');

    // Click Add New Class
    fireEvent.click(screen.getByRole('button', { name: /نیا کلاس شامل کریں/ }));

    await screen.findByText(/نیا کلاس شامل کریں \(Add New Class\)/);

    const classNameInput = screen.getByLabelText(/کلاس کا نام/);
    const teacherNameInput = screen.getByLabelText(/استاد کا نام/);

    fireEvent.change(classNameInput, { target: { value: 'حفظِ قرآن — سال پنجم' } });
    fireEvent.change(teacherNameInput, { target: { value: 'مولانا بلال' } });

    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));

    await screen.findByText('حفظِ قرآن — سال پنجم');
    expect(mockAddClass).toHaveBeenCalledWith(
      expect.objectContaining({
        class_name: 'حفظِ قرآن — سال پنجم',
        teacher_name: 'مولانا بلال'
      }),
      MADRASA_ID
    );
  });

  it('allows editing class name and teacher name', async () => {
    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    await screen.findByText('حفظِ قرآن — سال اول');

    const editBtns = screen.getAllByRole('button', { name: /کلاس میں ترمیم/ });
    fireEvent.click(editBtns[1]);

    await screen.findByText(/کلاس اور استاد میں ترمیم/);

    const classNameInput = screen.getByLabelText(/کلاس کا نام/);
    const teacherNameInput = screen.getByLabelText(/استاد کا نام/);

    fireEvent.change(classNameInput, { target: { value: 'حفظِ قرآن — سال اول (الف)' } });
    fireEvent.change(teacherNameInput, { target: { value: 'مولانا طارق' } });

    fireEvent.click(screen.getByRole('button', { name: 'محفوظ کریں' }));

    await screen.findByText('حفظِ قرآن — سال اول (الف)');
    expect(mockUpdateClass).toHaveBeenCalledWith(
      'cls-2',
      expect.objectContaining({
        class_name: 'حفظِ قرآن — سال اول (الف)',
        teacher_name: 'مولانا طارق'
      }),
      MADRASA_ID
    );
    expect(screen.getByText(/مولانا طارق/)).toBeInTheDocument();
  });

  it('allows deleting a class', async () => {
    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    await screen.findByText('حفظِ قرآن — سال چہارم');

    const deleteBtns = screen.getAllByRole('button', { name: /حذف/ });
    fireEvent.click(deleteBtns[4]); // Delete 5th class

    await waitFor(() => {
      expect(mockDeleteClass).toHaveBeenCalledWith('cls-5', MADRASA_ID);
      expect(screen.queryByText('حفظِ قرآن — سال چہارم')).not.toBeInTheDocument();
    });
  });

  it('allows viewing students in a class and adding a student directly to that class', async () => {
    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    // Wait for BOTH classes and students async fetches so enrolled count (1) is populated
    await screen.findByText('حفظِ قرآن — ناظرہ');
    const viewStudentsBtn = await screen.findByRole('button', { name: /طلباء فہرست دیکھیں \(1\)/ });
    fireEvent.click(viewStudentsBtn);

    await screen.findByText('محمد عثمان');

    const addStudentBtns = screen.getAllByRole('button', { name: /طالب علم شامل کریں/ });
    fireEvent.click(addStudentBtns[0]);

    await screen.findByText('کلاس میں نیا طالب علم داخل کریں');

    const nameInput = screen.getByLabelText(/طالب علم کا نام \*/);
    fireEvent.change(nameInput, { target: { value: 'ابوبکر صدیق' } });

    fireEvent.click(screen.getByRole('button', { name: 'طالب علم داخل کریں' }));

    await screen.findByText('ابوبکر صدیق');
    expect(mockAddStudent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'ابوبکر صدیق',
        class_id: 'cls-1'
      }),
      MADRASA_ID
    );
  });

  it('allows editing a student name and deleting a student from the class', async () => {
    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    await screen.findByText('حفظِ قرآن — ناظرہ');
    const viewStudentsBtn = await screen.findByRole('button', { name: /طلباء فہرست دیکھیں \(1\)/ });
    fireEvent.click(viewStudentsBtn);

    await screen.findByText('محمد عثمان');

    const editStdBtn = screen.getByRole('button', { name: /نام \/ کوائف/ });
    fireEvent.click(editStdBtn);

    await screen.findByText('طالب علم کے نام اور کوائف میں ترمیم');

    const nameInput = screen.getByLabelText(/طالب علم کا نام \*/);
    fireEvent.change(nameInput, { target: { value: 'محمد عثمان غنی' } });

    fireEvent.click(screen.getByRole('button', { name: 'تبدیلیاں محفوظ کریں' }));

    await screen.findByText('محمد عثمان غنی');
    expect(mockUpdateStudent).toHaveBeenCalledWith(
      'std-1',
      expect.objectContaining({
        name: 'محمد عثمان غنی'
      })
    );

    const deleteStdBtn = screen.getByTitle('طالب علم کا ریکارڈ حذف کریں');
    fireEvent.click(deleteStdBtn);

    await waitFor(() => {
      expect(mockDeleteStudent).toHaveBeenCalledWith('std-1', MADRASA_ID);
      expect(screen.queryByText('محمد عثمان غنی')).not.toBeInTheDocument();
    });
  });

  it('renders print button for each class and generates printable class register sheet on click', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    // Wait for BOTH classes and students async fetches before clicking print
    await screen.findByText('حفظِ قرآن — ناظرہ');
    await screen.findByRole('button', { name: /طلباء فہرست دیکھیں \(1\)/ });

    const printBtns = screen.getAllByRole('button', { name: 'پرنٹ لسٹ' });
    expect(printBtns.length).toBeGreaterThanOrEqual(5);

    fireEvent.click(printBtns[0]);

    await waitFor(() => {
      expect(document.body.classList.contains('printing-class-sheet')).toBe(true);
      expect(screen.getByText(/تعلیمی ریکارڈ و باضابطہ فہرستِ طلباء/)).toBeInTheDocument();
      expect(screen.getByText('کلاس وائز تفصیلی فہرست')).toBeInTheDocument();
      expect(screen.getByText('محمد عثمان')).toBeInTheDocument();
      const thEl = screen.getByText('نام طالب علم');
      expect(thEl).toHaveStyle({ color: '#000000' });
      expect(printSpy).toHaveBeenCalled();
    });

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
  });

  it('correctly matches and prints students when student has admName or admClass matching class name', async () => {
    mockFetchStudents.mockResolvedValueOnce([
      {
        id: 'std-2',
        admName: 'عبداللہ بن عمر',
        roll_number: '05',
        father_name: 'عمر بن خطاب',
        admClass: 'حفظِ قرآن — سال اول',
        status: 'active',
        isAdmissionProfile: true
      }
    ]);

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<Admissions />);

    fireEvent.click(screen.getByRole('button', { name: 'تمام کلاسز' }));

    await screen.findByText('حفظِ قرآن — سال اول');
    await screen.findByRole('button', { name: /طلباء فہرست دیکھیں \(1\)/ });

    // Class 2 is "حفظِ قرآن — سال اول"
    const printBtns = screen.getAllByRole('button', { name: 'پرنٹ لسٹ' });
    fireEvent.click(printBtns[1]);

    await waitFor(() => {
      expect(screen.getByText('عبداللہ بن عمر')).toBeInTheDocument();
      expect(screen.getByText('عمر بن خطاب')).toBeInTheDocument();
      expect(printSpy).toHaveBeenCalled();
    });

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'));
    });
  });
});
