begin;
-- Derived HMAC actor key only; no IP, email, raw tokens, or page-level event log.
create table public.algorithm_reading_hour (
 actor text not null check(actor ~ '^[a-f0-9]{64}$'),
 signed_in boolean not null,
 book text not null references public.items(id) on delete cascade,
 chapter uuid not null references public.chapters(id) on delete cascade,
 hour timestamptz not null,
 active_seconds int not null default 0 check(active_seconds between 0 and 3600),
 seen int not null default 0 check(seen between 0 and 500),
 opened boolean not null default false,
 completed boolean not null default false,
 last_at timestamptz not null,
 primary key(actor,chapter,hour)
);
create index algorithm_reading_window on public.algorithm_reading_hour(hour,book);
create index algorithm_reading_actor on public.algorithm_reading_hour(actor,last_at desc);
create table public.algorithm_favorite_hour (
 actor text not null check(actor ~ '^[a-f0-9]{64}$'), book text not null references public.items(id) on delete cascade,
 hour timestamptz not null, added boolean not null default false, removed boolean not null default false,
 primary key(actor,book,hour)
);
create index algorithm_favorite_window on public.algorithm_favorite_hour(hour,book);
-- Keep existing lifetime visitor counts. Timestamp only genuinely new events; do not backfill invented times.
alter table public.visits add column if not exists visited_at timestamptz;
alter table public.visits alter column visited_at set default now();
create index if not exists visits_recent on public.visits(day,item);
create function public.record_reading(p_actor text,p_signed boolean,p_book text,p_chapter uuid,p_seconds int,p_seen int,p_opened boolean)
returns boolean language plpgsql set search_path='' as $$
declare
 stamp timestamptz:=clock_timestamp(); bucket timestamptz; previous timestamptz;
 panels int; delta int; elapsed int; prior_seconds int;
begin
 if p_actor !~ '^[a-f0-9]{64}$' or p_signed is null or p_seconds not between 0 and 45 or p_seen not between 0 and 500 then raise exception 'bad-reading';end if;
 if not exists(select 1 from public.chapters c join public.items i on i.id=c.book
   where c.id=p_chapter and c.book=p_book and i.kind='manga' and i.publish_at<=stamp and c.publish_at<=stamp) then raise exception 'unpublished';end if;
 select count(*) into panels from public.pages where chapter=p_chapter;
 if panels<1 or p_seen>panels then raise exception 'invalid-page-count';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor,1837));
 bucket:=date_trunc('hour',stamp);
 select max(last_at) into previous from public.algorithm_reading_hour where actor=p_actor;
 elapsed:=case when previous is null then 0 else greatest(0,least(45,floor(extract(epoch from stamp-previous))::int)) end;
 delta:=least(p_seconds,elapsed);
 -- No first-request duration and no multi-tab excess: only actual time since the
 -- prior server event may be attributed to this actor across chapter tabs.
 select coalesce(sum(active_seconds),0)::int into prior_seconds from public.algorithm_reading_hour
 where actor=p_actor and chapter=p_chapter and hour>=date_trunc('day',stamp);
 insert into public.algorithm_reading_hour(actor,signed_in,book,chapter,hour,active_seconds,seen,opened,completed,last_at)
 values(p_actor,p_signed,p_book,p_chapter,bucket,delta,p_seen,p_opened,
   p_seen=panels and prior_seconds+delta>=greatest(8,least(60,panels*2)),stamp)
 on conflict(actor,chapter,hour) do update set active_seconds=least(3600,public.algorithm_reading_hour.active_seconds+excluded.active_seconds),
 seen=greatest(public.algorithm_reading_hour.seen,excluded.seen),opened=public.algorithm_reading_hour.opened or excluded.opened,
 completed=public.algorithm_reading_hour.completed or excluded.completed,last_at=excluded.last_at;
 perform public.maybe_clean_algorithm_history();
 return true;
