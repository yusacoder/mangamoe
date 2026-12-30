begin;
-- Keep the old chapter comment rows, likes and reports (and their moderation
-- references) intact. The unified service-only view exposes both generations;
-- all new root comments are stored in manga_comments.
alter table public.manga_comments
  add column chapter_id uuid references public.chapters on delete cascade,
  add column external_label text,
  add column external_url text,
  add column page_id text,
  add column page_position integer,
  add constraint manga_comment_chapter_scope check (
    ((external_label is null) = (external_url is null))
    and (chapter_id is null or external_label is null)
    and (external_label is null or (length(external_label)<=32 and external_label ~ '^\d+(?:[.-]\d+)?$'))
    and (external_url is null or (length(external_url)<=1200 and external_url ~ '^https://toontaku\.com/seri/'))
    and ((page_id is null) = (page_position is null))
    and (page_id is null or (page_id ~ '^[a-f0-9]{64}$' and page_position between 1 and 500 and (chapter_id is not null or external_label is not null)))
  );
create index manga_comment_scope_native on public.manga_comments(book,chapter_id,page_id,created_at desc) where not hidden;
create index manga_comment_scope_external on public.manga_comments(book,external_label,page_id,created_at desc) where not hidden and external_label is not null;

create or replace function public.manga_comment_guard() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare p public.manga_comments;
begin
 if tg_op='UPDATE' and (new.parent is distinct from old.parent or new.root is distinct from old.root or new.member<>old.member or new.book<>old.book
  or new.chapter_id is distinct from old.chapter_id or new.external_label is distinct from old.external_label or new.external_url is distinct from old.external_url or new.page_id is distinct from old.page_id or new.page_position is distinct from old.page_position) then raise exception 'immutable';end if;
 if tg_op='INSERT' then
  if exists(select 1 from public.members where id=new.member and banned) or exists(select 1 from public.community_restrictions where member=new.member) then raise exception 'forbidden'; end if;
  if new.parent is not null then
   select * into p from public.manga_comments where id=new.parent and book=new.book and not hidden and not deleted for share;
   if not found or p.id=new.id or p.root=new.id then raise exception 'invalid parent';end if;
   if exists(select 1 from public.members where id=p.member and banned) or (p.root is not null and not exists(select 1 from public.manga_comments r join public.members m on m.id=r.member where r.id=p.root and r.book=new.book and not r.hidden and not m.banned)) then raise exception 'invalid parent';end if;
   if exists(select 1 from activity where kind='block' and ((member=new.member and subject=p.member::text) or (member=p.member and subject=new.member::text))) then raise exception 'forbidden';end if;
   -- Replies keep the original thread's anchor; never trust a client scope.
   new.root=coalesce(p.root,p.id);
   new.chapter_id=p.chapter_id;new.external_label=p.external_label;new.external_url=p.external_url;
   new.page_id=p.page_id;new.page_position=p.page_position;
  else new.root=null;end if;
  if new.chapter_id is not null and not exists(select 1 from chapters where id=new.chapter_id and book=new.book and publish_at<=now()) then raise exception 'invalid chapter';end if;
  if new.external_label is not null and not exists(
   select 1 from moe_matches m join moe_sources s on s.id=m.source
   where m.book=new.book and m.decision='yes' and s.name='Toontaku' and s.enabled and not s.publish and m.links @> array[new.external_url]
   and rtrim(new.external_url,'/') like '%/bolum/'||new.external_label
  ) then raise exception 'invalid chapter';end if;
 end if;
 if new.root is not null then new.pinned=false;end if;
 if new.deleted then new.body='[silindi]';new.pinned=false;end if;
 return new;
end $$;

