import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { fmtDate, fmtDateTime, tzLabel, tzOffsetHours } from '../lib/format';
import { Button, Card, Chip, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, Select, textareaCls, toast } from '../components/ui';

interface Ann { id?: string; title: string; body: string; category: string; is_pinned: boolean; is_published: boolean; published_at: string | null; expires_at: string | null; created_at?: string }
const CATS = [{ value: 'general', label: 'General' }, { value: 'holiday', label: 'Holiday' }, { value: 'policy', label: 'Policy' }, { value: 'schedule', label: 'Schedule' }];
const BLANK: Ann = { title: '', body: '', category: 'general', is_pinned: false, is_published: false, published_at: null, expires_at: null };

function state(a: Ann): { label: string; tone: 'ok' | 'info' | 'mute' } {
  const now = Date.now();
  if (!a.is_published) return { label: 'Draft', tone: 'mute' };
  if (a.expires_at && new Date(a.expires_at).getTime() < now) return { label: 'Expired', tone: 'mute' };
  if (a.published_at && new Date(a.published_at).getTime() > now) return { label: 'Scheduled', tone: 'info' };
  return { label: 'Published', tone: 'ok' };
}
const toLocal = (ts: string | null) => (ts ? new Date(new Date(ts).getTime() + tzOffsetHours() * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(`${v}:00+0${tzOffsetHours()}:00`).toISOString() : null);

export default function Announcements() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Ann | null>(null);
  const list = useQuery({ queryKey: ['announcements'], queryFn: async () => must(await supabase.from('announcements').select('*').order('is_pinned', { ascending: false }).order('created_at', { ascending: false }).limit(200)) as Ann[] });

  const save = useMutation({
    mutationFn: async ({ a, publish }: { a: Ann; publish?: boolean }) => {
      const payload = { title: a.title.trim(), body: a.body.trim(), category: a.category, is_pinned: a.is_pinned, expires_at: a.expires_at,
        is_published: publish ?? a.is_published, published_at: (publish ?? a.is_published) ? (a.published_at ?? new Date().toISOString()) : a.published_at };
      if (a.id) return must(await supabase.from('announcements').update(payload).eq('id', a.id).select('*').single()) as Ann;
      return must(await supabase.from('announcements').insert(payload).select('*').single()) as Ann;
    },
    onSuccess: (a, v) => { toast(v.publish === true ? 'Published · employees are notified' : v.publish === false ? 'Unpublished' : 'Saved'); setDraft(a); qc.invalidateQueries({ queryKey: ['announcements'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const del = useMutation({
    mutationFn: async (id: string) => must(await supabase.from('announcements').delete().eq('id', id)),
    onSuccess: () => { toast('Deleted'); setDraft(null); qc.invalidateQueries({ queryKey: ['announcements'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const valid = draft && draft.title.trim() && draft.body.trim();

  return (
    <>
      <PageHeader title="Announcements" sub="Shown in the app's Announcements screen; publishing sends a notification to every employee" actions={<Button variant="primary" onClick={() => setDraft({ ...BLANK })}>New announcement</Button>} />
      <Card className="overflow-hidden">
        {list.isLoading ? <Loading /> : list.error ? <div className="p-4"><ErrorBox error={friendlyError(list.error)} /></div> : (list.data ?? []).length === 0 ? <Empty title="No announcements yet" /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[760px]">
              <thead><tr><th scope="col" style={{ width: '42%' }}>Title</th><th scope="col" style={{ width: '12%' }}>Category</th><th scope="col" style={{ width: '13%' }}>Status</th><th scope="col" style={{ width: '9%' }}>Pinned</th><th scope="col" style={{ width: '24%' }}>Published · expires</th></tr></thead>
              <tbody>
                {list.data!.map((a) => {
                  const s = state(a);
                  return (
                    <tr key={a.id} className={`clickable ${draft?.id === a.id ? 'selected' : ''}`} onClick={() => setDraft({ ...a })}>
                      <th scope="row" className="font-semibold">{a.title}</th>
                      <td>{CATS.find((c) => c.value === a.category)?.label ?? a.category}</td>
                      <td><Chip tone={s.tone}>{s.label}</Chip></td>
                      <td>{a.is_pinned ? 'Pinned' : '—'}</td>
                      <td>{a.published_at ? fmtDate(a.published_at.slice(0, 10), { year: false }) : '—'}{a.expires_at ? ` · until ${fmtDate(a.expires_at.slice(0, 10), { year: false })}` : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {draft && (
        <div className="flex flex-wrap items-start gap-5">
          <Card className="flex min-w-0 flex-[999_1_520px] flex-col gap-3.5 p-5">
            <h2 className="m-0 text-base font-bold">{draft.id ? 'Edit announcement' : 'New announcement'}</h2>
            <Field label="Title"><input value={draft.title} maxLength={120} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={inputCls} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select label="Category" value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} options={CATS} />
              <Field label={`Publish at (${tzLabel()}, empty = now)`}><input type="datetime-local" value={toLocal(draft.published_at)} onChange={(e) => setDraft({ ...draft, published_at: fromLocal(e.target.value) })} className={inputCls} /></Field>
              <Field label={`Expires (${tzLabel()}, optional)`}><input type="datetime-local" value={toLocal(draft.expires_at)} onChange={(e) => setDraft({ ...draft, expires_at: fromLocal(e.target.value) })} className={inputCls} /></Field>
            </div>
            <Field label="Message"><textarea rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} className={`${textareaCls} leading-relaxed`} /></Field>
            <label className="flex items-center gap-2.5 text-sm font-semibold"><input type="checkbox" checked={draft.is_pinned} onChange={(e) => setDraft({ ...draft, is_pinned: e.target.checked })} className="h-[18px] w-[18px] accent-primary" />Pin to the top</label>
            <div className="flex flex-wrap justify-end gap-2.5">
              {draft.id && <Button variant="danger" disabled={del.isPending} onClick={() => confirm('Delete this announcement?') && del.mutate(draft.id!)}>Delete</Button>}
              {draft.is_published && <Button disabled={save.isPending} onClick={() => save.mutate({ a: draft, publish: false })}>Unpublish</Button>}
              <Button disabled={!valid || save.isPending} onClick={() => save.mutate({ a: draft })}>{draft.is_published ? 'Save changes' : 'Save draft'}</Button>
              {!draft.is_published && <Button variant="primary" disabled={!valid || save.isPending} onClick={() => save.mutate({ a: draft, publish: true })}>Publish</Button>}
            </div>
          </Card>
          <aside aria-label="Preview in the app" className="flex min-w-0 flex-[1_1_300px] flex-col gap-2">
            <span className="text-xs font-bold tracking-[.05em] text-subtle">PREVIEW IN THE APP</span>
            <div className="rounded-[20px] border border-line bg-page p-3.5">
              <div className="flex flex-col gap-2 rounded-2xl bg-white p-4">
                <div className="flex gap-1.5">{draft.is_pinned && <Chip tone="info">Pinned</Chip>}<Chip>{CATS.find((c) => c.value === draft.category)?.label}</Chip></div>
                <div className="text-[15px] font-bold">{draft.title || 'Title'}</div>
                <div className="text-[13px] leading-relaxed whitespace-pre-line text-[#334155]">{draft.body || 'Message'}</div>
                <div className="text-xs text-subtle">{draft.published_at ? fmtDateTime(draft.published_at) : 'When published'} · Admin</div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
