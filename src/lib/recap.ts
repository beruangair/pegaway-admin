import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';
import { statusMeta } from './queries';
import { fmtTime, tzLabel } from './format';

export interface Period { period_start: string; period_end: string; start_day: number }
export interface RecapRow {
  employee_id: string; full_name: string | null; employee_code: string | null; schedule_name: string | null;
  scheduled_days: number; due_days: number; present: number; late: number; late_minutes: number; missing: number;
  leave_days: number; absent: number; worked_seconds: number; overtime_seconds: number; target_seconds: number; period_target_seconds: number;
}
export interface DayRow {
  business_date: string; employee_id: string; full_name: string | null; employee_code: string | null;
  schedule_name: string | null; policy_type: string | null; day_status: string; is_due: boolean;
  clock_in_at: string | null; break_at: string | null; after_break_at: string | null; clock_out_at: string | null;
  late_minutes: number; worked_seconds: number; overtime_seconds: number; target_seconds: number;
  leave_type: string | null; leave_fraction: number; is_manual: boolean; has_outside: boolean; location_name: string | null;
}

export function usePeriod(ref: string | null) {
  return useQuery({
    queryKey: ['payroll-period', ref],
    queryFn: async () => (must(await supabase.rpc('admin_payroll_period', { p_ref: ref })) as Period[])[0],
  });
}
export function useRecap(p?: Period) {
  return useQuery({
    queryKey: ['period-recap', p?.period_start, p?.period_end],
    enabled: !!p,
    queryFn: async () => must(await supabase.rpc('admin_period_recap', { p_start: p!.period_start, p_end: p!.period_end })) as RecapRow[],
  });
}
export function useDays(p?: Period) {
  return useQuery({
    queryKey: ['period-daily', p?.period_start, p?.period_end],
    enabled: !!p,
    queryFn: async () => must(await supabase.rpc('admin_period_daily', { p_start: p!.period_start, p_end: p!.period_end })) as DayRow[],
  });
}

export const attendancePct = (r: RecapRow) => {
  const due = r.due_days - r.leave_days;
  return due > 0 ? Math.round((r.present / due) * 100) : null;
};
export const targetPct = (r: RecapRow) => (Number(r.target_seconds) > 0 ? Math.round((Number(r.worked_seconds) / Number(r.target_seconds)) * 100) : null);

const h2 = (s: number) => Math.round((Number(s) / 3600) * 100) / 100;
const dayName = (d: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' }).format(new Date(d + 'T12:00:00Z'));
const t = (ts: string | null) => (ts ? fmtTime(ts) : '');

/** Builds a two-sheet .xlsx (Summary + Daily detail) in the browser and downloads it. */
export async function exportPeriodXlsx(company: string, p: Period, rows: RecapRow[], days: DayRow[]) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Pegaway';
  const label = `${p.period_start} to ${p.period_end}`;
  const head = (ws: import('exceljs').Worksheet, title: string) => {
    ws.addRow([title]).font = { bold: true, size: 14 };
    ws.addRow([`${company} · payroll period ${label} · times in ${tzLabel()}`]).font = { color: { argb: 'FF64748B' } };
    ws.addRow([]);
  };
  const style = (ws: import('exceljs').Worksheet, headerRow: number, widths: number[]) => {
    const hr = ws.getRow(headerRow);
    hr.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    hr.alignment = { vertical: 'middle', wrapText: true };
    hr.height = 30;
    widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    ws.views = [{ state: 'frozen', ySplit: headerRow, xSplit: 1 }];
    ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: widths.length } };
  };

  const s = wb.addWorksheet('Summary');
  head(s, 'Attendance recap');
  s.addRow(['Employee', 'ID', 'Schedule', 'Scheduled days', 'Days due', 'Present', 'Late (days)', 'Late (minutes)', 'Missing Break / Clock Out', 'Leave (days)', 'Absent', 'Counted hours', 'Overtime hours', 'Target hours (due)', '% of target']);
  rows.forEach((r) => s.addRow([r.full_name, r.employee_code, r.schedule_name, r.scheduled_days, r.due_days, r.present, r.late, r.late_minutes, r.missing, Number(r.leave_days), r.absent, h2(r.worked_seconds), h2(r.overtime_seconds), h2(r.target_seconds), targetPct(r) == null ? null : targetPct(r)! / 100]));
  const last = s.rowCount;
  const sum = s.addRow(['Total', '', '', ...'DEFGHIJKLMN'.split('').map((c) => ({ formula: `SUM(${c}5:${c}${last})` })), { formula: `IF(N${last + 1}>0,L${last + 1}/N${last + 1},"")` }]);
  sum.font = { bold: true };
  sum.border = { top: { style: 'thin' } };
  ['L', 'M', 'N'].forEach((c) => (s.getColumn(c).numFmt = '0.00'));
  s.getColumn('O').numFmt = '0%';
  style(s, 4, [26, 12, 20, 11, 9, 9, 9, 10, 13, 10, 9, 11, 11, 12, 10]);

  const d = wb.addWorksheet('Daily detail');
  head(d, 'Daily attendance detail');
  d.addRow(['Date', 'Day', 'Employee', 'ID', 'Schedule', 'Status', 'Clock In', 'Break', 'After Break', 'Clock Out', 'Late (min)', 'Counted hours', 'Overtime hours', 'Target hours', 'Leave', 'Manual Clock In', 'Outside location', 'Location']);
  days.forEach((r) => d.addRow([
    new Date(r.business_date + 'T00:00:00Z'), dayName(r.business_date), r.full_name, r.employee_code, r.schedule_name,
    r.is_due || r.day_status === 'holiday' || r.day_status === 'on_leave' ? (statusMeta[r.day_status]?.label ?? r.day_status) : 'Upcoming',
    t(r.clock_in_at), t(r.break_at), t(r.after_break_at), t(r.clock_out_at), r.late_minutes || null,
    h2(r.worked_seconds) || null, h2(r.overtime_seconds) || null, h2(r.target_seconds) || null,
    r.leave_type ? `${r.leave_type}${Number(r.leave_fraction) === 0.5 ? ' (half day)' : ''}` : '', r.is_manual ? 'Yes' : '', r.has_outside ? 'Yes' : '', r.location_name ?? '',
  ]));
  d.getColumn(1).numFmt = 'dd mmm yyyy';
  ['L', 'M', 'N'].forEach((c) => (d.getColumn(c).numFmt = '0.00'));
  style(d, 4, [13, 6, 26, 12, 18, 18, 9, 9, 10, 10, 9, 10, 10, 10, 16, 10, 10, 20]);

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `attendance-${p.period_start}_${p.period_end}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
