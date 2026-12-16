import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  // eslint-disable-next-line no-console
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY');
}

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Turns a Supabase / Postgres error into a short message for the UI (never raw HTTP details). */
export function friendlyError(err: unknown): string {
  if (!err) return 'Something went wrong.';
  const e = err as { message?: string; code?: string };
  if (e.code === '42501') return 'You do not have permission to do this.';
  if (e.message && e.message.length < 200 && !/fetch|network|jwt|token/i.test(e.message)) return e.message;
  if (e.message && /fetch|network/i.test(e.message)) return 'No connection. Check your internet and try again.';
  return 'Something went wrong. Please try again.';
}

/** Throws on a Supabase response error so React Query can catch it. */
export function must<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

const signedCache = new Map<string, { url: string; exp: number }>();
export async function signedUrl(bucket: string, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const k = bucket + '/' + path;
  const hit = signedCache.get(k);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data) return null;
  signedCache.set(k, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
