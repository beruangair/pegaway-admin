// Works out the company's current (or next) shift from the shifts table.
// Shift times are WIB wall-clock times; which set applies (DST or standard)
// follows America/Chicago, sampled at 12:00 UTC on the WIB date.

export interface ShiftRow {
  id: string;
  code: string;
  name: string;
  start_time_dst: string;
  end_time_dst: string;
  start_time_standard: string;
  end_time_standard: string;
  paired_shift_id: string | null;
  is_active: boolean;
}

export interface ShiftNow {
  index: 1 | 2;
  live: boolean;
  startLabel: string;
  endLabel: string;
  pct: number;
}

const WIB_OFFSET_MS = 7 * 3600_000;

function chicagoOffset(d: Date) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'shortOffset' })
    .formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? '';
}

function isDstOn(isoDate: string) {
  const day = new Date(isoDate + 'T12:00:00Z');
  const jan = new Date(Date.UTC(day.getUTCFullYear(), 0, 15, 12));
  return chicagoOffset(day) !== chicagoOffset(jan);
}

/** WIB date of an instant, as YYYY-MM-DD. */
function wibDate(ms: number) {
  return new Date(ms + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** Instant (ms) of a WIB wall-clock time on a WIB date. */
function wibInstant(isoDate: string, hhmm: string) {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  return Date.parse(isoDate + 'T00:00:00Z') - WIB_OFFSET_MS + (h * 60 + m) * 60_000;
}

const label = (hhmm: string) => hhmm.slice(0, 5).replace(/^00:00$/, '24:00');

export function pairShifts(rows: ShiftRow[]): [ShiftRow, ShiftRow] | null {
  const active = rows.filter((x) => x.is_active);
  const s1 = active.find((x) => x.paired_shift_id);
  const s2 = active.find((x) => x.id === s1?.paired_shift_id);
  return s1 && s2 ? [s1, s2] : null;
}

/** The shift running now, or else the next one (Mon–Fri, skipping holidays). */
export function currentShift(pair: [ShiftRow, ShiftRow], holidays: Set<string>, nowMs = Date.now()): ShiftNow | null {
  const today = wibDate(nowMs);
  let next: (ShiftNow & { start: number }) | null = null;
  for (let n = -1; n <= 7; n++) {
    const d = wibDate(Date.parse(today + 'T12:00:00Z') + n * 86400_000);
    const weekday = new Date(d + 'T12:00:00Z').getUTCDay();
    if (weekday === 0 || weekday === 6 || holidays.has(d)) continue;
    const dst = isDstOn(d);
    for (const [i, s] of pair.entries()) {
      const st = dst ? s.start_time_dst : s.start_time_standard;
      const en = dst ? s.end_time_dst : s.end_time_standard;
      const start = wibInstant(d, st);
      let end = wibInstant(d, en);
      if (end <= start) end += 86400_000;
      const base = { index: (i + 1) as 1 | 2, startLabel: label(st), endLabel: label(en) };
      if (nowMs >= start && nowMs < end) {
        return { ...base, live: true, pct: Math.round(((nowMs - start) / (end - start)) * 100) };
      }
      if (start > nowMs && (!next || start < next.start)) next = { ...base, live: false, pct: 0, start };
    }
  }
  if (!next) return null;
  const { start: _start, ...rest } = next;
  return rest;
}
