import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { todayWib } from '../lib/format';
import {
  breakLabel, DAY_NAMES, hm, hoursLabel, POLICY_LABEL, primaryShift, useAssignments, useWorkSchedules, workdaysLabel,
  type BreakMode, type WorkSchedule,
} from '../lib/schedules';
import { Button, Card, Chip, Drawer, Empty, ErrorBox, Field, inputCls, Loading, toast } from './ui';

interface Draft {
  id?: string;
  policy_type: WorkSchedule['policy_type'];
  name: string;
  start: string;
  end: string;
  workdays: number[];
  break_mode: BreakMode;
  auto_break_minutes: number;
  clock_in_open_before_minutes: number;
  late_tolerance_minutes: number;
  after_break_open_before_minutes: number;
  effective_from: string;
  shift_id?: string;
}

const OFFICE_TEMPLATE = (): Draft => ({
  policy_type: 'fixed',
  name: 'Office 8 hours',
  start: '08:00',
  end: '17:00',
  workdays: [1, 2, 3, 4, 5],
  break_mode: 'auto_deduct',
  auto_break_minutes: 60,
  clock_in_open_before_minutes: 15,
  late_tolerance_minutes: 15,
  after_break_open_before_minutes: 15,
  effective_from: todayWib(),
});

function toDraft(s: WorkSchedule): Draft {
  const p = primaryShift(s);
  return {
    id: s.id,
    policy_type: s.policy_type,
    name: s.name,
    start: hm(p?.start_time_standard).replace('24:00', '00:00'),
    end: hm(p?.end_time_standard).replace('24:00', '00:00'),
    workdays: [...s.workdays],
    break_mode: s.break_mode,
    auto_break_minutes: s.auto_break_minutes,
    clock_in_open_before_minutes: s.clock_in_open_before_minutes,
    late_tolerance_minutes: s.late_tolerance_minutes,
    after_break_open_before_minutes: s.after_break_open_before_minutes,
    effective_from: s.effective_from,
    shift_id: p?.id,
  };
}

const minutes = (v: string) => Math.max(0, Math.min(240, Math.round(Number(v) || 0)));

