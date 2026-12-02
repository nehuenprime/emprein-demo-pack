begin;

create table public.emprein_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 1 and 100),
    role text not null default '' check (char_length(role) <= 100),
    idea text not null default '' check (char_length(idea) <= 2000)
);

alter table public.emprein_profiles enable row level security;
revoke all on public.emprein_profiles from public, anon, authenticated;
grant select on public.emprein_profiles to authenticated;
grant update (name, role, idea) on public.emprein_profiles to authenticated;

create policy "Leer mi perfil" on public.emprein_profiles for select to authenticated
    using (id = (select auth.uid()));
create policy "Editar mi perfil" on public.emprein_profiles for update to authenticated
    using (id = (select auth.uid())) with check (id = (select auth.uid()));

create function public.emprein_create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.emprein_profiles (id, name, role, idea)
    values (
        new.id,
        left(coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''),
                      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), 'Usuario de Emprein'), 100),
        left(coalesce(new.raw_user_meta_data->>'role', ''), 100),
        left(coalesce(new.raw_user_meta_data->>'idea', ''), 2000)
    );
    return new;
end;
$$;
revoke all on function public.emprein_create_profile() from public, anon, authenticated;

create trigger emprein_auth_profile_created after insert on auth.users
    for each row execute function public.emprein_create_profile();

insert into public.emprein_profiles (id, name)
select id, left(coalesce(nullif(btrim(raw_user_meta_data->>'name'), ''),
                         nullif(btrim(raw_user_meta_data->>'full_name'), ''), 'Usuario de Emprein'), 100)
from auth.users on conflict (id) do nothing;

create table public.emprein_messages (
    id bigint generated always as identity primary key,
    sender_id uuid not null default auth.uid() references public.emprein_profiles(id) on delete cascade,
    recipient_id uuid not null references public.emprein_profiles(id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 4000),
    created_at timestamptz not null default now(),
    check (sender_id <> recipient_id)
);

create index emprein_messages_sender_idx on public.emprein_messages (sender_id, recipient_id, id desc);
create index emprein_messages_recipient_idx on public.emprein_messages (recipient_id, sender_id, id desc);

alter table public.emprein_messages enable row level security;
revoke all on public.emprein_messages from public, anon, authenticated;
grant select on public.emprein_messages to authenticated;
grant insert (recipient_id, body) on public.emprein_messages to authenticated;

create policy "Leer mensajes propios" on public.emprein_messages for select to authenticated
    using ((select auth.uid()) in (sender_id, recipient_id));
create function public.emprein_can_contact(contact_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
    select auth.uid() is not null and contact_id <> auth.uid() and exists (
        select 1 from auth.users where id = contact_id and email_confirmed_at is not null
    );
$$;
revoke all on function public.emprein_can_contact(uuid) from public, anon, authenticated;
grant execute on function public.emprein_can_contact(uuid) to authenticated;

create policy "Enviar como mi cuenta" on public.emprein_messages for insert to authenticated
    with check (sender_id = (select auth.uid()) and public.emprein_can_contact(recipient_id));

create function public.emprein_contact(contact_id uuid)
returns table (id uuid, name text, role text)
language sql stable security definer set search_path = '' as $$
    select p.id, p.name, p.role from public.emprein_profiles p
    where p.id = contact_id and public.emprein_can_contact(contact_id);
$$;

create function public.emprein_inbox()
returns table (id uuid, name text, role text, body text, last_id bigint)
language sql stable security definer set search_path = '' as $$
    select p.id, p.name, p.role, latest.body, latest.message_id
    from (
        select distinct on (peer) peer, m.body, m.id as message_id
        from (
            select recipient_id as peer, emprein_messages.body, emprein_messages.id
            from public.emprein_messages where sender_id = (select auth.uid())
            union all
            select sender_id as peer, emprein_messages.body, emprein_messages.id
            from public.emprein_messages where recipient_id = (select auth.uid())
        ) m order by peer, m.id desc
    ) latest
    join public.emprein_profiles p on p.id = latest.peer
    order by latest.message_id desc;
$$;

revoke all on function public.emprein_contact(uuid), public.emprein_inbox() from public, anon, authenticated;
grant execute on function public.emprein_contact(uuid), public.emprein_inbox() to authenticated;

alter publication supabase_realtime add table public.emprein_messages;

commit;
