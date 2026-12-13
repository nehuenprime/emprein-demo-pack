begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('emprein-avatars', 'emprein-avatars', false, 1048576, array['image/jpeg']);

create schema if not exists emprein_private;
create function emprein_private.avatar_visible(path text) returns boolean
language sql stable security definer set search_path = '' as $$
    select auth.uid() is not null and exists (
        select 1 from public.emprein_profiles p
        join auth.users u on u.id = p.id
        where p.id = case when path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/avatar[.]jpg$'
                          then split_part(path, '/', 1)::uuid end
        and (p.id = auth.uid()
            or (p.discoverable and u.email_confirmed_at is not null)
            or exists (
                select 1 from public.emprein_messages m
                where (m.sender_id = p.id and m.recipient_id = auth.uid())
                   or (m.recipient_id = p.id and m.sender_id = auth.uid())
            ))
    );
$$;
revoke all on function emprein_private.avatar_visible(text) from public, anon;
grant usage on schema emprein_private to authenticated;
grant execute on function emprein_private.avatar_visible(text) to authenticated;

create policy "Emprein ver foto" on storage.objects for select to authenticated
using (bucket_id = 'emprein-avatars' and emprein_private.avatar_visible(name));

create policy "Emprein subir foto" on storage.objects for insert to authenticated
with check (bucket_id = 'emprein-avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "Emprein cambiar foto" on storage.objects for update to authenticated
using (bucket_id = 'emprein-avatars' and name = (select auth.uid())::text || '/avatar.jpg')
with check (bucket_id = 'emprein-avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "Emprein quitar foto" on storage.objects for delete to authenticated
using (bucket_id = 'emprein-avatars' and name = (select auth.uid())::text || '/avatar.jpg');
commit;
