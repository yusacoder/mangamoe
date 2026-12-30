-- Install only after the V2 handler is live. The token expires in two minutes and is consumed once.
begin;
create extension if not exists pg_net with schema extensions;
create or replace function public.moe_dispatch() returns void language plpgsql set search_path='' as $$
declare t uuid:=gen_random_uuid();
begin
 delete from public.moe_ticks where expires<=now();
 if not exists(select from public.moe_sources s where s.enabled and (s.due<=now()
 or exists(select from public.moe_jobs j where j.source=s.id and j.state in ('running','waiting') and j.due<=now()))) then return; end if;
 if exists(select from public.moe_ticks) then return; end if;
 insert into public.moe_ticks values(t,now()+interval '2 minutes');
 perform net.http_get(url:='https://www.mangamoe.net/api/engine/tick',headers:=jsonb_build_object('x-moe-tick',t),timeout_milliseconds:=120000);
end $$;
revoke all on function public.moe_dispatch() from public,anon,authenticated,service_role;
select cron.schedule('moe-v2-due','* * * * *','select public.moe_dispatch()');
commit;
select jobname,active,schedule from cron.job where jobname='moe-v2-due';
