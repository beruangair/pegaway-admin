import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { Button, Card, Chip, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput, toast } from '../components/ui';
import MapPicker from '../components/MapPicker';

interface Loc { id: string; name: string; address: string | null; latitude: number; longitude: number; radius_meters: number; is_active: boolean; employee_work_locations: { employee_id: string; is_primary: boolean }[] }
type Draft = Omit<Loc, 'employee_work_locations' | 'id'> & { id?: string };
const NEW: Draft = { name: '', address: '', latitude: -6.2, longitude: 106.816666, radius_meters: 200, is_active: true };

function parseCoords(s: string): [number, number] | null {
  const m = s.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/) ?? s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export default function Locations() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [paste, setPaste] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [who, setWho] = useState('all');

  const locs = useQuery({
    queryKey: ['locations'],
    queryFn: async () => must(await supabase.from('work_locations').select('id, name, address, latitude, longitude, radius_meters, is_active, employee_work_locations(employee_id, is_primary)').order('is_active', { ascending: false }).order('name')) as Loc[],
  });
  const people = useQuery({
    queryKey: ['people-active'],
    queryFn: async () => must(await supabase.from('profiles').select('id, full_name, employee_code').eq('is_active', true).order('full_name')) as { id: string; full_name: string | null; employee_code: string | null }[],
  });
  const rows = useMemo(() => (locs.data ?? []).filter((l) => (!q || `${l.name} ${l.address}`.toLowerCase().includes(q.toLowerCase()))
    && (who === 'all' || (who === 'none' ? l.employee_work_locations.length === 0 : l.employee_work_locations.some((e) => e.employee_id === who)))), [locs.data, q, who]);
  const sel = (locs.data ?? []).find((l) => l.id === selId) ?? null;
  useEffect(() => {
    const first = (locs.data ?? [])[0];
    if (!draft && first) { setSelId(first.id); setDraft(first); }
  }, [locs.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const payload = { name: d.name.trim(), address: d.address?.trim() || null, latitude: Number(d.latitude), longitude: Number(d.longitude), radius_meters: Math.round(Number(d.radius_meters)), is_active: d.is_active };
      if (d.id) return must(await supabase.from('work_locations').update(payload).eq('id', d.id).select('id').single()) as { id: string };
      return must(await supabase.from('work_locations').insert(payload).select('id').single()) as { id: string };
    },
    onSuccess: (r) => { toast('Location saved'); setSelId(r.id); qc.invalidateQueries({ queryKey: ['locations'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const assign = useMutation({
    mutationFn: async ({ employeeId, on }: { employeeId: string; on: boolean }) => {
      if (!sel) return;
      if (on) must(await supabase.from('employee_work_locations').upsert({ employee_id: employeeId, work_location_id: sel.id, is_primary: false }, { onConflict: 'employee_id,work_location_id' }));
      else must(await supabase.from('employee_work_locations').delete().eq('employee_id', employeeId).eq('work_location_id', sel.id));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['locations'] }),
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const remove = useMutation({
    mutationFn: async (l: Loc) => {
      const { error } = await supabase.from('work_locations').delete().eq('id', l.id);
      if (error) {
        if ((error as { code?: string }).code === '23503') {
          if (!confirm(`"${l.name}" is used in attendance history, so it can't be deleted. Deactivate it instead? Nobody can clock in there any more.`)) return 'kept';
          must(await supabase.from('work_locations').update({ is_active: false }).eq('id', l.id).select('id').single());
          must(await supabase.from('employee_work_locations').delete().eq('work_location_id', l.id));
          return 'deactivated';
        }
        throw error;
      }
      return 'deleted';
    },
    onSuccess: (r) => {
      if (r === 'kept') return;
      toast(r === 'deleted' ? 'Location deleted' : 'Location deactivated and removed from employees');
      setSelId(null); setDraft(null);
      qc.invalidateQueries({ queryKey: ['locations'] }); qc.invalidateQueries({ queryKey: ['employees'] }); qc.invalidateQueries({ queryKey: ['emp-locs'] });
    },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const pick = (l: Loc) => { setSelId(l.id); setDraft(l); setAssignOpen(false); };
  const nameOf = (id: string) => people.data?.find((p) => p.id === id)?.full_name ?? '…';
  const names = (l: Loc) => {
    const n = l.employee_work_locations.map((e) => nameOf(e.employee_id));
    return n.length > 2 ? `${n.slice(0, 2).join(', ')} +${n.length - 2}` : n.join(', ');
  };
  const assigned = new Set(sel?.employee_work_locations.map((e) => e.employee_id) ?? []);
  const valid = draft && draft.name.trim() && Math.abs(draft.latitude) <= 90 && Math.abs(draft.longitude) <= 180 && draft.radius_meters >= 30;

  return (
    <>
      <PageHeader title="Work locations" sub="Clock In, Break, After Break and Clock Out must happen within a location radius" actions={<Button variant="primary" onClick={() => { setSelId(null); setDraft({ ...NEW }); }}>Add location</Button>} />
      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[1_1_420px] overflow-hidden">
          <div className="flex flex-wrap gap-2 p-4"><SearchInput value={q} onChange={setQ} placeholder="Search location" />
            <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by employee" className={`${inputCls} h-10`}><option value="all">All employees</option><option value="none">Not registered for anyone</option>{(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
          {locs.isLoading ? <Loading /> : locs.error ? <div className="p-4"><ErrorBox error={friendlyError(locs.error)} onRetry={() => locs.refetch()} /></div> : rows.length === 0 ? <Empty title="No locations yet" /> : (
            <table className="t">
              <thead><tr><th scope="col" style={{ width: '42%' }}>Location</th><th scope="col" className="text-right" style={{ width: '16%' }}>Radius</th><th scope="col" style={{ width: '22%' }}>Registered for</th><th scope="col" style={{ width: '20%' }}>Status</th></tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} className={`clickable ${selId === l.id ? 'selected' : ''}`} onClick={() => pick(l)}>
                    <th scope="row"><div className="flex flex-col"><span className="font-semibold">{l.name}</span><span className="text-xs text-subtle">{l.address || `${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`}</span></div></th>
                    <td className="num text-right">{l.radius_meters} m</td>
                    <td>{l.employee_work_locations.length === 0 ? <span className="text-xs text-warn-strong">Nobody</span> : <span className="text-[13px]">{names(l)}</span>}</td>
                    <td><Chip tone={l.is_active ? 'ok' : 'mute'}>{l.is_active ? 'Active' : 'Inactive'}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="m-0 border-t border-line px-4 py-3 text-xs text-subtle">Work is WFA: each employee can only clock in at the locations registered for them. Add an employee's home or other places from their page (Employees › name › Work locations).</p>
        </Card>

        {draft && (
          <Card className="flex min-w-0 flex-[1_1_520px] flex-col gap-3.5 p-5">
            <div className="flex items-center justify-between"><h2 className="m-0 text-[17px] font-bold">{draft.id ? draft.name || 'Location' : 'New location'}</h2>{draft.id && <Chip tone={draft.is_active ? 'ok' : 'mute'}>{draft.is_active ? 'Active' : 'Inactive'}</Chip>}</div>
            <MapPicker lat={draft.latitude} lng={draft.longitude} radius={draft.radius_meters} onPick={(lat, lng) => setDraft({ ...draft, latitude: lat, longitude: lng })} />
            <p className="m-0 text-xs text-subtle">Click the map to move the point, or paste coordinates / a Google Maps link below.</p>
            <div className="flex gap-2">
              <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="-6.699088, 106.840276 or a Google Maps link" aria-label="Paste coordinates" className={`${inputCls} flex-1`} />
              <Button onClick={() => { const c = parseCoords(paste); if (c) { setDraft({ ...draft, latitude: c[0], longitude: c[1] }); setPaste(''); } else toast('No coordinates found in that text', 'bad'); }}>Use</Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Name"><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputCls} /></Field>
              <Field label="Address"><input value={draft.address ?? ''} onChange={(e) => setDraft({ ...draft, address: e.target.value })} className={inputCls} /></Field>
              <Field label="Latitude"><input type="number" step="0.000001" value={draft.latitude} onChange={(e) => setDraft({ ...draft, latitude: Number(e.target.value) })} className={inputCls} /></Field>
              <Field label="Longitude"><input type="number" step="0.000001" value={draft.longitude} onChange={(e) => setDraft({ ...draft, longitude: Number(e.target.value) })} className={inputCls} /></Field>
            </div>
            <label className="flex flex-col gap-2 text-[13px] font-semibold">Radius · {draft.radius_meters} m
              <input type="range" min={50} max={1000} step={10} value={draft.radius_meters} onChange={(e) => setDraft({ ...draft, radius_meters: Number(e.target.value) })} className="accent-primary" />
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold"><input type="checkbox" checked={draft.is_active} onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })} className="h-[18px] w-[18px] accent-primary" />Active</label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {sel ? <button type="button" className="border-0 bg-transparent p-0 text-[13px] font-bold text-primary" onClick={() => setAssignOpen((v) => !v)}>{assignOpen ? 'Hide' : 'Choose'} who can use it ({sel.employee_work_locations.length})</button> : <span />}
              <div className="flex gap-2.5">{sel && <Button variant="danger" disabled={remove.isPending} onClick={() => confirm(`Delete "${sel.name}"?`) && remove.mutate(sel)}>Delete</Button>}{sel && <Button onClick={() => setDraft(sel)}>Reset</Button>}<Button variant="primary" disabled={!valid || save.isPending} onClick={() => draft && save.mutate(draft)}>{draft.id ? 'Save changes' : 'Create location'}</Button></div>
            </div>
            {assignOpen && sel && (
              <div className="flex max-h-72 flex-col overflow-y-auto rounded-xl border border-line">
                {(people.data ?? []).map((p) => (
                  <label key={p.id} className="flex items-center gap-2.5 border-b border-line-soft px-3 py-2 text-sm last:border-0">
                    <input type="checkbox" checked={assigned.has(p.id)} disabled={assign.isPending} onChange={(e) => assign.mutate({ employeeId: p.id, on: e.target.checked })} className="h-4 w-4 accent-primary" />
                    <span className="flex-1">{p.full_name ?? 'Unnamed'}</span><span className="text-xs text-subtle">{p.employee_code ?? ''}</span>
                    {sel.employee_work_locations.find((e) => e.employee_id === p.id)?.is_primary && <Chip tone="ok">Primary</Chip>}
                  </label>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
