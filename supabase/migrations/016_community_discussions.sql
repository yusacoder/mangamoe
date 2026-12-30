begin;
create table public.manga_comments (
 id uuid primary key default gen_random_uuid(),
 member uuid not null references public.members on delete cascade,
 book text not null references public.items on delete cascade,
 body text not null check(char_length(trim(body)) between 1 and 2500),
 parent uuid references public.manga_comments on delete cascade,
 root uuid references public.manga_comments on delete cascade,
 spoiler boolean not null default false,
 hidden boolean not null default false,
 deleted boolean not null default false,
 pinned boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.manga_comment_likes (
 member uuid references public.members on delete cascade,
 comment uuid references public.manga_comments on delete cascade,
 primary key(member,comment)
);
alter table public.community_reports add column discussion uuid references public.manga_comments on delete cascade;
alter table public.community_reports drop constraint community_reports_check;
alter table public.community_reports add constraint community_reports_subject_check check(num_nonnulls(review,comment,discussion)=1);
alter table public.community_reports add unique(member,discussion);
create index manga_comments_root on public.manga_comments(book,root,hidden,created_at desc);
create index manga_comments_parent on public.manga_comments(parent);
create index manga_comment_likes_comment on public.manga_comment_likes(comment);
insert into public.manga_comments(id,member,book,body,hidden,created_at,updated_at)
select id,member,book,body,hidden,created_at,updated_at from public.manga_reviews where body is not null;
insert into public.manga_comment_likes(member,comment)
select h.member,h.review from public.review_helpful h join public.manga_comments c on c.id=h.review;
-- The archived review body is retained but not exposed via the former review view.
create or replace view public.review_list with(security_invoker=true) as
select r.id,r.member,r.book,r.stars,null::text body,r.hidden,r.created_at,r.updated_at,
(select count(*)::int from public.review_helpful h where h.review=r.id) helpful
from public.manga_reviews r join public.members m on m.id=r.member where not r.hidden and not m.banned;
-- Move reports for legacy text to its identical discussion id, without discarding reports or ratings.
update public.community_reports r set discussion=r.review,review=null
where exists(select 1 from public.manga_comments c where c.id=r.review);
create function public.manga_comment_guard() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare p public.manga_comments;
begin
 if tg_op='UPDATE' and (new.parent is distinct from old.parent or new.root is distinct from old.root or new.member<>old.member or new.book<>old.book) then raise exception 'immutable';end if;
 if tg_op='INSERT' then
  if exists(select 1 from public.members where id=new.member and banned) or exists(select 1 from public.community_restrictions where member=new.member) then raise exception 'forbidden'; end if;
  if new.parent is not null then
   select * into p from public.manga_comments where id=new.parent and book=new.book and not hidden and not deleted for share;
   if not found or p.id=new.id or p.root=new.id then raise exception 'invalid parent';end if;
   if exists(select 1 from public.members where id=p.member and banned) or (p.root is not null and not exists(select 1 from public.manga_comments r join public.members m on m.id=r.member where r.id=p.root and r.book=new.book and not r.hidden and not m.banned)) then raise exception 'invalid parent';end if;
   new.root=coalesce(p.root,p.id);
  else new.root=null;end if;
 end if;
 if new.root is not null then new.pinned=false;end if;
 if new.deleted then new.body='[silindi]';new.pinned=false;end if;
 return new;
end $$;
create trigger manga_comment_guard before insert or update on public.manga_comments for each row execute function public.manga_comment_guard();
create function public.manga_comment_alert() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.parent is not null then
 insert into public.alerts(member,body,event)
 select p.member,'@'||a.username||' yorumuna yanıt verdi · '||coalesce(i.data->>'title',new.book),'manga-reply:'||new.book||':'||new.root||':'||new.id
 from public.manga_comments p cross join public.members a cross join public.items i where a.id=new.member and i.id=new.book and p.id=new.parent and p.member<>new.member
 on conflict(member,event) do nothing;
 end if;
 return new;
end $$;
create trigger manga_comment_alert after insert on public.manga_comments for each row execute function public.manga_comment_alert();
create view public.manga_comment_list with(security_invoker=true) as
select c.id,c.member,c.book,c.parent,c.root,c.spoiler,c.hidden,c.deleted,c.pinned,c.created_at,c.updated_at,
case when c.deleted then null else c.body end body,
(select count(*)::int from public.manga_comment_likes l where l.comment=c.id) likes,
(select count(*)::int from public.manga_comments r join public.members m on m.id=r.member where r.root=c.id and not r.hidden and not m.banned) replies
from public.manga_comments c join public.members m on m.id=c.member
where not c.hidden and not m.banned and (c.root is null or exists(select 1 from public.manga_comments r join public.members rm on rm.id=r.member where r.id=c.root and r.book=c.book and not r.hidden and not rm.banned));
alter table public.manga_comments enable row level security;
alter table public.manga_comment_likes enable row level security;
revoke all on public.manga_comments,public.manga_comment_likes,public.manga_comment_list from public,anon,authenticated;
grant all on public.manga_comments,public.manga_comment_likes to service_role;
grant select on public.manga_comment_list to service_role;
revoke execute on function public.manga_comment_guard(),public.manga_comment_alert() from public,anon,authenticated;
grant execute on function public.manga_comment_guard(),public.manga_comment_alert() to service_role;
commit;
