import { useDetailCrumb } from '../lib/crumbs';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { adminUsers, roleLabel, useEmployees } from '../lib/queries';
import { fmtDate, fmtDateTime, fmtDuration, initials, todayWib } from '../lib/format';
import { Button, Card, Chip, Drawer, ErrorBox, Field, inputCls, Loading, toast } from '../components/ui';
import MapPicker from '../components/MapPicker';
import { breakLabel, hoursLabel, POLICY_LABEL, useAssignments, useWorkSchedules, workdaysLabel } from '../lib/schedules';

interface Ewl { work_location_id: string; is_primary: boolean; work_locations: { name: string; radius_meters: number; is_active: boolean } | null }
interface Monthly { employee_id: string; present: number; late: number; missing: number; leave_days: number; absent: number; worked_seconds: number; overtime_seconds: number; days_so_far: number }

function Row({ k, v }: { k: string; v: ReactNode }) {
  return <div className="flex justify-between gap-3 border-b border-line-soft py-2 text-sm last:border-0"><span className="text-muted">{k}</span><span className="text-right font-semibold">{v}</span></div>;
}
function Box({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <Card className="flex flex-col gap-1 px-5 py-4"><div className="mb-1 flex items-center justify-between"><h2 className="m-0 text-base font-bold">{title}</h2>{action}</div>{children}</Card>;
}

export default function EmployeeDetail() {
  const { id = '' } = useParams();
  const { isSuperAdmin, canManageAdmins, session } = useAuth();
  const qc = useQueryClient();
  const emps = useEmployees();
  const e = emps.data?.find((x) => x.id === id);
  useDetailCrumb(e ? e.full_name ?? 'Unnamed' : null);
  const year = Number(todayWib().slice(0, 4));
  const [edit, setEdit] = useState<{ full_name: string; phone: string; employee_code: string } | null>(null);
  const [pw, setPw] = useState<string | null>(null);
  const [sched, setSched] = useState<{ from: string; schedule: string } | null>(null);
  const [addLoc, setAddLoc] = useState('');
  const [leave, setLeave] = useState<number | null>(null);
  const [newLoc, setNewLoc] = useState<{ name: string; address: string; lat: number; lng: number; radius: number; paste: string } | null>(null);

  const locs = useQuery({ queryKey: ['emp-locs', id], queryFn: async () => must(await supabase.from('employee_work_locations').select('work_location_id, is_primary, work_locations(name, radius_meters, is_active)').eq('employee_id', id)) as unknown as Ewl[] });
  const allLocs = useQuery({ queryKey: ['locations-active'], queryFn: async () => must(await supabase.from('work_locations').select('id, name').eq('is_active', true).order('name')) as { id: string; name: string }[] });
  const bal = useQuery({ queryKey: ['emp-bal', id, year], queryFn: async () => must(await supabase.from('leave_balance_summary').select('*').eq('employee_id', id).eq('year', year).eq('leave_type_code', 'annual').maybeSingle()) as { total_days: number; used_days: number; pending_days: number; remaining_days: number } | null });
  const exempt = useQuery({ queryKey: ['emp-exempt', id], queryFn: async () => must(await supabase.from('employee_security_exemptions').select('allow_mock_location').eq('employee_id', id).maybeSingle()) as { allow_mock_location: boolean } | null });
  const sec = useQuery({ queryKey: ['emp-sec', id], queryFn: async () => (await supabase.from('attendance_security_logs').select('id', { count: 'exact', head: true }).eq('employee_id', id).gte('created_at', new Date(Date.now() - 30 * 86400_000).toISOString())).count ?? 0 });
  const month = useQuery({ queryKey: ['monthly', todayWib().slice(0, 7)], queryFn: async () => must(await supabase.rpc('admin_monthly_recap', { p_month: todayWib().slice(0, 7) + '-01' })) as Monthly[] });
  const m = month.data?.find((x) => x.employee_id === id);
  const schedules = useWorkSchedules();
  const assignments = useAssignments();
  const assignment = assignments.data?.get(id);
  const current = schedules.data?.find((x) => x.id === assignment?.schedule_version_id);
  const activeSchedules = (schedules.data ?? []).filter((x) => x.is_active);

  useEffect(() => { setEdit(null); }, [id]);
  const inv = () => { qc.invalidateQueries({ queryKey: ['employees'] }); qc.invalidateQueries({ queryKey: ['schedule-assignments'] }); qc.invalidateQueries({ queryKey: ['emp-locs', id] }); qc.invalidateQueries({ queryKey: ['emp-bal', id] }); qc.invalidateQueries({ queryKey: ['emp-exempt', id] }); qc.invalidateQueries({ queryKey: ['locations'] }); };
  const ok = (msg: string) => () => { toast(msg); inv(); };
  const bad = (err: unknown) => toast(friendlyError(err), 'bad');

  const saveProfile = useMutation({ mutationFn: async (active?: boolean) => must(await supabase.rpc('admin_update_employee', { p_id: id, p_full_name: edit?.full_name ?? e!.full_name, p_phone: edit?.phone ?? e!.phone, p_employee_code: edit?.employee_code ?? e!.employee_code, p_is_active: active ?? e!.is_active })), onSuccess: () => { setEdit(null); toast('Saved'); inv(); }, onError: bad });
  const setRole = useMutation({ mutationFn: async (toAdmin: boolean) => must(await supabase.rpc(toAdmin ? 'promote_employee_to_admin' : 'demote_admin_to_employee', { p_user_id: id })), onSuccess: ok('Role updated'), onError: bad });
  const setPassword = useMutation({ mutationFn: async () => adminUsers({ action: 'set_password', user_id: id, password: pw }), onSuccess: () => { navigator.clipboard?.writeText(pw ?? ''); toast('Password set and copied'); setPw(null); }, onError: bad });
  const saveSched = useMutation({ mutationFn: async () => must(await supabase.rpc('admin_set_employee_schedule_v2', { p_employee_id: id, p_schedule_version_id: sched!.schedule, p_effective_from: sched!.from })), onSuccess: () => { setSched(null); ok('Schedule saved')(); }, onError: bad });
  const endSched = useMutation({ mutationFn: async () => must(await supabase.rpc('admin_end_employee_schedule', { p_employee_id: id, p_last_day: todayWib() })), onSuccess: ok('Schedule ended after today'), onError: bad });
  const locAdd = useMutation({ mutationFn: async () => must(await supabase.from('employee_work_locations').upsert({ employee_id: id, work_location_id: addLoc, is_primary: !(locs.data?.length) }, { onConflict: 'employee_id,work_location_id' })), onSuccess: () => { setAddLoc(''); ok('Location added')(); }, onError: bad });
  const locRemove = useMutation({ mutationFn: async (lid: string) => must(await supabase.from('employee_work_locations').delete().eq('employee_id', id).eq('work_location_id', lid)), onSuccess: ok('Location removed'), onError: bad });
  const locPrimary = useMutation({
    mutationFn: async (lid: string) => {
      must(await supabase.from('employee_work_locations').update({ is_primary: false }).eq('employee_id', id));
      must(await supabase.from('employee_work_locations').update({ is_primary: true }).eq('employee_id', id).eq('work_location_id', lid));
    }, onSuccess: ok('Primary location changed'), onError: bad,
  });
  const createLoc = useMutation({
    mutationFn: async () => {
      const n = newLoc!;
      const loc = must(await supabase.from('work_locations').insert({ name: n.name.trim(), address: n.address.trim() || null, latitude: n.lat, longitude: n.lng, radius_meters: n.radius, is_active: true }).select('id').single()) as { id: string };
      must(await supabase.from('employee_work_locations').insert({ employee_id: id, work_location_id: loc.id, is_primary: !(locs.data?.length) }));
    },
    onSuccess: () => { setNewLoc(null); ok('Location created and registered')(); },
    onError: bad,
  });
  const saveLeave = useMutation({ mutationFn: async () => must(await supabase.from('leave_balances').upsert({ employee_id: id, year, leave_type_code: 'annual', entitled_days: leave }, { onConflict: 'employee_id,year,leave_type_code' })), onSuccess: () => { setLeave(null); ok('Leave balance saved')(); }, onError: bad });
  const setExempt = useMutation({ mutationFn: async (on: boolean) => must(await supabase.from('employee_security_exemptions').upsert({ employee_id: id, allow_mock_location: on, note: on ? 'Set from CMS' : null }, { onConflict: 'employee_id' })), onSuccess: ok('Security setting saved'), onError: bad });

  if (emps.isLoading) return <Loading />;
  if (emps.error) return <ErrorBox error={friendlyError(emps.error)} />;
  if (!e) return <ErrorBox error="Employee not found." />;
  const isAdmin = roleLabel(e.role) === 'Admin';
  const isOwner = e.role === 'super_admin' || e.role === 'owner';
  const self = session?.user.id === id;
  const available = (allLocs.data ?? []).filter((l) => !locs.data?.some((x) => x.work_location_id === l.id));

  return (
    <>
      <Link to="/employees" className="inline-flex items-center gap-1.5 text-[13px] font-bold">← Employees</Link>
      <Card className="flex flex-wrap items-center gap-4 p-5">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-tint text-[22px] font-extrabold text-primary">{initials(e.full_name)}</span>
        <div className="min-w-[220px] flex-1">
          <h1 className="m-0 text-[22px] font-extrabold">{e.full_name ?? 'Unnamed'}</h1>
          <div className="mt-1.5 flex flex-wrap gap-2"><Chip tone={isAdmin ? 'info' : 'mute'}>{roleLabel(e.role)}</Chip>{e.employee_code && <Chip>{e.employee_code}</Chip>}<Chip tone={e.is_active ? 'ok' : 'mute'}>{e.is_active ? 'Active' : 'Inactive'}</Chip></div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {(!isOwner || isSuperAdmin || self) && <Button onClick={() => setPw(Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[n % 56]).join(''))}>Set temporary password</Button>}
          {!self && !isOwner && (e.is_active
            ? <Button variant="danger" disabled={saveProfile.isPending} onClick={() => confirm(`Deactivate ${e.full_name}? They can no longer sign in to record attendance.`) && saveProfile.mutate(false)}>Deactivate</Button>
            : <Button variant="primary" disabled={saveProfile.isPending} onClick={() => saveProfile.mutate(true)}>Reactivate</Button>)}
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <Box title="Profile" action={!edit && <Button size="sm" variant="ghost" onClick={() => setEdit({ full_name: e.full_name ?? '', phone: e.phone ?? '', employee_code: e.employee_code ?? '' })}>Edit</Button>}>
          {edit ? (
            <div className="flex flex-col gap-2.5">
              <Field label="Full name"><input value={edit.full_name} onChange={(x) => setEdit({ ...edit, full_name: x.target.value })} className={inputCls} /></Field>
              <Field label="Phone"><input value={edit.phone} onChange={(x) => setEdit({ ...edit, phone: x.target.value })} className={inputCls} /></Field>
              <Field label="Employee ID"><input value={edit.employee_code} onChange={(x) => setEdit({ ...edit, employee_code: x.target.value })} className={inputCls} /></Field>
              <div className="flex gap-2"><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" disabled={saveProfile.isPending} onClick={() => saveProfile.mutate(undefined)}>Save</Button></div>
            </div>
          ) : (
            <>
              <Row k="Email" v={<span className="break-all">{e.email}</span>} />
              <Row k="Phone" v={e.phone ?? '—'} />
              <Row k="Employee ID" v={e.employee_code ?? '—'} />
              <Row k="Account created" v={fmtDate(e.created_at.slice(0, 10))} />
              <Row k="Last activity" v={e.last_activity_at ? fmtDateTime(e.last_activity_at) : '—'} />
            </>
          )}
        </Box>

        <Box title="Role & access">
          <Row k="Role" v={roleLabel(e.role)} />
          <p className="mt-2 mb-2 text-xs text-subtle">Only the owner account can make someone an Admin. Admins use this CMS; the app works for every role.</p>
          {canManageAdmins && !isOwner && !self && (isAdmin
            ? <Button size="sm" variant="danger" disabled={setRole.isPending} onClick={() => confirm('Remove admin access?') && setRole.mutate(false)}>Remove admin access</Button>
            : <Button size="sm" disabled={setRole.isPending} onClick={() => confirm(`Make ${e.full_name} an admin?`) && setRole.mutate(true)}>Make admin</Button>)}
        </Box>

        <Box title="Schedule" action={<Button size="sm" variant="ghost" onClick={() => setSched({ from: todayWib(), schedule: current?.id ?? (activeSchedules.find((x) => x.policy_type === 'split') ?? activeSchedules[0])?.id ?? '' })}>{e.has_schedule ? 'Change' : 'Set'}</Button>}>
          {e.has_schedule ? <>
            <Row k="Schedule" v={current?.name ?? '—'} />
            <Row k="Type" v={current ? POLICY_LABEL[current.policy_type] ?? current.policy_type : '—'} />
            <Row k="Hours" v={current ? `${hoursLabel(current)} · ${workdaysLabel(current.workdays)}` : '—'} />
            {current?.policy_type === 'fixed' && <Row k="Break" v={breakLabel(current)} />}
            <Row k="Effective from" v={fmtDate(assignment?.effective_from ?? e.schedule_from)} />
            <Button size="sm" variant="ghost" className="mt-2 self-start text-bad" disabled={endSched.isPending} onClick={() => confirm('End this schedule after today? No more workdays will be scheduled.') && endSched.mutate()}>End schedule after today</Button>
          </> : <p className="m-0 text-sm text-warn-strong">No schedule. This person has no workdays, so the app shows "Day off".</p>}
        </Box>

        <Box title="Work locations">
          {(locs.data ?? []).length === 0 && <p className="m-0 mb-2 text-[13px] text-warn-strong">No locations yet · this person can't clock in until you add one.</p>}
          {(locs.data ?? []).map((l) => (
            <div key={l.work_location_id} className="flex items-center gap-2 border-b border-line-soft py-2 text-sm last:border-0">
              <span className="flex-1">{l.work_locations?.name}<span className="text-xs text-subtle"> · {l.work_locations?.radius_meters} m{l.work_locations && !l.work_locations.is_active ? ' · inactive' : ''}</span></span>
              {l.is_primary ? <Chip tone="ok">Primary</Chip> : <Button size="sm" variant="ghost" onClick={() => locPrimary.mutate(l.work_location_id)}>Make primary</Button>}
              <Button size="sm" variant="ghost" className="text-bad" onClick={() => locRemove.mutate(l.work_location_id)}>Remove</Button>
            </div>
          ))}
          <Button size="sm" variant="primary" className="mt-2 self-start" onClick={() => setNewLoc({ name: `Home – ${(e.full_name ?? '').split(' ')[0]}`, address: '', lat: -6.2, lng: 106.816666, radius: 200, paste: '' })}>New location for {(e.full_name ?? 'this person').split(' ')[0]}</Button>
          {available.length > 0 && (
            <div className="mt-2 flex gap-2">
              <select value={addLoc} onChange={(x) => setAddLoc(x.target.value)} className={`${inputCls} h-9 flex-1`} aria-label="Location to add"><option value="">Or add an existing location…</option>{available.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
              <Button size="sm" disabled={!addLoc || locAdd.isPending} onClick={() => locAdd.mutate()}>Add</Button>
            </div>
          )}
        </Box>

        <Box title={`Annual leave ${year}`} action={<Button size="sm" variant="ghost" onClick={() => setLeave(bal.data ? Number(bal.data.total_days) : 12)}>{bal.data ? 'Adjust' : 'Set'}</Button>}>
          {bal.data ? <>
            <Row k="Entitled" v={`${bal.data.total_days} days`} />
            <Row k="Used" v={bal.data.used_days} />
            <Row k="Pending" v={bal.data.pending_days} />
            <Row k="Left" v={`${bal.data.remaining_days} days`} />
          </> : <p className="m-0 text-sm text-warn-strong">Not set · annual leave requests will be rejected.</p>}
        </Box>

        <Box title="Security">
          <div className="flex items-center gap-3 py-2">
            <div className="flex-1"><div className="text-sm font-semibold">Allow mock location</div><div className="text-xs text-subtle">{isOwner ? 'Always allowed for the owner account.' : 'Owner account only. Attempts are still logged.'}</div></div>
            <input type="checkbox" role="switch" aria-label="Allow mock location" checked={isOwner || !!exempt.data?.allow_mock_location} disabled={!isSuperAdmin || isOwner || setExempt.isPending}
              onChange={(x) => setExempt.mutate(x.target.checked)} className="h-5 w-9 accent-primary" />
          </div>
          <Row k="Security events (30 days)" v={<Link to="/security">{sec.data ?? '—'}</Link>} />
        </Box>
      </div>

      <Card className="px-5 py-4">
        <div className="mb-2 flex items-center justify-between"><h2 className="m-0 text-base font-bold">This month</h2><Link to="/monthly" className="text-[13px] font-bold">Monthly recap</Link></div>
        {month.isLoading ? <Loading /> : !m ? <p className="m-0 text-sm text-muted">No scheduled workdays this month.</p> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[['Present', `${m.present} / ${m.days_so_far}`], ['Late', m.late], ['Missing', m.missing], ['Leave', m.leave_days], ['Counted', fmtDuration(Number(m.worked_seconds))], ['Overtime', fmtDuration(Number(m.overtime_seconds))]].map(([k, v]) => (
              <div key={k as string}><div className="text-xs text-muted">{k}</div><div className="text-[22px] font-extrabold">{v}</div></div>
            ))}
          </div>
        )}
      </Card>

      <Drawer open={pw != null} onClose={() => setPw(null)} title="Set temporary password">
        <p className="m-0 text-[13px] text-muted">The employee is signed out on their next request and must use this password. They can change it in the app.</p>
        <Field label="New password (min 8 characters)"><input value={pw ?? ''} onChange={(x) => setPw(x.target.value)} className={`${inputCls} font-mono`} /></Field>
        <Button variant="primary" disabled={(pw ?? '').length < 8 || setPassword.isPending} onClick={() => setPassword.mutate()}>Set password and copy</Button>
      </Drawer>
      <Drawer open={sched != null} onClose={() => setSched(null)} title={e.has_schedule ? 'Change schedule' : 'Set schedule'}>
        {sched && (
          <>
            <p className="m-0 text-[13px] text-muted">Choose the work schedule and the first workday it applies to. Earlier days keep their old schedule.</p>
            <Field label="Work schedule">
              <select value={sched.schedule} onChange={(x) => setSched({ ...sched, schedule: x.target.value })} className={inputCls}>
                {activeSchedules.map((x) => <option key={x.id} value={x.id}>{x.name} · {hoursLabel(x)} · {workdaysLabel(x.workdays)}</option>)}
              </select>
            </Field>
            <Field label="Effective from"><input type="date" value={sched.from} onChange={(x) => setSched({ ...sched, from: x.target.value })} className={inputCls} /></Field>
            {schedules.data?.find((x) => x.id === sched.schedule)?.policy_type === 'fixed' && (
              <div className="rounded-xl bg-warn-bg p-3 text-xs leading-relaxed text-warn">Single-session schedules need the latest Pegaway app (with the "On duty" screen). Older app versions show no Clock Out button.</div>
            )}
            <Button variant="primary" disabled={!sched.schedule || !sched.from || saveSched.isPending} onClick={() => saveSched.mutate()}>Save schedule</Button>
          </>
        )}
      </Drawer>
      <Drawer open={!!newLoc} onClose={() => setNewLoc(null)} title={`New location for ${e.full_name ?? ''}`}>
        {newLoc && (
          <>
            <p className="m-0 text-[13px] text-muted">For WFA: register the places this person works from (home, co-working…). Click the map or paste coordinates / a Google Maps link the employee sends you.</p>
            <MapPicker lat={newLoc.lat} lng={newLoc.lng} radius={newLoc.radius} height={240} onPick={(lat, lng) => setNewLoc({ ...newLoc, lat, lng })} />
            <div className="flex gap-2">
              <input value={newLoc.paste} onChange={(x) => setNewLoc({ ...newLoc, paste: x.target.value })} placeholder="-6.699088, 106.840276 or a Google Maps link" aria-label="Paste coordinates" className={`${inputCls} flex-1`} />
              <Button onClick={() => { const m = newLoc.paste.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/) ?? newLoc.paste.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/); if (m) setNewLoc({ ...newLoc, lat: Number(m[1]), lng: Number(m[2]), paste: '' }); else toast('No coordinates found in that text', 'bad'); }}>Use</Button>
            </div>
            <Field label="Name"><input value={newLoc.name} onChange={(x) => setNewLoc({ ...newLoc, name: x.target.value })} className={inputCls} /></Field>
            <Field label="Address (optional)"><input value={newLoc.address} onChange={(x) => setNewLoc({ ...newLoc, address: x.target.value })} className={inputCls} /></Field>
            <label className="flex flex-col gap-2 text-[13px] font-semibold">Radius · {newLoc.radius} m
              <input type="range" min={50} max={1000} step={10} value={newLoc.radius} onChange={(x) => setNewLoc({ ...newLoc, radius: Number(x.target.value) })} className="accent-primary" />
            </label>
            <p className="m-0 text-xs text-subtle">{newLoc.lat.toFixed(6)}, {newLoc.lng.toFixed(6)}{!(locs.data?.length) ? ' · will be the primary location' : ''}</p>
            <Button variant="primary" disabled={!newLoc.name.trim() || createLoc.isPending} onClick={() => createLoc.mutate()}>Create and register</Button>
          </>
        )}
      </Drawer>
      <Drawer open={leave != null} onClose={() => setLeave(null)} title={`Annual leave ${year}`}>
        <Field label="Entitled days"><input type="number" min={0} max={60} step={0.5} value={leave ?? 0} onChange={(x) => setLeave(Number(x.target.value))} className={inputCls} /></Field>
        <Button variant="primary" disabled={saveLeave.isPending} onClick={() => saveLeave.mutate()}>Save</Button>
      </Drawer>
    </>
  );
}
