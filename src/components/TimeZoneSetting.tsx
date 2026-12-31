import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useMyOrg } from '../lib/org';
import { useAuth } from '../lib/auth';
import { TIME_ZONE_OPTIONS, setOrgTimeZone, tzLabel } from '../lib/format';
import { Button, Card, Field, inputCls, Loading, toast } from './ui';

export default function TimeZoneSetting() {
  const qc = useQueryClient();
  const org = useMyOrg();
  const { canManageAdmins: canEdit } = useAuth();
  const [tz, setTz] = useState<string | null>(null);
  useEffect(() => { if (org.data) setTz(org.data.timezone); }, [org.data]);

  const save = useMutation({
    mutationFn: async (v: string) => must(await supabase.rpc('admin_set_timezone', { p_timezone: v })) as string,
    onSuccess: (v) => {
      setOrgTimeZone(v);
      toast(`Time zone set to ${tzLabel(v)}`);
      qc.invalidateQueries();
    },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  return (
    <Card className="p-4">
      <h2 className="m-0 text-base font-bold">Time zone</h2>
      <p className="mt-0.5 mb-3 text-xs text-subtle">
        Schedule hours, workdays and all times in the app and this dashboard use this time zone.
        Changing it moves future schedule hours to the new zone; past attendance stays as recorded.
        {!canEdit ? ' Only the owner can change it.' : ''}
      </p>
      {org.isLoading || tz == null ? <Loading /> : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Company time zone">
            <select value={tz} disabled={!canEdit} onChange={(e) => setTz(e.target.value)} className={`${inputCls} h-10 w-[30rem] max-w-full`}>
              {TIME_ZONE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          {canEdit && <Button variant="primary" disabled={save.isPending || tz === org.data?.timezone} onClick={() => save.mutate(tz)}>Save time zone</Button>}
        </div>
      )}
    </Card>
  );
}
