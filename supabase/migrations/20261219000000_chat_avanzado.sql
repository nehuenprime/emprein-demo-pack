begin;
alter table public.emprein_messages
  add column media_type text,
  add column deleted_at timestamptz;

-- Los adjuntos nunca viajan con la lista de mensajes ni por Realtime.
create table public.emprein_chat_files (
  message_id bigint primary key references public.emprein_messages on delete cascade,
  payload bytea not null check (octet_length(payload) between 1 and 3145728)
);
create table public.emprein_chat_presence (
  account uuid primary key references public.emprein_profiles on delete cascade,
  visible boolean not null default false,
  pulse timestamptz,
  writing_to uuid,
  writing_until timestamptz
);
alter table public.emprein_chat_files enable row level security;
alter table public.emprein_chat_presence enable row level security;
revoke all on public.emprein_chat_files, public.emprein_chat_presence from public, anon, authenticated;

create function public.emprein_send_file(peer uuid, mime text, content text, caption text default '')
returns void language plpgsql security definer set search_path='' as $$
declare mid bigint; bytes bytea;
begin
  if not public.emprein_can_contact(peer) or mime is null or mime not in
    ('image/jpeg','audio/mp4','audio/webm','audio/ogg') or length(content)>4194304
    then raise exception 'Adjunto inválido'; end if;
  bytes := decode(content,'base64');
  if not (case mime
    when 'image/jpeg' then substring(bytes from 1 for 3)=decode('ffd8ff','hex')
    when 'audio/webm' then substring(bytes from 1 for 4)=decode('1a45dfa3','hex')
    when 'audio/ogg' then substring(bytes from 1 for 4)=decode('4f676753','hex')
    when 'audio/mp4' then substring(bytes from 5 for 4)=decode('66747970','hex')
  end) then raise exception 'Formato inválido'; end if;
  insert into public.emprein_messages(sender_id,recipient_id,body,media_type)
    values(auth.uid(),peer,coalesce(nullif(btrim(caption),''),case when mime='image/jpeg' then 'Imagen' else 'Nota de voz' end),mime)
    returning id into mid;
  insert into public.emprein_chat_files values(mid,bytes);
end $$;

create function public.emprein_chat_file(mid bigint) returns text
language sql stable security definer set search_path='' as $$
  select encode(f.payload,'base64') from public.emprein_chat_files f
  join public.emprein_messages m on m.id=f.message_id
  where f.message_id=mid and m.deleted_at is null and auth.uid() in (m.sender_id,m.recipient_id);
$$;

-- Recordar hasta dónde se leyó para no perder avisos anteriores al retirar el último mensaje.
alter table public.emprein_notifications add column read_through bigint;
update public.emprein_notifications set read_through=case when read_at is null then message_id-1 else message_id end
where kind='message';
create function public.emprein_chat_read_marker() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.kind='message' and new.read_at is not null then new.read_through:=new.message_id; end if;
  return new;
end $$;
create trigger emprein_chat_read before update of read_at on public.emprein_notifications
  for each row execute function public.emprein_chat_read_marker();

create function public.emprein_remove_message(mid bigint) returns void
language plpgsql security definer set search_path='' as $$
declare peer uuid; previous public.emprein_messages%rowtype; marker bigint;
begin
  update public.emprein_messages set deleted_at=now(),body='Mensaje eliminado',media_type=null
    where id=mid and sender_id=auth.uid() and deleted_at is null returning recipient_id into peer;
  if not found then raise exception 'No se pudo eliminar'; end if;
  delete from public.emprein_chat_files where message_id=mid;
  select read_through into marker from public.emprein_notifications
    where actor=auth.uid() and recipient=peer and category='message' and message_id=mid for update;
  if found then
    select * into previous from public.emprein_messages where sender_id=auth.uid() and recipient_id=peer
      and id<mid and deleted_at is null order by id desc limit 1;
    if previous.id is not null and previous.id>coalesce(marker,0) then
      update public.emprein_notifications set event_token=gen_random_uuid(),message_id=previous.id,
        occurred_at=previous.created_at where message_id=mid and category='message';
    else
      delete from public.emprein_notifications where message_id=mid and category='message';
    end if;
  end if;
end $$;

-- Solo comparten presencia quienes la activan, con personas a las que ya escribieron.
create function public.emprein_activity(show_online boolean default null, writing uuid default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); enabled boolean;
begin
  if me is null then return false; end if;
  if show_online is not null then
    insert into public.emprein_chat_presence(account,visible) values(me,show_online)
    on conflict(account) do update set visible=excluded.visible,pulse=null,writing_to=null,writing_until=null;
  end if;
  update public.emprein_chat_presence set pulse=now(),
    writing_to=coalesce(writing,writing_to),
    writing_until=case when writing is not null then now()+interval '6 seconds' else writing_until end
    where account=me and visible returning visible into enabled;
  return coalesce(enabled,false);
end $$;
create function public.emprein_peer_status(peer uuid) returns text
language sql stable security definer set search_path='' as $$
  select case when p.writing_to=auth.uid() and p.writing_until>now() then 'typing' else 'online' end
  from public.emprein_chat_presence p where account=peer and visible and pulse>now()-interval '45 seconds'
  and exists(select 1 from public.emprein_messages m where m.sender_id=peer and m.recipient_id=auth.uid() and deleted_at is null);
$$;
revoke all on function public.emprein_chat_read_marker(), public.emprein_send_file(uuid,text,text,text),
 public.emprein_chat_file(bigint),public.emprein_remove_message(bigint),public.emprein_activity(boolean,uuid),
 public.emprein_peer_status(uuid) from public,anon,authenticated;
grant execute on function public.emprein_send_file(uuid,text,text,text),public.emprein_chat_file(bigint),
 public.emprein_remove_message(bigint),public.emprein_activity(boolean,uuid),public.emprein_peer_status(uuid) to authenticated;
commit;
