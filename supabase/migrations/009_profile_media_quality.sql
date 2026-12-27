begin;
-- Reuse the existing row lock and per-user URL check. Crop settings are
-- private strings in the existing profile JSON, not a new exposed table.
create function public.save_profile_media_v2(member_id uuid,image_kind text,new_url text,crop_settings jsonb)
returns text language plpgsql set search_path='' as $$
declare previous text;
begin
 if image_kind not in ('avatar','banner') then raise exception 'profile media'; end if;
 if new_url<>'' and (jsonb_typeof(crop_settings) is distinct from 'object' or length(crop_settings::text)>400) then raise exception 'crop'; end if;
 previous:=public.save_profile_image(member_id,image_kind,new_url);
 update public.members set profile=jsonb_set(profile,array[image_kind||'Crop'],to_jsonb(case when new_url='' then '' else crop_settings::text end),true)
 where id=member_id and not banned;
 return previous;
end $$;
revoke all on function public.save_profile_media_v2(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_profile_media_v2(uuid,text,text,jsonb) to service_role;
commit;