end $$;
create function public.save_algorithm_shelf(p_member uuid,p_actor text,p_book text,p_status text)
returns boolean language plpgsql set search_path='' as $$
declare old_status text;bucket timestamptz:=date_trunc('hour',now());
begin
 if p_actor !~ '^[a-f0-9]{64}$' or (p_status is not null and p_status not in ('Okuyorum','Okuyacağım','Tamamladım','Yarıda Bıraktım','Beklemeye Aldım','Favorilerim')) then raise exception 'invalid-shelf';end if;
 if not exists(select 1 from public.members where id=p_member and not banned)
 or not exists(select 1 from public.items where id=p_book and kind='manga' and publish_at<=now()) then raise exception 'forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor||p_book,1840));
 select status into old_status from public.shelf where member=p_member and book=p_book;
 insert into public.shelf(member,book,status) values(p_member,p_book,p_status)
 on conflict(member,book) do update set status=excluded.status;
 if (p_status='Favorilerim') is distinct from (old_status='Favorilerim') and
   (p_status='Favorilerim' or old_status='Favorilerim') then
 insert into public.algorithm_favorite_hour(actor,book,hour,added,removed)
 values(p_actor,p_book,bucket,coalesce(p_status='Favorilerim',false),coalesce(old_status='Favorilerim',false))
 on conflict(actor,book,hour) do update set added=public.algorithm_favorite_hour.added or excluded.added,
 removed=public.algorithm_favorite_hour.removed or excluded.removed;
 end if;
 perform public.maybe_clean_algorithm_history();
 return true;
end $$;
-- Aggregate only, three windows: popularity; latest 24/48 hours; immediately preceding equal window.
-- Hourly buckets mean at most one-hour edge granularity; prior visit-only history
-- is used for the daily popularity window, but no invented historical trend times.
create function public.algorithm_summary(p_hours int,p_days int)
returns table(book text,popular jsonb,recent jsonb,previous jsonb)
language sql stable set search_path='' as $$
 with windows as (
  select 0 w,now()-make_interval(days=>least(30,greatest(7,p_days))) as start_at,now() as end_at union all
  select 1,now()-make_interval(hours=>case when p_hours=24 then 24 else 48 end),now() union all
  select 2,now()-make_interval(hours=>case when p_hours=24 then 48 else 96 end),now()-make_interval(hours=>case when p_hours=24 then 24 else 48 end)
 ), reading as (
  select w.w,e.book,count(distinct e.actor) filter(where e.signed_in and e.active_seconds>0)::int readers,
   count(distinct e.actor) filter(where not e.signed_in and e.active_seconds>0)::int guest_reader_days,
   count(distinct (e.actor,e.chapter)) filter(where e.opened or e.active_seconds>0)::int opened,
   count(distinct (e.actor,e.chapter)) filter(where e.completed)::int completed,
   coalesce(sum(e.active_seconds),0)::bigint seconds
  from windows w join public.algorithm_reading_hour e on e.hour>=date_trunc('hour',w.start_at) and e.hour<date_trunc('hour',w.end_at)+case when w.w=2 then interval '0 hours' else interval '1 hour' end
  group by w.w,e.book
 ), new_readers as (
  select r.book,count(distinct r.actor)::int n from public.algorithm_reading_hour r
  where r.signed_in and r.active_seconds>0 and r.hour>=date_trunc('hour',now()-make_interval(hours=>case when p_hours=24 then 24 else 48 end))
   and not exists(select 1 from public.algorithm_reading_hour old where old.actor=r.actor and old.book=r.book and old.active_seconds>0 and old.hour<date_trunc('hour',now()-make_interval(hours=>case when p_hours=24 then 24 else 48 end)))
  group by r.book
 ), favorites as (
  select w.w,f.book,greatest(0,count(distinct f.actor) filter(where f.added)-count(distinct f.actor) filter(where f.removed))::int favorites
  from windows w join public.algorithm_favorite_hour f on f.hour>=date_trunc('hour',w.start_at) and f.hour<date_trunc('hour',w.end_at)+case when w.w=2 then interval '0 hours' else interval '1 hour' end group by w.w,f.book
 ), visits as (
  select w.w,v.item book,count(*)::int views from windows w join public.visits v
  on (v.visited_at>=w.start_at and v.visited_at<w.end_at) or
   (w.w=0 and v.visited_at is null and v.day>=w.start_at::date and v.day<=w.end_at::date)
  group by w.w,v.item
 ), community_events as (
  select w.w,r.book,r.member,1::int n from windows w join public.manga_reviews r on (r.created_at>=w.start_at and r.created_at<w.end_at or r.updated_at>=w.start_at and r.updated_at<w.end_at)
   join public.members m on m.id=r.member and not m.banned where not r.hidden
  union all
  select w.w,c.book,r.member,1::int n from windows w join public.chapter_comments r on r.created_at>=w.start_at and r.created_at<w.end_at
   join public.chapters c on c.id=r.chapter and c.publish_at<=now()
   join public.members m on m.id=r.member and not m.banned where not r.hidden and not r.deleted
 ), community as (
  select w,book,sum(n)::int community from (select w,book,member,least(10,sum(n))::int n from community_events group by w,book,member) x group by w,book
 ), all_metrics as (
  select i.id book,w.w,jsonb_build_object('readers',coalesce(r.readers,0),'guestReaderDays',coalesce(r.guest_reader_days,0),
  'opened',coalesce(r.opened,0),'completed',coalesce(r.completed,0),'seconds',coalesce(r.seconds,0),
  'favorites',coalesce(f.favorites,0),'views',coalesce(v.views,0),'community',coalesce(c.community,0),
  'newReaders',case when w.w=1 then coalesce(n.n,0) else 0 end) data
  from public.items i cross join windows w
  left join reading r on r.w=w.w and r.book=i.id left join favorites f on f.w=w.w and f.book=i.id
  left join visits v on v.w=w.w and v.book=i.id left join community c on c.w=w.w and c.book=i.id
  left join new_readers n on n.book=i.id
  where i.kind='manga' and i.publish_at<=now()
 )
 select p.book,p.data,r.data,o.data from all_metrics p
 join all_metrics r on r.book=p.book and r.w=1 join all_metrics o on o.book=p.book and o.w=2 where p.w=0;
