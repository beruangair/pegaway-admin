import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useEmployees } from '../lib/queries';
import { useWorkSchedules } from '../lib/schedules';
import { useMyOrg } from '../lib/org';
import { todayWib } from '../lib/format';
import { Button, Card, toast } from './ui';

export const APP_URL = 'https://play.google.com/store/apps/details?id=com.ariflutfhansah.pegaway';
const key = (org: string) => `pegaway.gettingStarted.hidden.${org}`;
const readHidden = (org?: string) => { try { return !!org && localStorage.getItem(key(org)) === '1'; } catch { return false; } };

/** Setup checklist for a new company. Hides itself once every step is done. */
export default function GettingStarted() {
  const qc = useQueryClient();
  const org = useMyOrg();
  const schedules = useWorkSchedules();
  const emps = useEmployees();
  const locations = useQuery({
    queryKey: ['work-locations-count'],
    queryFn: async () => (await supabase.from('work_locations').select('id', { count: 'exact', head: true }).eq('is_active', true)).count ?? 0,
  });
  const [hiddenNow, setHidden] = useState(false);
  const hidden = hiddenNow || readHidden(org.data?.id);

  const quickSchedule = useMutation({
    mutationFn: async () => must(await supabase.rpc('admin_create_fixed_schedule', {
      p_name: 'Office hours', p_start: '08:00', p_end: '17:00', p_break_mode: 'auto_deduct', p_auto_break_minutes: 60,
      p_workdays: [1, 2, 3, 4, 5], p_effective_from: todayWib(), p_clock_in_open_before_minutes: 30, p_late_tolerance_minutes: 15,
    })),
    onSuccess: () => { toast('Office hours schedule created'); qc.invalidateQueries({ queryKey: ['work-schedules'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  if (!org.data || schedules.isLoading || emps.isLoading || locations.isLoading) return null;
  const staff = (emps.data ?? []).filter((e) => e.is_active && e.role !== 'owner' && e.role !== 'super_admin');
  const steps = [
    {
      done: (schedules.data ?? []).some((s) => s.is_active !== false),
      title: 'Set the working hours',
      text: 'When people work, when Clock In opens and when someone counts as late.',
      action: <>
        <Button size="sm" variant="primary" disabled={quickSchedule.isPending} onClick={() => quickSchedule.mutate()}>Use 08:00–17:00, Mon–Fri</Button>
        <Link to="/schedule" className="text-[13px] font-semibold">Set my own</Link>
      </>,
    },
    {
      done: (locations.data ?? 0) > 0,
      title: 'Add a work location',
      text: 'The address where employees may Clock In, with a radius in meters.',
      action: <Link to="/locations" className="text-[13px] font-semibold">Add location</Link>,
    },
    {
      done: staff.length > 0,
      title: 'Add your first employee',
      text: 'Create their app account with a temporary password and pick their schedule and location.',
      action: <Link to="/employees" className="text-[13px] font-semibold">Add employee</Link>,
    },
    {
      done: staff.some((e) => !!e.last_activity_at),
      title: 'Employee signs in on the app',
      text: 'Send them the Pegaway app link from Google Play with their email and temporary password. Their first Clock In shows up in Daily attendance.',
      action: <>
        <Button size="sm" variant="primary" onClick={() => { navigator.clipboard?.writeText(APP_URL); toast('App link copied'); }}>Copy app link</Button>
        <a href={APP_URL} target="_blank" rel="noreferrer" className="text-[13px] font-semibold">Open in Google Play</a>
      </>,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length || hidden) return null;
  const next = steps.findIndex((s) => !s.done);

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-[17px] font-extrabold">Get {org.data.name} ready</h2>
          <p className="m-0 mt-0.5 text-[13px] text-subtle">{doneCount} of {steps.length} done · about 5 minutes</p>
        </div>
        <button type="button" className="border-0 bg-transparent p-0 text-xs font-semibold text-subtle hover:text-ink"
          onClick={() => { try { localStorage.setItem(key(org.data!.id), '1'); } catch { /* private mode */ } setHidden(true); }}>Hide</button>
      </div>
      <div className="mb-4 flex gap-1" aria-hidden="true">
        {steps.map((s, i) => <div key={i} className={`h-1.5 flex-1 rounded-full ${s.done ? 'bg-ok' : i === next ? 'bg-primary' : 'bg-line-soft'}`} />)}
      </div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {steps.map((s, i) => (
          <li key={s.title} className={`flex items-start gap-3 rounded-xl p-3 ${i === next ? 'bg-primary-tint/50' : ''}`}>
            <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? 'bg-ok text-white' : i === next ? 'bg-primary text-white' : 'bg-line-soft text-muted'}`}>
              {s.done ? '✓' : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className={`text-sm font-bold ${s.done ? 'text-subtle line-through' : 'text-ink'}`}>{s.title}</div>
              {!s.done && <p className="m-0 mt-0.5 text-[13px] text-muted">{s.text}</p>}
              {!s.done && i === next && s.action && <div className="mt-2.5 flex flex-wrap items-center gap-3">{s.action}</div>}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
