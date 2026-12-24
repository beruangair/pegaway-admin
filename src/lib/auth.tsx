import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type Role = 'super_admin' | 'owner' | 'admin' | 'supervisor' | 'employee';

/** Roles that may sign in to the CMS. */
export const CMS_ROLES: Role[] = ['super_admin', 'owner', 'admin'];

interface AuthState {
  loading: boolean;
  session: Session | null;
  role: Role | null;
  name: string | null;
  isSuperAdmin: boolean;
  /** Owner of the organization (or the platform super admin): manages admins. */
  canManageAdmins: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

async function loadIdentity(userId: string): Promise<{ role: Role | null; name: string | null }> {
  const [{ data: role }, { data: prof }] = await Promise.all([
    supabase.rpc('current_user_role'),
    supabase.from('profiles').select('full_name, email').eq('id', userId).maybeSingle(),
  ]);
  return { role: (role as Role) ?? null, name: prof?.full_name || prof?.email || null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const apply = async (s: Session | null) => {
      if (!alive) return;
      setSession(s);
      if (s) {
        const id = await loadIdentity(s.user.id);
        if (!alive) return;
        setRole(id.role);
        setName(id.name);
      } else {
        setRole(null);
        setName(null);
      }
      setLoading(false);
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setTimeout(() => apply(s), 0);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return error.message.includes('Invalid') ? 'Wrong email or password.' : 'Could not sign in. Try again.';
    const id = await loadIdentity(data.user.id);
    if (!id.role || !CMS_ROLES.includes(id.role)) {
      await supabase.auth.signOut();
      return 'This is an employee account. Use the Pegaway app instead.';
    }
    return null;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <Ctx.Provider value={{ loading, session, role, name, isSuperAdmin: role === 'super_admin', canManageAdmins: role === 'super_admin' || role === 'owner', signIn, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