$$;
create function public.clean_algorithm_history() returns void language plpgsql set search_path='' as $$
begin
 delete from public.algorithm_reading_hour where hour<now()-interval '35 days';
 delete from public.algorithm_favorite_hour where hour<now()-interval '35 days';
end $$;
-- No external scheduler or paid service needed: at most once per day, an
-- accepted reading/shelf event elects the cleanup transaction.
create function public.maybe_clean_algorithm_history() returns void language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.limits where key='moe:algorithm-retention' and until_at>now()) then return;end if;
 if not pg_try_advisory_xact_lock(731248223::bigint) then return;end if;
 if exists(select 1 from public.limits where key='moe:algorithm-retention' and until_at>now()) then return;end if;
 perform public.clean_algorithm_history();
 insert into public.limits(key,hits,until_at) values('moe:algorithm-retention',1,now()+interval '1 day')
 on conflict(key) do update set hits=1,until_at=excluded.until_at;
end $$;
do $$ declare t text;begin
foreach t in array array['algorithm_reading_hour','algorithm_favorite_hour'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from public,anon,authenticated',t);
execute format('grant all on public.%I to service_role',t);
end loop;end $$;
revoke execute on function public.record_reading(text,boolean,text,uuid,int,int,boolean),public.save_algorithm_shelf(uuid,text,text,text),public.algorithm_summary(int,int),public.clean_algorithm_history(),public.maybe_clean_algorithm_history() from public,anon,authenticated;
grant execute on function public.record_reading(text,boolean,text,uuid,int,int,boolean),public.save_algorithm_shelf(uuid,text,text,text),public.algorithm_summary(int,int),public.clean_algorithm_history(),public.maybe_clean_algorithm_history() to service_role;
commit;
