begin;
set local search_path=public,pg_temp;
set local lock_timeout='5s';
-- Presentation metadata only. Never read by identity(), desk permissions or RLS.
create table public.moe_team_roster (
 member uuid primary key references public.members on delete cascade,
 included boolean not null default true,
 hidden boolean not null default false,
 featured boolean not null default false,
 sort_order integer not null default 0 check(sort_order between -10000 and 10000),
 roles text[] not null default '{}' check(roles <@ array['comments','users','news','chapters','announcements']::text[]),
 joined_at timestamptz not null default now()
);
alter table public.moe_team_roster enable row level security;
revoke all on public.moe_team_roster from public,anon,authenticated;
grant select,insert,update on public.moe_team_roster to service_role;
create view public.moe_team_directory with(security_invoker=true) as
 select d.id,d.username,d.role,d.duties,d.profile,d.created_at,d.founder,d.banned,d.suspended,
 coalesce(r.included,cardinality(d.duties)>0) or d.founder as included,
 coalesce(r.hidden,false) and not d.founder as hidden,
 coalesce(r.featured,false) and not d.founder as featured,
 coalesce(r.sort_order,0) as sort_order,
 coalesce(r.roles,d.duties) as team_roles,
 coalesce(r.joined_at,(select min(a.granted_at) from public.user_admin_roles a where a.member=d.id and a.revoked is null and not a.paused and (a.expires is null or a.expires>now()))) as joined_at
 from public.desk_access d left join public.moe_team_roster r on r.member=d.id;
revoke all on public.moe_team_directory from public,anon,authenticated;
grant select on public.moe_team_directory to service_role;
create function public.moe_team_save(a uuid,t uuid,p jsonb) returns void
 language plpgsql security invoker set search_path=public,pg_temp as $$
 declare roles text[]; before_value jsonb; after_value jsonb;
 begin
 if not exists(select 1 from public.desk_access where id=a and founder and not banned and not suspended) then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.desk_access where id=t and not founder and role<>'Kurucu') then raise exception 'protected'; end if;
 select array(select distinct jsonb_array_elements_text(p->'roles')) into roles;
 if cardinality(roles)>5 or not roles <@ array['comments','users','news','chapters','announcements']::text[] then raise exception 'invalid';end if;
 if (p->>'included')::boolean and cardinality(roles)=0 then raise exception 'invalid';end if;
 select to_jsonb(r) into before_value from public.moe_team_roster r where member=t;
 insert into public.moe_team_roster(member,included,hidden,featured,sort_order,roles,joined_at)
 values(t,(p->>'included')::boolean,(p->>'hidden')::boolean,(p->>'featured')::boolean,(p->>'order')::integer,roles,
 coalesce((select joined_at from public.moe_team_directory where id=t),now()))
 on conflict(member) do update set included=excluded.included,hidden=excluded.hidden,featured=excluded.featured,sort_order=excluded.sort_order,roles=excluded.roles
 returning to_jsonb(moe_team_roster) into after_value;
 insert into public.admin_activity_logs(actor,role,kind,action,target,old_value,new_value,reason,success)
 values(a,'owner','staff','teamSave',t::text,before_value,after_value,'Ekip görünümü güncellendi',true);
 end;$$;
revoke all on function public.moe_team_save(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.moe_team_save(uuid,uuid,jsonb) to service_role;
commit;