export default function WorkSchedules() {
  const qc = useQueryClient();
  const schedules = useWorkSchedules();
  const assignments = useAssignments();
  const [draft, setDraft] = useState<Draft | null>(null);

  const counts = new Map<string, number>();
  assignments.data?.forEach((a) => counts.set(a.schedule_version_id, (counts.get(a.schedule_version_id) ?? 0) + 1));

  const refresh = () => {
    ['work-schedules', 'schedule-assignments', 'shifts', 'employees', 'daily'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      if (!d.id) {
        must(await supabase.rpc('admin_create_fixed_schedule', {
          p_name: d.name.trim(),
          p_start: d.start,
          p_end: d.end,
          p_workdays: d.workdays,
          p_break_mode: d.break_mode,
          p_auto_break_minutes: d.break_mode === 'auto_deduct' ? d.auto_break_minutes : 0,
          p_effective_from: d.effective_from,
          p_clock_in_open_before_minutes: d.clock_in_open_before_minutes,
          p_late_tolerance_minutes: d.late_tolerance_minutes,
        }));
        return 'created';
      }
      const patch: Record<string, unknown> = {
        name: d.name.trim(),
        workdays: d.workdays,
        clock_in_open_before_minutes: d.clock_in_open_before_minutes,
        late_tolerance_minutes: d.late_tolerance_minutes,
      };
      if (d.policy_type === 'split') patch.after_break_open_before_minutes = d.after_break_open_before_minutes;
      if (d.policy_type === 'fixed') {
        patch.break_mode = d.break_mode;
        patch.auto_break_minutes = d.break_mode === 'auto_deduct' ? d.auto_break_minutes : 0;
      }
      must(await supabase.from('schedule_versions').update(patch).eq('id', d.id));
      if (d.policy_type === 'fixed' && d.shift_id) {
        // Single-session hours do not follow US DST: both variants get the same times.
        must(await supabase.rpc('admin_update_shift_times', {
          p_shift_id: d.shift_id, p_start_dst: d.start, p_end_dst: d.end, p_start_standard: d.start, p_end_standard: d.end,
        }));
      }
      return 'saved';
    },
    onSuccess: (r) => { toast(r === 'created' ? 'Schedule created' : 'Schedule saved · applies from tomorrow'); setDraft(null); refresh(); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const toggleDay = (n: number) => draft && setDraft({
    ...draft,
    workdays: draft.workdays.includes(n) ? draft.workdays.filter((x) => x !== n) : [...draft.workdays, n].sort((a, b) => a - b),
  });
  const valid = draft && draft.name.trim() && draft.workdays.length > 0 && (draft.policy_type !== 'fixed' || (draft.start && draft.end && draft.start !== draft.end));

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3">
        <div>
          <h2 className="m-0 text-base font-bold">Work schedules</h2>
          <p className="mt-0.5 mb-0 text-xs text-subtle">Each employee follows one schedule. Assign it on the employee's page.</p>
        </div>
        <Button variant="primary" onClick={() => setDraft(OFFICE_TEMPLATE())}>New single-session schedule</Button>
      </div>
      {schedules.isLoading ? <Loading /> : schedules.error ? <div className="p-4"><ErrorBox error={friendlyError(schedules.error)} /></div>
        : (schedules.data ?? []).length === 0 ? <Empty title="No schedules yet" /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[820px]">
              <thead><tr>
                <th scope="col" style={{ width: '22%' }}>Schedule</th><th scope="col" style={{ width: '13%' }}>Type</th><th scope="col" style={{ width: '16%' }}>Hours (WIB)</th>
                <th scope="col" style={{ width: '13%' }}>Workdays</th><th scope="col" style={{ width: '18%' }}>Break</th><th scope="col" style={{ width: '9%' }}>Employees</th><th scope="col" style={{ width: '9%' }}><span className="sr-only">Edit</span></th>
              </tr></thead>
              <tbody>
                {schedules.data!.map((s) => (
                  <tr key={s.id}>
                    <th scope="row" className="font-bold">{s.name}{!s.is_active && <span className="ml-1.5"><Chip>Inactive</Chip></span>}</th>
                    <td><Chip tone={s.policy_type === 'fixed' ? 'info' : 'mute'}>{POLICY_LABEL[s.policy_type] ?? s.policy_type}</Chip></td>
                    <td className="num">{hoursLabel(s)}</td>
                    <td>{workdaysLabel(s.workdays)}</td>
                    <td className="text-muted">{breakLabel(s)}</td>
                    <td className="num">{counts.get(s.id) ?? 0}</td>
                    <td><Button size="sm" variant="ghost" onClick={() => setDraft(toDraft(s))}>Edit</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? `Edit ${draft.name}` : 'New single-session schedule'}>
        {draft && (
          <>
            <p className="m-0 text-[13px] text-muted">
              {draft.policy_type === 'split'
                ? 'Split shift: Clock In → Break → After Break → Clock Out. Shift times are edited in the table below.'
                : 'Single session: employees only Clock In and Clock Out. Hours are fixed in WIB and do not follow US DST.'}
            </p>
            <Field label="Name"><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Office 8 hours" className={inputCls} /></Field>
            {draft.policy_type === 'fixed' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start (WIB)"><input type="time" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} className={inputCls} /></Field>
                <Field label="End (WIB)"><input type="time" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} className={inputCls} /></Field>
              </div>
            )}
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1.5 text-[13px] font-bold">Workdays</legend>
              <div className="flex flex-wrap gap-1.5">
                {DAY_NAMES.map((d, i) => {
                  const on = draft.workdays.includes(i + 1);
                  return (
                    <button key={d} type="button" aria-pressed={on} onClick={() => toggleDay(i + 1)}
                      className={`h-9 min-w-[48px] rounded-xl border px-2.5 text-sm font-bold ${on ? 'border-primary bg-primary-tint text-primary' : 'border-input bg-white text-muted'}`}>{d}</button>
                  );
                })}
              </div>
            </fieldset>
            {draft.policy_type === 'fixed' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Break">
                  <select value={draft.break_mode} onChange={(e) => setDraft({ ...draft, break_mode: e.target.value as BreakMode })} className={inputCls}>
                    <option value="auto_deduct">Deduct automatically</option>
                    <option value="none">No break</option>
                  </select>
                </Field>
                {draft.break_mode === 'auto_deduct' && (
                  <Field label="Break length (min)"><input type="number" min={0} max={240} value={draft.auto_break_minutes} onChange={(e) => setDraft({ ...draft, auto_break_minutes: minutes(e.target.value) })} className={inputCls} /></Field>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Clock In opens (min early)"><input type="number" min={0} max={240} value={draft.clock_in_open_before_minutes} onChange={(e) => setDraft({ ...draft, clock_in_open_before_minutes: minutes(e.target.value) })} className={inputCls} /></Field>
              <Field label="Late tolerance (min)"><input type="number" min={0} max={240} value={draft.late_tolerance_minutes} onChange={(e) => setDraft({ ...draft, late_tolerance_minutes: minutes(e.target.value) })} className={inputCls} /></Field>
              {draft.policy_type === 'split' && (
                <Field label="After Break opens (min early)"><input type="number" min={0} max={240} value={draft.after_break_open_before_minutes} onChange={(e) => setDraft({ ...draft, after_break_open_before_minutes: minutes(e.target.value) })} className={inputCls} /></Field>
              )}
              {!draft.id && (
                <Field label="Available from"><input type="date" value={draft.effective_from} onChange={(e) => setDraft({ ...draft, effective_from: e.target.value })} className={inputCls} /></Field>
              )}
            </div>
            <p className="m-0 text-xs text-subtle">
              {draft.break_mode === 'auto_deduct' && draft.policy_type === 'fixed'
                ? 'The break is deducted only when more than 4 hours are worked. '
                : ''}
              After the late tolerance, the employee must send a manual Clock In request.
            </p>
            {draft.id && <div className="rounded-xl bg-warn-bg p-3 text-xs leading-relaxed text-warn">Today's sessions keep their times. Changes apply from tomorrow for everyone on this schedule.</div>}
            <Button variant="primary" disabled={!valid || save.isPending} onClick={() => save.mutate(draft)}>{save.isPending ? 'Saving…' : draft.id ? 'Save schedule' : 'Create schedule'}</Button>
          </>
        )}
      </Drawer>
    </Card>
  );
}
