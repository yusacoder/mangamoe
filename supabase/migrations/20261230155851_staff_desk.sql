begin;
set local search_path=public,pg_temp;
set local lock_timeout='5s';
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('moe-editorial','moe-editorial',true,8388608,array['image/webp','image/png']);
create policy moe_editorial_private_writes on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id<>'moe-editorial') with check(bucket_id<>'moe-editorial');
-- Legacy members.role remains the membership/founder field. No inherited privileges.
create table user_admin_roles(
 member uuid references members on delete cascade, role text check(role in ('comments','users','news','chapters','announcements')),
 granted_by uuid references members on delete set null, granted_at timestamptz not null default now(),
 expires timestamptz, paused boolean not null default false, revoked timestamptz,
 primary key(member,role),check(expires is null or expires>granted_at)
);
create index desk_expiry on user_admin_roles(expires) where revoked is null;
create table admin_notes(id bigint generated always as identity primary key,member uuid not null references members on delete cascade, note text not null, created_at timestamptz default now());
create index notes_member on admin_notes(member,created_at desc);
create table user_sanctions(
 id uuid primary key default gen_random_uuid(), member uuid not null references members on delete cascade,
 actor uuid references members on delete set null, kind text not null check(kind in ('warn','mute','profile','suspend','ban','avatar','banner','bio')),
 reason text not null, created_at timestamptz not null default now(), ends timestamptz, lifted timestamptz, lift_reason text
);
create index sanctions_member on user_sanctions(member,kind,ends) where lifted is null;
create table admin_activity_logs(
 id bigint generated always as identity primary key, actor uuid, role text not null, action text not null, kind text not null,
 target text, old_value jsonb, new_value jsonb, reason text, success boolean not null default true, created_at timestamptz not null default now()
);
create index desk_log_actor on admin_activity_logs(actor,created_at desc);
create index desk_log_date on admin_activity_logs(created_at desc);
create table admin_approval_requests(
 id uuid primary key default gen_random_uuid(),actor uuid references members on delete set null, role text not null,
 action text not null,target text not null, reason text not null, snapshot jsonb not null, proposal jsonb not null,
 created_at timestamptz not null default now(),closed_at timestamptz,response text,
 state text not null default 'pending' check(state in ('pending','approved','rejected','revise','stale'))
);
create unique index open_request on admin_approval_requests(action,target) where state='pending';
create index desk_requests_actor on admin_approval_requests(actor,created_at desc);
create table admin_announcements(
 id uuid primary key, actor uuid references members on delete set null,data jsonb not null, starts timestamptz, ends timestamptz,
 state text not null check(state in ('draft','pending','scheduled','sent','expired','revise','rejected')),
 created_at timestamptz default now(), sent_at timestamptz, reads int not null default 0, clicks int not null default 0, delivered int not null default 0
);
create index desk_scheduled on admin_announcements(starts) where state='scheduled';
create table admin_media(member uuid references members on delete cascade,path text references media on delete cascade,primary key(member,path));
alter table chapters add column editor uuid references members on delete set null, add column description text not null default '';
create index desk_editor on chapters(editor,created_at desc);
alter table items add column archived boolean not null default false;
alter table alerts add column announcement uuid references admin_announcements on delete set null, add column clicked boolean default false, add column details jsonb;
alter table activity add column hidden boolean not null default false, add column spam boolean not null default false;
alter table chapter_comments add column spam boolean not null default false;
alter table manga_comments add column spam boolean not null default false;
alter table community_reports add column news uuid references activity on delete cascade;
alter table community_reports drop constraint community_reports_subject_check;
alter table community_reports add constraint community_reports_subject_check check(num_nonnulls(review,comment,discussion,news)=1), add unique(member,news);
create index reports_target on community_reports((coalesce(discussion,comment,news)));
create index desk_activity_reply on activity(reply);
create index desk_manga_author on manga_comments(member);
create index desk_chapter_author on chapter_comments(member);
insert into community_reports(member,news,reason)
 select r.member,c.id,left(r.body,1000) from activity r join activity c on c.id::text=r.subject and c.kind='comment'
 where r.kind='report' and trim(r.body)<>'' on conflict do nothing;

