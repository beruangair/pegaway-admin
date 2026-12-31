import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { todayWib, tzLabel } from '../lib/format';
import {
  breakLabel, DAY_NAMES, hm, hoursLabel, POLICY_LABEL, primaryShift, useAssignments, useWorkSchedules, workdaysLabel,
  type BreakMode, type WorkSchedule,
} from '../lib/schedules';
import { Button, Card, Chip, Drawer, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, toast } from './ui';

type Kind = 'fixed' | 'split';

interface Draft {
  id?: string;
  kind: Kind | null;
  name: string;
  // single session
  start: string;
  end: string;
  break_mode: BreakMode;
  auto_break_minutes: number;
  // split shift
  s1_start: string;
  s1_end: string;
  s2_start: string;
  s2_end: string;
  after_break_open_before_minutes: number;
  // both
  workdays: number[];
  clock_in_open_before_minutes: number;
  late_tolerance_minutes: number;
  effective_from: string;
  shift_id?: string;
  shift2_id?: string;
}

const blank = (): Draft => ({
  kind: null,
  name: '',
  start: '08:00',
  end: '17:00',
  break_mode: 'auto_deduct',
  auto_break_minutes: 60,
  s1_start: '08:00',
  s1_end: '12:00',
  s2_start: '13:00',
  s2_end: '17:00',
  after_break_open_before_minutes: 15,
  workdays: [1, 2, 3, 4, 5],
  clock_in_open_before_minutes: 15,
  late_tolerance_minutes: 15,
  effective_from: todayWib(),
});

const t = (v?: string | null) => hm(v).replace('24:00', '00:00');

function shiftPair(s: WorkSchedule) {
  const s1 = primaryShift(s);
  const s2 = s.shifts.find((x) => x.id === s1?.paired_shift_id);
  return { s1, s2 };
}

function toDraft(s: WorkSchedule): Draft {
  const { s1, s2 } = shiftPair(s);
  return {
    ...blank(),
    id: s.id,
    kind: s.policy_type === 'split' ? 'split' : 'fixed',
    name: s.name,
    start: t(s1?.start_time_standard),
    end: t(s1?.end_time_standard),
    break_mode: s.break_mode,
    auto_break_minutes: s.auto_break_minutes,
    s1_start: t(s1?.start_time_standard),
    s1_end: t(s1?.end_time_standard),
    s2_start: t(s2?.start_time_standard),
    s2_end: t(s2?.end_time_standard),
    after_break_open_before_minutes: s.after_break_open_before_minutes,
    workdays: [...s.workdays],
    clock_in_open_before_minutes: s.clock_in_open_before_minutes,
    late_tolerance_minutes: s.late_tolerance_minutes,
    effective_from: s.effective_from,
    shift_id: s1?.id,
    shift2_id: s2?.id,
  };
}

const minutes = (v: string) => Math.max(0, Math.min(240, Math.round(Number(v) || 0)));
const setTimes = async (shiftId: string, start: string, end: string) =>
  must(await supabase.rpc('admin_update_shift_times', { p_shift_id: shiftId, p_start_dst: start, p_end_dst: end, p_start_standard: start, p_end_standard: end }));

