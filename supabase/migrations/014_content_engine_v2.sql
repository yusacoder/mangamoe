begin;
alter table public.chapters add column variant text not null default '';
alter table public.chapters add constraint moe_chapter_identity unique(book,num,variant);
alter table public.chapters drop constraint chapters_book_num_key;
alter table public.moe_versions add column series text;
update public.moe_versions v set series=(select m.external from public.moe_matches m join public.chapters c on c.book=m.book where c.id=v.chapter and m.source=v.source and (decision='yes' or automatic) order by decision nulls last limit 1);
alter table public.moe_versions alter column series set not null;
alter table public.moe_versions drop constraint moe_versions_pkey,add primary key(source,series,external);
alter table public.moe_jobs add column priority smallint not null default 0, add column book text, add column stage text not null default 'catalog';
alter table public.moe_matches add column issue text,add column available int not null default 0;
create function public.moe_decide(src uuid, ext text, target text, choice text) returns void language plpgsql set search_path=public as $$
begin
 perform from moe_sources where id=src for update;
 if choice='yes' then update moe_matches set decision='no' where source=src and external=ext and book<>target and decision='yes';end if;
 update moe_matches set decision=coalesce(choice,decision) where source=src and external=ext and book=target;
 if not found then raise exception 'missing'; end if;
 if choice is distinct from 'no' then
 insert into moe_jobs(source,task,payload,priority,book,stage) values(src,'series:'||md5(ext)||':'||target,jsonb_build_object('series',ext,'book',target),10,target,'discovery') on conflict do nothing;
 end if;
end $$;
revoke all on function public.moe_decide(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.moe_decide(uuid,text,text,text) to service_role;
create or replace function save_chapter(book_id text,chapter_num numeric,caption text,vol text,release_at timestamptz,files text[]) returns uuid language plpgsql set search_path=public as $$
declare cid uuid;
begin
if coalesce(cardinality(files),0) not between 1 and 500 or not exists(select from items where id=book_id and kind='manga') then raise exception 'incomplete'; end if;
insert into chapters(book,num,title,volume,publish_at) values(book_id,chapter_num,caption,vol,release_at)
on conflict(book,num,variant) do update set title=excluded.title,volume=excluded.volume,publish_at=excluded.publish_at returning id into cid;
delete from pages where chapter=cid;
insert into pages select cid,ord,path from unnest(files) with ordinality a(path,ord);
return cid;
end $$;
create or replace function public.moe_claim() returns setof public.moe_jobs language plpgsql set search_path=public as $$
declare j uuid;
begin
 update moe_jobs set state='error',result='timeout',lease=null where state='running' and due<=now() and attempts>=7;
 with due_sources as (update moe_sources set due=now()+interval '6 hours' where enabled and due<=now() and not exists(select 1 from moe_jobs where source=moe_sources.id and task='catalog' and state in ('waiting','running')) returning id)
 insert into moe_jobs(source) select id from due_sources on conflict do nothing;
 select q.id into j from moe_jobs q join moe_sources s on q.source=s.id
 where s.enabled and q.state in ('waiting','running') and q.due<=now()
 and not exists(select from moe_jobs b where b.source=s.id and b.state='running' and b.due>now())
 order by q.priority desc,q.due,q.created limit 1 for update of s,q skip locked;
 return query update moe_jobs set state='running',attempts=attempts+1,lease=gen_random_uuid(),due=now()+interval '2 minutes',updated=now()
 where id=j returning *;
end $$;

create or replace function public.moe_release(job uuid,token uuid,images jsonb) returns text language plpgsql set search_path=public as $$
declare q moe_jobs; s moe_sources; p jsonb; cid uuid; old moe_versions; paths_new text[]; fresh boolean; stamp timestamptz; item items; v text:=''; n numeric;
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
 select array_agg(x->>'path' order by pos) into paths_new from jsonb_array_elements(images) with ordinality a(x,pos);
 if cardinality(paths_new)<>(select count(distinct z) from unnest(paths_new) z) then raise exception 'duplicate';end if;
 if (p->>'number') ~ '^[0-9]{1,7}([.][0-9]{1,5})?$' then
 n=trunc((p->>'number')::numeric,2);
 if trim_scale(n)::text<>p->>'number' then v=p->>'number';end if;
 else n=0;v=p->>'number';end if;
 insert into chapters(book,num,variant,title,volume,publish_at,created_at) values(item.id,n,v,coalesce(p->>'chapterTitle',''),p->>'volume',stamp,stamp)
 on conflict(book,num,variant) do nothing returning id into cid;
 fresh=found;
 if not fresh then
 select id into cid from chapters where book=item.id and num=n and variant=v and volume=p->>'volume' for update;
 if not exists(select from moe_versions v where v.chapter=cid and v.label=p->>'number' and v.paths=(select array_agg(path order by position) from pages where chapter=cid)) then return 'protected';end if;
 end if;
 select * into old from moe_versions where source=s.id and series=p->>'series' and external=p->>'externalChapterId';
 if found and old.chapter<>cid then raise exception 'conflict';end if;
 insert into media(path,width,height,bytes,hash,source_url)
 select x->>'path',(x->>'width')::int,(x->>'height')::int,0,x->>'path',x->>'url' from jsonb_array_elements(images) x on conflict(path) do nothing;
 if fresh or old.paths=(select array_agg(path order by position) from pages where chapter=cid) then
 delete from pages where chapter=cid;
 insert into pages select cid,ord,path from unnest(paths_new) with ordinality a(path,ord);
 end if;
 insert into moe_versions(source,series,external,chapter,label,paths,published) values(s.id,p->>'series',p->>'externalChapterId',cid,p->>'number',paths_new,stamp)
 on conflict(source,series,external) do update set paths=excluded.paths,checked=now();
 if fresh and stamp>s.baseline and item.publish_at<=now() then
 insert into alerts(member,body,event) select member,(item.data->>'title')||' · Yeni bölüm '||(p->>'number'),'chapter:'||cid||':'||item.id
 from shelf where book=item.id and status is not null on conflict do nothing;
 end if;
 return case when fresh then 'published' else 'version' end;
end $$;

create table public.moe_ticks(token uuid primary key, expires timestamptz not null);
alter table public.moe_ticks enable row level security;
revoke all on public.moe_ticks from public,anon,authenticated;
grant select,delete on public.moe_ticks to service_role;
create view public.moe_version_counts with(security_invoker=true) as select v.source,v.series,c.book,count(*) as total from public.moe_versions v join public.chapters c on c.id=v.chapter group by v.source,v.series,c.book;
revoke all on public.moe_version_counts from public,anon,authenticated;
grant select on public.moe_version_counts to service_role;
notify pgrst, 'reload schema';
commit;
