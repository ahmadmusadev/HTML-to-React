/**
 * examPrintLayout.js
 * Pure layout helpers for printing the filled exam sheet with the shared
 * blank-form markup. Estimates wrapped row/report heights and splits rows,
 * footers and long reports across A4 landscape sheets so text is never clipped.
 */

export const PRINT_SCALE_OPTIONS = [100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90];

const DEFAULT_ROWS_PER_PAGE = 20;
const PT_TO_MM = 0.352778;
const FILLED_CONTENT_HEIGHT_MM = 197;
const FILLED_TABLE_HEAD_MM = 18;
const FILLED_ROW_HEIGHT_MM = 5.4;
const FILLED_REPORT_MIN_HEIGHT_MM = 5.8;

export function wrapTextLines(value, maxChars) {
  const chars = Math.max(1, Math.floor(maxChars));
  const text = String(value === null || value === undefined ? '' : value).replace(/\r\n?/g, '\n');
  if (text === '') return [''];
  const lines = [];
  text.split('\n').forEach((para) => {
    if (!para) {
      lines.push('');
      return;
    }
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      return;
    }
    let line = '';
    words.forEach((word) => {
      let remaining = word;
      while (remaining.length > chars) {
        if (line) {
          lines.push(line);
          line = '';
        }
        lines.push(remaining.slice(0, chars));
        remaining = remaining.slice(chars);
      }
      if (!remaining) return;
      if (!line) line = remaining;
      else if (line.length + 1 + remaining.length <= chars) line += ` ${remaining}`;
      else {
        lines.push(line);
        line = remaining;
      }
    });
    if (line) lines.push(line);
  });
  return lines.length > 0 ? lines : [''];
}

function estimateFilledHeaderHeightMm({ madrasaName, classNameLabel, examinerName }, scale) {
  const nameLines = Math.max(1, wrapTextLines(madrasaName, 55 / scale).length);
  const metaLines = Math.max(
    1,
    wrapTextLines(classNameLabel, 28 / scale).length,
    wrapTextLines(examinerName, 28 / scale).length
  );
  const nameExtra = (nameLines - 1) * 16.5 * PT_TO_MM * 1.35 * scale;
  const metaExtra = (metaLines - 1) * 9.8 * PT_TO_MM * 1.4 * scale;
  return 23.6 * scale + 1.7 + nameExtra + metaExtra;
}

function estimateFilledRowHeightMm(row, scale, minHeightBaseMm = FILLED_ROW_HEIGHT_MM) {
  const charsName = 28 / scale;
  const charsRemarks = 30 / scale;
  const nameLines = wrapTextLines(row.fullName || '', charsName).length;
  const remarkLines = wrapTextLines(row.remarks || '', charsRemarks).length;
  const lines = Math.max(1, nameLines, remarkLines);
  const lineHeight = 8.9 * PT_TO_MM * 1.25 * scale;
  const contentHeight = lines * lineHeight + 0.8 * scale;
  return Math.max(minHeightBaseMm * scale, contentHeight);
}

function buildFooterSegments({ overallReport, examinerName, scale }) {
  const reportText = String(overallReport || '');
  const reportEmpty = reportText.trim() === '';
  const footerMarginTop = 2.5 * scale;
  const summaryHeight = 23.5 * scale;
  const summaryMargin = 2.2;
  const reportMargin = 1.8;
  const reportLineHeight = 9 * PT_TO_MM * 1.35 * scale;
  const reportPadding = 0.8 * scale + 0.3;
  const charsReport = Math.max(20, Math.floor(110 / scale));
  const reportLines = reportEmpty ? 3 : wrapTextLines(reportText, charsReport).length;
  const reportHeight = reportEmpty
    ? 18 * scale
    : Math.max(FILLED_REPORT_MIN_HEIGHT_MM, reportLines * reportLineHeight + reportPadding);
  const signChars = Math.max(10, Math.floor(35 / scale));
  const signLines = Math.max(1, wrapTextLines(examinerName || '', signChars).length);
  const signHeight = 2 + signLines * 9.5 * PT_TO_MM * 1.3 * scale + 0.5;
  const totalHeight =
    footerMarginTop + summaryHeight + summaryMargin + reportHeight + reportMargin + signHeight;

  if (totalHeight <= FILLED_CONTENT_HEIGHT_MM - 1) {
    return [{
      summary: true,
      reportText,
      reportEmpty,
      signatures: true,
      height: totalHeight
    }];
  }

  if (reportEmpty) {
    return [{
      summary: true,
      reportText: '',
      reportEmpty: true,
      signatures: true,
      height: totalHeight
    }];
  }

  const maxReportLines = Math.max(
    1,
    Math.floor(
      (FILLED_CONTENT_HEIGHT_MM - 2 - footerMarginTop - summaryHeight - summaryMargin - reportMargin - signHeight - reportPadding) /
        reportLineHeight
    )
  );
  const allLines = wrapTextLines(reportText, charsReport);
  const chunks = [];
  for (let i = 0; i < allLines.length; i += maxReportLines) {
    chunks.push(allLines.slice(i, i + maxReportLines).join('\n'));
  }
  if (chunks.length === 0) chunks.push('');

  return chunks.map((chunk, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === chunks.length - 1;
    const chunkLines = Math.max(1, wrapTextLines(chunk, charsReport).length);
    const height =
      footerMarginTop +
      (isFirst ? summaryHeight + summaryMargin : 0) +
      Math.max(FILLED_REPORT_MIN_HEIGHT_MM, chunkLines * reportLineHeight + reportPadding) +
      reportMargin +
      (isLast ? signHeight : 0);
    return {
      summary: isFirst,
      reportText: chunk,
      reportEmpty: false,
      signatures: isLast,
      height
    };
  });
}

