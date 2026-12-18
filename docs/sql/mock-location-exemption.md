# Mock location exemption (fake GPS) — manage with SQL

By default the Pegaway app blocks attendance when a fake GPS / mock location app is on.
Some accounts (for example a supervisor or a test account) can be exempted. The CMS no
longer shows this list, so exemptions are managed in **Supabase › SQL Editor**.

- The **super admin** account is always exempt. It needs no row.
- An exempt account is **not blocked**, but every attempt is **still logged** in CMS ›
  Security (shown as "Allowed (exempt)").
- After a change, ask the employee to **close and reopen the app** so it reloads the setting.

Replace `employee@example.com` with the account's sign-in email.

## 1. See who is exempt

```sql
select p.full_name, p.employee_code, u.email, e.note, e.updated_at
from public.employee_security_exemptions e
join public.profiles p on p.id = e.employee_id
join auth.users u on u.id = e.employee_id
where e.allow_mock_location
order by p.full_name;
```

## 2. Allow mock location for an account

```sql
insert into public.employee_security_exemptions (employee_id, allow_mock_location, note)
select id, true, 'Why this account is exempt'
from auth.users
where email = 'employee@example.com'
on conflict (employee_id) do update
  set allow_mock_location = true,
      note = excluded.note,
      updated_at = now();
```

If the result says `INSERT 0 0`, no account has that email: check the spelling.

## 3. Remove the exemption

```sql
update public.employee_security_exemptions
set allow_mock_location = false,
    note = null,
    updated_at = now()
where employee_id = (select id from auth.users where email = 'employee@example.com');
```

## 4. Check one account

```sql
select u.email, coalesce(e.allow_mock_location, false) as allow_mock_location, e.note, e.updated_at
from auth.users u
left join public.employee_security_exemptions e on e.employee_id = u.id
where u.email = 'employee@example.com';
```
