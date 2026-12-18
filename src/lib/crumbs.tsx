import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// Detail pages put their record's name (an employee, a session) at the end of the breadcrumb.
const Ctx = createContext<{ detail: string | null; setDetail: (v: string | null) => void }>({ detail: null, setDetail: () => {} });

export function CrumbProvider({ children }: { children: ReactNode }) {
  const [detail, setDetail] = useState<string | null>(null);
  return <Ctx.Provider value={{ detail, setDetail }}>{children}</Ctx.Provider>;
}

export const useCrumbDetail = () => useContext(Ctx).detail;

/** Call from a detail page: useDetailCrumb(employee?.full_name). */
export function useDetailCrumb(label?: string | null) {
  const { setDetail } = useContext(Ctx);
  useEffect(() => {
    setDetail(label ?? null);
    return () => setDetail(null);
  }, [label, setDetail]);
}
