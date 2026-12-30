begin;
-- Private reading-position metadata only. No source, publication or chapter
-- configuration is changed. Existing native history remains untouched.
create table public.panel_reading_progress(
 member uuid references public.members on delete cascade,
 book text references public.items on delete cascade,
 label text not null check(label ~ '^[0-9]+([.-][0-9]+)?$' and length(label)<=32),
 link text not null,
 total integer not null check(total between 1 and 500),
 page integer not null check(page>=0 and page<total),
 event_ms bigint not null,
 next_label text,
 next_link text,
 hidden boolean not null default false,
 primary key(member,book,label)
);
create index panel_reading_member_time on public.panel_reading_progress(member,event_ms desc);
alter table public.panel_reading_progress enable row level security;
revoke all on public.panel_reading_progress from public,anon,authenticated;
grant select,insert,update,delete on public.panel_reading_progress to service_role;

-- Mirrors existing panel reader eligibility, including its current catalog-only
-- source flag. This checks existing metadata only, never retrieves media.
create function public.moe_panel_valid(p_book text,p_label text,p_link text) returns boolean
language sql stable set search_path='' as $$
select exists(
 select 1 from public.moe_matches m join public.moe_sources s on s.id=m.source
 join public.items i on i.id=m.book
 where m.book=p_book and i.kind='manga' and i.publish_at<=now()
 and m.decision='yes' and s.name='Toontaku' and s.enabled and not s.publish
 and m.external ~ '^https://toontaku[.]com/sitemap-series/[a-zA-Z0-9_-]+[.]xml$'
 and p_link=any(m.links)
 and p_link in (
  replace(replace(m.external,'/sitemap-series/','/seri/'),'.xml','/bolum/')||p_label,
  replace(replace(m.external,'/sitemap-series/','/seri/'),'.xml','/bolum/')||p_label||'/',
  replace(replace(m.external,'/sitemap-series/','/seri/'),'.xml','/bolum/bolum-')||p_label,
  replace(replace(m.external,'/sitemap-series/','/seri/'),'.xml','/bolum/bolum-')||p_label||'/',
  replace(replace(m.external,'/sitemap-series/','/seri/'),'.xml','/bolum/bolum/')||p_label,
  replace(replace(m.external,'/sitemap-series/','/seri/'),'.xml','/bolum/bolum/')||p_label||'/'
 )
 and p_label ~ '^[0-9]+([.-][0-9]+)?$' and length(p_label)<=32
);
$$;
revoke all on function public.moe_panel_valid(text,text,text) from public,anon,authenticated;
grant execute on function public.moe_panel_valid(text,text,text) to service_role;

create function public.moe_save_panel_progress(p_member uuid,p_book text,p_label text,p_link text,p_total integer,p_page integer,p_time bigint,p_next_label text,p_next_link text)
returns boolean language plpgsql set search_path='' as $$
begin
 if p_time<=0 or p_time>floor(extract(epoch from clock_timestamp())*1000)+60000 or p_page<0 or p_page>=p_total or p_total not between 1 and 500 then raise exception 'invalid progress';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_member::text||':'||p_book,0));
 if not exists(select 1 from public.members where id=p_member and not banned) or not public.moe_panel_valid(p_book,p_label,p_link) then raise exception 'forbidden';end if;
 if exists(select 1 from public.reading_cutoff where member=p_member and book=p_book and deleted_at>=p_time) then return false;end if;
 if not public.moe_panel_valid(p_book,p_next_label,p_next_link) then p_next_label=null;p_next_link=null;end if;
 insert into public.panel_reading_progress(member,book,label,link,total,page,event_ms,next_label,next_link,hidden)
 values(p_member,p_book,p_label,p_link,p_total,p_page,p_time,p_next_label,p_next_link,false)
 on conflict(member,book,label) do update set link=excluded.link,total=excluded.total,page=excluded.page,event_ms=excluded.event_ms,next_label=excluded.next_label,next_link=excluded.next_link,hidden=false
 where public.panel_reading_progress.event_ms<excluded.event_ms;
 return found;
end $$;
revoke all on function public.moe_save_panel_progress(uuid,text,text,text,integer,integer,bigint,text,text) from public,anon,authenticated;
grant execute on function public.moe_save_panel_progress(uuid,text,text,text,integer,integer,bigint,text,text) to service_role;

create function public.moe_panel_history(p_member uuid,p_book text default null)
returns table(data jsonb) language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.book,'readerType','panel','chapter','panel:'||p.label,'label',p.label,
 'page',p.page,'totalPages',p.total,'completed',p.page=p.total-1,'time',p.event_ms,'hidden',p.hidden,
 'offset',0,'marks','[]'::jsonb,'seen','[]'::jsonb,'seconds',0,
 'nextLabel',case when public.moe_panel_valid(p.book,p.next_label,p.next_link) then p.next_label else null end)
 from public.panel_reading_progress p
 where p.member=p_member and (p_book is null or p.book=p_book) and public.moe_panel_valid(p.book,p.label,p.link)
 order by p.event_ms desc limit 1000
$$;
revoke all on function public.moe_panel_history(uuid,text) from public,anon,authenticated;
grant execute on function public.moe_panel_history(uuid,text) to service_role;

create or replace function public.moe_home_progress(p_member uuid) returns table(data jsonb) language sql stable set search_path='' as $$
 select chosen.data from (
 select distinct on(book) merged.data,merged.stamp,merged.book from (
 select c.book,p.data,coalesce((p.data->>'time')::bigint,extract(epoch from p.updated_at)::bigint*1000) stamp
 from public.progress p join public.chapters c on c.id=p.chapter join public.items i on i.id=c.book
 where p.member=p_member and c.publish_at<=now() and i.publish_at<=now() and i.kind='manga'
 union all
 select ph.data->>'id',ph.data,(ph.data->>'time')::bigint from public.moe_panel_history(p_member,null) ph
 ) merged order by book,stamp desc,merged.data->>'chapter'
 ) chosen order by chosen.stamp desc limit 300
$$;
revoke all on function public.moe_home_progress(uuid) from public,anon,authenticated;
grant execute on function public.moe_home_progress(uuid) to service_role;

create or replace function public.moe_manage_progress(p_member uuid,p_book text,p_delete boolean) returns boolean language plpgsql set search_path='' as $$
declare cutoff bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 perform pg_advisory_xact_lock(hashtextextended(p_member::text||':'||p_book,0));
 if not exists(select 1 from public.members where id=p_member and not banned) then raise exception 'forbidden';end if;
 select greatest(cutoff,coalesce(max((p.data->>'time')::bigint),0)) into cutoff from public.progress p join public.chapters c on c.id=p.chapter where p.member=p_member and c.book=p_book;
 select greatest(cutoff,coalesce(max(event_ms),0)) into cutoff from public.panel_reading_progress where member=p_member and book=p_book;
 if p_delete then
  insert into public.reading_cutoff values(p_member,p_book,cutoff) on conflict(member,book) do update set deleted_at=greatest(public.reading_cutoff.deleted_at,excluded.deleted_at);
  delete from public.progress p using public.chapters c where p.chapter=c.id and p.member=p_member and c.book=p_book;
  delete from public.panel_reading_progress where member=p_member and book=p_book;
 else
  update public.progress p set data=p.data||jsonb_build_object('hidden',true,'time',cutoff) from public.chapters c where p.chapter=c.id and p.member=p_member and c.book=p_book;
  update public.panel_reading_progress set hidden=true,event_ms=cutoff where member=p_member and book=p_book;
 end if;
 return true;
end $$;
revoke all on function public.moe_manage_progress(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.moe_manage_progress(uuid,text,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