do $$ declare t text;begin
 foreach t in array array['user_admin_roles','admin_notes','user_sanctions','admin_activity_logs','admin_approval_requests','admin_announcements','admin_media'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update on public.%I to service_role',t);
 end loop;
end $$;
revoke update,delete,truncate on admin_activity_logs from service_role;
grant usage on sequence admin_activity_logs_id_seq,admin_notes_id_seq to service_role;

create view desk_access with(security_invoker=true) as
 select m.id, m.username, m.role, m.created_at, m.profile, m.banned,
 exists(select 1 from foundation f where f.owner_id=m.id and m.role='Kurucu') as founder,
 exists(select 1 from user_sanctions s where s.member=m.id and s.kind='suspend' and s.lifted is null and s.ends>now()) as suspended,
 array(select distinct s.kind from user_sanctions s where s.member=m.id and s.lifted is null and s.ends>now()) as limits,
 array(select a.role from user_admin_roles a where a.member=m.id and not a.paused and a.revoked is null and (a.expires is null or a.expires>now()) order by a.role) as duties
 from members m;
create view desk_comments with(security_invoker=true) as
 select x.*,m.username,m.profile->>'avatar' avatar,i.data->>'title' title,
 (select count(*) from community_reports r where coalesce(r.discussion,r.comment,r.news)=x.id) reports,
 (select jsonb_agg(r.reason order by r.created_at desc) from community_reports r where coalesce(r.discussion,r.comment,r.news)=x.id and not r.resolved) reasons
 from (
 select c.id,'manga' source,c.member,c.book,null::uuid chapter,null::numeric num,c.body,c.spoiler,c.hidden,c.spam,c.created_at,c.root,
 (select count(*) from manga_comment_likes where comment=c.id) likes,(select count(*) from manga_comments where parent=c.id and not deleted) replies
 from manga_comments c where not c.deleted
 union all select c.id,'chapter',c.member,h.book,c.chapter,h.num,c.body,c.spoiler,c.hidden,c.spam,c.created_at,c.parent,
 (select count(*) from comment_likes where comment=c.id),(select count(*) from chapter_comments where parent=c.id and not deleted)
 from chapter_comments c join chapters h on h.id=c.chapter where not c.deleted
 union all select c.id,'news',c.member,c.subject,null,null,c.body,c.spoiler,c.hidden,c.spam,c.created_at,c.reply,
 (select count(*) from activity where kind='like' and subject=c.id::text),(select count(*) from activity where reply=c.id)
 from activity c join items j on j.id=c.subject and j.kind='haber' where c.kind='comment'
 ) x join members m on m.id=x.member join items i on i.id=x.book;
revoke all on desk_access,desk_comments from public,anon,authenticated;
grant select on desk_access,desk_comments to service_role;

-- One narrowly scoped lookup for Auth metadata. Email is only a search predicate for the founder.
create schema if not exists moe_private;
revoke all on schema moe_private from public,anon,authenticated;
grant usage on schema moe_private to service_role;
create function moe_private.account_info(a uuid,who uuid,q text) returns table(last_active timestamptz,email_match boolean)
 language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.desk_access where id=a and not banned and not suspended and (founder or 'users'=any(duties))) then raise exception 'forbidden';end if;
 return query select (to_jsonb(u)->>'last_sign_in_at')::timestamptz,exists(select from public.foundation where owner_id=a)
 and strpos(lower(to_jsonb(u)->>'email'),lower(q))>0 from auth.users u where u.id=who;
end $$;
revoke all on function moe_private.account_info from public,anon,authenticated;
grant execute on function moe_private.account_info to service_role;

create function desk_title(k text) returns text immutable language sql set search_path='' as $$
 select case k when 'comments' then 'Yorum Moderatörü' when 'users' then 'Kullanıcı Moderatörü' when 'news' then 'Haber Editörü'
 when 'chapters' then 'Bölüm Editörü' when 'announcements' then 'Duyuru Yetkilisi' when 'owner' then 'Kurucu'
 when 'warn' then 'Resmî uyarı' when 'mute' then 'Yorum kısıtlaması' when 'profile' then 'Profil düzenleme kısıtlaması'
 when 'ban' then 'Kalıcı yasak' when 'suspend' then 'Hesap askıya alındı' when 'avatar' then 'Profil fotoğrafı kaldırıldı'
 when 'banner' then 'Banner kaldırıldı' when 'bio' then 'Biyografi kaldırıldı' else k end
$$;
create function desk_delivery() returns void language plpgsql set search_path=public,pg_temp as $$
declare a admin_announcements; n int;
begin
 update user_admin_roles set revoked=now() where revoked is null and expires<=now();
 update admin_announcements set state='expired' where state='scheduled' and ends<=now();
 for a in select * from admin_announcements where state='scheduled' and starts<=now() order by starts limit 50 for update skip locked loop
 if not exists(select from desk_access where id=a.actor and not banned and not suspended and (founder or 'announcements'=any(duties))) then
 update admin_announcements set state='revise' where id=a.id;continue;end if;
 insert into alerts(member,event,body,announcement,details)
 select m.id,'announcement:'||a.id,(a.data->>'title')||' · '||(a.data->>'body'),a.id,
 jsonb_build_object('link',a.data->>'link','image',a.data->>'image','button',a.data->>'button','ends',a.ends,'type',a.data->>'type')
 from desk_access m where not m.banned and not m.suspended and case a.data->>'audience'
 when 'all' then true when 'team' then m.founder or cardinality(m.duties)>0
 when 'member' then m.id::text=a.data->>'recipient'
 when 'favorites' then exists(select from shelf where member=m.id and book=a.data->>'recipient' and status='Favorilerim')
 when 'following' then exists(select from shelf where member=m.id and book=a.data->>'recipient' and status is not null)
 else false end on conflict(member,event) do nothing;
 get diagnostics n=row_count;
 update admin_announcements set state='sent',sent_at=now(),delivered=n where id=a.id;
 end loop;
