begin;
-- Vista privada del destinatario. Excluye perfiles ocultos y matches ya formados.
create function public.emprein_received_interests()
returns table (id uuid, name text, role text, idea text, skills text, bio text, location text,
    looking_for text, experience text, education text, linkedin text, github text, portfolio text)
language sql stable security definer set search_path = '' as $$
    select p.id, p.name, p.role, p.idea, p.skills, p.bio, p.location, p.looking_for,
           p.experience, p.education, p.linkedin, p.github, p.portfolio
    from public.emprein_interests i
    join public.emprein_profiles p on p.id = i.sender
    join auth.users u on u.id = p.id
    where i.recipient = (select auth.uid())
      and p.discoverable and u.email_confirmed_at is not null
      and not exists (
        select 1 from public.emprein_interests r
        where r.sender = i.recipient and r.recipient = i.sender
      )
    order by i.sent_at desc, i.sender;
$$;

-- Si se retiró el interés mientras la tarjeta estaba abierta, no iniciar uno nuevo.
create function public.emprein_accept_interest(peer uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
begin
    if me is null or peer is null or peer = me then raise exception 'invalid_interest'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        least(me, peer)::text || greatest(me, peer)::text, 0));
    if not exists (select 1 from public.emprein_interests where sender=peer and recipient=me)
        then return 'withdrawn'; end if;
    return public.emprein_interest(peer, true);
end;
$$;
revoke all on function public.emprein_received_interests(), public.emprein_accept_interest(uuid) from public, anon;
grant execute on function public.emprein_received_interests(), public.emprein_accept_interest(uuid) to authenticated;
commit;
