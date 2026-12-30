begin;
-- Username identity is a display handle; the existing UUID and founder
-- singleton stay authoritative. This transaction also blocks concurrent signup.
lock table public.members in access exclusive mode;
create function public.normalize_member_username(p text) returns text
language sql immutable strict set search_path='' as $$
 select translate(regexp_replace(normalize(btrim(p, E' \t\n\r'), NFKD), U&'[\0300-\036f]', '', 'g'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZı', 'abcdefghijklmnopqrstuvwxyzi')
$$;
revoke all on function public.normalize_member_username(text) from public,anon,authenticated;
grant execute on function public.normalize_member_username(text) to service_role;

create table public.username_history(
 old_username text primary key check(old_username ~ '^[A-Za-z0-9_]{3,30}$'),
 member uuid references public.members(id) on delete set null,
 changed_at timestamptz not null default now()
);
create index username_history_folded on public.username_history(lower(old_username));
create index username_history_member_recent on public.username_history(member,changed_at desc);
alter table public.username_history enable row level security;
revoke all on public.username_history from public,anon,authenticated;
grant select on public.username_history to service_role;

-- Existing lower(username) unique index makes collisions impossible in a
-- healthy database. Make a deterministic plan even if a legacy import omitted it.
-- Exact lower spellings win ties, except that the verified founder always gets yusha.
create temp table moe_username_plan (
 id uuid primary key, old_name text not null, wanted text not null,
 final_name text, is_owner boolean not null, created_at timestamptz
) on commit drop;
insert into moe_username_plan
select m.id,m.username,case when m.id=f.owner_id then 'yusha' else public.normalize_member_username(m.username) end,
 null,coalesce(m.id=f.owner_id,false),m.created_at
from public.members m left join public.foundation f on true;
do $$
declare r record; base text; candidate text; suffix text; n integer;
begin
 for r in select * from moe_username_plan order by is_owner desc,(old_name=wanted) desc,created_at nulls last,id loop
  base:=r.wanted;
  candidate:=base;
  if (candidate='yusha' and not r.is_owner) or exists(select 1 from moe_username_plan where final_name=candidate) then
   n:=2;
   loop
    suffix:='_'||n::text;
    candidate:=left(base,30-length(suffix))||suffix;
    exit when not exists(select 1 from moe_username_plan where final_name=candidate or wanted=candidate);
    n:=n+1;
   end loop;
  end if;
  update moe_username_plan set final_name=candidate where id=r.id;
 end loop;
end $$;

-- Only the former guard hardcoded uppercase Yusha. The replacement is
-- installed and re-enabled before releasing the exclusive transaction lock.
alter table public.members disable trigger guard;
-- Temporary disjoint handles avoid exact unique-index conflicts when old
-- accounts contain case-colliding legacy spellings. Never expose them.
do $$
declare r record; candidate text;
begin
 for r in select * from moe_username_plan where old_name<>final_name loop
  loop
   candidate:='u_tmp_'||left(replace(gen_random_uuid()::text,'-',''),24);
   exit when not exists(select 1 from public.members where lower(username)=candidate)
     and not exists(select 1 from moe_username_plan where final_name=candidate or lower(old_name)=candidate);
  end loop;
  update public.members set username=candidate where id=r.id;
 end loop;
end $$;
update public.members m set username=p.final_name from moe_username_plan p
where m.id=p.id and m.username<>p.final_name;
insert into public.username_history(old_username,member)
select old_name,id from moe_username_plan where old_name<>final_name;
insert into public.alerts(member,body,event)
select id, 'Kullanıcı adın küçük harf standardına güncellendi: @'||final_name||'. Eski profil bağlantın korunuyor.', 'username-lowercase-20261230'
from moe_username_plan where old_name<>final_name on conflict(member,event) do nothing;
alter table public.members add constraint members_lowercase_username
 check(username ~ '^[a-z0-9_]{3,30}$');
create unique index if not exists usernames on public.members(lower(username));

create or replace function public.guard_member() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_uuid uuid; naming boolean;
begin
 select owner_id into owner_uuid from public.foundation;
 if tg_op='DELETE' then
  if old.id=owner_uuid then raise exception 'protected'; end if;
  return old;
 end if;
 new.username:=public.normalize_member_username(new.username);
 if new.username !~ '^[a-z0-9_]{3,30}$' then raise exception 'invalid username'; end if;
 if new.id=owner_uuid then
  if new.role<>'Kurucu' or new.banned or new.username<>'yusha' then raise exception 'protected'; end if;
 elsif new.username='yusha' or new.role='Kurucu' then raise exception 'reserved'; end if;
 naming:=tg_op='INSERT';
 if tg_op='UPDATE' then naming:=old.username is distinct from new.username; end if;
 if naming then
  -- Serialize aliases and new aliases with signup and other handle changes.
  perform pg_advisory_xact_lock(54321,620);
  if exists(select 1 from public.username_history where lower(old_username)=new.username and member is distinct from new.id) then
   raise exception 'username reserved' using errcode='23505';
  end if;
  if tg_op='UPDATE' then
   insert into public.username_history(old_username,member) values(old.username,old.id) on conflict(old_username) do nothing;
  end if;
 end if;
 return new;
end $$;
alter table public.members enable trigger guard;

create or replace function public.register_member() returns trigger language plpgsql security definer set search_path='' as $$
declare candidate text; base text; suffix text; n int:=1; is_external boolean;
begin
 candidate:=public.normalize_member_username(new.raw_user_meta_data->>'username');
 -- OAuth providers have not passed our username-choice form. A supplied
 -- display handle can collide with an existing or historic handle. Use the
 -- immutable new account's UUID fallback instead of refusing that OAuth login.
 is_external:=coalesce(to_jsonb(new)->'raw_app_meta_data'->>'provider','email') not in ('email','phone');
 if is_external then
  perform pg_advisory_xact_lock(54321,620);
  if candidate is null or candidate!~'^[a-z0-9_]{3,30}$' or candidate='yusha'
     or exists(select 1 from public.members where username=candidate)
     or exists(select 1 from public.username_history where lower(old_username)=candidate)
  then candidate:=null;end if;
 end if;
 if candidate is null or candidate='' then
  base:='u_'||left(replace(new.id::text,'-',''),20);
  candidate:=base;
  perform pg_advisory_xact_lock(54321,620);
  while exists(select 1 from public.members where username=candidate) or exists(select 1 from public.username_history where lower(old_username)=candidate) loop
   n:=n+1;
   suffix:='_'||n::text;
   candidate:=left(base,30-length(suffix))||suffix;
  end loop;
 end if;
 insert into public.members(id,username) values(new.id,candidate);
 return new;
end $$;

create or replace function public.claim_founder(verified_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from auth.users where id=verified_id and email_confirmed_at is not null) then raise exception 'verified UUID required'; end if;
 insert into public.foundation(owner_id) values(verified_id);
 update public.members set username='yusha',role='Kurucu',banned=false where id=verified_id;
 if not found then raise exception 'missing member';end if;
end $$;

-- Alias resolution is service-only; exact names and exact old spellings precede
-- normalized fallback. Ambiguous folded historical aliases do not leak identity.
create function public.resolve_member_username(p_name text) returns text language plpgsql stable set search_path='' as $$
declare result text; folded text;
begin
 if p_name is null or char_length(p_name)>100 then return null; end if;
 folded:=public.normalize_member_username(p_name);
 if folded!~'^[a-z0-9_]{3,30}$' then return null; end if;
 select m.username into result from public.desk_access m where m.username=p_name and not m.banned and not m.suspended;
 if found then return result; end if;
 -- A historical spelling is reserved even when its previous owner no longer
 -- has an accessible account. Never fall through to some other user's profile.
 select m.username into result from public.username_history h left join public.desk_access m
   on m.id=h.member and not m.banned and not m.suspended where h.old_username=p_name;
 if found then return result; end if;
 select m.username into result from public.desk_access m where m.username=folded and not m.banned and not m.suspended;
 if found then return result; end if;
 select case when count(distinct h.member)=1 and bool_and(h.member is not null) then min(m.username) else null end
 into result from public.username_history h left join public.desk_access m on m.id=h.member and not m.banned and not m.suspended
 where lower(h.old_username)=folded;
 return result;
end $$;

create function public.save_member_username(p_member uuid,p_name text) returns text language plpgsql set search_path='' as $$
declare prior text; desired text; changed text;
begin
 desired:=public.normalize_member_username(p_name);
 if desired is null or desired !~ '^[a-z0-9_]{3,30}$' then raise exception 'invalid username';end if;
 select m.username into prior from public.desk_access m where m.id=p_member and not m.banned and not m.suspended and not m.founder and not ('profile'=any(m.limits));
 if prior is null then raise exception 'forbidden';end if;
 if prior=desired then return prior;end if;
 -- Lock before checking history and writing, so simultaneous submissions
 -- cannot bypass the one-change-per-day anti-squatting safeguard.
 perform pg_advisory_xact_lock(54321,620);
 select m.username into prior from public.desk_access m where m.id=p_member and not m.banned and not m.suspended and not m.founder and not ('profile'=any(m.limits));
 if prior is null then raise exception 'forbidden';end if;
 if prior=desired then return prior;end if;
 if exists(select 1 from public.username_history where member=p_member and old_username ~ '^[a-z0-9_]{3,30}$' and changed_at>now()-interval '1 day') then raise exception 'rate';end if;
 update public.members set username=desired where id=p_member returning username into changed;
 return changed;
end $$;
revoke all on function public.resolve_member_username(text),public.save_member_username(uuid,text) from public,anon,authenticated;
grant execute on function public.resolve_member_username(text),public.save_member_username(uuid,text) to service_role;
commit;
