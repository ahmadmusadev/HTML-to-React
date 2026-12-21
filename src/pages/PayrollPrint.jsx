import React, { useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import PrintPortal from '../components/PrintPortal';
import {
  formatDays,
  buildSlipData,
  buildReportData
} from '../utils/PayrollSlipLogic';
import { formatRupees, dateLabelUrdu, monthLabelUrdu } from '../utils/PayrollRunLogic';
import { roundHalfUp } from '../utils/PayrollCalc';
import { applyPrintPage } from '../utils/printPage';
import './PayrollPrint.css';

/**
 * Printable Salary Slip & Monthly Payroll Report Component.
 * Restricts rendering to admin / super_admin only.
 * Renders print output strictly via <PrintPortal>.
 *
 * @param {object} props
 * @param {object} props.run - Current finalized payroll run
 * @param {Array} props.rows - Stored payroll_items rows
 * @param {Array} props.staffList - Madrasa staff list
 * @param {string} props.madrasaName - Name of active madrasa
 * @param {object|null} props.target - { type: 'slip', staffId } | { type: 'report' }
 * @param {Function} props.onClose - Unmount callback
 */
export default function PayrollPrint({
  run,
  rows = [],
  staffList = [],
  madrasaName = '',
  target = null,
  onClose
}) {
  const { role } = useAuth();
  const isAuthorized = role === 'admin' || role === 'super_admin';

  // Keep latest onClose callback in a ref to avoid re-triggering effects
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const printedTargetsRef = useRef(new Set());
  const pageCleanupRef = useRef(null);

  const cleanupPageStyle = () => {
    if (typeof pageCleanupRef.current === 'function') {
      pageCleanupRef.current();
      pageCleanupRef.current = null;
    }
  };

  // Extract target information safely
  const targetType = target?.type || null;
  const targetStaffId = target?.staffId || null;
  const targetKey = target ? `${target.type || ''}_${target.staffId || ''}` : '';

  // Single Slip Resolution
  const singleSlipData = useMemo(() => {
    if (!isAuthorized || targetType !== 'slip' || !targetStaffId) return null;
    const row = rows.find((r) => r.staff_id === targetStaffId);
    if (!row) return null;
    const staff = staffList.find((s) => s.id === targetStaffId) || {};
    return buildSlipData(row, staff, run, madrasaName);
  }, [isAuthorized, targetType, targetStaffId, rows, staffList, run, madrasaName]);

  // Report Resolution
  const reportData = useMemo(() => {
    if (!isAuthorized || targetType !== 'report') return null;
    return buildReportData(rows, staffList, run);
  }, [isAuthorized, targetType, rows, staffList, run]);

  // Consistency & Precondition Checks
  const isConsistent = useMemo(() => {
    if (!isAuthorized || !target) return false;
    if (targetType === 'slip') {
      return singleSlipData ? singleSlipData.consistent : false;
    }
    if (targetType === 'report') {
      return reportData ? reportData.consistent : false;
    }
    return false;
  }, [isAuthorized, target, targetType, singleSlipData, reportData]);

  const affectedStaffNames = useMemo(() => {
    if (targetType === 'slip' && singleSlipData && !singleSlipData.consistent) {
      return [singleSlipData.staff_name || singleSlipData.staff_code || 'استاذ'];
    }
    if (targetType === 'report' && reportData && !reportData.consistent) {
      return reportData.inconsistent_staff_names || [];
    }
    return [];
  }, [targetType, singleSlipData, reportData]);

  // Ensure printing-payroll class and injected page style are removed when component unmounts
  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.body.classList.remove('printing-payroll');
      }
      cleanupPageStyle();
    };
  }, []);

  // Handle Escape key to manually close/dismiss print
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (typeof document !== 'undefined') {
          document.body.classList.remove('printing-payroll');
        }
        cleanupPageStyle();
        if (typeof onCloseRef.current === 'function') {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Trigger browser print dialog safely (at most once per mounted target)
  useEffect(() => {
    if (!isAuthorized || !target || !isConsistent) {
      return;
    }
    if (typeof window === 'undefined') return;
    if (printedTargetsRef.current.has(targetKey)) {
      return;
    }

    let printCalled = false;

    const cleanup = () => {
      if (typeof document !== 'undefined') {
        document.body.classList.remove('printing-payroll');
      }
      cleanupPageStyle();
      window.removeEventListener('afterprint', cleanup);
      if (typeof onCloseRef.current === 'function') {
        onCloseRef.current();
      }
    };

    window.addEventListener('afterprint', cleanup);

    const frameId = requestAnimationFrame(() => {
      if (printedTargetsRef.current.has(targetKey)) {
        return;
      }
      printedTargetsRef.current.add(targetKey);
      printCalled = true;

      // Dynamic @page style injection per Step 1
      const orientation = targetType === 'report' ? 'landscape' : 'portrait';
      pageCleanupRef.current = applyPrintPage(orientation);

      if (typeof document !== 'undefined') {
        document.body.classList.add('printing-payroll');
      }
      window.print();
    });

    return () => {
      cancelAnimationFrame(frameId);
      if (typeof document !== 'undefined') {
        document.body.classList.remove('printing-payroll');
      }
      cleanupPageStyle();
      if (!printCalled) {
        window.removeEventListener('afterprint', cleanup);
      }
    };
  }, [isAuthorized, target, isConsistent, targetKey, targetType]);

  const handleClose = () => {
    if (typeof document !== 'undefined') {
      document.body.classList.remove('printing-payroll');
    }
    cleanupPageStyle();
    if (typeof onCloseRef.current === 'function') {
      onCloseRef.current();
    } else if (typeof onClose === 'function') {
      onClose();
    }
  };

  // 1. Role-based guard: refuse render for non-admin
  if (!isAuthorized || !target) {
    return null;
  }

  // 2. Banner: Inconsistent figures detected
  if (!isConsistent) {
    return (
      <div className="payroll-print-screen-overlay" role="alert">
        <div className="payroll-print-banner payroll-print-banner-error">
          <div className="payroll-print-banner-title">
            اعداد و شمار میں فرق ہے، پرنٹ روک دیا گیا
          </div>
          {affectedStaffNames.length > 0 && (
            <div className="payroll-print-banner-desc">
              متاثرہ استاذ: {affectedStaffNames.join('، ')}
            </div>
          )}
          <div className="payroll-print-banner-actions">
            <button
              type="button"
              className="payroll-run-btn-secondary payroll-run-btn-sm"
              onClick={handleClose}
            >
              بند کریں
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Non-blocking on-screen toast with manual close button */}
      <div className="payroll-print-toast" aria-live="polite">
        <span>پرنٹ تیار ہو رہا ہے...</span>
        <button
          type="button"
          className="payroll-print-toast-btn"
          onClick={handleClose}
        >
          بند کریں
        </button>
      </div>

      {/* Printable Output via Portal */}
      <PrintPortal>
        <div className="payroll-print-document" dir="rtl">
          {/* View: Single Salary Slip */}
          {targetType === 'slip' && singleSlipData && (
            <div className="print-a4-sheet print-a4-sheet--portrait payroll-slip-container">
              {/* Header */}
              <div className="payroll-slip-header">
                {singleSlipData.madrasa_name && (
                  <div className="payroll-slip-madrasa print-a4-title">{singleSlipData.madrasa_name}</div>
                )}
                <div className="payroll-slip-title print-a4-heading">{singleSlipData.title_urdu}</div>
                <div className="payroll-slip-subtitle print-a4-meta">
                  <span>{singleSlipData.month_label}</span>
                </div>
              </div>

              {/* Staff Details Strip */}
              <div className="payroll-slip-meta-grid">
                <div className="payroll-slip-meta-item">
                  <span className="payroll-slip-meta-label">نام استاذ:</span>
                  <span>{singleSlipData.staff_name}</span>
                </div>
                <div className="payroll-slip-meta-item">
                  <span className="payroll-slip-meta-label">کوڈ:</span>
                  <span className="print-a4-num">{singleSlipData.staff_code}</span>
                </div>
                {Boolean(singleSlipData.designation) && (
                  <div className="payroll-slip-meta-item">
                    <span className="payroll-slip-meta-label">عہدہ:</span>
                    <span>{singleSlipData.designation}</span>
                  </div>
                )}
                {Boolean(singleSlipData.department) && (
                  <div className="payroll-slip-meta-item">
                    <span className="payroll-slip-meta-label">شعبہ:</span>
                    <span>{singleSlipData.department}</span>
                  </div>
                )}
              </div>

              {/* Attendance Box (Full Width) */}
              <div className="payroll-slip-box">
                <div className="payroll-slip-box-title">
                  {singleSlipData.attendance_section_title}
                </div>
                <table className="print-a4-table payroll-slip-mini-table">
                  <tbody>
                    <tr>
                      <td>کل ایام کار</td>
                      <td className="print-a4-num">{singleSlipData.working_days}</td>
                      <td>قابل ادائیگی ایام</td>
                      <td className="print-a4-num">{singleSlipData.payable_days}</td>
                    </tr>
                    <tr>
                      <td>حاضر ایام</td>
                      <td className="print-a4-num">{singleSlipData.present_days}</td>
                      <td>غیر حاضر ایام</td>
                      <td className="print-a4-num">{singleSlipData.absent_days}</td>
                    </tr>
                    <tr>
                      <td>کل رخصت</td>
                      <td className="print-a4-num">{singleSlipData.leave_days_taken}</td>
                      <td>باقی رخصت</td>
                      <td className="print-a4-num">{singleSlipData.leave_balance_after}</td>
                    </tr>
                    <tr>
                      <td>بامعاوضہ رخصت</td>
                      <td className="print-a4-num">{singleSlipData.paid_leave_days}</td>
                      <td>بلا معاوضہ رخصت</td>
                      <td className="print-a4-num">{singleSlipData.unpaid_leave_days}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Time Box (Full Width) */}
              <div className="payroll-slip-box">
                <div className="payroll-slip-box-title">
                  {singleSlipData.time_section_title}
                </div>
                <table className="print-a4-table payroll-slip-mini-table">
                  <tbody>
                    <tr>
                      <td>یومیہ ڈیوٹی</td>
                      <td className="print-a4-num">{singleSlipData.shift_minutes} منٹ</td>
                      <td>{singleSlipData.late_minutes_label_urdu}</td>
                      <td className="print-a4-num">{singleSlipData.late_minutes_charged} منٹ</td>
                      <td>{singleSlipData.early_minutes_label_urdu}</td>
                      <td className="print-a4-num">{singleSlipData.early_minutes_charged} منٹ</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Earnings & Deductions Tables */}
              <div className="payroll-slip-box">
                <div className="payroll-slip-box-title">آمدنی و کٹوتیاں</div>
                <div className="payroll-slip-columns-grid">
                  {/* Earnings */}
                  <table className="print-a4-table payroll-slip-table">
                    <thead>
                      <tr>
                        <th colSpan="2">{singleSlipData.earnings_section_title}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>بنیادی تنخواہ</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.base_salary)}</td>
                      </tr>
                      <tr>
                        <td>{singleSlipData.base_pay_title_urdu}</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.base_pay_display)}</td>
                      </tr>
                      {singleSlipData.has_encashment && (
                        <tr>
                          <td>رخصت کے پیسے ({singleSlipData.leave_encashment_days} دن)</td>
                          <td className="print-a4-num">{formatRupees(singleSlipData.leave_encashment_amount)}</td>
                        </tr>
                      )}
                      {singleSlipData.has_bonus && (
                        <tr>
                          <td>اضافی رقم / بونس</td>
                          <td className="print-a4-num">{formatRupees(singleSlipData.bonus)}</td>
                        </tr>
                      )}
                      <tr className="payroll-slip-row-total">
                        <td>کل آمدنی</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.gross_earnings)}</td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Deductions */}
                  <table className="print-a4-table payroll-slip-table">
                    <thead>
                      <tr>
                        <th colSpan="2">{singleSlipData.deductions_section_title}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>غیر حاضری کٹوتی</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.absence_deduction)}</td>
                      </tr>
                      <tr>
                        <td>بلا معاوضہ رخصت کٹوتی</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.unpaid_leave_deduction)}</td>
                      </tr>
                      <tr>
                        <td>تاخیر و قبل از وقت کٹوتی</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.time_deduction)}</td>
                      </tr>
                      {singleSlipData.has_advance && (
                        <tr>
                          <td>پیشگی کٹوتی</td>
                          <td className="print-a4-num">{formatRupees(singleSlipData.advance_deduction)}</td>
                        </tr>
                      )}
                      {singleSlipData.has_other && (
                        <tr>
                          <td>دیگر کٹوتی</td>
                          <td className="print-a4-num">{formatRupees(singleSlipData.other_deduction)}</td>
                        </tr>
                      )}
                      {singleSlipData.show_rounding && (
                        <tr>
                          <td>{singleSlipData.rounding_label_urdu}</td>
                          <td className="print-a4-num">
                            <span dir="ltr">
                              {singleSlipData.rounding_display > 0
                                ? `+${singleSlipData.rounding_display}`
                                : singleSlipData.rounding_display}
                            </span>
                          </td>
                        </tr>
                      )}
                      <tr className="payroll-slip-row-total">
                        <td>کل کٹوتیاں</td>
                        <td className="print-a4-num">{formatRupees(singleSlipData.total_deductions)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Clamped Notice if deductions exceeded payable earnings */}
              {singleSlipData.was_clamped && (
                <div className="payroll-slip-clamped-notice">
                  {singleSlipData.clamped_message_urdu}
                </div>
              )}

              {/* Net Salary Prominent Card */}
              <div className="payroll-slip-net-card">
                <span className="payroll-slip-net-label">خالص قابل ادائیگی تنخواہ:</span>
                <span className="payroll-slip-net-value print-a4-num">
                  {formatRupees(singleSlipData.net_salary)}
                </span>
              </div>

              {/* Payment & Notes */}
              <div className="payroll-slip-footer-info">
                <div className="payroll-slip-payment-line">
                  <span>ادائیگی کی صورتحال: {singleSlipData.payment_status_urdu}</span>
                  {singleSlipData.is_paid && singleSlipData.paid_on && (
                    <span> (تاریخ ادائیگی: {dateLabelUrdu(singleSlipData.paid_on)})</span>
                  )}
                </div>
                {singleSlipData.has_notes && (
                  <div className="payroll-slip-notes">
                    <span>نوٹس: </span>
                    <span>{singleSlipData.notes}</span>
                  </div>
                )}
              </div>

              {/* Signatures */}
              <div className="payroll-slip-signatures">
                <div className="payroll-slip-sig-block">
                  <div className="payroll-slip-sig-line"></div>
                  <div className="payroll-slip-sig-label">دستخط استاذ</div>
                </div>
                <div className="payroll-slip-sig-block">
                  <div className="payroll-slip-sig-line"></div>
                  <div className="payroll-slip-sig-label">دستخط انتظامیہ</div>
                </div>
              </div>
            </div>
          )}

          {/* View: Monthly Payroll Report */}
          {targetType === 'report' && reportData && (
            <div className="print-a4-sheet print-a4-sheet--landscape payroll-report-container">
              {/* Header */}
              <div className="payroll-report-header">
                {madrasaName && <div className="payroll-report-madrasa print-a4-title">{madrasaName}</div>}
                <div className="payroll-report-title print-a4-heading">ماہانہ پے رول رپورٹ</div>
                <div className="payroll-report-month print-a4-meta">
                  {monthLabelUrdu(run?.month_date || run?.month || '')}
                </div>
              </div>

              {/* Table */}
              <table className="print-a4-table print-a4-table--dense payroll-report-table">
                <thead>
                  <tr>
                    <th>کوڈ</th>
                    <th>نام استاذ</th>
                    <th>بنیادی تنخواہ</th>
                    <th>حاضر</th>
                    <th>غیر حاضر</th>
                    <th>رخصت</th>
                    <th>غیرحاضری کٹوتی</th>
                    <th>اوقات کٹوتی</th>
                    <th>بونس</th>
                    <th>پیشگی/دیگر کٹوتی</th>
                    <th>خالص تنخواہ</th>
                    <th>ادائیگی</th>
                  </tr>
                </thead>
                <tbody>
                  {reportData.rows.map((row) => {
                    const absenceAndUnpaidDeduction = roundHalfUp(
                      Number(row.absence_deduction || 0) + Number(row.unpaid_leave_deduction || 0),
                      2
                    );
                    const advanceAndOtherDeduction = roundHalfUp(
                      Number(row.advance_deduction || 0) + Number(row.other_deduction || 0),
                      2
                    );
                    const isPaid = row.payment_status === 'paid';
                    return (
                      <tr key={row.id || row.staff_id}>
                        <td className="print-a4-num">{row.staff_code}</td>
                        <td>{row.staff_name}</td>
                        <td className="print-a4-num">{formatRupees(row.base_salary)}</td>
                        <td className="print-a4-num">{formatDays(row.present_days)}</td>
                        <td className="print-a4-num">{formatDays(row.absent_days)}</td>
                        <td className="print-a4-num">
                          {formatDays(row.paid_leave_days)} / {formatDays(row.unpaid_leave_days)}
                        </td>
                        <td className="print-a4-num">{formatRupees(absenceAndUnpaidDeduction)}</td>
                        <td className="print-a4-num">{formatRupees(row.time_deduction)}</td>
                        <td className="print-a4-num">{formatRupees(row.bonus)}</td>
                        <td className="print-a4-num">{formatRupees(advanceAndOtherDeduction)}</td>
                        <td className="payroll-report-net-cell print-a4-num">
                          {formatRupees(row.net_salary)}
                        </td>
                        <td>{isPaid ? 'ادا شدہ' : 'غیر ادا شدہ'}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="payroll-report-totals-row">
                    <td colSpan="2">کل اساتذہ: {reportData.totals.teachers_count}</td>
                    <td className="print-a4-num">{formatRupees(reportData.totals.base_salary_total)}</td>
                    <td colSpan="3">-</td>
                    <td className="print-a4-num">
                      {formatRupees(
                        roundHalfUp(
                          reportData.totals.absence_total + reportData.totals.unpaid_leave_total,
                          2
                        )
                      )}
                    </td>
                    <td className="print-a4-num">{formatRupees(reportData.totals.time_total)}</td>
                    <td className="print-a4-num">{formatRupees(reportData.totals.bonus_total)}</td>
                    <td className="print-a4-num">
                      {formatRupees(
                        roundHalfUp(
                          reportData.totals.advance_total + reportData.totals.other_total,
                          2
                        )
                      )}
                    </td>
                    <td className="payroll-report-net-cell print-a4-num">
                      {formatRupees(reportData.totals.net_total)}
                    </td>
                    <td>{reportData.totals.paid_count} ادا شدہ</td>
                  </tr>
                </tfoot>
              </table>

              {/* Signatures */}
              <div className="payroll-report-signatures">
                <div className="payroll-report-sig-block">
                  <div className="payroll-report-sig-line"></div>
                  <div className="payroll-report-sig-label">تیار کنندہ</div>
                </div>
                <div className="payroll-report-sig-block">
                  <div className="payroll-report-sig-line"></div>
                  <div className="payroll-report-sig-label">دستخط مہتمم / ناظم</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </PrintPortal>
    </>
  );
}
