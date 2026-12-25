-- Lets FOF Music for iPhone and Mac send problem reports without a FOF account (ui/src/lib/report.ts).
-- Only adds short notes to app_reports: nothing else can be read or changed. Run once in Supabase ->
-- SQL Editor (safe to run again). To undo: drop policy "FOF apps add reports" on public.app_reports;

drop policy if exists "FOF apps add reports" on public.app_reports;
create policy "FOF apps add reports" on public.app_reports for insert to anon
  with check (
    platform in ('fof-iphone', 'fof-mac')
    and kind in ('crash', 'hang', 'promise', 'playback', 'skipped', 'other')
    and length(message) <= 1500 and length(detail) <= 1500 and length(sig) <= 200
    and length(route) <= 60 and length(version) <= 12 and length(ua) <= 160
    and created_at > now() - interval '5 minutes' and created_at < now() + interval '5 minutes'
  );
grant insert on public.app_reports to anon;

-- At most 200 notes an hour from these apps, so nobody can flood the table.
create or replace function public.app_reports_limit() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.platform in ('fof-iphone', 'fof-mac') and
     (select count(*) from public.app_reports
       where platform in ('fof-iphone', 'fof-mac') and created_at > now() - interval '1 hour') >= 200 then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists app_reports_limit on public.app_reports;
create trigger app_reports_limit before insert on public.app_reports
  for each row execute function public.app_reports_limit();