-- Existing view columns stay in exactly the same order for current clients.
-- No raw provider or media URL is exposed in the comment view.
create or replace view public.manga_comment_list with(security_invoker=true) as
with recursive oldtree as (
 select c.id,c.id root_id,c.chapter from chapter_comments c where c.parent is null
 union all
 select c.id,t.root_id,c.chapter from chapter_comments c join oldtree t on c.parent=t.id and c.chapter=t.chapter
)
select c.id,c.member,c.book,c.parent,c.root,c.spoiler,c.hidden,c.deleted,c.pinned,c.created_at,c.updated_at,
case when c.deleted then null else c.body end body,
(select count(*)::int from public.manga_comment_likes l where l.comment=c.id) likes,
(select count(*)::int from public.manga_comments r join public.members m on m.id=r.member where r.root=c.id and not r.hidden and not m.banned) replies,
'native'::text source,c.chapter_id,c.external_label,c.page_id,c.page_position,
coalesce(nullif(h.variant,''),trim_scale(h.num)::text,c.external_label) chapter_label
from public.manga_comments c join public.members m on m.id=c.member
left join public.chapters h on h.id=c.chapter_id
where not c.hidden and not m.banned
and (c.chapter_id is null or (h.book=c.book and h.publish_at<=now()))
and (c.external_label is null or exists(select 1 from moe_matches mm join moe_sources ms on ms.id=mm.source where mm.book=c.book and mm.decision='yes' and ms.name='Toontaku' and ms.enabled and not ms.publish and mm.links @> array[c.external_url]))
and (c.root is null or exists(select 1 from public.manga_comments r join public.members rm on rm.id=r.member where r.id=c.root and r.book=c.book and not r.hidden and not rm.banned))
union all
select c.id,c.member,h.book,c.parent,case when t.root_id=c.id then null::uuid else t.root_id end,c.spoiler,c.hidden,c.deleted,false,c.created_at,c.updated_at,
case when c.deleted then null else c.body end,
(select count(*)::int from comment_likes l where l.comment=c.id),
(select count(*)::int from oldtree ot join chapter_comments r on r.id=ot.id join members rm on rm.id=r.member where ot.root_id=c.id and ot.id<>c.id and not r.hidden and not rm.banned),
'legacy'::text,c.chapter,null::text,null::text,null::integer,coalesce(nullif(h.variant,''),trim_scale(h.num)::text)
from public.chapter_comments c join oldtree t on t.id=c.id join public.chapters h on h.id=c.chapter join public.members m on m.id=c.member
where h.publish_at<=now() and not c.hidden and not m.banned
and not exists(select 1 from manga_comments mc where mc.id=c.id)
and exists(select 1 from chapter_comments r join members rm on rm.id=r.member where r.id=t.root_id and not r.hidden and not rm.banned);
revoke all on public.manga_comment_list from public,anon,authenticated;
grant select on public.manga_comment_list to service_role;

-- The staff desk retains one source-specific target for each comment, with
-- native chapter and page position available for moderators.
create or replace view public.desk_comments with(security_invoker=true) as
 select x.*,m.username,m.profile->>'avatar' avatar,i.data->>'title' title,
 (select count(*) from community_reports r where coalesce(r.discussion,r.comment,r.news)=x.id) reports,
 (select jsonb_agg(r.reason order by r.created_at desc) from community_reports r where coalesce(r.discussion,r.comment,r.news)=x.id and not r.resolved) reasons,
 (select coalesce(nullif(h.variant,''),trim_scale(h.num)::text,mc.external_label) from manga_comments mc left join chapters h on h.id=mc.chapter_id where x.source='manga' and mc.id=x.id) reader_label,
 (select mc.external_label from manga_comments mc where x.source='manga' and mc.id=x.id) reader_external,
 (select mc.page_id from manga_comments mc where x.source='manga' and mc.id=x.id) reader_page,
 (select mc.page_position from manga_comments mc where x.source='manga' and mc.id=x.id) reader_position
 from (
 select c.id,'manga' source,c.member,c.book,c.chapter_id chapter,h.num,c.body,c.spoiler,c.hidden,c.spam,c.created_at,c.root,
 (select count(*) from manga_comment_likes where comment=c.id) likes,(select count(*) from manga_comments where parent=c.id and not deleted) replies
 from manga_comments c left join chapters h on h.id=c.chapter_id where not c.deleted
 union all select c.id,'chapter',c.member,h.book,c.chapter,h.num,c.body,c.spoiler,c.hidden,c.spam,c.created_at,c.parent,
 (select count(*) from comment_likes where comment=c.id),(select count(*) from chapter_comments where parent=c.id and not deleted)
 from chapter_comments c join chapters h on h.id=c.chapter where not c.deleted
 union all select c.id,'news',c.member,c.subject,null,null,c.body,c.spoiler,c.hidden,c.spam,c.created_at,c.reply,
 (select count(*) from activity where kind='like' and subject=c.id::text),(select count(*) from activity where reply=c.id)
 from activity c join items j on j.id=c.subject and j.kind='haber' where c.kind='comment'
 ) x join members m on m.id=x.member join items i on i.id=x.book;
