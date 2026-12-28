begin;
-- The old anonymized category counts are retained, but new collection is retired.
revoke execute on function public.count_support_unanswered(text) from public,anon,authenticated,service_role;
-- Keep the existing configuration key and atomically share the support address with
-- the global shell. The server validates categories, question links and IDs.
create or replace function public.save_support_config(p_config text) returns void
language plpgsql set search_path='' as $$
declare cfg jsonb := p_config::jsonb; email text := cfg->>'email';
begin
 if cfg->>'version' is distinct from '2' or email is null or lower(email) !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@mangamoe\.net$' then
  raise exception 'invalid support configuration';
 end if;
 update public.settings set data=data||jsonb_build_object('supportConfig',p_config,'supportEmail',email) where id=true;
end;
$$;
revoke execute on function public.save_support_config(text) from public,anon,authenticated;
grant execute on function public.save_support_config(text) to service_role;
commit;
