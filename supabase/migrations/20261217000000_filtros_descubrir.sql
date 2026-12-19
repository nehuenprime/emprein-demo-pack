begin;

-- Las palabras se buscan literalmente, incluso si contienen % o _.
create function public.emprein_has_words(content text, terms text)
returns boolean language sql immutable set search_path = '' as $$
    select not exists (
        select 1 from regexp_split_to_table(
            translate(lower(coalesce(terms,'')),'áéíóúüÁÉÍÓÚÜ','aeiouuaeiouu'), '[,[:space:]]+'
        ) as words(word)
        where word <> '' and strpos(
            translate(lower(coalesce(content,'')),'áéíóúüÁÉÍÓÚÜ','aeiouuaeiouu'), word
        ) = 0
    );
$$;
revoke all on function public.emprein_has_words(text,text) from public, anon, authenticated;

create function public.emprein_search_profiles(
    after_id uuid default null, keywords text default '', job text default '',
    place text default '', abilities text default '', seeking text default ''
)
returns table (id uuid, name text, role text, idea text, skills text, bio text,
    location text, looking_for text, experience text, education text,
    linkedin text, github text, portfolio text)
language sql stable security definer set search_path = '' as $$
    select p.id, p.name, p.role, p.idea, p.skills, p.bio, p.location, p.looking_for,
           p.experience, p.education, p.linkedin, p.github, p.portfolio
    from public.emprein_profiles p join auth.users u on u.id=p.id
    where (select auth.uid()) is not null and p.id <> (select auth.uid())
      and p.discoverable and u.email_confirmed_at is not null
      and (after_id is null or p.id > after_id)
      and (job='' or public.emprein_has_words(p.role,left(job,100)))
      and (place='' or public.emprein_has_words(p.location,left(place,100)))
      and (abilities='' or public.emprein_has_words(p.skills,left(abilities,120)))
      and (seeking='' or public.emprein_has_words(p.looking_for,left(seeking,120)))
      and (keywords='' or public.emprein_has_words(
          concat_ws(' ',p.name,p.role,p.idea,p.skills,p.bio,p.location,p.looking_for,
                    p.experience,p.education),left(keywords,120)))
    order by p.id limit 25;
$$;
revoke all on function public.emprein_search_profiles(uuid,text,text,text,text,text) from public, anon;
grant execute on function public.emprein_search_profiles(uuid,text,text,text,text,text) to authenticated;
commit;
