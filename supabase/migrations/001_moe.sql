begin;
create table public.roles(name text primary key, permissions text[] not null default '{}');
insert into roles values ('Kurucu','{}'),('Yönetici','{manga,haber,bolum,gorunum,moderasyon,basvuru,magaza,bildirim,kayit}'),('Moderatör','{moderasyon}'),('Manga Editörü','{manga,bolum}'),('Çevirmen','{}'),('Redaktör','{}'),('Typesetter','{}'),('Cleaner','{}'),('Haber Editörü','{haber}'),('Üye','{}');
create table public.members(id uuid primary key references auth.users on delete cascade, username text unique not null check(username ~ '^[A-Za-z0-9_]{3,30}$'), profile jsonb not null default '{}',role text references roles default 'Üye' not null,banned boolean not null default false,created_at timestamptz default now());
create unique index usernames on members(lower(username));
create table public.foundation(id boolean primary key default true check(id), owner_id uuid unique not null references auth.users on delete restrict);
create function public.guard_member() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_uuid uuid;
begin
select owner_id into owner_uuid from public.foundation;
if tg_op='DELETE' then
if old.id=owner_uuid then raise exception 'protected';end if;
return old;
end if;
if new.id=owner_uuid then
 if new.role<>'Kurucu' or new.banned or new.username<>'Yusha' then raise exception 'protected';end if;
