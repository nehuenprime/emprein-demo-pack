begin;

-- Un aviso por conversación y otro por vínculo. Un nuevo evento cambia el token
-- para que una lectura atrasada no marque como leída la actividad posterior.
create table public.emprein_notifications (
    id uuid primary key default gen_random_uuid(),
    recipient uuid not null references public.emprein_profiles(id) on delete cascade,
    actor uuid not null references public.emprein_profiles(id) on delete cascade,
    category text not null check (category in ('message','connection')),
    kind text not null check (kind in ('message','interest','match')),
    message_id bigint,
    event_token uuid not null default gen_random_uuid(),
    occurred_at timestamptz not null default clock_timestamp(),
    read_at timestamptz,
    unique(recipient,actor,category),
    check (recipient <> actor)
);
create index emprein_notification_feed on public.emprein_notifications(recipient,occurred_at desc);
alter table public.emprein_notifications enable row level security;
revoke all on public.emprein_notifications from public, anon, authenticated;
grant select on public.emprein_notifications to authenticated;
create policy "Ver mis avisos" on public.emprein_notifications for select to authenticated
    using (recipient = (select auth.uid()));

create function public.emprein_notify_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.emprein_notifications as n (recipient,actor,category,kind,message_id)
    values (new.recipient_id,new.sender_id,'message','message',new.id)
    on conflict (recipient,actor,category) do update
        set message_id=excluded.message_id, event_token=excluded.event_token,
            occurred_at=excluded.occurred_at, read_at=null
        where n.message_id < excluded.message_id;
    return new;
end;
$$;
create trigger emprein_message_notice after insert on public.emprein_messages
    for each row execute function public.emprein_notify_message();

create function public.emprein_notify_interest() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'DELETE' then
        delete from public.emprein_notifications where category='connection'
          and ((actor=old.sender and recipient=old.recipient)
            or (actor=old.recipient and recipient=old.sender));
        return old;
    end if;
    if exists(select 1 from public.emprein_interests
              where sender=new.recipient and recipient=new.sender) then
        insert into public.emprein_notifications (recipient,actor,category,kind)
        values (new.recipient,new.sender,'connection','match'),
               (new.sender,new.recipient,'connection','match')
        on conflict (recipient,actor,category) do update
            set kind='match', event_token=excluded.event_token,
                occurred_at=excluded.occurred_at, read_at=null;
    else
        insert into public.emprein_notifications (recipient,actor,category,kind)
        values (new.recipient,new.sender,'connection','interest');
    end if;
    return new;
end;
$$;
create trigger emprein_interest_notice after insert or delete on public.emprein_interests
    for each row execute function public.emprein_notify_interest();
revoke all on function public.emprein_notify_message(),public.emprein_notify_interest()
    from public, anon, authenticated;

create function public.emprein_notification_feed()
returns table (token uuid, actor uuid, name text, kind text, occurred_at timestamptz,
               unread boolean, message_id text)
language sql stable security definer set search_path = '' as $$
    select n.event_token, n.actor, p.name, n.kind, n.occurred_at, n.read_at is null, n.message_id::text
    from public.emprein_notifications n
    join public.emprein_profiles p on p.id=n.actor
    join auth.users u on u.id=n.actor
    where n.recipient=(select auth.uid()) and u.email_confirmed_at is not null
      and (n.kind <> 'interest' or p.discoverable)
    order by n.occurred_at desc,n.id;
$$;

create function public.emprein_read_notifications(tokens uuid[]) returns void
language sql security definer set search_path = '' as $$
    update public.emprein_notifications set read_at=clock_timestamp()
    where recipient=(select auth.uid()) and read_at is null and event_token=any(tokens);
$$;
revoke all on function public.emprein_notification_feed(),public.emprein_read_notifications(uuid[]) from public, anon;
grant execute on function public.emprein_notification_feed(),public.emprein_read_notifications(uuid[]) to authenticated;
alter publication supabase_realtime add table public.emprein_notifications;
commit;
