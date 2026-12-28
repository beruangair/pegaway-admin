/** Supabase Auth policy for this project: at least 12 characters with a lowercase letter, an uppercase letter and a digit. */
export const PASSWORD_MIN = 12;
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGIT = '23456789';
const ALL = LOWER + UPPER + DIGIT;

export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) return 'Use at least one lowercase letter, one uppercase letter and one number.';
  return null;
}

/** 14 random characters, always including a lowercase letter, an uppercase letter and a digit. */
export function genPassword(length = 14): string {
  const r = crypto.getRandomValues(new Uint32Array(length + 3));
  const chars = [LOWER[r[0] % LOWER.length], UPPER[r[1] % UPPER.length], DIGIT[r[2] % DIGIT.length]];
  for (let i = 3; i < length; i++) chars.push(ALL[r[i] % ALL.length]);
  for (let i = chars.length - 1; i > 0; i--) { const j = r[length + (i % 3)] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}