elsif lower(new.username)='yusha' or new.role='Kurucu' then raise exception 'reserved';end if;
return new;
end $$;
create trigger guard before insert or update or delete on members for each row execute function guard_member();
create function public.register_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
insert into public.members(id,username) values(new.id,coalesce(nullif(new.raw_user_meta_data->>'username',''),'u_'||left(replace(new.id::text,'-',''),20)));
return new;end $$;
create trigger moe_registration after insert on auth.users for each row execute function register_member();
create function public.claim_founder(verified_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
if not exists(select from auth.users where id=verified_id and email_confirmed_at is not null) then raise exception 'verified UUID required'; end if;
insert into public.foundation(owner_id) values(verified_id);
update public.members set username='Yusha',role='Kurucu',banned=false where id=verified_id;
if not found then raise exception 'missing member';end if;
end $$;
create table settings(id boolean primary key default true check(id),data jsonb not null default '{}');
insert into settings default values;
create table items(id text primary key check(id ~ '^[a-z0-9-]{1,100}$'),kind text not null check(kind in ('manga','haber','magaza')),data jsonb not null,author uuid references members on delete set null,created_at timestamptz not null default now(),publish_at timestamptz);
create unique index mal_unique on items((nullif(data->>'mal_id','')::bigint)) where kind='manga';
create index item_publication on items(kind,publish_at desc);
create table media(path text primary key,owner_id uuid references members on delete set null,width int not null,height int not null,bytes int not null,hash text unique not null,created_at timestamptz default now());
create table chapters(id uuid primary key default gen_random_uuid(),book text references items on delete cascade not null,num numeric(9,2) not null check(num>=0),title text not null,volume text not null default '1',publish_at timestamptz,created_at timestamptz default now(),unique(book,num));
create index chapters_list on chapters(book,publish_at,num);
create table pages(chapter uuid references chapters on delete cascade, position int check(position>0),path text not null references media,primary key(chapter,position),unique(chapter,path));
create function save_chapter(book_id text,chapter_num numeric,caption text,vol text,release_at timestamptz,files text[]) returns uuid language plpgsql set search_path=public as $$
declare cid uuid;
begin
if coalesce(cardinality(files),0) not between 1 and 500 or not exists(select from items where id=book_id and kind='manga') then raise exception 'incomplete'; end if;
insert into chapters(book,num,title,volume,publish_at) values(book_id,chapter_num,caption,vol,release_at)
on conflict(book,num) do update set title=excluded.title,volume=excluded.volume,publish_at=excluded.publish_at returning id into cid;
delete from pages where chapter=cid;
insert into pages select cid,ord,path from unnest(files) with ordinality a(path,ord);
return cid;
end $$;
create table progress(member uuid references members on delete cascade,chapter uuid references chapters on delete cascade, data jsonb not null,updated_at timestamptz default now(),primary key(member,chapter));
create table shelf(member uuid references members on delete cascade,book text references items on delete cascade,status text,stars int check(stars between 1 and 5),primary key(member,book));
create table activity(id uuid primary key default gen_random_uuid(),member uuid references members on delete cascade not null,kind text not null check(kind in ('comment','report','application','request','vote','like','follow','block')),subject text not null,body text not null,reply uuid references activity on delete cascade,spoiler boolean default false,pinned boolean default false,created_at timestamptz default now());
create index threads on activity(subject,created_at desc);
create unique index toggles on activity(member,kind,subject) where kind in ('vote','like','follow','block');
create table alerts(id uuid primary key default gen_random_uuid(),member uuid references members on delete cascade,body text not null,seen boolean default false,event text,created_at timestamptz default now(),unique(member,event));
create index inbox on alerts(member,created_at desc);
create table mal(member uuid primary key references members on delete cascade,handle text unique,list jsonb not null,updated_at timestamptz default now());
create table gifts(member uuid references members on delete cascade,item text references items on delete cascade,day date,primary key(member,item),unique(member,day));
create table audit(id bigint generated always as identity primary key,actor uuid,action text,resource text,created_at timestamptz default now());
create table visits(item text references items on delete cascade, visitor text,day date default current_date,primary key(item,visitor,day));
create table limits(key text primary key,hits int not null,until_at timestamptz not null);
create function allow_request(k text,maximum int,seconds int) returns boolean language plpgsql set search_path=public as $$
declare n int;begin
insert into limits values(k,1,now()+make_interval(secs=>seconds)) on conflict(key) do update set hits=case when limits.until_at<=now() then 1 else limits.hits+1 end,until_at=case when limits.until_at<=now() then excluded.until_at else limits.until_at end returning hits into n;
return n<=maximum;end $$;
create function notify_chapters() returns void language sql set search_path=public as $$
insert into alerts(member,body,event)
select s.member,(i.data->>'title')||' · Yeni bölüm '||c.num,'chapter:'||c.id from chapters c join items i on c.book=i.id join shelf s on s.book=i.id
where s.status is not null and c.publish_at<=now() and i.publish_at<=now() and c.publish_at>now()-interval '1 day' on conflict do nothing;
$$;
create view ranking with (security_invoker=true) as select member,count(*)::int points from progress group by member;
revoke all on ranking from anon,authenticated;grant select on ranking to service_role;
create view metrics with (security_invoker=true) as
select i.id, (select round(avg(stars),1) from shelf where book=i.id) stars,(select count(*)::int from shelf where book=i.id and status='Favorilerim') fans,count(v.day)::int views,count(v.day) filter(where v.day=current_date)::int daily,count(v.day) filter(where v.day>current_date-7)::int weekly from items i left join visits v on v.item=i.id group by i.id;
do $$ declare t text;begin
foreach t in array array['roles','members','foundation','settings','items','chapters','pages','media','activity','shelf','progress','mal','gifts','alerts','audit','visits','limits'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon,authenticated',t);
execute format('grant all on public.%I to service_role',t);
end loop; end $$;
revoke all on metrics from anon,authenticated;
grant select on metrics to service_role;
revoke execute on function claim_founder(uuid),guard_member(),register_member(),allow_request(text,int,int),save_chapter(text,numeric,text,text,timestamptz,text[]),notify_chapters() from public,anon,authenticated;
grant execute on function allow_request(text,int,int),save_chapter(text,numeric,text,text,timestamptz,text[]),notify_chapters() to service_role;
grant select on alerts to authenticated;
create policy own_alerts on alerts for select to authenticated using(member=(select auth.uid()));
do $$ begin if exists(select from pg_publication where pubname='supabase_realtime') then alter publication supabase_realtime add table alerts;end if;end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) select b,b,false,33554432,array['image/jpeg','image/png','image/webp','image/avif'] from unnest(array['moe-incoming','moe-pages']) b;
-- Only signed upload tokens issued by the server may write into quarantine.
commit;