function splitOversizedFilledRows(rows, scale, maxLinesPerRow) {
  const charsName = 28 / scale;
  const charsRemarks = 30 / scale;
  const result = [];
  rows.forEach((row, rowIndex) => {
    const nameLines = wrapTextLines(row.fullName || '', charsName);
    const remarkLines = wrapTextLines(row.remarks || '', charsRemarks);
    const maxLines = Math.max(1, nameLines.length, remarkLines.length);
    if (maxLines <= maxLinesPerRow) {
      result.push(row);
      return;
    }
    const partCount = Math.ceil(maxLines / maxLinesPerRow);
    for (let p = 0; p < partCount; p += 1) {
      const namePart = nameLines
        .slice(p * maxLinesPerRow, (p + 1) * maxLinesPerRow)
        .join(' ');
      const remarkPart = remarkLines
        .slice(p * maxLinesPerRow, (p + 1) * maxLinesPerRow)
        .join(' ');
      if (p === 0) {
        result.push({ ...row, fullName: namePart, remarks: remarkPart });
      } else {
        result.push({
          ...row,
          key: `${row.key ?? row.num ?? rowIndex}-part-${p}`,
          num: '',
          regNo: '',
          fullName: namePart,
          para: '',
          ruku: '',
          q1: '',
          q2: '',
          q3: '',
          q4: '',
          totalHifz: '',
          tajweed: '',
          duasNamaz: '',
          cleanliness: '',
          confidence: '',
          totalMarks: '',
          grade: '',
          remarks: remarkPart,
          continuation: true
        });
      }
    }
  });
  return result;
}

function measureRowsHeight(rows, scale) {
  return rows.reduce(
    (sum, row) => sum + estimateFilledRowHeightMm(row, scale, FILLED_ROW_HEIGHT_MM),
    0
  );
}

export function buildFilledExamPages({
  rows = [],
  perPage = DEFAULT_ROWS_PER_PAGE,
  printScale = 100,
  overallReport = '',
  examinerName = '',
  classNameLabel = '',
  madrasaName = ''
} = {}) {
  const rawScale = Number(printScale);
  const scale = Math.min(1, Math.max(0.5, Number.isFinite(rawScale) ? rawScale / 100 : 1));
  const safePerPage = Math.max(1, Number(perPage) || DEFAULT_ROWS_PER_PAGE);
  const headerHeight = estimateFilledHeaderHeightMm(
    { madrasaName, classNameLabel, examinerName },
    scale
  );
  const tableHeadHeight = FILLED_TABLE_HEAD_MM * scale;
  const lineHeight = 8.9 * PT_TO_MM * 1.25 * scale;
  const maxLinesPerRow = Math.max(
    1,
    Math.floor(
      (FILLED_CONTENT_HEIGHT_MM - headerHeight - tableHeadHeight - 1) / lineHeight
    )
  );
  const preparedRows = splitOversizedFilledRows(rows, scale, maxLinesPerRow);

  const pages = [];
  let index = 0;
  let pageIndex = 0;
  while (index < preparedRows.length) {
    const isFirst = pageIndex === 0;
    const available =
      FILLED_CONTENT_HEIGHT_MM - (isFirst ? headerHeight : 0) - tableHeadHeight;
    let taken = [];
    for (let i = index; i < preparedRows.length && taken.length < safePerPage; i += 1) {
      const candidate = [...taken, preparedRows[i]];
      const totalHeight = candidate.reduce(
        (sum, row) => sum + estimateFilledRowHeightMm(row, scale, FILLED_ROW_HEIGHT_MM),
        0
      );
      if (totalHeight > available) break;
      taken = candidate;
    }
    if (taken.length === 0) {
      taken = [preparedRows[index]];
    }
    pages.push({ rows: taken, footer: null });
    index += taken.length;
    pageIndex += 1;
  }

  const footerSegments = buildFooterSegments({ overallReport, examinerName, scale });
  if (pages.length === 0) {
    footerSegments.forEach((segment) => {
      pages.push({ rows: [], footer: segment });
    });
    return pages;
  }

  const lastPage = pages[pages.length - 1];
  const lastIsFirst = pages.length === 1;
  const lastAvailable =
    FILLED_CONTENT_HEIGHT_MM - (lastIsFirst ? headerHeight : 0) - tableHeadHeight;
  const lastRowsHeight = measureRowsHeight(lastPage.rows, scale);
  if (lastRowsHeight + footerSegments[0].height <= lastAvailable) {
    lastPage.footer = footerSegments[0];
    footerSegments.slice(1).forEach((segment) => {
      pages.push({ rows: [], footer: segment });
    });
  } else {
    footerSegments.forEach((segment) => {
      pages.push({ rows: [], footer: segment });
    });
  }
  return pages;
}
