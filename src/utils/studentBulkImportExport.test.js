import { describe, it, expect, vi, afterEach } from 'vitest';
import * as XLSX from 'xlsx';
import {
  autoDetectColumnMapping,
  calculateNextSequentialRollNumber,
  normalizeDateOfBirth,
  sanitizePhoneNumber,
  buildBatchStudentPayloads,
  parseExcelFile,
  parseWordFile,
  shouldReverseToRtl,
  reverseTableColumns,
  analyzeDuplicateStudents,
  buildStudentsListPrintHtml,
  printStudentsList,
  exportStudentsToExcel,
  exportStudentsToWord
} from './studentBulkImportExport';
import { A4_PRINT_TOKENS, A4_BORDER_COLOR, A4_PAGE_MARGIN } from './a4PrintTokens';

describe('studentBulkImportExport Utility', () => {
  describe('autoDetectColumnMapping', () => {
    it('accurately detects standard Urdu column headers', () => {
      const headers = [
        'نمبر شمار',
        'طالب علم کا نام',
        'والد کا نام',
        'انگریزی نام',
        'جنس',
        'تاریخ پیدائش',
        'ب فارم',
        'موبائل نمبر',
        'والد کا شناختی کارڈ',
        'مکمل پتہ'
      ];
      const mapping = autoDetectColumnMapping(headers);
      expect(mapping.name).toBe(1);
      expect(mapping.father_name).toBe(2);
      expect(mapping.name_english).toBe(3);
      expect(mapping.gender).toBe(4);
      expect(mapping.date_of_birth).toBe(5);
      expect(mapping.b_form_number).toBe(6);
      expect(mapping.father_mobile).toBe(7);
      expect(mapping.father_cnic).toBe(8);
      expect(mapping.address).toBe(9);
    });

    it('accurately detects English column headers', () => {
      const headers = [
        'Roll No',
        'Student Name',
        'Father Name',
        'DOB',
        'Gender',
        'Mobile',
        'CNIC',
        'Address'
      ];
      const mapping = autoDetectColumnMapping(headers);
      expect(mapping.name).toBe(1);
      expect(mapping.father_name).toBe(2);
      expect(mapping.date_of_birth).toBe(3);
      expect(mapping.gender).toBe(4);
      expect(mapping.father_mobile).toBe(5);
      expect(mapping.address).toBe(7);
    });

    it('sets unmapped fields to -1', () => {
      const headers = ['نام', 'فون نمبر'];
      const mapping = autoDetectColumnMapping(headers);
      expect(mapping.name).toBe(0);
      expect(mapping.father_mobile).toBe(1);
      expect(mapping.father_name).toBe(-1);
      expect(mapping.b_form_number).toBe(-1);
    });
  });

  describe('calculateNextSequentialRollNumber', () => {
    it('returns 1 when existing students array is empty', () => {
      expect(calculateNextSequentialRollNumber([])).toBe(1);
    });

    it('finds maximum numeric roll number and adds 1', () => {
      const students = [
        { roll_number: '01' },
        { roll_number: '05' },
        { roll_number: '12' },
        { roll_number: '08' }
      ];
      expect(calculateNextSequentialRollNumber(students)).toBe(13);
    });

    it('handles alternative keys like admRegNo or roll_no', () => {
      const students = [
        { admRegNo: '20' },
        { roll_no: '25' },
        { regNo: '14' }
      ];
      expect(calculateNextSequentialRollNumber(students)).toBe(26);
    });
  });

  describe('normalizeDateOfBirth and sanitizePhoneNumber', () => {
    it('normalizes various date formats to YYYY-MM-DD', () => {
      expect(normalizeDateOfBirth('2012-05-15')).toBe('2012-05-15');
      expect(normalizeDateOfBirth('15-05-2012')).toBe('2012-05-15');
      expect(normalizeDateOfBirth('15/05/2012')).toBe('2012-05-15');
      expect(normalizeDateOfBirth('invalid-date')).toBeNull();
      expect(normalizeDateOfBirth('')).toBeNull();
    });

    it('sanitizes mobile numbers', () => {
      expect(sanitizePhoneNumber('0300-1234567')).toBe('03001234567');
      expect(sanitizePhoneNumber('+92 (300) 1234567')).toBe('+923001234567');
      expect(sanitizePhoneNumber('')).toBeNull();
    });
  });

  describe('buildBatchStudentPayloads', () => {
    it('succeeds with minimal data (only student name) using safe defaults', () => {
      const rows = [
        ['زید احمد'],
        ['عمران علی']
      ];
      const mapping = {
        name: 0,
        father_name: -1,
        gender: -1,
        date_of_birth: -1,
        father_mobile: -1
      };

      const result = buildBatchStudentPayloads({
        rows,
        mapping,
        targetClassId: 'class-uuid-123',
        startRollNo: 5,
        madrasaId: 'madrasa-uuid-999'
      });

      expect(result.totalCount).toBe(2);
      expect(result.startRollNo).toBe(5);
      expect(result.endRollNo).toBe(6);

      const p1 = result.payloads[0];
      expect(p1.name).toBe('زید احمد');
      expect(p1.roll_number).toBe('05');
      expect(p1.class_id).toBe('class-uuid-123');
      expect(p1.madrasa_id).toBe('madrasa-uuid-999');
      expect(p1.gender).toBe('لڑکا'); // Default gender
      expect(p1.status).toBe('active');
      expect(p1.father_name).toBe('');

      const p2 = result.payloads[1];
      expect(p2.name).toBe('عمران علی');
      expect(p2.roll_number).toBe('06');
    });

    it('skips rows with empty names', () => {
      const rows = [
        [''],
        ['طالب علم 1'],
        ['   ']
      ];
      const mapping = { name: 0 };
      const result = buildBatchStudentPayloads({
        rows,
        mapping,
        startRollNo: 1
      });
      expect(result.totalCount).toBe(1);
      expect(result.payloads[0].name).toBe('طالب علم 1');
      expect(result.payloads[0].roll_number).toBe('01');
    });

    it('correctly normalizes English names and uppercase', () => {
      const rows = [
        ['حامد', 'hamid ali', 'ali muhammad']
      ];
      const mapping = {
        name: 0,
        name_english: 1,
        father_name_english: 2
      };
      const result = buildBatchStudentPayloads({
        rows,
        mapping,
        startRollNo: 10
      });
      expect(result.payloads[0].name_english).toBe('HAMID ALI');
      expect(result.payloads[0].father_name_english).toBe('ALI MUHAMMAD');
    });
  });

  describe('parseExcelFile', () => {
    it('parses in-memory excel binary cleanly', async () => {
      const data = [
        ['نام', 'ولدیت', 'فون'],
        ['احمد', 'بلال', '03001234567'],
        ['کاشف', 'سلیم', '03217654321']
      ];
      const ws = XLSX.utils.aoa_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      const u8 = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

      const parsed = await parseExcelFile(u8);
      expect(parsed.headers).toEqual(['نام', 'ولدیت', 'فون']);
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]).toEqual(['احمد', 'بلال', '03001234567']);
      expect(parsed.rows[1]).toEqual(['کاشف', 'سلیم', '03217654321']);
    });
  });

  describe('parseWordFile', () => {
    it('throws descriptive error if document does not contain a table', async () => {
      const doc = new (await import('docx')).Document({
        sections: [
          {
            children: [
              new (await import('docx')).Paragraph({ text: 'صرف عام پیراگراف بغیر ٹیبل' })
            ]
          }
        ]
      });
      const buffer = await (await import('docx')).Packer.toBuffer(doc);
      await expect(parseWordFile(buffer)).rejects.toThrow('ورڈ فائل میں کوئی ٹیبل نہیں ملا');
    });

    it('parses docx table into headers and rows cleanly', async () => {
      const docx = await import('docx');
      const doc = new docx.Document({
        sections: [
          {
            children: [
              new docx.Table({
                rows: [
                  new docx.TableRow({
                    children: [
                      new docx.TableCell({ children: [new docx.Paragraph({ text: 'طالب علم کا نام' })] }),
                      new docx.TableCell({ children: [new docx.Paragraph({ text: 'والد کا نام' })] })
                    ]
                  }),
                  new docx.TableRow({
                    children: [
                      new docx.TableCell({ children: [new docx.Paragraph({ text: 'عثمان غنی' })] }),
                      new docx.TableCell({ children: [new docx.Paragraph({ text: 'عفان' })] })
                    ]
                  })
                ]
              })
            ]
          }
        ]
      });
      const buffer = await docx.Packer.toBuffer(doc);
      const parsed = await parseWordFile(buffer);
      expect(parsed.headers).toEqual(['طالب علم کا نام', 'والد کا نام']);
      expect(parsed.rows.length).toBe(1);
      expect(parsed.rows[0]).toEqual(['عثمان غنی', 'عفان']);
    });
  });

  describe('RTL Urdu Table Detection and Reversal', () => {
    it('detects RTL orientation when roll or serial number is on the left-most or right-most edge', () => {
      // LTR extracted table from Urdu document where right column was Roll No
      const ltrExtractedHeaders = ['تاریخ وصولی', 'فیس', 'کلاس', 'ولدیت', 'نام طالب علم', 'نمبر شمار', 'رول'];
      expect(shouldReverseToRtl(ltrExtractedHeaders)).toBe(true);

      // Already correct LTR or standard Urdu RTL parsed with start on index 0
      const standardHeaders = ['رول', 'نمبر شمار', 'نام طالب علم', 'ولدیت', 'کلاس', 'فیس', 'تاریخ وصولی'];
      expect(shouldReverseToRtl(standardHeaders)).toBe(false);
    });

    it('reverses table headers and row cells properly', () => {
      const headers = ['تاریخ وصولی', 'فیس', 'کلاس', 'ولدیت', 'نام طالب علم', 'نمبر شمار', 'رول'];
      const rows = [
        ['', '', 'حافظ تنویر احمد صاحب', 'محمد عامر', 'محمد طلحہ', '1', '178'],
        ['', '', 'حافظ تنویر احمد صاحب', 'محمد ارشاد', 'محمد اویس', '2', '179']
      ];

      const reversed = reverseTableColumns({ headers, rows });
      expect(reversed.headers).toEqual(['رول', 'نمبر شمار', 'نام طالب علم', 'ولدیت', 'کلاس', 'فیس', 'تاریخ وصولی']);
      expect(reversed.rows[0]).toEqual(['178', '1', 'محمد طلحہ', 'محمد عامر', 'حافظ تنویر احمد صاحب', '', '']);
      expect(reversed.rows[1]).toEqual(['179', '2', 'محمد اویس', 'محمد ارشاد', 'حافظ تنویر احمد صاحب', '', '']);
    });

    it('automatically reverses Excel table when visual Urdu RTL is detected', async () => {
      const ltrExtractedData = [
        ['تاریخ وصولی', 'فیس', 'کلاس', 'ولدیت', 'نام طالب علم', 'نمبر شمار', 'رول'],
        ['', '', 'کلاس 1', 'محمد عامر', 'محمد طلحہ', '1', '178']
      ];
      const ws = XLSX.utils.aoa_to_sheet(ltrExtractedData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'UrduSheet');
      const u8 = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

      const parsed = await parseExcelFile(u8);
      expect(parsed.isRtlReversed).toBe(true);
      expect(parsed.headers[0]).toBe('رول');
      expect(parsed.headers[2]).toBe('نام طالب علم');
      expect(parsed.rows[0][0]).toBe('178');
      expect(parsed.rows[0][2]).toBe('محمد طلحہ');
    });
  });

  describe('analyzeDuplicateStudents', () => {
    it('identifies in-file duplicates and existing system duplicates', () => {
      const payloads = [
        { name: 'محمد طلحہ', father_name: 'محمد عامر', b_form_number: '1234567890123' },
        { name: 'محمد اویس', father_name: 'محمد ارشاد', b_form_number: '9876543210987' },
        { name: 'محمد طلحہ', father_name: 'محمد عامر', b_form_number: '1234567890123' }, // duplicate in file
        { name: 'احمد علی', father_name: 'اصغر علی', b_form_number: '' } // duplicate in existing database
      ];

      const existingStudents = [
        { name: 'احمد علی', father_name: 'اصغر علی', roll_number: '42' }
      ];

      const analysis = analyzeDuplicateStudents({ payloads, existingStudents });
      expect(analysis.hasDuplicates).toBe(true);
      expect(analysis.fileDuplicates.length).toBe(1);
      expect(analysis.fileDuplicates[0].name).toBe('محمد طلحہ');
      expect(analysis.systemDuplicates.length).toBe(1);
      expect(analysis.systemDuplicates[0].name).toBe('احمد علی');
      expect(analysis.cleanPayloads.length).toBe(3);
    });
  });

  describe('printStudentsList', () => {
    const createFakePrintWindow = () => ({
      document: {
        open: vi.fn(),
        write: vi.fn(),
        close: vi.fn(),
        fonts: {
          load: vi.fn().mockResolvedValue([]),
          ready: Promise.resolve()
        }
      },
      focus: vi.fn(),
      print: vi.fn()
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('executes safely in test environment without crashing', () => {
      const students = [
        { name: 'عثمان غنی', father_name: 'عفان', roll_number: '10', class_id: 'cls-1' }
      ];
      const classes = [
        { id: 'cls-1', class_name: 'حفظ اول' }
      ];
      vi.spyOn(window, 'open').mockReturnValue(createFakePrintWindow());

      expect(() => {
        printStudentsList({
          students,
          classes,
          className: 'حفظ اول',
          madrasaName: 'دارالعلوم'
        });
      }).not.toThrow();
    });

    it('throws Urdu message and never calls window.print when window.open returns null', () => {
      const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
      vi.spyOn(window, 'open').mockReturnValue(null);

      expect(() => {
        printStudentsList({
          students: [
            { name: 'عثمان غنی', father_name: 'عفان', roll_number: '10', class_id: 'cls-1' }
          ],
          classes: [{ id: 'cls-1', class_name: 'حفظ اول' }],
          className: 'حفظ اول',
          madrasaName: 'دارالعلوم'
        });
      }).toThrow('پرنٹ ونڈو نہیں کھل سکی۔ براؤزر میں اس ویب سائٹ کے لیے پاپ اپ کی اجازت دیں اور دوبارہ کوشش کریں۔');
      expect(printSpy).not.toHaveBeenCalled();
    });

    it('generates A4 landscape dense HTML with shared tokens, @page, @font-face, thead repeat, row break rules, and Urdu-only labels', () => {
      const students = [
        {
          name: 'محمد عبد الرحمن',
          father_name: 'حافظ محمد عبد الحکیم صدیقی',
          roll_number: '260001',
          class_id: 'cls-1',
          gender: 'لڑکا',
          father_mobile: '0300-1234567',
          address: 'مکان نمبر 42، گلی نمبر 7، محلہ غوثیہ آباد، ملتان'
        }
      ];
      const classes = [{ id: 'cls-1', class_name: 'حفظ اول' }];

      const html = buildStudentsListPrintHtml({
        students,
        classes,
        className: 'حفظ اول',
        madrasaName: 'جامعہ دارالعلوم'
      });

      // Shared tokens in :root and no hardcoded sub-10pt font-size
      for (const [tokenName, tokenValue] of Object.entries(A4_PRINT_TOKENS)) {
        expect(html).toContain(`${tokenName}: ${tokenValue};`);
      }
      const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
      expect(styleMatch).not.toBeNull();
      const styleCss = styleMatch[1];

      const resolveAndCheckFontSizes = (cssText, tokensMap) => {
        let checkedCount = 0;
        for (const m of cssText.matchAll(/font-size\s*:\s*([^;]+);/g)) {
          let rawVal = m[1].trim();
          const varMatch = rawVal.match(/^var\(\s*(--[\w-]+)\s*\)$/);
          if (varMatch) {
            const tokenKey = varMatch[1];
            expect(tokensMap).toHaveProperty(tokenKey);
            rawVal = tokensMap[tokenKey];
          }
          const sizeMatch = rawVal.match(/^([\d.]+)(pt|px)$/);
          expect(sizeMatch, `Unexpected font-size format: "${rawVal}"`).not.toBeNull();
          const val = parseFloat(sizeMatch[1]);
          const ptVal = sizeMatch[2] === 'px' ? (val * 72) / 96 : val;
          expect(ptVal, `Resolved font-size (${rawVal} -> ${ptVal}pt) must be >= 10pt`).toBeGreaterThanOrEqual(10);
          checkedCount += 1;
        }
        return checkedCount;
      };

      const checkedFontDeclarations = resolveAndCheckFontSizes(styleCss, A4_PRINT_TOKENS);
      expect(checkedFontDeclarations).toBeGreaterThanOrEqual(6);

      // Verify guard catches a sub-10pt token mutation (in-memory only)
      expect(() =>
        resolveAndCheckFontSizes(styleCss, { ...A4_PRINT_TOKENS, '--a4-dense-td': '9pt' })
      ).toThrow();

      // Only white or transparent backgrounds in style rules
      for (const block of styleCss.split('}')) {
        const parts = block.split('{');
        if (parts.length < 2) continue;
        for (const decl of parts[1].split(';')) {
          const colon = decl.indexOf(':');
          if (colon === -1) continue;
          const prop = decl.slice(0, colon).trim().toLowerCase();
          const val = decl.slice(colon + 1).trim().toLowerCase();
          if (prop === 'background' || prop === 'background-color') {
            expect(['#ffffff', 'transparent']).toContain(val);
          }
        }
      }

      // Page setup, font stack, print layout rules
      expect(styleCss).toContain('size: A4 landscape;');
      expect(styleCss).toContain(`margin: ${A4_PAGE_MARGIN};`);
      expect(styleCss).toContain('@font-face');
      expect(styleCss).toContain("'Alvi Nastaleeq'");
      expect(styleCss.indexOf("'Alvi Nastaleeq'")).toBeLessThan(
        styleCss.indexOf("'Jameel Noori Nastaleeq'")
      );
      expect(styleCss).toContain('display: table-header-group;');
      expect(styleCss).toContain('break-inside: avoid;');
      expect(styleCss).toContain('page-break-inside: avoid;');
      expect(styleCss).toContain(`border: 1px solid ${A4_BORDER_COLOR};`);
      expect(styleCss).not.toContain('#f1f5f9');
      expect(styleCss).not.toMatch(/overflow\s*:\s*hidden/i);
      expect(styleCss).not.toMatch(/ellipsis/i);

      // Column headers and Urdu-only body check
      const expectedHeaders = [
        'نمبر شمار',
        'رجسٹریشن نمبر',
        'طالب علم کا نام',
        'والد کا نام',
        'کلاس',
        'جنس',
        'موبائل نمبر',
        'مکمل پتہ'
      ];
      for (const header of expectedHeaders) {
        expect(html).toContain(`<th>${header}</th>`);
      }

      const bodyMatch = html.match(/<body>([\s\S]*?)<\/body>/);
      expect(bodyMatch).not.toBeNull();
      const bodyText = bodyMatch[1].replace(/<[^>]+>/g, ' ').trim();
      expect(bodyText).not.toMatch(/[A-Za-z]/);
    });

    it('handles zero-student list without crashing and renders clear Urdu empty message', () => {
      vi.spyOn(window, 'open').mockReturnValue(createFakePrintWindow());
      expect(() => {
        printStudentsList({
          students: [],
          classes: [],
          className: 'حفظ اول',
          madrasaName: 'جامعہ دارالعلوم'
        });
      }).not.toThrow();

      const emptyHtml = buildStudentsListPrintHtml({
        students: [],
        classes: [],
        className: 'حفظ اول',
        madrasaName: 'جامعہ دارالعلوم'
      });

      expect(emptyHtml).toContain('اس فہرست میں کوئی طالب علم موجود نہیں ہے۔');
      expect(emptyHtml).toContain('کل طلباء: 0');
      const bodyText = emptyHtml.match(/<body>([\s\S]*?)<\/body>/)[1].replace(/<[^>]+>/g, ' ').trim();
      expect(bodyText).not.toMatch(/[A-Za-z]/);
    });
  });

  describe('RTL Document Export Configuration', () => {
    it('executes Excel export safely with RTL configuration', () => {
      const students = [
        { name: 'محمد زید', father_name: 'عمران', roll_number: '01', class_id: 'cls-1' }
      ];
      const classes = [{ id: 'cls-1', class_name: 'حفظ اول' }];

      expect(() => {
        exportStudentsToExcel({
          students,
          classes,
          className: 'حفظ اول',
          madrasaName: 'جامعہ دارالعلوم'
        });
      }).not.toThrow();
    });

    it('creates Word document with visuallyRightToLeft table and bidirectional paragraphs', async () => {
      const students = [
        { name: 'محمد زید', father_name: 'عمران', roll_number: '01', class_id: 'cls-1' }
      ];
      const classes = [{ id: 'cls-1', class_name: 'حفظ اول' }];

      // Mock DOM link download
      const clickMock = vi.fn();
      vi.spyOn(document, 'createElement').mockReturnValue({
        click: clickMock,
        setAttribute: vi.fn(),
        style: {}
      });
      vi.spyOn(document.body, 'appendChild').mockImplementation(() => {});
      vi.spyOn(document.body, 'removeChild').mockImplementation(() => {});
      global.URL.createObjectURL = vi.fn().mockReturnValue('blob:dummy');
      global.URL.revokeObjectURL = vi.fn();

      await expect(exportStudentsToWord({
        students,
        classes,
        className: 'حفظ اول',
        madrasaName: 'جامعہ دارالعلوم'
      })).resolves.not.toThrow();
    });
  });
});
