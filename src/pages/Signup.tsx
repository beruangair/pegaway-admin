import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Button, Field, inputCls } from '../components/ui';
import { AuthBrand } from './Login';
import { passwordProblem, PASSWORD_MIN } from '../lib/password';

export default function Signup() {
  const params = new URLSearchParams(location.search);
  const [f, setF] = useState({ company: '', name: '', email: '', password: '', code: params.get('code') ?? '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const pwErr = passwordProblem(f.password);
    if (pwErr) return setErr(pwErr);
    setBusy(true);
    try {
      const { data: ok, error: codeErr } = await supabase.rpc('check_signup_code', { p_code: f.code });
      if (codeErr) throw codeErr;
      if (!ok) { setErr('This invitation code is not valid or has expired. Ask Pegaway for a new one.'); return; }
      const { error } = await supabase.auth.signUp({
        email: f.email.trim().toLowerCase(),
        password: f.password,
        options: {
          data: { full_name: f.name.trim(), company_name: f.company.trim(), signup_code: f.code.trim().toUpperCase() },
          emailRedirectTo: `${location.origin}/`,
        },
      });
      if (error) {
        if (/already registered|already exists/i.test(error.message)) setErr('An account with this email already exists. Sign in instead.');
        else if (/database error/i.test(error.message)) setErr('The invitation code could not be used. It may have just been used up — ask Pegaway for a new one.');
        else if (/signups? not allowed/i.test(error.message)) setErr('Sign-up is temporarily closed. Please contact Pegaway.');
        else if (/rate limit/i.test(error.message)) setErr('Too many sign-ups right now. Please try again in a few minutes.');
        else setErr(error.message);
        return;
      }
      setSentTo(f.email.trim());
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full flex-wrap bg-page">
      <AuthBrand />
      <section className="flex flex-[1_1_480px] items-center justify-center px-6 py-12">
        {sentTo ? (
          <div className="flex w-full max-w-[420px] flex-col gap-4 rounded-[20px] border border-line bg-white p-8">
            <img src="/brand/pegaway-icon.svg" alt="" className="h-12 w-12" />
            <h2 className="m-0 text-2xl font-extrabold">Check your email</h2>
            <p className="m-0 text-sm leading-relaxed text-muted">We sent a confirmation link to <b className="text-ink">{sentTo}</b>. Open it to activate your company account, then sign in.</p>
            <p className="m-0 text-xs text-subtle">No email after a few minutes? Check the spam folder.</p>
            <Link to="/" className="text-sm font-semibold">Back to sign in</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="flex w-full max-w-[420px] flex-col gap-4 rounded-[20px] border border-line bg-white p-8">
            <img src="/brand/pegaway-icon.svg" alt="" className="h-12 w-12" />
            <div><h2 className="m-0 text-2xl font-extrabold">Create your company account</h2><p className="mt-1.5 mb-0 text-sm text-muted">You will be the owner. Add employees after signing in.</p></div>
            <Field label="Invitation code"><input required value={f.code} onChange={set('code')} placeholder="PGW-XXXXXXXX" autoComplete="off" className={`${inputCls} uppercase`} /></Field>
            <Field label="Company name"><input required maxLength={120} value={f.company} onChange={set('company')} placeholder="e.g. Toko Maju Jaya" className={inputCls} /></Field>
            <Field label="Your name"><input required maxLength={80} value={f.name} onChange={set('name')} autoComplete="name" className={inputCls} /></Field>
            <Field label="Work email"><input type="email" required value={f.email} onChange={set('email')} autoComplete="email" className={inputCls} /></Field>
            <Field label={`Password (min ${PASSWORD_MIN} characters, with a-z, A-Z and 0-9)`}><input type="password" required minLength={PASSWORD_MIN} value={f.password} onChange={set('password')} autoComplete="new-password" className={inputCls} /></Field>
            <p className="m-0 text-xs leading-relaxed text-subtle">By creating an account you agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms of use</a> and the <a href="/privacy" target="_blank" rel="noreferrer">Privacy policy</a>, including your company's responsibility for its employees' data.</p>
            <Button type="submit" variant="primary" disabled={busy} className="h-12 text-[15px]">{busy ? 'Creating…' : 'Create account'}</Button>
            {err && <p role="alert" className="m-0 rounded-xl bg-bad-bg p-3 text-[13px] text-bad">{err}</p>}
            <p className="m-0 text-center text-sm text-muted">Already have an account? <Link to="/" className="font-semibold">Sign in</Link></p>
          </form>
        )}
      </section>
    </div>
  );
}
