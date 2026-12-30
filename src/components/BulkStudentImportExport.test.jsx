import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import BulkStudentImportExport from './BulkStudentImportExport';
import * as bulkUtils from '../utils/studentBulkImportExport';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'admin', loading: false })
}));

vi.mock('../context/MadrasaContext', () => ({
  useMadrasa: () => ({ planName: 'standard_madrasa', madrasaLoading: false })
}));

describe('BulkStudentImportExport Component', () => {
  const mockClasses = [
    { id: 'c1', class_name: 'حفظ کلاس' },
    { id: 'c2', class_name: 'ناظرہ کلاس' }
  ];

  const mockRecords = [
    { id: 's1', roll_number: '01', name: 'محمد زید', class_id: 'c1', status: 'active', isWithdrawn: false },
    { id: 's2', roll_number: '02', name: 'عمران خان', class_id: 'c1', status: 'active', isWithdrawn: false },
    { id: 's3', roll_number: '03', name: 'بلال احمد', class_id: 'c2', status: 'active', isWithdrawn: false }
  ];

  const mockMadrasa = { id: 'm1', name: 'جامعہ دارالعلوم' };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renders import and export mode tabs properly', () => {
    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    expect(screen.getByText('طلباء امپورٹ کریں (فائل اپلوڈ)')).toBeInTheDocument();
    expect(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)')).toBeInTheDocument();
  });

  it('switches to export mode and renders all 3 format options', () => {
    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    fireEvent.click(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)'));

    expect(screen.getByText('طلباء کی لسٹ ایکسپورٹ کریں')).toBeInTheDocument();
    expect(screen.getAllByText(/ایکسل فائل/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ورڈ دستاویز/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/پرنٹ \/ پی ڈی ایف/).length).toBeGreaterThan(0);
    expect(screen.getByText('ایکسل میں ڈاؤن لوڈ کریں')).toBeInTheDocument();
  });

  it('triggers excel export on clicking export button', async () => {
    const exportExcelSpy = vi.spyOn(bulkUtils, 'exportStudentsToExcel').mockImplementation(() => {});

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    fireEvent.click(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)'));
    fireEvent.click(screen.getByText('ایکسل میں ڈاؤن لوڈ کریں'));

    expect(exportExcelSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByText(/ایکسل فائل برائے تمام کلاسز \(ماسٹر لسٹ\) کامیابی سے ڈاؤن لوڈ ہو گئی ہے/)).toBeInTheDocument();
    });
  });

  it('shows error in import mode when trying to proceed without selecting a file', async () => {
    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    // Click next without file
    const nextBtn = screen.getByText(/اگلا مرحلہ: فائل پڑھیں اور میپنگ کریں/);
    expect(nextBtn).toBeDisabled();
  });

  it('renders sample template download buttons in import mode', () => {
    const sampleExcelSpy = vi.spyOn(bulkUtils, 'downloadSampleExcelTemplate').mockImplementation(() => {});
    const sampleWordSpy = vi.spyOn(bulkUtils, 'downloadSampleWordTemplate').mockImplementation(() => {});

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    const excelSampleBtn = screen.getByText('ایکسل فارمیٹ ڈاؤن لوڈ');
    const wordSampleBtn = screen.getByText('ورڈ فارمیٹ ڈاؤن لوڈ');

    fireEvent.click(excelSampleBtn);
    expect(sampleExcelSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(wordSampleBtn);
    expect(sampleWordSpy).toHaveBeenCalledTimes(1);
  });

  it('progresses through file parsing, column mapping, and displays sequential registration number confirmation modal', async () => {
    const mockFile = new File(['dummy content'], 'students.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });

    vi.spyOn(bulkUtils, 'parseImportFile').mockResolvedValue({
      headers: ['طالب علم کا نام', 'والد کا نام', 'موبائل'],
      rows: [
        ['حمزہ فاروق', 'فاروق اعظم', '03001234567'],
        ['زہیر احمد', 'احمد دین', '03217654321']
      ],
      totalRows: 2
    });

    const addBulkStudentsMock = vi.fn().mockResolvedValue([
      {
        id: 'new-1',
        roll_number: '04',
        name: 'حمزہ فاروق',
        father_name: 'فاروق اعظم',
        father_mobile: '03001234567',
        class_id: 'c1',
        status: 'active'
      },
      {
        id: 'new-2',
        roll_number: '05',
        name: 'زہیر احمد',
        father_name: 'احمد دین',
        father_mobile: '03217654321',
        class_id: 'c1',
        status: 'active'
      }
    ]);

    const onStudentsAddedMock = vi.fn();

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords} // has max roll 3, so next starts at 4
        activeMadrasa={mockMadrasa}
        activeMadrasaId="m1"
        preSelectedClassId="c1"
        addBulkStudentsToSupabase={addBulkStudentsMock}
        onStudentsAdded={onStudentsAddedMock}
      />
    );

    // Upload file
    const fileInput = document.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    // Process file
    const processBtn = screen.getByText(/اگلا مرحلہ: فائل پڑھیں اور میپنگ کریں/);
    fireEvent.click(processBtn);

    // Step 2: Mapping Screen
    await waitFor(() => {
      expect(screen.getByText('مرحلہ 2: کالمز کی جانچ اور میپنگ کی تصدیق')).toBeInTheDocument();
      expect(screen.getByText('حمزہ فاروق')).toBeInTheDocument();
    });

    // Proceed to Step 3: Confirmation modal
    const confirmStepBtn = screen.getByText(/اگلا مرحلہ: رجسٹریشن نمبر کی تصدیق/);
    fireEvent.click(confirmStepBtn);

    // Verify Step 3: Registration number sequence calculation
    await waitFor(() => {
      expect(screen.getByText('تصدیق برائے بلک داخلہ (Sequential Roll Number Confirmation)')).toBeInTheDocument();
      // Next sequence should start at 04 and end at 05
      expect(screen.getByText(/اگلا رجسٹریشن نمبر/)).toBeInTheDocument();
      expect(screen.getByText('04')).toBeInTheDocument();
      expect(screen.getByText('05')).toBeInTheDocument();
    });

    // Execute batch save
    const executeBtn = screen.getByText('تصدیق کریں اور ڈیٹا محفوظ کریں');
    fireEvent.click(executeBtn);

    // Step 4: Verify batch addition and success message
    await waitFor(() => {
      expect(addBulkStudentsMock).toHaveBeenCalledTimes(1);
      expect(onStudentsAddedMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText('مبارک ہو! تمام طلباء کامیابی سے شامل کر دیے گئے ہیں۔')).toBeInTheDocument();
      expect(screen.getByText(/تفویض کردہ رجسٹریشن نمبرز:/)).toBeInTheDocument();
    });
  });

  it('renders the Master List heading and format dropdown with 3 formats and executes master download', async () => {
    const excelSpy = vi.spyOn(bulkUtils, 'exportStudentsToExcel').mockImplementation(() => {});
    const wordSpy = vi.spyOn(bulkUtils, 'exportStudentsToWord').mockImplementation(() => Promise.resolve());
    const printSpy = vi.spyOn(bulkUtils, 'printStudentsList').mockImplementation(() => {});

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    fireEvent.click(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)'));

    // Verify master list heading
    expect(screen.getByText('مکمل ماسٹر لسٹ ڈاؤن لوڈ کریں:')).toBeInTheDocument();

    const masterSelect = screen.getByLabelText('مکمل ماسٹر لسٹ کا فارمیٹ منتخب کریں');
    const masterDownloadBtn = screen.getByRole('button', { name: 'ڈاؤن لوڈ کریں' });

    // Download in Excel
    fireEvent.click(masterDownloadBtn);
    expect(excelSpy).toHaveBeenCalledTimes(1);
    expect(excelSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        className: 'تمام کلاسز (ماسٹر لسٹ)',
        students: expect.arrayContaining([
          expect.objectContaining({ name: 'محمد زید' }),
          expect.objectContaining({ name: 'بلال احمد' })
        ])
      })
    );

    await waitFor(() => {
      expect(masterDownloadBtn).not.toBeDisabled();
    });

    // Change format to Word
    fireEvent.change(masterSelect, { target: { value: 'word' } });
    fireEvent.click(masterDownloadBtn);
    expect(wordSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(masterDownloadBtn).not.toBeDisabled();
    });

    // Change format to PDF
    fireEvent.change(masterSelect, { target: { value: 'pdf' } });
    fireEvent.click(masterDownloadBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('supports multi-class selection and exports only selected classes', () => {
    const excelSpy = vi.spyOn(bulkUtils, 'exportStudentsToExcel').mockImplementation(() => {});

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    fireEvent.click(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)'));

    const multiSelect = screen.getByLabelText('کلاسز منتخب کریں');
    expect(multiSelect.multiple).toBe(true);

    const optionAll = screen.getByRole('option', { name: /تمام کلاسز/ });
    const optionC2 = screen.getByRole('option', { name: /ناظرہ کلاس/ });

    // In jsdom, update options' selected status
    optionAll.selected = false;
    optionC2.selected = true;
    fireEvent.change(multiSelect);

    // Check summary shows ناظرہ کلاس and 1 student
    expect(screen.getByText('ناظرہ کلاس')).toBeInTheDocument();
    expect(screen.getByText('1 طلباء')).toBeInTheDocument();

    // Export in Excel
    fireEvent.click(screen.getByText('ایکسل میں ڈاؤن لوڈ کریں'));
    expect(excelSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        className: 'ناظرہ کلاس',
        students: [expect.objectContaining({ name: 'بلال احمد' })]
      })
    );
  });

  it('counts only active occupied seats for the quota strip (excludes left, withdrawn and graduated)', () => {
    const quotaRecords = [
      { id: 's1', roll_number: '01', name: 'محمد زید', class_id: 'c1', status: 'active', isWithdrawn: false },
      { id: 's2', roll_number: '02', name: 'عمران خان', class_id: 'c1', status: 'active', isWithdrawn: false },
      { id: 's3', roll_number: '03', name: 'حافظ بلال', class_id: 'c1', status: 'graduated', isWithdrawn: false },
      { id: 's4', roll_number: '04', name: 'خارج طالب', class_id: 'c1', status: 'left', isWithdrawn: false },
      { id: 's5', roll_number: '05', name: 'روانگی طالب', class_id: 'c1', status: 'withdrawn', isWithdrawn: false },
      { id: 's6', roll_number: '06', name: 'دستی خارج', class_id: 'c1', status: 'active', isWithdrawn: true }
    ];

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={quotaRecords}
        activeMadrasa={mockMadrasa}
        maxStudents={50}
      />
    );

    expect(screen.getByText('موجودہ فعال طلباء:').parentElement).toHaveTextContent('2 طلباء');
    expect(screen.getByText('دستیاب گنجائش:').parentElement).toHaveTextContent('48 نشستیں دستیاب');
  });

  it('does not block bulk import quota when graduated, left and withdrawn students exist', async () => {
    const mockFile = new File(['dummy'], 'students.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    vi.spyOn(bulkUtils, 'parseImportFile').mockResolvedValue({
      headers: ['طالب علم کا نام', 'والد کا نام', 'موبائل'],
      rows: [
        ['حمزہ فاروق', 'فاروق اعظم', '03001234567'],
        ['زہیر احمد', 'احمد دین', '03217654321']
      ],
      totalRows: 2
    });

    const quotaRecords = [
      { id: 's1', roll_number: '01', name: 'محمد زید', class_id: 'c1', status: 'active', isWithdrawn: false },
      { id: 's2', roll_number: '02', name: 'عمران خان', class_id: 'c1', status: 'active', isWithdrawn: false },
      { id: 's3', roll_number: '03', name: 'حافظ بلال', class_id: 'c1', status: 'graduated', isWithdrawn: false },
      { id: 's4', roll_number: '04', name: 'خارج طالب', class_id: 'c1', status: 'left', isWithdrawn: false },
      { id: 's5', roll_number: '05', name: 'روانگی طالب', class_id: 'c1', status: 'withdrawn', isWithdrawn: false }
    ];

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={quotaRecords}
        activeMadrasa={mockMadrasa}
        activeMadrasaId="m1"
        preSelectedClassId="c1"
        maxStudents={4}
      />
    );

    const fileInput = document.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [mockFile] } });
    fireEvent.click(screen.getByText(/اگلا مرحلہ: فائل پڑھیں اور میپنگ کریں/));

    await waitFor(() => {
      expect(screen.getByText('مرحلہ 2: کالمز کی جانچ اور میپنگ کی تصدیق')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/اگلا مرحلہ: رجسٹریشن نمبر کی تصدیق/));

    await waitFor(() => {
      expect(screen.getByText('تصدیق برائے بلک داخلہ (Sequential Roll Number Confirmation)')).toBeInTheDocument();
    });
  });

  it('marks pill buttons active with border indicator when toggled', () => {
    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    const exportTabBtn = screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)');
    fireEvent.click(exportTabBtn);

    // Export tab button has active class and persisted in localStorage
    expect(exportTabBtn).toHaveClass('active');
    expect(localStorage.getItem('hifz_bulk_student_active_mode')).toBe('export');

    const allBtn = screen.getByRole('button', { name: 'تمام کلاسز' });
    const clearBtn = screen.getByRole('button', { name: 'انتخاب صاف کریں' });

    // Initially 'all' is selected
    expect(allBtn).toHaveClass('active');
    expect(clearBtn).not.toHaveClass('active');

    // Click 'انتخاب صاف کریں'
    fireEvent.click(clearBtn);
    expect(clearBtn).toHaveClass('active');
    expect(allBtn).not.toHaveClass('active');

    // Click 'تمام کلاسز' again
    fireEvent.click(allBtn);
    expect(allBtn).toHaveClass('active');
    expect(clearBtn).not.toHaveClass('active');
  });

  it('shows Urdu error and no success message when print popup is blocked', async () => {
    vi.restoreAllMocks();
    const blockedMessage = 'پرنٹ ونڈو نہیں کھل سکی۔ براؤزر میں اس ویب سائٹ کے لیے پاپ اپ کی اجازت دیں اور دوبارہ کوشش کریں۔';
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <BulkStudentImportExport
        classesList={mockClasses}
        records={mockRecords}
        activeMadrasa={mockMadrasa}
      />
    );

    fireEvent.click(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)'));
    fireEvent.click(screen.getByText('پرنٹ یا پی ڈی ایف محفوظ کریں'));

    await waitFor(() => {
      expect(screen.getByText(blockedMessage)).toBeInTheDocument();
    });
    expect(screen.queryByText(/کامیابی سے تیار ہو گئی ہے/)).not.toBeInTheDocument();
    expect(printSpy).not.toHaveBeenCalled();

    openSpy.mockRestore();
    printSpy.mockRestore();
  });

  it('scrolls the error alert into view when the print popup is blocked and on retry', async () => {
    vi.restoreAllMocks();
    const blockedMessage = 'پرنٹ ونڈو نہیں کھل سکی۔ براؤزر میں اس ویب سائٹ کے لیے پاپ اپ کی اجازت دیں اور دوبارہ کوشش کریں۔';
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    try {
      render(
        <BulkStudentImportExport
          classesList={mockClasses}
          records={mockRecords}
          activeMadrasa={mockMadrasa}
        />
      );

      fireEvent.click(screen.getByText('طلباء ایکسپورٹ کریں (لسٹ ڈاؤن لوڈ)'));
      const printButton = screen.getByText('پرنٹ یا پی ڈی ایف محفوظ کریں');
      fireEvent.click(printButton);

      await waitFor(() => {
        expect(screen.getByText(blockedMessage)).toBeInTheDocument();
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      });
      expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'center' });
      expect(printButton).not.toBeDisabled();

      fireEvent.click(printButton);
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledTimes(2);
      });
      expect(screen.queryByText(/کامیابی سے تیار ہو گئی ہے/)).not.toBeInTheDocument();
      expect(printSpy).not.toHaveBeenCalled();
    } finally {
      if (originalScrollIntoView === undefined) {
        delete HTMLElement.prototype.scrollIntoView;
      } else {
        HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
      }
      openSpy.mockRestore();
      printSpy.mockRestore();
    }
  });
});