end $$;
create function desk_counts() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.announcement is not null then
 update admin_announcements set reads=reads+(new.seen and not old.seen)::int,clicks=clicks+(new.clicked and not old.clicked)::int where id=new.announcement;
 end if;return new;
end $$;
create trigger desk_alert_count after update of seen,clicked on alerts for each row execute function desk_counts();

create function desk_role_events() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare msg text;
begin
 if new.revoked is not null then msg='Yetkilerin güncellendi · '||desk_title(new.role)||' görevin sona erdi. Manga Moe üyeliğini kullanmaya devam edebilirsin.';
 elsif tg_op='INSERT' or old.revoked is not null then msg='Yeni bir görev kazandın! Manga Moe ekibine '||desk_title(new.role)||' olarak katıldın. Yönetim paneline profil menüsünden ulaşabilirsin.';
 elsif new.paused<>old.paused then msg=desk_title(new.role)||case when new.paused then ' yetkin askıya alındı.' else ' yetkin yeniden açıldı.' end;
 else msg='Yetkilerin güncellendi · '||desk_title(new.role);end if;
 insert into alerts(member,body,event) values(new.member,msg,'staff:'||gen_random_uuid());
 if new.revoked is not null and new.expires<=now() then
 insert into admin_activity_logs(role,action,kind,target,old_value,new_value) values('system','expire','staff',new.member,to_jsonb(old),to_jsonb(new));end if;
 return new;
end $$;
create trigger desk_role_event after insert or update on user_admin_roles for each row execute function desk_role_events();

create function desk_check(a uuid,need text) returns boolean language plpgsql stable set search_path=public,pg_temp as $$
declare u desk_access;
begin
 select * into u from desk_access where id=a;
 if not found or u.banned or u.suspended or not(u.founder or (cardinality(u.duties)>0 and (need='any' or need=any(u.duties)))) or need is null then raise exception 'forbidden'; end if;
 return u.founder;
end $$;

create function desk_snapshot(k text,t text) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare val jsonb;
begin
 if k in ('chapterDelete','chapterEdit','chapterSave') then
 select to_jsonb(c)||jsonb_build_object('files',coalesce((select jsonb_agg(path order by position) from pages where chapter=c.id),'[]'))
 into val from chapters c where c.id=t::uuid for update;
 elsif k in ('newsDelete','newsSave') then select to_jsonb(i) into val from items i where i.id=t and kind='haber' for update;
 elsif k in ('commentDelete','review','moderate') then
 perform from manga_comments where id=t::uuid for update;
 perform from chapter_comments where id=t::uuid for update;
 perform from activity where id=t::uuid and kind='comment' for update;
 select to_jsonb(c)-'reasons'-'reports'-'likes'-'replies' into val from desk_comments c where id=t::uuid;
 elsif k='broadcast' then select to_jsonb(x) into val from admin_announcements x where id=t::uuid for update;
 else
 perform from members where id=t::uuid for update;
 select jsonb_build_object('id',id,'username',username,'banned',banned,'suspended',suspended,'duties',duties,'avatar',profile->>'avatar','bio',profile->>'bio','banner',profile->>'banner')
 into val from desk_access where id=t::uuid;
 end if;
 return val;
end $$;

