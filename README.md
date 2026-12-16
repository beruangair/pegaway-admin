# Pegaway Admin (CMS)

Web admin for the Pegaway attendance app — React + Vite + TypeScript + Tailwind, data from Supabase.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in the Supabase URL and PUBLISHABLE key
npm run dev
```

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel: **Add New › Project**, import the repository. Framework preset: **Vite** (build `npm run build`, output `dist`).
3. **Environment Variables**:
   - `VITE_SUPABASE_URL` = `https://<project>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the **publishable** key (`sb_publishable_…`). Never put the secret / service_role key here.
4. Deploy. `vercel.json` already rewrites every path to `index.html` so page reloads work.

## Backend requirements (run once per Supabase project, in this order)

1. `Pegaway_admin_cms_1.sql` — admin read access, session review, daily/monthly recap RPCs, app settings, admin activity.
2. `Pegaway_admin_cms_2.sql` — employee list/update, schedules, shift times.
3. Edge Function `admin-users` (create accounts, set temporary passwords) with **Verify JWT ON**.

Earlier Pegaway SQL files (extra tables, WIB schedule fix, get_my_workday, break/clock-out fix, security exemptions) must already be applied.

## Who can sign in

Only accounts whose role is `admin` or `super_admin`. Employee accounts are refused with a message to use the app.
