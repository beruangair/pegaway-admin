import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { Button, Card, Field, inputCls, Loading, toast } from './ui';

export interface OvertimeSettings { max_daily_minutes: number; max_weekly_minutes: number; can_edit: boolean }

export function useOvertimeSettings() {
  return useQuery({
    queryKey: ['overtime-settings'],
    queryFn: async () => must(await supabase.rpc('admin_overtime_settings')) as OvertimeSettings,
  });
}

export function overtimeRuleText(s?: OvertimeSettings) {
  if (!s) return '';
  if (s.max_daily_minutes === 0) return 'Overtime is turned off for this company.';
  return `Overtime stops at ${s.max_daily_minutes / 60}h per day and ${s.max_weekly_minutes / 60}h per week.`;
}

const OPTIONS = [0, 60, 120, 180, 240];

export default function OvertimeLimit() {
  const qc = useQueryClient();
  const q = useOvertimeSettings();
  const [mins, setMins] = useState<number | null>(null);
  useEffect(() => { if (q.data) setMins(q.data.max_daily_minutes); }, [q.data]);

  const save = useMutation({
    mutationFn: async (m: number) => must(await supabase.rpc('admin_set_overtime_limit', { p_minutes: m })) as OvertimeSettings,
    onSuccess: (r) => { toast(r.max_daily_minutes === 0 ? 'Overtime turned off' : 'Overtime limit saved'); qc.invalidateQueries({ queryKey: ['overtime-settings'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const s = q.data;
  return (
    <Card className="p-4">
      <h2 className="m-0 text-base font-bold">Overtime</h2>
      <p className="mt-0.5 mb-3 text-xs text-subtle">
        Employees need an approved overtime request before they can tap Overtime In. Time beyond the limit is not counted.
        Indonesian law (PP 35/2021) allows at most 4 hours per day and 18 hours per week, so 18 hours per week always applies.
        {s && !s.can_edit ? ' Only the owner can change it.' : ''}
      </p>
      {q.isLoading || mins == null || !s ? <Loading /> : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Maximum overtime per day">
            <select value={mins} disabled={!s.can_edit} onChange={(e) => setMins(Number(e.target.value))} className={`${inputCls} h-10 w-48`}>
              {OPTIONS.map((m) => <option key={m} value={m}>{m === 0 ? 'Off (no overtime)' : `${m / 60} hour${m === 60 ? '' : 's'}`}</option>)}
            </select>
          </Field>
          <p className="m-0 pb-2.5 text-sm text-muted">{overtimeRuleText({ ...s, max_daily_minutes: mins })}</p>
          {s.can_edit && <Button variant="primary" disabled={save.isPending || mins === s.max_daily_minutes} onClick={() => save.mutate(mins)}>Save overtime limit</Button>}
        </div>
      )}
    </Card>
  );
}