create function desk_read(a uuid,section text,p jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
 own boolean; result jsonb; stats jsonb='{}'; q text=lower(trim(coalesce(p->>'search',''))); f text=coalesce(p->>'filter','');
 start_day timestamptz=date_trunc('day',now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul';
 dt1 timestamptz=coalesce((nullif(p->>'from','')::date)::timestamp at time zone 'Europe/Istanbul','-infinity');
 dt2 timestamptz=coalesce((nullif(p->>'to','')::date+1)::timestamp at time zone 'Europe/Istanbul','infinity');
 skip_n int=greatest(0,coalesce((p->>'page')::int,0))*15; duties text[];
begin
 own=desk_check(a,case
 when section in ('staff','lookup') then 'owner' when section in ('comments','reports','mutes') then 'comments'
 when section in ('users','history') then 'users' when section='news' then 'news'
 when section in ('books','chapters','chapter','drafts') then 'chapters'
 when section='announcements' then 'announcements' else 'any' end);
 select d.duties into duties from desk_access d where id=a;
 if section='session' then return jsonb_build_object('duties',duties,'owner',own);end if;
 if own and section in ('staff','home') then
 select jsonb_build_object('Toplam yetkili',count(*),'Aktif',count(*) filter(where active),'Askıda',count(*) filter(where not active),
 'Bugün işlem yapan',(select count(distinct actor) from admin_activity_logs where created_at>=start_day and actor not in(select owner_id from foundation)),
 'Bekleyen onay',(select count(*) from admin_approval_requests where state='pending'),
 'Son 24 saat',(select count(*) from admin_activity_logs where created_at>=now()-interval '24 hours')) into stats
 from (select member,bool_or(not paused) active from user_admin_roles where revoked is null and (expires is null or expires>now()) group by member) r;
 end if;
 if section in ('comments','reports') or (section='home' and 'comments'=any(duties)) then
 select stats||jsonb_build_object('Toplam yorum',count(*),'Bugün yazılan',count(*) filter(where created_at>=start_day),
 'Açık şikâyet',(select count(*) from community_reports where not resolved),'İncelenen',(select count(*) from community_reports where resolved),
 'Gizlenen',count(*) filter(where hidden),'Bugün moderasyon',(select count(*) from admin_activity_logs where kind='comments' and success and created_at>=start_day)) into stats from desk_comments;
 end if;
 if section='home' and not own then
 stats=stats||jsonb_build_object('İşlemlerim',(select count(*) from admin_activity_logs where actor=a and success),
 'Onay bekleyen',(select count(*) from admin_approval_requests where actor=a and state='pending'));
 if 'chapters'=any(duties) then stats=stats||jsonb_build_object('Bölümlerim',(select count(*) from chapters where editor=a));end if;
 if 'news'=any(duties) then stats=stats||jsonb_build_object('Haberlerim',(select count(*) from items where kind='haber' and author=a));end if;
 if 'users'=any(duties) then stats=stats||jsonb_build_object('Üyeler',(select count(*) from members));end if;
 if 'announcements'=any(duties) then stats=stats||jsonb_build_object('Duyurularım',(select count(*) from admin_announcements where actor=a));end if;
 end if;
 if section in ('staff','lookup','users') then
 select jsonb_agg(r) into result from (
 select m.id,m.username,m.created_at,m.profile->>'avatar' avatar,m.profile->>'banner' banner,m.profile->>'bio' bio,m.founder,m.banned,m.suspended,m.duties,
 greatest(ac.last_active,(select max(updated_at) from progress where member=m.id),(select max(created_at) from activity where member=m.id),(select max(created_at) from desk_comments where member=m.id)) last_active,
 (select count(*) from desk_comments where member=m.id) comments,m.limits,
 (select count(*) from user_sanctions where member=m.id and kind='warn') warnings,
 (select count(*) from user_admin_roles where member=m.id and revoked is null and (expires is null or expires>now()))>0 staff,
 case when own then (select jsonb_agg(to_jsonb(ar) order by role) from user_admin_roles ar where ar.member=m.id and revoked is null and (expires is null or expires>now())) end grants,
 case when own then (select jsonb_agg(n order by created_at desc) from admin_notes n where n.member=m.id) end notes,
 case when own then (select count(*) from admin_activity_logs where actor=m.id) end total,
 case when own then (select action||' · '||to_char(created_at at time zone 'Europe/Istanbul','DD.MM.YYYY HH24:MI') from admin_activity_logs where actor=m.id order by created_at desc limit 1) end last_action
 from desk_access m left join lateral moe_private.account_info(a,m.id,q) ac on true
 where (section<>'staff' or exists(select from user_admin_roles ar where ar.member=m.id and revoked is null and (expires is null or expires>now())))
 and (section<>'lookup' or not m.founder)
 and (q='' or strpos(lower(m.username),q)>0 or m.id::text=q or (own and ac.email_match))
 order by m.created_at desc,m.id limit 16 offset skip_n) r;
 elsif section in ('history','mutes') then
 select jsonb_agg(r) into result from (select x.*,m.username,b.username by_name,(x.lifted is null and (x.ends>now() or x.kind='ban' and m.banned)) active
 from user_sanctions x join members m on m.id=x.member left join members b on b.id=x.actor
 where (case when section='history' then x.member=(p->>'id')::uuid else x.kind='mute' end) and strpos(lower(m.username),q)>0
 order by x.created_at desc limit 16 offset skip_n) r;
 elsif section in ('comments','reports') then
 select jsonb_agg(r) into result from (select * from desk_comments c where c.created_at>=dt1 and c.created_at<dt2
 and (section='comments' or c.reasons is not null or f='resolved' and reports>0)
 and (f<>'resolved' or (reports>0 and reasons is null)) and (f<>'hidden' or hidden) and (f<>'spoiler' or spoiler)
 and strpos(lower(concat_ws(' ',c.username,c.title,c.body)),q)>0
 order by case when f='most' then reports end desc,case when f='old' then created_at end asc,created_at desc,id limit 16 offset skip_n) r;
 elsif section='news' then
 select jsonb_agg(r) into result from (select i.id,i.author,i.data,i.publish_at,i.archived,i.created_at,m.username from items i left join members m on m.id=i.author
 where i.kind='haber' and strpos(lower(i.data->>'title'),q)>0 and case f when 'draft' then not i.archived and i.publish_at is null and i.author=a
 when 'live' then i.publish_at<=now() when 'future' then i.publish_at>now() when 'archive' then i.archived else true end
 order by i.created_at desc,i.id limit 16 offset skip_n) r;
 elsif section='books' then
 select jsonb_agg(r) into result from (select i.id,i.data->>'title' title,i.data->>'cover' cover,coalesce(i.data->>'original',i.data->>'en',i.data->>'aliases') alt,
 count(c.id) total,max(c.num) latest,coalesce(max(c.created_at),i.created_at) updated,
 greatest(floor(coalesce(max(c.num),0))-count(distinct c.num) filter(where c.num>0 and c.num=trunc(c.num)),0) missing
 from items i left join chapters c on c.book=i.id where i.kind='manga' and strpos(lower(concat_ws(' ',i.id,i.data->>'title',i.data->>'original',i.data->>'aliases')),q)>0
 group by i.id order by i.data->>'title',i.id limit 16 offset skip_n) r;
 elsif section in ('chapters','drafts','chapter') then
 select jsonb_agg(r) into result from (select c.*,i.data->>'title' manga, i.data->>'cover' cover,case when section='chapter' then
 (select jsonb_agg(path order by position) from pages where chapter=c.id) end files
 from chapters c join items i on i.id=c.book where (c.editor=a or own) and (section<>'chapter' or c.id::text=p->>'id')
 and (section<>'drafts' or c.publish_at is null) and strpos(lower(concat_ws(' ',i.data->>'title',c.title,c.num)),q)>0
 order by c.created_at desc,c.id limit 16 offset skip_n) r;
 elsif section='announcements' then
 select jsonb_agg(r) into result from (select x.*,m.username from admin_announcements x left join members m on x.actor=m.id
 where (own or x.actor=a) and strpos(lower(x.data->>'title'),q)>0 and (f='' or x.state=f)
 order by x.created_at desc limit 16 offset skip_n) r;
 elsif section='approvals' then
 select jsonb_agg(r) into result from (select x.*,m.username,m.profile->>'avatar' avatar,
 case when own and x.state='pending' then desk_snapshot(x.action,x.target) end current_value
 from admin_approval_requests x left join members m on m.id=x.actor where (own or x.actor=a)
 and (f='' or x.state=f) and strpos(lower(concat_ws(' ',x.action,x.target,m.username,x.reason)),q)>0
 order by (x.state='pending') desc,x.created_at desc limit 16 offset skip_n) r;
 elsif section in ('logs','home') then
 select jsonb_agg(r) into result from (select x.*,m.username from admin_activity_logs x left join members m on m.id=x.actor where (own or x.actor=a)
 and (f='' or x.success=(f='success')) and (coalesce(p->>'id','')='' or x.actor::text=p->>'id')
 and (coalesce(p->>'kind','')='' or x.kind=p->>'kind') and (coalesce(p->>'action','')='' or x.action=p->>'action')
 and x.created_at>=dt1 and x.created_at<dt2 and strpos(lower(concat_ws(' ',m.username,x.action,x.target)),q)>0
 order by x.created_at desc,x.id desc limit 16 offset skip_n) r;
 else raise exception 'forbidden';end if;
 return jsonb_build_object('rows',coalesce(result,'[]'),'stats',stats);
end $$;

-- These helpers are reachable only through the trusted server client.
create function desk_protect(a uuid,t uuid) returns void language plpgsql set search_path=public,pg_temp as $$
begin
 perform from members where id=t for update;
 if not found or a=t or exists(select from foundation where owner_id=t) or
 (not exists(select from foundation where owner_id=a) and exists(select from user_admin_roles where member=t and revoked is null and (expires is null or expires>now())))
 then raise exception 'protected';end if;
end $$;
create function desk_penalty(a uuid,t uuid,k text,h int,why text) returns void language plpgsql set search_path=public,pg_temp as $$
declare until_at timestamptz;
begin
 perform desk_protect(a,t);
 if k in ('suspend','profile','mute') then
 if h is null or h<1 or h>8760 or (not exists(select from foundation where owner_id=a) and not(h in (1,6,24,72,168) or k='mute' and h=12)) then raise exception 'duration'; end if;
 until_at=now()+make_interval(hours=>h);
 elsif k='ban' then
 if not desk_check(a,'owner') then raise exception 'forbidden';end if;
 update members set banned=true where id=t;
 elsif k in ('avatar','banner','bio') then
 perform set_config('moe.staff_change','1',true);
 update members set profile=profile-k-(k||'Crop')-(case when k='banner' then 'bannerItem' else k end) where id=t;
 elsif k is distinct from 'warn' then raise exception 'invalid';end if;
 insert into user_sanctions(member,actor,kind,reason,ends) values(t,a,k,why,until_at);
 insert into alerts(member,body) values(t,desk_title(k)||' · '||why||coalesce(' · Bitiş '||to_char(until_at at time zone 'Europe/Istanbul','DD.MM.YYYY HH24:MI')||' TSİ',''));
end $$;

create function desk_write(a uuid,op text,p jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
 own boolean; who text; t text=nullif(p->>'id',''); why text=trim(coalesce(p->>'reason','')); act text=p->>'action'; h int=(p->>'hours')::int;
 prev jsonb; nxt jsonb=p; proposed jsonb=p; request_kind text; r admin_approval_requests; decision text; keyname text;
 uid uuid; f text[]; release_at timestamptz=(p->>'publish')::timestamptz; data_in jsonb=p->'data'; stamp timestamptz; old_state text;
 book_id text=p->>'book'; number_in numeric=(p->>'num')::numeric; cid uuid;
begin
 who=case when op in ('staff','decide','deleteMember') then 'owner' when op in ('moderate','review','commentDelete') then 'comments'
 when op in ('sanction','ban','longSuspend') then 'users' when op='lift' then case when exists(select from desk_access where id=a and 'users'=any(duties)) then 'users' else 'comments' end
 when op in ('newsSave','newsDelete') then 'news' when op in ('chapterSave','chapterDelete') then 'chapters' when op='announce' then 'announcements' end;
 -- Serialize changes to assignments against ongoing writes. An open UI never grants authority.
 perform pg_advisory_xact_lock(hashtextextended('moe-staff:'||a,0));
 own=desk_check(a,who);
 if who is null or op='deleteMember' then raise exception 'forbidden';end if;
 if op not in ('staff','newsSave','chapterSave','announce') and why='' then raise exception 'reason';end if;
 if op='staff' then
 uid=t::uuid;
 perform pg_advisory_xact_lock(hashtextextended('moe-staff:'||uid,0));
 perform desk_protect(a,uid);
 select jsonb_agg(x) into prev from user_admin_roles x where member=uid;
 if act='set' then
 if coalesce(jsonb_array_length(p->'roles'),0) not between 1 and 5 then raise exception 'invalid';end if;
 if exists(select from members where id=uid and banned) then raise exception 'protected';end if;
 stamp=(p->>'expires')::timestamptz;
 if stamp<=now() then raise exception 'duration';end if;
 for keyname in select jsonb_array_elements_text(p->'roles') loop
 insert into user_admin_roles(member,role,granted_by,expires) values(uid,keyname,a,stamp)
 on conflict(member,role) do update set granted_by=a,granted_at=now(),expires=stamp,revoked=null,paused=case when user_admin_roles.revoked is null then user_admin_roles.paused else false end;
 end loop;
 elsif act in ('pause','resume') then update user_admin_roles set paused=act='pause' where member=uid and revoked is null and paused<>(act='pause');
 elsif act in ('remove','clear') then update user_admin_roles set revoked=now() where member=uid and revoked is null and (act='clear' or role=p->>'role');
 elsif act<>'note' or why='' then raise exception 'invalid';end if;
 if why<>'' then insert into admin_notes(member,note) values(uid,why);end if;
 update admin_approval_requests set state='stale',closed_at=now(),response='Görev değişti' where actor=uid and state='pending'
 and not exists(select from desk_access d where d.id=uid and admin_approval_requests.role=any(d.duties));
 update admin_announcements set state='revise' where actor=uid and state in ('pending','scheduled') and not exists(select from desk_access d where d.id=uid and 'announcements'=any(d.duties));
 select jsonb_agg(x) into nxt from user_admin_roles x where member=uid;
 elsif op in ('moderate','commentDelete','review') then
 prev=desk_snapshot(op,t);
 if prev is null then raise exception 'missing';end if;
 if op<>'moderate' then request_kind=op;
 elsif act in ('warn','mute') then perform desk_penalty(a,(prev->>'member')::uuid,act,h,why);
 elsif act in ('hide','show','spam','spoiler','reveal') then
 keyname=case prev->>'source' when 'manga' then 'manga_comments' when 'chapter' then 'chapter_comments' else 'activity' end;
 execute format('update %I set hidden=case when $2 in (''hide'',''spam'') then true when $2=''show'' then false else hidden end,
 spam=case when $2=''spam'' then true when $2=''show'' then false else spam end,
 spoiler=case when $2=''spoiler'' then true when $2=''reveal'' then false else spoiler end where id=$1',keyname) using t::uuid,act;
 elsif act is null or act not in ('reject','resolve') then raise exception 'invalid';end if;
 update community_reports set resolved=true where coalesce(discussion,comment,news)=t::uuid and not resolved;
 nxt=desk_snapshot(op,t)||jsonb_build_object('action',act,'hours',h);
 elsif op in ('sanction','ban','longSuspend') then
 uid=t::uuid;perform desk_protect(a,uid);prev=desk_snapshot(op,t);
 if op in ('ban','longSuspend') then
 if op='longSuspend' and (h is null or h<=168 or h>8760) then raise exception 'duration';end if;
 request_kind=op;
 else perform desk_penalty(a,uid,act,h,why);end if;
 elsif op='lift' then
 select to_jsonb(s),s.member into prev,uid from user_sanctions s where s.id=t::uuid and lifted is null for update;
 if not found or (not own and (prev->>'kind'='ban' or (who='comments' and prev->>'kind'<>'mute') or (prev->>'actor')::uuid<>a)) then raise exception 'forbidden';end if;
 perform desk_protect(a,uid);
 update user_sanctions set lifted=now(),lift_reason=why where id=t::uuid;
 if prev->>'kind'='ban' then update members set banned=false where id=uid;end if;
 insert into alerts(member,body) values(uid,'Kısıtlama kaldırıldı · '||why);
 elsif op in ('newsSave','newsDelete') then
 if t is null and op='newsSave' then t='haber-'||gen_random_uuid();else
 prev=desk_snapshot(op,t);
 if prev is null or (not own and prev->>'author' is distinct from a::text) then raise exception 'forbidden';end if;
 end if;
 if op='newsDelete' then request_kind=op;
 else
 if coalesce(data_in->>'related','')<>'' and not exists(select from items where kind='manga' and id=data_in->>'related') then raise exception 'missing';end if;
 if release_at is not null and (coalesce(trim(data_in->>'title'),'')='' or coalesce(trim(data_in->>'body'),'')='') then raise exception 'empty';end if;
 if prev is null then insert into items(id,kind,data,author,publish_at) values(t,'haber',data_in,a,release_at);
 else update items set data=data||data_in,publish_at=case when act='archive' then null else release_at end,archived=coalesce(act='archive',false) where id=t;end if;
 nxt=desk_snapshot(op,t);
 end if;
 elsif op in ('chapterSave','chapterDelete') then
 if t is not null then
 prev=desk_snapshot(op,t);
 if prev is null or (not own and prev->>'editor' is distinct from a::text) then raise exception 'forbidden';end if;
 end if;
 if op='chapterDelete' then request_kind=op;
 else
 if not exists(select from items where id=book_id and kind='manga') or number_in is null or number_in<0 or number_in<>round(number_in,2) then raise exception 'invalid';end if;
 select array_agg(v order by ord) into f from jsonb_array_elements_text(p->'files') with ordinality x(v,ord);
 if coalesce(cardinality(f),0) not between 1 and 500 or (select count(distinct path) from media m where m.path=any(f) and (own or m.owner_id=a or exists(select from admin_media am where am.member=a and am.path=m.path)))<>cardinality(f) then raise exception 'files';end if;
 if prev is not null and (prev->>'book'<>book_id or (prev->>'num')::numeric<>number_in) then raise exception 'invalid';end if;
 if prev is null and exists(select from chapters where book=book_id and num=number_in) then raise exception 'duplicate';end if;
 -- Require approval for every page change on a live edition, including incremental replacements.
 if not own and (prev->>'publish_at')::timestamptz<=now() and (prev->'files' is distinct from p->'files' or release_at is null or release_at>now()) then
 request_kind='chapterEdit';
 else
 if prev is null then insert into chapters(book,num,title,editor) values(book_id,number_in,'',a) returning id into cid;t=cid::text;else cid=t::uuid;end if;
 update chapters set title=p->>'title',description=p->>'description',volume=p->>'volume',publish_at=release_at where id=cid;
 delete from pages where chapter=cid;
 insert into pages(chapter,position,path) select cid,ord,v from unnest(f) with ordinality x(v,ord);
 nxt=desk_snapshot(op,t);
 end if;
 end if;
 elsif op='announce' then
 uid=t::uuid;
 select state,to_jsonb(x) into old_state,prev from admin_announcements x where id=uid for update;
 if found and (old_state not in ('draft','rejected','revise') or prev->>'actor'<>a::text) then raise exception 'duplicate';end if;
 if act='draft' then old_state='draft';
 else
 if data_in->>'audience'='member' then
 select id::text into keyname from members where id::text=data_in->>'recipient' or lower(username)=lower(data_in->>'recipient') limit 1;
 if keyname is null then raise exception 'missing';end if;
 data_in=jsonb_set(data_in,'{recipient}',to_jsonb(keyname));
 elsif data_in->>'audience' in ('favorites','following') and not exists(select from items where kind='manga' and id=data_in->>'recipient') then raise exception 'missing';end if;
 release_at=coalesce(release_at,now());
 if (p->>'end')::timestamptz<=greatest(now(),release_at) then raise exception 'duration';end if;
 perform pg_advisory_xact_lock(hashtextextended('moe-notice:'||data_in::text,0));
 if exists(select from admin_announcements where data=data_in and state in ('sent','scheduled','pending') and (sent_at>now()-interval '1 day' or sent_at is null)) then raise exception 'duplicate';end if;
 old_state=case when data_in->>'audience'='all' and not own then 'pending' else 'scheduled' end;
 end if;
 insert into admin_announcements(id,actor,data,starts,ends,state) values(uid,a,data_in,release_at,(p->>'end')::timestamptz,old_state)
 on conflict(id) do update set data=excluded.data,starts=excluded.starts,ends=excluded.ends,state=excluded.state where admin_announcements.actor=a and admin_announcements.state in ('draft','revise','rejected');
 if not found then raise exception 'duplicate';end if;
 if old_state='pending' then request_kind='broadcast';prev=desk_snapshot('broadcast',t);end if;
 perform desk_delivery();
 nxt=desk_snapshot('broadcast',t);
 elsif op='decide' then
 select * into r from admin_approval_requests where id=t::uuid and state='pending' for update;
 if not found then raise exception 'closed';end if;
 prev=to_jsonb(r);decision=act;
 if act not in ('approved','rejected','revise') or act is null then raise exception 'invalid';end if;
 if act='approved' then
 if desk_snapshot(r.action,r.target) is distinct from r.snapshot or not exists(select from desk_access where id=r.actor and not banned and not suspended and (founder or r.role=any(duties))) then decision='stale';
 elsif r.action='newsDelete' then delete from items where id=r.target and kind='haber';
 elsif r.action='chapterDelete' then delete from chapters where id=r.target::uuid;
 elsif r.action='chapterEdit' then
 cid=r.target::uuid;
 update chapters set title=r.proposal->>'title',description=r.proposal->>'description',volume=r.proposal->>'volume',publish_at=(r.proposal->>'publish')::timestamptz where id=cid;
 delete from pages where chapter=cid;
 insert into pages(chapter,position,path) select cid,ord,v from jsonb_array_elements_text(r.proposal->'files') with ordinality x(v,ord);
 elsif r.action='commentDelete' then
 -- Erase the body, preserving other members' replies and their parent references.
 if r.snapshot->>'source'='manga' then update manga_comments set deleted=true,hidden=false,updated_at=now() where id=r.target::uuid;
 elsif r.snapshot->>'source'='chapter' then update chapter_comments set body='[silindi]',deleted=true,hidden=false,updated_at=now() where id=r.target::uuid;
 else update activity set body='[silindi]',hidden=true where id=r.target::uuid and kind='comment';end if;
 elsif r.action in ('ban','longSuspend') then perform desk_penalty(a,r.target::uuid,case when r.action='ban' then 'ban' else 'suspend' end,(r.proposal->>'hours')::int,why||' · '||r.reason);
 elsif r.action='broadcast' then
 update admin_announcements set state='scheduled' where id=r.target::uuid; perform desk_delivery();
 elsif r.action<>'review' then raise exception 'invalid';end if;
 end if;
 if r.action='broadcast' and decision<>'approved' then update admin_announcements set state=case when decision='stale' then 'revise' else decision end where id=r.target::uuid and state='pending';end if;
 update admin_approval_requests set state=decision,response=why,closed_at=now() where id=r.id returning to_jsonb(admin_approval_requests) into nxt;
 if r.actor is not null then insert into alerts(member,body,event) values(r.actor,
 case decision when 'approved' then 'İşlemin onaylandı' when 'rejected' then 'İşlemin reddedildi' when 'stale' then 'İçerik veya yetki değişti, işlem uygulanmadı' else 'Düzenleme istendi' end||' · '||why,'staff:'||r.id);end if;
 end if;
 if op='sanction' then nxt=desk_snapshot(op,t)||jsonb_build_object('action',act,'hours',h);end if;
 if request_kind is not null then
 if prev is null or why='' then raise exception 'reason';end if;
 update admin_approval_requests set state='stale',closed_at=now(),response='İçerik değişti'
 where state='pending' and action=request_kind and target=t and snapshot is distinct from prev;
 insert into admin_approval_requests(actor,role,action,target,reason,snapshot,proposal) values(a,who,request_kind,t,why,prev,proposed) returning id into uid;
 insert into alerts(member,body,event) select owner_id,'Yeni onay bekleniyor · '||desk_title(who)||' · '||why,'staff:'||gen_random_uuid() from foundation;
 end if;
 insert into admin_activity_logs(actor,role,action,kind,target,old_value,new_value,reason) values(a,case when own then 'owner' else who end,
 coalesce(request_kind,case when op in ('moderate','staff','sanction','decide') then act else op end),case when op='staff' then 'staff' when op='decide' then 'approvals' else who end,t,prev,nxt,why);
 return jsonb_build_object('id',t,'pending',request_kind is not null,'decision',decision,'book',coalesce(book_id,r.snapshot->>'book'));
end $$;

-- Close the race between the profile endpoint check and a moderation decision.
create function desk_profile_guard() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.profile is distinct from old.profile and coalesce(current_setting('moe.staff_change',true),'')<>'1'
 and exists(select from user_sanctions where member=new.id and kind in ('profile','suspend') and lifted is null and ends>now())
 then raise exception 'forbidden';end if;
 return new;
end $$;
create trigger desk_profile before update of profile on members for each row execute function desk_profile_guard();
create function desk_comment_guard() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_table_name='activity' then if new.kind<>'comment' then return new;end if;end if;
 if tg_op='UPDATE' then if new.body=old.body or new.body='[silindi]' then return new;end if;end if;
 if exists(select from user_sanctions where member=new.member and lifted is null and kind in ('mute','suspend') and ends>now()) then raise exception 'forbidden';end if;
 return new;
end $$;
create trigger desk_manga_guard before insert or update on manga_comments for each row execute function desk_comment_guard();
create trigger desk_chapter_guard before insert or update on chapter_comments for each row execute function desk_comment_guard();
create trigger desk_news_guard before insert or update on activity for each row execute function desk_comment_guard();

create function desk_legacy_log() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 insert into admin_activity_logs(actor,role,action,kind,target) values(new.actor,'owner',new.action,'legacy',new.resource);return new;
end $$;
create trigger desk_legacy after insert on audit for each row execute function desk_legacy_log();
do $$ declare fn regprocedure;begin
 for fn in select p.oid::regprocedure from pg_proc p where pronamespace='public'::regnamespace and left(proname,5)='desk_' loop
 execute format('revoke all on function %s from public,anon,authenticated',fn);
 execute format('grant execute on function %s to service_role',fn);
 end loop;
 if exists(select from pg_extension where extname='pg_cron') then
 perform cron.schedule('moe-staff-delivery','* * * * *','select public.desk_delivery()');
 end if;
end $$;
notify pgrst,'reload schema';
commit;
