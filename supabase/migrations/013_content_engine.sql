begin;
create table public.moe_sources(
 id uuid primary key default gen_random_uuid(), name text not null unique, url text not null unique,
 publish boolean not null default false, enabled boolean not null default true,
 checked timestamptz, due timestamptz not null default now(), duration_ms int, entries int,
 hosts text[] not null default '{}', fallback text, baseline timestamptz
);
insert into public.moe_sources(name,url,fallback) values
 ('MangaBul','https://mangabul.com/sitemap.xml','https://mangabul.com/manga'),
 ('MonoManga','https://monomanga.com.tr/sitemap/0','https://monomanga.com.tr/manga'),
 ('TRManga','https://trmanga.com/sitemaps/webtoons.xml','https://trmanga.com/webtoon-listesi'),
 ('Toontaku','https://toontaku.com/sitemap.xml','https://toontaku.com/seriler');
create table public.moe_matches(
 source uuid references public.moe_sources not null, external text not null, book text references public.items on delete cascade not null,
 title text not null, meta jsonb not null, score int not null check(score between 0 and 100), reasons text[] not null,
 automatic boolean not null, decision text check(decision in ('yes','no')), found int, links text[], gaps int[], checked timestamptz default now(),
 primary key(source,external,book)
);
create unique index moe_one_choice on public.moe_matches(source,external) where decision='yes';
create table public.moe_jobs(
 id uuid primary key default gen_random_uuid(), source uuid not null references public.moe_sources,
 task text not null default 'catalog', payload jsonb, checkpoint jsonb, state text not null default 'waiting' check(state in ('waiting','running','done','error','cancelled')),
 attempts int not null default 0, due timestamptz not null default now(), lease uuid, result text,
 created timestamptz not null default now(), updated timestamptz not null default now()
);
create unique index moe_active on public.moe_jobs(source,task) where state in ('waiting','running');
create index moe_due on public.moe_jobs(due) where state in ('waiting','running');
create table public.moe_versions(
 source uuid references public.moe_sources not null, external text not null, chapter uuid references public.chapters on delete cascade not null,
 label text not null, paths text[] not null, published timestamptz not null, checked timestamptz default now(),
 primary key(source,external),unique(chapter,source)
);
do $$ declare t text;begin
 foreach t in array array['moe_sources','moe_matches','moe_jobs','moe_versions'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
create function public.moe_wake() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='manga' and coalesce(new.data->>'autoResearch','yes')<>'no' then
 update public.moe_sources set due=now() where enabled;
 end if;
 return new;
end $$;
create trigger moe_added after insert on public.items for each row execute function public.moe_wake();
create function public.moe_claim() returns setof public.moe_jobs language plpgsql set search_path=public as $$
declare j uuid;
begin
 update moe_jobs set state='error',result='timeout',lease=null where state='running' and due<=now() and attempts>=7;
 insert into moe_jobs(source) select id from moe_sources where enabled and due<=now() on conflict do nothing;
 update moe_sources set due=now()+interval '6 hours' where enabled and due<=now();
 select q.id into j from moe_jobs q join moe_sources s on q.source=s.id
 where s.enabled and q.state in ('waiting','running') and q.due<=now()
 and not exists(select from moe_jobs b where b.source=s.id and b.state='running' and b.due>now())
 order by q.due,q.created limit 1 for update of s,q skip locked;
 return query update moe_jobs set state='running',attempts=attempts+1,lease=gen_random_uuid(),due=now()+interval '2 minutes',updated=now()
 where id=j returning *;
end $$;

-- A transaction publishes all pages together. Existing manual chapters are never replaced.
create function public.moe_release(job uuid,token uuid,images jsonb) returns text language plpgsql set search_path=public as $$
declare q moe_jobs; s moe_sources; p jsonb; cid uuid; old moe_versions; paths_new text[]; fresh boolean; stamp timestamptz; item items;
begin
 select * into q from moe_jobs where id=job and lease=token and state='running' and due>now() for update;
 select * into s from moe_sources where id=q.source and enabled and publish for update;
 if s.id is null then raise exception 'inactive'; end if;
 p=q.payload;
 select * into item from items where id=p->>'book' and kind='manga' and data->>'format'<>'Light Novel' and data->>'autoResearch' is distinct from 'no' for update;
 if item.id is null or item.data->>'mal_id' is distinct from p->>'mal' or not exists(
 select from moe_matches m where m.source=s.id and m.external=p->>'series' and m.book=item.id and
 (decision='yes' or (decision is null and automatic and not exists(select from moe_matches x where x.source=s.id and x.external=m.external and x.decision='yes'))))
 then raise exception 'match';end if;
 stamp=(p->>'publishedAt')::timestamptz;
 if stamp>now() or p->>'language'<>'tr' or jsonb_array_length(images)<>(p->>'pageCount')::int or jsonb_array_length(images) not between 1 and 500 then raise exception 'pages'; end if;
 select array_agg(x->>'path' order by n) into paths_new from jsonb_array_elements(images) with ordinality a(x,n);
 if cardinality(paths_new)<>(select count(distinct v) from unnest(paths_new) v) then raise exception 'duplicate';end if;
 insert into chapters(book,num,title,volume,publish_at,created_at) values(item.id,(p->>'number')::numeric,coalesce(p->>'chapterTitle',''),p->>'volume',stamp,stamp)
 on conflict(book,num) do nothing returning id into cid;
 fresh=found;
 if not fresh then
 select id into cid from chapters where book=item.id and num=(p->>'number')::numeric and volume=p->>'volume' for update;
 if not exists(select from moe_versions v where v.chapter=cid and v.label=p->>'number' and v.paths=(select array_agg(path order by position) from pages where chapter=cid)) then return 'protected';end if;
 end if;
 select * into old from moe_versions where source=s.id and external=p->>'externalChapterId';
 if found and old.chapter<>cid then raise exception 'conflict';end if;
 insert into media(path,width,height,bytes,hash,source_url)
 select x->>'path',(x->>'width')::int,(x->>'height')::int,0,x->>'path',x->>'url' from jsonb_array_elements(images) x on conflict(path) do nothing;
 if fresh or old.paths=(select array_agg(path order by position) from pages where chapter=cid) then
 delete from pages where chapter=cid;
 insert into pages select cid,n,path from unnest(paths_new) with ordinality a(path,n);
 end if;
 insert into moe_versions(source,external,chapter,label,paths,published) values(s.id,p->>'externalChapterId',cid,p->>'number',paths_new,stamp)
 on conflict(source,external) do update set paths=excluded.paths,checked=now();
 if fresh and stamp>s.baseline and item.publish_at<=now() then
 insert into alerts(member,body,event) select member,(item.data->>'title')||' · Yeni bölüm '||(p->>'number'),'chapter:'||cid||':'||item.id
 from shelf where book=item.id and status is not null on conflict do nothing;
 end if;
 return case when fresh then 'published' else 'version' end;
end $$;
create or replace function public.notify_chapters() returns void language sql set search_path=public as $$
insert into alerts(member,body,event)
select s.member,(i.data->>'title')||' · Yeni bölüm '||c.num,'chapter:'||c.id from chapters c join items i on c.book=i.id join shelf s on s.book=i.id
where s.status is not null and c.publish_at<=now() and i.publish_at<=now() and c.publish_at>now()-interval '1 day'
and not exists(select from moe_versions where chapter=c.id) on conflict do nothing;
$$;
revoke execute on function public.moe_wake(),public.moe_claim(),public.moe_release(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.moe_claim(),public.moe_release(uuid,uuid,jsonb) to service_role;
commit;