revoke all on public.desk_comments from public,anon,authenticated;
grant select on public.desk_comments to service_role;
create or replace function public.desk_snapshot(k text,t text) returns jsonb language plpgsql set search_path=public,pg_temp as $$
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
 select to_jsonb(c)-'reasons'-'reports'-'likes'-'replies'-'reader_label'-'reader_external'-'reader_page'-'reader_position' into val from desk_comments c where id=t::uuid;
 elsif k='broadcast' then select to_jsonb(x) into val from admin_announcements x where id=t::uuid for update;
 else
 perform from members where id=t::uuid for update;
 select jsonb_build_object('id',id,'username',username,'banned',banned,'suspended',suspended,'duties',duties,'avatar',profile->>'avatar','bio',profile->>'bio','banner',profile->>'banner')
 into val from desk_access where id=t::uuid;
 end if;
 return val;
end $$;

-- Send deduplicated, private alerts; never embed comment bodies in alerts.
create function public.reader_comment_notifications() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare target record; actor_id uuid; author_name text; who uuid; action_text text; event_name text; mentioned text;
begin
 if tg_op<>'INSERT' then return new;end if;
 if tg_table_name in ('manga_comment_likes','comment_likes') then
  select id,member,book,coalesce(root,id) root into target from manga_comment_list where id=new.comment and not deleted;
  if not found or target.member=new.member then return new;end if;
  actor_id=new.member;who=target.member;action_text=' yorumunu beğendi';event_name='manga-like:'||target.book||':'||target.root||':'||target.id||':'||actor_id;
  select username into author_name from members where id=actor_id and not banned;
  if author_name is not null and not exists(select 1 from activity where kind='block' and ((member=actor_id and subject=who::text) or (member=who and subject=actor_id::text))) then
   insert into alerts(member,body,event) values(who,'@'||author_name||action_text,event_name) on conflict(member,event) do nothing;
  end if;
  return new;
 end if;
 if new.hidden or new.deleted then return new;end if;
 actor_id=new.member;
 select id,member,book,coalesce(root,id) root into target from manga_comment_list where id=new.id and not deleted;
 if not found then return new;end if;
 select username into author_name from members where id=actor_id and not banned;
 if author_name is null then return new;end if;
 if tg_table_name='chapter_comments' and new.parent is not null then
  select member into who from manga_comment_list where id=new.parent and not deleted;
  if who is not null and who<>actor_id and not exists(select 1 from activity where kind='block' and ((member=actor_id and subject=who::text) or (member=who and subject=actor_id::text))) then
   insert into alerts(member,body,event) values(who,'@'||author_name||' yorumuna yanıt verdi','manga-reply:'||target.book||':'||target.root||':'||new.id) on conflict(member,event) do nothing;
  end if;
 end if;
 for mentioned in select distinct lower(m[1]) from regexp_matches(new.body,'@([[:alnum:]_]{1,40})','g') m limit 5 loop
  select id into who from members where lower(username)=mentioned and not banned;
  if who is not null and who<>actor_id and not exists(select 1 from activity where kind='block' and ((member=actor_id and subject=who::text) or (member=who and subject=actor_id::text))) then
   insert into alerts(member,body,event) values(who,'@'||author_name||' yorumda seni etiketledi','manga-mention:'||target.book||':'||target.root||':'||new.id) on conflict(member,event) do nothing;
  end if;
 end loop;
 return new;
end $$;
create trigger reader_manga_notifications after insert on manga_comments for each row execute function reader_comment_notifications();
create trigger reader_legacy_notifications after insert on chapter_comments for each row execute function reader_comment_notifications();
create trigger reader_manga_like_notifications after insert on manga_comment_likes for each row execute function reader_comment_notifications();
create trigger reader_legacy_like_notifications after insert on comment_likes for each row execute function reader_comment_notifications();
revoke execute on function public.reader_comment_notifications() from public,anon,authenticated;
grant execute on function public.reader_comment_notifications() to service_role;
commit;
