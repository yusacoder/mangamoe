begin;
-- Service-only serialized reading updates. Existing rows keep their identifiers.
create table public.reading_cutoff(
 member uuid references public.members on delete cascade,
 book text references public.items on delete cascade,
 deleted_at bigint not null,
 primary key(member,book)
);
alter table public.reading_cutoff enable row level security;
revoke all on table public.reading_cutoff from public,anon,authenticated;
grant select,insert,update,delete on table public.reading_cutoff to service_role;

create function public.moe_save_progress(p_member uuid,p_data jsonb) returns boolean language plpgsql set search_path='' as $$
declare cid uuid := (p_data->>'chapter')::uuid; bid text := p_data->>'id'; stamp bigint := (p_data->>'time')::bigint; current_ms bigint := floor(extract(epoch from clock_timestamp())*1000); count_pages integer; position integer := (p_data->>'page')::integer;
begin
 if stamp<=0 or stamp>current_ms+60000 then raise exception 'invalid reading time';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_member::text||':'||bid,0));
 if not exists(select 1 from public.members where id=p_member and not banned) then raise exception 'forbidden';end if;
 select count(*) into count_pages from public.pages p join public.chapters c on c.id=p.chapter join public.items i on i.id=c.book where p.chapter=cid and c.book=bid and c.publish_at<=now() and i.publish_at<=now() and i.kind='manga';
 if count_pages<1 or position<0 or position>=count_pages then raise exception 'invalid chapter';end if;
 if exists(select 1 from public.reading_cutoff where member=p_member and book=bid and deleted_at>=stamp) then return false;end if;
 insert into public.progress(member,chapter,data,updated_at)
 values(p_member,cid,p_data||jsonb_build_object('totalPages',count_pages,'completed',position=count_pages-1 and (p_data->'seen') @> jsonb_build_array(count_pages-1),'hidden',false),to_timestamp(stamp/1000.0))
 on conflict(member,chapter) do update set data=excluded.data,updated_at=excluded.updated_at
 where coalesce((public.progress.data->>'time')::bigint,0)<stamp;
 return found;
end $$;
revoke all on function public.moe_save_progress(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.moe_save_progress(uuid,jsonb) to service_role;

create function public.moe_manage_progress(p_member uuid,p_book text,p_delete boolean) returns boolean language plpgsql set search_path='' as $$
declare cutoff bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 perform pg_advisory_xact_lock(hashtextextended(p_member::text||':'||p_book,0));
 if not exists(select 1 from public.members where id=p_member and not banned) then raise exception 'forbidden';end if;
 select greatest(cutoff,coalesce(max((p.data->>'time')::bigint),0)) into cutoff from public.progress p join public.chapters c on c.id=p.chapter where p.member=p_member and c.book=p_book;
 if p_delete then
  insert into public.reading_cutoff values(p_member,p_book,cutoff) on conflict(member,book) do update set deleted_at=greatest(public.reading_cutoff.deleted_at,excluded.deleted_at);
  delete from public.progress p using public.chapters c where p.chapter=c.id and p.member=p_member and c.book=p_book;
 else
  update public.progress p set data=p.data||jsonb_build_object('hidden',true,'time',cutoff) from public.chapters c where p.chapter=c.id and p.member=p_member and c.book=p_book;
 end if;
 return true;
end $$;
revoke all on function public.moe_manage_progress(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.moe_manage_progress(uuid,text,boolean) to service_role;
create function public.moe_home_progress(p_member uuid) returns table(data jsonb) language sql stable set search_path='' as $$
 select chosen.data from (
 select distinct on(c.book) p.data,p.updated_at from public.progress p join public.chapters c on c.id=p.chapter join public.items i on i.id=c.book
 where p.member=p_member and c.publish_at<=now() and i.publish_at<=now() and i.kind='manga'
 order by c.book,p.updated_at desc,p.chapter
 ) chosen order by chosen.updated_at desc limit 300
$$;
revoke all on function public.moe_home_progress(uuid) from public,anon,authenticated;
grant execute on function public.moe_home_progress(uuid) to service_role;

commit;
