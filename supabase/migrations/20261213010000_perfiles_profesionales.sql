begin;
alter table public.emprein_profiles
    add column bio text not null default '' check (char_length(bio) <= 500),
    add column location text not null default '' check (char_length(location) <= 100),
    add column looking_for text not null default '' check (char_length(looking_for) <= 240),
    add column experience text not null default '' check (char_length(experience) <= 1500),
    add column education text not null default '' check (char_length(education) <= 1000),
    add column linkedin text not null default '' check (char_length(linkedin) <= 500 and
        (linkedin = '' or linkedin ~* '^https://([a-z0-9-]+[.])*linkedin[.]com/[^[:space:]]+$')),
    add column github text not null default '' check (char_length(github) <= 500 and
        (github = '' or github ~* '^https://(www[.])?github[.]com/[^[:space:]]+$')),
    add column portfolio text not null default '' check (char_length(portfolio) <= 500 and
        (portfolio = '' or portfolio ~* '^https://[^[:space:]]+$'));

grant update (bio, location, looking_for, experience, education, linkedin, github, portfolio)
on public.emprein_profiles to authenticated;

-- La versión anterior sigue funcionando hasta que se publique el nuevo sitio.
create function public.emprein_discover_v2(after_id uuid default null)
returns table (id uuid, name text, role text, idea text, skills text, bio text,
    location text, looking_for text, experience text, education text,
    linkedin text, github text, portfolio text)
language sql stable security definer set search_path = '' as $$
    select d.id, d.name, d.role, d.idea, d.skills, p.bio, p.location, p.looking_for,
           p.experience, p.education, p.linkedin, p.github, p.portfolio
    from public.emprein_discover(after_id) d
    join public.emprein_profiles p on p.id = d.id
    where auth.uid() is not null
    order by d.id;
$$;
revoke all on function public.emprein_discover_v2(uuid) from public, anon;
grant execute on function public.emprein_discover_v2(uuid) to authenticated;
commit;
