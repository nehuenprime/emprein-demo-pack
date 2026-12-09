begin;
alter table public.emprein_profiles
    add column discoverable boolean not null default false,
    add column skills text not null default '' check (char_length(skills) <= 240);
grant update (discoverable, skills) on public.emprein_profiles to authenticated;
create index emprein_discoverable_idx on public.emprein_profiles (id) where discoverable;

-- El directorio expone únicamente los campos que la persona acepta compartir.
create function public.emprein_discover(after_id uuid default null)
returns table (id uuid, name text, role text, idea text, skills text)
language sql stable security definer set search_path = '' as $$
    select p.id, p.name, p.role, p.idea, p.skills
    from public.emprein_profiles p
    join auth.users u on u.id = p.id
    where p.discoverable and p.id <> (select auth.uid())
      and u.email_confirmed_at is not null
      and (after_id is null or p.id > after_id)
    order by p.id limit 25;
$$;
revoke all on function public.emprein_discover(uuid) from public, anon;
grant execute on function public.emprein_discover(uuid) to authenticated;
commit;