function TypeCard({ active, disabled, title, text, note, onClick }: { active: boolean; disabled?: boolean; title: string; text: string; note?: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} disabled={disabled} onClick={onClick}
      className={`flex flex-1 flex-col gap-1 rounded-xl border p-3 text-left ${active ? 'border-primary bg-primary-tint' : 'border-input bg-white'} ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
      <span className={`text-sm font-bold ${active ? 'text-primary' : 'text-ink'}`}>{title}</span>
      <span className="text-xs text-muted">{text}</span>
      {note && <span className="text-xs text-warn-strong">{note}</span>}
    </button>
  );
}

export default function WorkSchedules() {
  const qc = useQueryClient();
  const schedules = useWorkSchedules();
  const assignments = useAssignments();
  const [draft, setDraft] = useState<Draft | null>(null);

  const counts = new Map<string, number>();
  assignments.data?.forEach((a) => counts.set(a.schedule_version_id, (counts.get(a.schedule_version_id) ?? 0) + 1));
  const hasSplit = (schedules.data ?? []).some((x) => x.policy_type === 'split');

  const refresh = () => {
    ['work-schedules', 'schedule-assignments', 'shifts', 'employees', 'daily'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const common = {
        p_workdays: d.workdays,
        p_effective_from: d.effective_from,
        p_clock_in_open_before_minutes: d.clock_in_open_before_minutes,
        p_late_tolerance_minutes: d.late_tolerance_minutes,
      };
      if (!d.id) {
        if (d.kind === 'split') {
          must(await supabase.rpc('admin_create_split_schedule', {
            p_name: d.name.trim(),
            p_shift1_start: d.s1_start, p_shift1_end: d.s1_end,
            p_shift2_start: d.s2_start, p_shift2_end: d.s2_end,
            ...common,
            p_after_break_open_before_minutes: d.after_break_open_before_minutes,
          }));
        } else {
          must(await supabase.rpc('admin_create_fixed_schedule', {
            p_name: d.name.trim(),
            p_start: d.start, p_end: d.end,
            p_break_mode: d.break_mode,
            p_auto_break_minutes: d.break_mode === 'auto_deduct' ? d.auto_break_minutes : 0,
            ...common,
          }));
        }
        return 'created';
      }
      const patch: Record<string, unknown> = {
        name: d.name.trim(),
        workdays: d.workdays,
        clock_in_open_before_minutes: d.clock_in_open_before_minutes,
        late_tolerance_minutes: d.late_tolerance_minutes,
      };
      if (d.kind === 'split') patch.after_break_open_before_minutes = d.after_break_open_before_minutes;
      if (d.kind === 'fixed') {
        patch.break_mode = d.break_mode;
        patch.auto_break_minutes = d.break_mode === 'auto_deduct' ? d.auto_break_minutes : 0;
      }
      must(await supabase.from('schedule_versions').update(patch).eq('id', d.id));
      if (d.kind === 'fixed' && d.shift_id) await setTimes(d.shift_id, d.start, d.end);
      if (d.kind === 'split' && d.shift_id && d.shift2_id) {
        // Shift 2 first when it moves earlier would clash with Shift 1; update in the safe order.
        const s2First = d.s2_start > t(shiftPair(schedules.data!.find((x) => x.id === d.id)!).s2?.start_time_standard);
        if (s2First) { await setTimes(d.shift2_id, d.s2_start, d.s2_end); await setTimes(d.shift_id, d.s1_start, d.s1_end); }
        else { await setTimes(d.shift_id, d.s1_start, d.s1_end); await setTimes(d.shift2_id, d.s2_start, d.s2_end); }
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
  const timesOk = !draft ? false
    : draft.kind === 'fixed' ? !!draft.start && !!draft.end && draft.start !== draft.end
    : draft.kind === 'split' ? !!(draft.s1_start && draft.s1_end && draft.s2_start && draft.s2_end) && draft.s1_start !== draft.s1_end && draft.s2_start !== draft.s2_end && draft.s2_start > draft.s1_end
    : false;
  const valid = draft && draft.kind && draft.name.trim() && draft.workdays.length > 0 && timesOk;
  const num = (label: string, key: 'clock_in_open_before_minutes' | 'late_tolerance_minutes' | 'after_break_open_before_minutes' | 'auto_break_minutes') => draft && (
    <Field label={label}><input type="number" min={0} max={240} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: minutes(e.target.value) })} className={inputCls} /></Field>
  );
  const time = (label: string, key: 'start' | 'end' | 's1_start' | 's1_end' | 's2_start' | 's2_end') => draft && (
    <Field label={label}><input type="time" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className={inputCls} /></Field>
  );

  return (
    <>
      <PageHeader title="Schedules" sub={`Each employee follows one schedule · assign it on the employee's page · all times ${tzLabel()}`}
        actions={<Button variant="primary" onClick={() => setDraft(blank())}>New schedule</Button>} />

      <Card className="overflow-hidden">
        {schedules.isLoading ? <Loading /> : schedules.error ? <div className="p-4"><ErrorBox error={friendlyError(schedules.error)} /></div>
          : (schedules.data ?? []).length === 0 ? <Empty title="No schedules yet" text="Create one with New schedule." /> : (
            <div className="overflow-x-auto">
              <table className="t min-w-[860px]">
                <thead><tr>
                  <th scope="col" style={{ width: '20%' }}>Schedule</th><th scope="col" style={{ width: '12%' }}>Type</th><th scope="col" style={{ width: '20%' }}>Hours</th>
                  <th scope="col" style={{ width: '13%' }}>Workdays</th><th scope="col" style={{ width: '17%' }}>Break</th><th scope="col" style={{ width: '9%' }}>Employees</th><th scope="col" style={{ width: '9%' }}><span className="sr-only">Edit</span></th>
                </tr></thead>
                <tbody>
                  {schedules.data!.map((s) => {
                    const { s1, s2 } = shiftPair(s);
                    return (
                      <tr key={s.id}>
                        <th scope="row" className="font-bold">{s.name}{!s.is_active && <span className="ml-1.5"><Chip>Inactive</Chip></span>}</th>
                        <td><Chip tone={s.policy_type === 'fixed' ? 'info' : 'mute'}>{POLICY_LABEL[s.policy_type] ?? s.policy_type}</Chip></td>
                        <td className="num">{s.policy_type === 'split'
                          ? <>{hm(s1?.start_time_standard)} – {hm(s1?.end_time_standard)}<br />{hm(s2?.start_time_standard)} – {hm(s2?.end_time_standard)}</>
                          : hoursLabel(s)}</td>
                        <td>{workdaysLabel(s.workdays)}</td>
                        <td className="text-muted">{breakLabel(s)}</td>
                        <td className="num">{counts.get(s.id) ?? 0}</td>
                        <td><Button size="sm" variant="ghost" onClick={() => setDraft(toDraft(s))}>Edit</Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? `Edit ${draft.name}` : 'New schedule'}>
        {draft && (
          <>
            {!draft.id && (
              <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
                <legend className="mb-1.5 text-[13px] font-bold">Schedule type</legend>
                <div className="flex gap-2">
                  <TypeCard active={draft.kind === 'fixed'} title="Single session" text="Clock In → Clock Out. For offices and shops." onClick={() => setDraft({ ...draft, kind: 'fixed', name: draft.name || 'Office hours' })} />
                  <TypeCard active={draft.kind === 'split'} disabled={hasSplit} title="Split shift" text="Shift 1 → Break → Shift 2."
                    note={hasSplit ? 'Already set up. Edit the existing split-shift schedule.' : undefined}
                    onClick={() => setDraft({ ...draft, kind: 'split', name: draft.name || 'Split shift' })} />
                </div>
              </fieldset>
            )}

            {draft.kind && (
              <>
                <Field label="Name"><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputCls} /></Field>

                {draft.kind === 'fixed' ? (
                  <div className="grid grid-cols-2 gap-3">{time('Start', 'start')}{time('End', 'end')}</div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3">{time('Shift 1 start', 's1_start')}{time('Shift 1 end', 's1_end')}</div>
                    <div className="grid grid-cols-2 gap-3">{time('Shift 2 start', 's2_start')}{time('Shift 2 end', 's2_end')}</div>
                    <p className="m-0 -mt-1 text-xs text-subtle">Shift 2 may end after midnight (e.g. 21:00 – 01:00). The time between the shifts is the break.</p>
                  </>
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

                {draft.kind === 'fixed' && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Break">
                      <select value={draft.break_mode} onChange={(e) => setDraft({ ...draft, break_mode: e.target.value as BreakMode })} className={inputCls}>
                        <option value="auto_deduct">Deduct automatically</option>
                        <option value="none">No break</option>
                      </select>
                    </Field>
                    {draft.break_mode === 'auto_deduct' && num('Break length (min)', 'auto_break_minutes')}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {num('Clock In opens (min early)', 'clock_in_open_before_minutes')}
                  {num('Late tolerance (min)', 'late_tolerance_minutes')}
                  {draft.kind === 'split' && num('After Break opens (min early)', 'after_break_open_before_minutes')}
                  {!draft.id && (
                    <Field label="Available from"><input type="date" value={draft.effective_from} onChange={(e) => setDraft({ ...draft, effective_from: e.target.value })} className={inputCls} /></Field>
                  )}
                </div>

                <p className="m-0 text-xs text-subtle">
                  {draft.kind === 'fixed' && draft.break_mode === 'auto_deduct' ? 'The break is deducted only when more than 4 hours are worked. ' : ''}
                  {draft.kind === 'split' ? 'Employees record Break and After Break in the app. Each shift counts at most its scheduled hours. ' : ''}
                  After the late tolerance, the employee must send a manual Clock In request.
                </p>
                {draft.id && <div className="rounded-xl bg-warn-bg p-3 text-xs leading-relaxed text-warn">Today's sessions keep their times. Changes apply from tomorrow for everyone on this schedule.</div>}
                {draft.kind === 'split' && !timesOk && draft.s1_end && draft.s2_start && <p className="m-0 text-xs text-bad">Shift 2 must start after Shift 1 ends.</p>}
                <Button variant="primary" disabled={!valid || save.isPending} onClick={() => save.mutate(draft)}>{save.isPending ? 'Saving…' : draft.id ? 'Save schedule' : 'Create schedule'}</Button>
              </>
            )}
          </>
        )}
      </Drawer>
    </>
  );
}
