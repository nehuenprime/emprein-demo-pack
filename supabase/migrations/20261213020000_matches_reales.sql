begin;

-- Una fila por interés enviado. El match existe si están las dos direcciones.
create table public.emprein_interests (
    sender uuid not null references public.emprein_profiles(id) on delete cascade,
    recipient uuid not null references public.emprein_profiles(id) on delete cascade,
    sent_at timestamptz not null default clock_timestamp(),
    primary key (sender, recipient),
    check (sender <> recipient)
);
create index emprein_interests_recipient_idx on public.emprein_interests(recipient);
alter table public.emprein_interests enable row level security;
revoke all on public.emprein_interests from public, anon, authenticated;

-- Serializar las dos direcciones evita duplicados y carreras entre enviar y quitar.
create function public.emprein_interest(peer uuid, interested boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
begin
    if me is null or peer is null or me = peer or interested is null then
        raise exception 'invalid_interest';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        least(me, peer)::text || greatest(me, peer)::text, 0));
    if not interested then
        delete from public.emprein_interests where sender = me and recipient = peer;
        -- No se permite borrar el interés ajeno sin una conexión propia.
        if found then
            delete from public.emprein_interests where sender = peer and recipient = me;
        end if;
        return 'removed';
    end if;
    if not exists (select 1 from public.emprein_profiles p join auth.users u on u.id=p.id
                   where p.id=me and p.discoverable and u.email_confirmed_at is not null) then
        return 'publish';
    end if;
    if not exists (select 1 from public.emprein_profiles p join auth.users u on u.id=p.id
                   where p.id=peer and p.discoverable and u.email_confirmed_at is not null) then
        return 'unavailable';
    end if;
    insert into public.emprein_interests(sender, recipient) values (me, peer)
        on conflict do nothing;
    if exists (select 1 from public.emprein_interests where sender=peer and recipient=me) then
        return 'matched';
    end if;
    return 'pending';
end;
$$;

-- Solo devolvemos intereses propios. El correo y los intereses entrantes quedan privados.
create function public.emprein_connections()
returns table (id uuid, name text, role text, idea text, location text, matched_at timestamptz, contacted boolean)
language sql stable security definer set search_path = '' as $$
    select p.id, p.name, p.role,
        case when p.discoverable then p.idea else '' end,
        case when p.discoverable then p.location else '' end,
        case when b.sender is not null then greatest(a.sent_at, b.sent_at) end,
        exists (select 1 from public.emprein_messages m
            where (m.sender_id=a.sender and m.recipient_id=a.recipient)
               or (m.sender_id=a.recipient and m.recipient_id=a.sender))
    from public.emprein_interests a
    left join public.emprein_interests b on b.sender=a.recipient and b.recipient=a.sender
    join public.emprein_profiles p on p.id=a.recipient
    join auth.users u on u.id=p.id
    where a.sender=(select auth.uid()) and u.email_confirmed_at is not null
    order by 6 desc nulls last, a.sent_at desc;
$$;
revoke all on function public.emprein_interest(uuid,boolean), public.emprein_connections() from public, anon;
grant execute on function public.emprein_interest(uuid,boolean), public.emprein_connections() to authenticated;
commit;
