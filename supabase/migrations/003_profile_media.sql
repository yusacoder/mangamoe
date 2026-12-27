begin;

-- Allow only service-generated signed uploads; no public object access.
-- Existing object/user data are never overwritten by this migration.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('avatars','avatars',false,5242880,array['image/jpeg','image/png','image/webp']),
 ('profile-banners','profile-banners',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;

-- The private buckets are read by an authorized application proxy. Explicitly
-- prevent generic policies in storage.objects from exposing these new buckets.
create policy moe_profile_objects_private on storage.objects
 as restrictive for all to anon,authenticated
 using (bucket_id not in ('avatars','profile-banners'))
 with check (bucket_id not in ('avatars','profile-banners'));

create function public.save_profile_details(member_id uuid, changes jsonb)
returns boolean language plpgsql set search_path='' as $$
declare allowed jsonb;
begin
 if jsonb_typeof(changes) <> 'object' then raise exception 'profile data'; end if;
 select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into allowed
 from jsonb_each(changes) where key in ('bio','social','private','frame','bannerItem')
   and jsonb_typeof(value)='string';
 update public.members set profile=profile||allowed
 where id=member_id and not banned;
 return found;
end $$;

-- A fresh object uses a random immutable filename. This row lock returns the
-- actual preceding URL under concurrent uploads, so only obsolete own objects
-- are removed after commit. Private/external existing URLs remain unchanged
-- until the member explicitly saves or removes their photo.
create function public.save_profile_image(member_id uuid, image_kind text, new_url text)
returns text language plpgsql set search_path='' as $$
declare previous text;
begin
 if image_kind not in ('avatar','banner') or new_url is null then raise exception 'profile media'; end if;
 if new_url <> '' and new_url !~ ('^/api/profile-media/'||member_id::text||'/'||image_kind||'/[0-9a-f-]{36}\.webp$') then
   raise exception 'profile path';
 end if;
 select coalesce(profile->>image_kind,'') into previous from public.members
 where id=member_id and not banned for update;
 if not found then raise exception 'member unavailable'; end if;
 update public.members set profile=jsonb_set(profile,array[image_kind],to_jsonb(new_url),true)
 where id=member_id;
 return previous;
end $$;
revoke all on function public.save_profile_details(uuid,jsonb), public.save_profile_image(uuid,text,text)
 from public,anon,authenticated;
grant execute on function public.save_profile_details(uuid,jsonb), public.save_profile_image(uuid,text,text)
 to service_role;
create function public.profile_read_stats(member_id uuid) returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object(
 'manga',(select count(distinct c.book) from public.progress p join public.chapters c on c.id=p.chapter where p.member=member_id),
 'chapters',(select count(*) from public.progress p where p.member=member_id),
 'completed',(select count(*) from public.shelf s where s.member=member_id and s.status='Tamamladım'),
 'favorites',(select count(*) from public.shelf s where s.member=member_id and s.status='Favorilerim')
);
$$;
revoke all on function public.profile_read_stats(uuid) from public,anon,authenticated;
grant execute on function public.profile_read_stats(uuid) to service_role;
commit;
