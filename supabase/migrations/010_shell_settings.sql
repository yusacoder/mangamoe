begin;
-- Atomic private setting mutation; preserves independently saved support/algorithm settings.
create function public.save_shell_config(p_config text,p_actor uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select from public.foundation where id and owner_id=p_actor) then raise exception 'forbidden';end if;
 if p_config is null or octet_length(p_config)>60000 or jsonb_typeof(p_config::jsonb)<>'object' then raise exception 'invalid shell configuration';end if;
 update public.settings set data=jsonb_set(jsonb_set(data,'{shellConfig}',to_jsonb(p_config),true),'{supportEmail}',to_jsonb(p_config::jsonb->>'supportEmail'),true) where id=true;
 if not found then raise exception 'missing settings';end if;
 insert into public.audit(actor,action,resource) values(p_actor,'shell_config','navbar_footer');
end $$;
-- Existing general settings writes now merge in the database, rather than reading a
-- previous snapshot and replacing the entire document. Dedicated keys need dedicated routes.
create function public.patch_site_settings(p_data jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if p_data is null or jsonb_typeof(p_data)<>'object' or p_data ?| array['shellConfig','supportConfig','supportEmail'] then raise exception 'invalid settings patch';end if;
 update public.settings set data=data||p_data where id=true;
 if not found then raise exception 'missing settings';end if;
end $$;
revoke execute on function public.save_shell_config(text,uuid),public.patch_site_settings(jsonb) from public,anon,authenticated;
grant execute on function public.save_shell_config(text,uuid),public.patch_site_settings(jsonb) to service_role;
commit;
