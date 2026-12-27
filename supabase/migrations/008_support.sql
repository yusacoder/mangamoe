begin;
-- Only cumulative counts for a fixed list of broad categories, never message text,
-- email, user IDs or conversation histories. Kept at a maximum of 8 rows.
create table public.support_unanswered(category text primary key check(category in ('Hesap','Okuma','MAL','Yorumlar','Teknik','Gizlilik','İçerik','Diğer')),count bigint not null default 0 check(count>=0));
alter table public.support_unanswered enable row level security;
revoke all on public.support_unanswered from public,anon,authenticated;
grant select,insert,update on public.support_unanswered to service_role;
create function public.count_support_unanswered(p_category text) returns void language sql set search_path='' as $$
insert into public.support_unanswered(category,count) values(p_category,1)
on conflict(category) do update set count=public.support_unanswered.count+1;
$$;
-- Atomic patch of the support key, never overwrites unrelated configuration.
create function public.save_support_config(p_config text) returns void language sql set search_path='' as $$
update public.settings set data=jsonb_set(data,'{supportConfig}',to_jsonb(p_config),true) where id=true;
$$;
revoke execute on function public.count_support_unanswered(text),public.save_support_config(text) from public,anon,authenticated;
grant execute on function public.count_support_unanswered(text),public.save_support_config(text) to service_role;
commit;
