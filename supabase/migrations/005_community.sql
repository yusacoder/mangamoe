begin;
create table public.manga_reviews (
 id uuid primary key default gen_random_uuid(), member uuid not null references public.members on delete cascade,
 book text not null references public.items on delete cascade, stars int not null check(stars between 1 and 5),
 body text check(body is null or char_length(trim(body)) between 1 and 2500), hidden boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(member,book)
);
create table public.chapter_comments (
 id uuid primary key default gen_random_uuid(), member uuid not null references public.members on delete cascade,
 chapter uuid not null references public.chapters on delete cascade, body text not null check(char_length(trim(body)) between 1 and 2500),
 parent uuid references public.chapter_comments on delete cascade, spoiler boolean not null default false,
 hidden boolean not null default false, deleted boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.review_helpful (member uuid references public.members on delete cascade, review uuid references public.manga_reviews on delete cascade, primary key(member,review));
create table public.comment_likes (member uuid references public.members on delete cascade, comment uuid references public.chapter_comments on delete cascade, primary key(member,comment));
create table public.community_reports (
 id uuid primary key default gen_random_uuid(), member uuid not null references public.members on delete cascade,
 review uuid references public.manga_reviews on delete cascade, comment uuid references public.chapter_comments on delete cascade,
 reason text not null check(char_length(trim(reason)) between 1 and 1000), resolved boolean not null default false, created_at timestamptz not null default now(),
 check((review is not null)::int+(comment is not null)::int=1), unique(member,review), unique(member,comment)
);
create table public.community_restrictions(member uuid primary key references public.members on delete cascade, actor uuid references public.members on delete set null, reason text not null, created_at timestamptz not null default now());
create index review_public on public.manga_reviews(book,hidden,created_at desc);
create index comment_public on public.chapter_comments(chapter,parent,hidden,created_at desc);
create index helpful_review on public.review_helpful(review);
create index likes_comment on public.comment_likes(comment);
create index report_open on public.community_reports(resolved,created_at desc);
-- Preserve every genuine historic rating without manufacturing a review body.
insert into public.manga_reviews(member,book,stars)
select s.member,s.book,s.stars from public.shelf s join public.items i on i.id=s.book where i.kind='manga' and s.stars between 1 and 5 on conflict do nothing;
insert into public.chapter_comments(id,member,chapter,body,spoiler,created_at,updated_at)
select a.id,a.member,c.id,a.body,coalesce(a.spoiler,false),coalesce(a.created_at,now()),coalesce(a.created_at,now())
from public.activity a join public.chapters c on c.id::text=a.subject where a.kind='comment' and char_length(trim(a.body)) between 1 and 2500 on conflict do nothing;
update public.chapter_comments c set parent=a.reply from public.activity a join public.chapter_comments p on p.id=a.reply
where c.id=a.id and c.chapter=p.chapter and p.id<>c.id;
insert into public.comment_likes(member,comment) select a.member,c.id from public.activity a join public.chapter_comments c on c.id::text=a.subject where a.kind='like' on conflict do nothing;
create view public.review_public_metrics with (security_invoker=true) as
select r.book, round(avg(r.stars),1) stars,count(*)::int count,
count(*) filter(where stars=1)::int one,count(*) filter(where stars=2)::int two,count(*) filter(where stars=3)::int three,
count(*) filter(where stars=4)::int four,count(*) filter(where stars=5)::int five
from public.manga_reviews r join public.members m on m.id=r.member where not r.hidden and not m.banned group by r.book;
create or replace view public.metrics with (security_invoker=true) as
select i.id, (select stars from public.review_public_metrics where book=i.id) stars,(select count(*)::int from public.shelf where book=i.id and status='Favorilerim') fans,count(v.day)::int views,count(v.day) filter(where v.day=current_date)::int daily,count(v.day) filter(where v.day>current_date-7)::int weekly from public.items i left join public.visits v on v.item=i.id group by i.id;
create view public.review_list with (security_invoker=true) as
select r.*, (select count(*)::int from public.review_helpful h where h.review=r.id) helpful from public.manga_reviews r join public.members m on m.id=r.member where not r.hidden and not m.banned;
create view public.comment_list with (security_invoker=true) as
select c.*, (select count(*)::int from public.comment_likes h where h.comment=c.id) likes,
(select count(*)::int from public.chapter_comments a join public.members am on am.id=a.member where a.parent=c.id and not a.hidden and not am.banned) replies
from public.chapter_comments c join public.members m on m.id=c.member where not c.hidden and not m.banned;
do $$ declare t text; begin
foreach t in array array['manga_reviews','chapter_comments','review_helpful','comment_likes','community_reports','community_restrictions'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from public,anon,authenticated',t);
execute format('grant all on public.%I to service_role',t);
end loop; end $$;
revoke all on public.review_public_metrics,public.review_list,public.comment_list from public,anon,authenticated;
grant select on public.review_public_metrics,public.review_list,public.comment_list to service_role;
commit;
