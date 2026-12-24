begin;
-- Usa el mismo criterio de visibilidad y comparación que Descubrir.
create or replace function public.emprein_chat_people(search_name text, skip_rows integer default 0)
returns table(id uuid, name text, role text, location text)
language sql stable security definer set search_path='' as $$
    with query as (
        select btrim(regexp_replace(search_name,'[,[:space:]]+',' ','g')) as term
    )
    select p.id,p.name,p.role,p.location
    from public.emprein_profiles p
    join auth.users u on u.id=p.id
    cross join query q
    where (select auth.uid()) is not null and p.id <> (select auth.uid())
      and p.discoverable and u.email_confirmed_at is not null
      and char_length(q.term) between 2 and 100
      and public.emprein_has_words(p.name,q.term)
    order by (translate(lower(p.name),'áéíóúü','aeiouu')=translate(lower(q.term),'áéíóúü','aeiouu')) desc,
             lower(p.name),p.id
    limit 11 offset greatest(skip_rows,0);
$$;
revoke all on function public.emprein_chat_people(text,integer) from public,anon;
grant execute on function public.emprein_chat_people(text,integer) to authenticated;
commit;
