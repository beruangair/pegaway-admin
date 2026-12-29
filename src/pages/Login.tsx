import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Button, Field, inputCls } from '../components/ui';

export default function Login() {
  const { signIn, session, role, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(
    session && role === 'employee' ? 'This is an employee account. Use the Pegaway app instead.' : /error_description=/.test(location.hash) ? decodeURIComponent(location.hash.match(/error_description=([^&]+)/)?.[1] ?? '').replace(/\+/g, ' ') : null,
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    if (session) await signOut();
    const msg = await signIn(email.trim(), password);
    setBusy(false);
    if (msg) setErr(msg);
  };

  return (
    <div className="flex min-h-full flex-wrap bg-page">
      <AuthBrand />
      <section className="flex flex-[1_1_480px] items-center justify-center px-6 py-12">
        <form onSubmit={submit} className="flex w-full max-w-[400px] flex-col gap-4 rounded-[20px] border border-line bg-white p-8">
          <img src="/brand/pegaway-icon.svg" alt="" className="h-12 w-12" />
          <div><h2 className="m-0 text-2xl font-extrabold">Sign in</h2><p className="mt-1.5 mb-0 text-sm text-muted">Owner, admin and HR accounts.</p></div>
          <Field label="Email"><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
          <Field label="Password"><input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} /></Field>
          <Button type="submit" variant="primary" disabled={busy} className="h-12 text-[15px]">{busy ? 'Signing in…' : 'Sign in'}</Button>
          {err && <p role="alert" className="m-0 rounded-xl bg-bad-bg p-3 text-[13px] text-bad">{err}</p>}
          <p className="m-0 text-center text-xs text-subtle">Forgot your password? Ask your company's owner to set a new one.</p>
          <p className="m-0 border-t border-line pt-4 text-center text-sm text-muted">Have an invitation code? <Link to="/signup" className="font-semibold">Create a company account</Link></p>
          <p className="m-0 text-center text-xs text-subtle">New to Pegaway? <a href="https://pegaway.vercel.app/" className="font-semibold">See plans and request a free account</a></p>
        </form>
      </section>
    </div>
  );
}

export function AuthBrand() {
  return (
    <section className="flex flex-[1_1_480px] flex-col justify-between gap-10 bg-brand-surface p-14 text-white">
        <div className="flex items-center gap-3"><img src="/brand/pegaway-landscape-white-tight.svg" alt="Pegaway" className="h-11 w-auto" /><span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">Admin</span></div>
        <div className="max-w-[440px]">
          <h1 className="m-0 text-[40px] leading-tight font-extrabold">Attendance, approvals and people in one place.</h1>
          <p className="mt-4 text-base leading-relaxed text-primary-soft">For owners, admins and HR. Employees use the Pegaway Android app.</p>
        </div>
        <p className="m-0 text-[13px] text-primary-soft">© {new Date().getFullYear()} Pegaway</p>
      </section>
  );
}
