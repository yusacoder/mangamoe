begin;
set local lock_timeout='5s';
-- All social data is mediated by the verified server session. No raw presence feed.
create table public.reader_preferences(
 member uuid primary key references public.members on delete cascade,
 visibility text not null default 'none' check(visibility in('everyone','followers','mutual','none')),
 chapter_visibility text not null default 'none' check(chapter_visibility in('everyone','followers','mutual','none')),
 waves text not null default 'mutual' check(waves in('everyone','followers','mutual','none')),
 introductions text not null default 'mutual' check(introductions in('everyone','followers','mutual','none')),
 dnd_until timestamptz, invisible boolean not null default false
);
create table public.reader_presence(
 member uuid not null references public.members on delete cascade,
 tab uuid not null,book text not null references public.items on delete cascade,
 chapter text check(length(chapter) between 1 and 64 and chapter !~ '[[:cntrl:]]'),
 expires_at timestamptz not null,primary key(member,tab)
);
create index reader_presence_book on public.reader_presence(book,expires_at desc);
create index reader_presence_expiry on public.reader_presence(expires_at);
create table public.reader_waves(
 id uuid primary key default gen_random_uuid(),sender uuid not null references public.members on delete cascade,
 recipient uuid not null references public.members on delete cascade,book text not null references public.items on delete cascade,
 created_at timestamptz not null default now(),replied_at timestamptz,check(sender<>recipient)
);
create index reader_wave_send on public.reader_waves(sender,created_at desc);
create index reader_wave_receive on public.reader_waves(recipient,created_at desc);
create table public.introduction_requests(
 id uuid primary key default gen_random_uuid(),sender uuid not null references public.members on delete cascade,
 recipient uuid not null references public.members on delete cascade,book text not null references public.items on delete cascade,
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '7 days',answered_at timestamptz,
 status text not null default 'pending' check(status in('pending','accepted','rejected','withdrawn','expired')),
 check(sender<>recipient)
);
create index reader_introduction_send on public.introduction_requests(sender,created_at desc);
create index reader_introduction_receive on public.introduction_requests(recipient,created_at desc);
create unique index reader_introduction_pending on public.introduction_requests(least(sender,recipient),greatest(sender,recipient)) where status='pending';
create table public.private_social_accounts(member uuid primary key references public.members on delete cascade,
 instagram text not null default '' check(instagram='' or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
 discord text not null default '' check(discord='' or discord ~ '^[a-z0-9_.]{2,32}$'));
-- A contact-sharing capability is intentionally not activated without a trusted age-verification mechanism.
create table public.social_share_permissions(request uuid not null references public.introduction_requests on delete cascade,
 owner_id uuid not null references public.members on delete cascade, recipient uuid not null references public.members on delete cascade,
 platform text not null check(platform in('instagram','discord')), revoked_at timestamptz,
 primary key(request,owner_id,platform),check(owner_id<>recipient));
create table public.reader_social_mutes(member uuid references public.members on delete cascade,target uuid references public.members on delete cascade,primary key(member,target),check(member<>target));
create table public.reader_social_reports(id uuid primary key default gen_random_uuid(),reporter uuid not null references public.members on delete cascade,
 target uuid not null references public.members on delete cascade,reason text not null check(reason in('spam','persistent','harassment','profile','fake','fraud','contact','other')),
 created_at timestamptz not null default now(),resolved_at timestamptz,resolved_by uuid references public.members on delete set null,
 check(reporter<>target));
create index reader_social_report_open on public.reader_social_reports(created_at desc) where resolved_at is null;
create unique index reader_social_report_once on public.reader_social_reports(reporter,target,reason) where resolved_at is null;
create table public.reader_social_restrictions(member uuid primary key references public.members on delete cascade,
 ends_at timestamptz not null,reason text not null,actor uuid references public.members on delete set null);
do $$declare t text; begin
 foreach t in array array['reader_preferences','reader_presence','reader_waves','introduction_requests','private_social_accounts','social_share_permissions','reader_social_mutes','reader_social_reports','reader_social_restrictions'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end$$;

create function public.reader_social_active(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.desk_access d where d.id=p_member and not d.banned and not d.suspended)
 and not exists(select 1 from public.user_sanctions s where s.member=p_member and s.kind in('ban','suspend') and s.lifted is null and (s.ends is null or s.ends>now()))
$$;
create function public.reader_social_restricted(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.reader_social_restrictions where member=p_member and ends_at>now())
 or exists(select 1 from public.community_restrictions where member=p_member)
 or exists(select 1 from public.user_sanctions s where s.member=p_member and s.kind='mute' and s.lifted is null and (s.ends is null or s.ends>now()))
$$;
create function public.reader_social_following(p_viewer uuid,p_subject uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.activity where kind='follow' and member=p_viewer and subject=p_subject::text and not hidden and not spam)
$$;
create function public.reader_social_blocked(p_viewer uuid,p_subject uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.activity where kind='block' and ((member=p_viewer and subject=p_subject::text) or (member=p_subject and subject=p_viewer::text)))
$$;
create function public.reader_social_scope(p_viewer uuid,p_subject uuid,p_scope text) returns boolean language sql stable set search_path='' as $$
 select p_viewer=p_subject or case p_scope
 when 'everyone' then true
 when 'followers' then public.reader_social_following(p_viewer,p_subject)
 when 'mutual' then public.reader_social_following(p_viewer,p_subject) and public.reader_social_following(p_subject,p_viewer)
 else false end
$$;
create function public.reader_social_book(p_book text) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.items where id=p_book and kind='manga' and publish_at<=now() and not archived)
$$;
create function public.reader_social_visible(p_viewer uuid,p_subject uuid) returns boolean language sql stable set search_path='' as $$
 select public.reader_social_active(p_viewer) and public.reader_social_active(p_subject)
 and not public.reader_social_blocked(p_viewer,p_subject)
 and not exists(select 1 from public.reader_social_mutes where member=p_viewer and target=p_subject)
 and exists(select 1 from public.reader_preferences p join public.members m on m.id=p.member where p.member=p_subject
 and not p.invisible and p.visibility<>'none' and (coalesce(m.profile->>'private','')<>'Evet' or p_viewer=p_subject)
 and public.reader_social_scope(p_viewer,p_subject,p.visibility))
$$;
-- Unknown-age members may interact only via mutual following, regardless of permissive settings. No contact data leaves the provider.
create function public.reader_social_allowed(p_sender uuid,p_recipient uuid,p_mode text) returns boolean language sql stable set search_path='' as $$
 select p_sender<>p_recipient and public.reader_social_active(p_sender) and public.reader_social_active(p_recipient)
 and not public.reader_social_restricted(p_sender) and not public.reader_social_restricted(p_recipient)
 and not public.reader_social_blocked(p_sender,p_recipient)
 and not exists(select 1 from public.reader_social_mutes where (member=p_recipient and target=p_sender) or (member=p_sender and target=p_recipient))
 and public.reader_social_following(p_sender,p_recipient) and public.reader_social_following(p_recipient,p_sender)
 and exists(select from public.reader_preferences p where p.member=p_recipient and not p.invisible and p.visibility<>'none'
 and (p.dnd_until is null or p.dnd_until<=now()) and
 public.reader_social_scope(p_sender,p_recipient,case p_mode when 'wave' then p.waves when 'intro' then p.introductions else 'none' end))
$$;
create function public.reader_social_person(p_viewer uuid,p_subject uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',m.id,'username',m.username,'role',case when d.founder then 'Kurucu' else 'Üye' end,'duties',d.duties,
 'avatar',case when coalesce(m.profile->>'private','')<>'Evet' or p_viewer=p_subject then
 case when m.profile->>'avatar' ~ ('^/api/profile-media/'|| m.id ||'/avatar/[a-f0-9-]{36}\.webp$') then m.profile->>'avatar' else null end end,
 'banner',case when coalesce(m.profile->>'private','')<>'Evet' or p_viewer=p_subject then
 case when m.profile->>'banner' ~ ('^/api/profile-media/'|| m.id ||'/banner/[a-f0-9-]{36}\.webp$') then m.profile->>'banner' else null end end,
 'badge',case when coalesce(m.profile->>'private','')<>'Evet' or p_viewer=p_subject then left(m.profile->>'badge',100) end,
 'frame',case when coalesce(m.profile->>'private','')<>'Evet' or p_viewer=p_subject then (select data->>'cover' from public.items where id=m.profile->>'frame' and kind='magaza' and publish_at<=now() and not archived and data->>'cover' ~ '^/[A-Za-z0-9_][A-Za-z0-9_./%-]*$') end)
 from public.members m join public.desk_access d on d.id=m.id where m.id=p_subject and public.reader_social_active(m.id) and not public.reader_social_blocked(p_viewer,m.id)
$$;
create function public.reader_social_read(p_member uuid,p_book text default null,p_target uuid default null) returns jsonb language plpgsql stable set search_path='' as $$
declare pref jsonb; contacts jsonb; readers jsonb; requests jsonb; waves jsonb; blocked jsonb; muted jsonb; total_readers bigint;
begin
 if not public.reader_social_active(p_member) or (p_book is not null and not public.reader_social_book(p_book)) then raise exception 'forbidden';end if;
 select jsonb_build_object('visibility',rp.visibility,'chapterVisibility',rp.chapter_visibility,'waves',rp.waves,'introductions',rp.introductions,'invisible',rp.invisible,'dndUntil',case when rp.dnd_until='infinity'::timestamptz then 'forever' when rp.dnd_until>now() then to_char(rp.dnd_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') else null end) into pref from public.reader_preferences rp where rp.member=p_member;
 pref:=coalesce(pref,'{"visibility":"none","chapterVisibility":"none","waves":"mutual","introductions":"mutual","invisible":false,"dndUntil":null}'::jsonb);
 select jsonb_build_object('instagram',instagram,'discord',discord) into contacts from public.private_social_accounts where member=p_member;
 select count(*) into total_readers from (select distinct on(member) member,book,expires_at from public.reader_presence where expires_at>now() and public.reader_social_book(book) order by member,expires_at desc,tab) latest where (p_book is null or book=p_book) and (p_target is null or member=p_target) and (p_book is not null or p_target is not null) and public.reader_social_visible(p_member,member);
 select coalesce(jsonb_agg(public.reader_social_person(p_member,x.member) || jsonb_build_object('book',x.book,'bookTitle',(select left(data->>'title',200) from public.items where id=x.book),
  'chapter',case when public.reader_social_scope(p_member,x.member,p.chapter_visibility) then x.chapter else null end,
  'following',public.reader_social_following(p_member,x.member),
  'canWave',public.reader_social_allowed(p_member,x.member,'wave') and exists(select from public.reader_presence me where member=p_member and book=x.book and expires_at>now()) and public.reader_social_visible(x.member,p_member) and not exists(select from public.reader_waves w where w.sender=p_member and w.recipient=x.member and w.created_at>now()-interval '30 minutes'),
  'canIntroduce',public.reader_social_allowed(p_member,x.member,'intro') and exists(select from public.reader_presence me where member=p_member and book=x.book and expires_at>now()) and public.reader_social_visible(x.member,p_member) and not exists(select from public.introduction_requests i where ((i.sender=p_member and i.recipient=x.member) or (i.sender=x.member and i.recipient=p_member)) and i.status='pending' and i.expires_at>now()) and not exists(select from public.introduction_requests i where i.sender=p_member and i.recipient=x.member and i.status='rejected' and i.answered_at>now()-interval '30 days'))), '[]') into readers
 from (select * from (select distinct on(member) member,book,chapter,expires_at from public.reader_presence where expires_at>now() and public.reader_social_book(book) order by member,expires_at desc,tab) latest where (p_book is null or book=p_book) and (p_target is null or member=p_target) and (p_book is not null or p_target is not null) and public.reader_social_visible(p_member,member) order by expires_at desc limit 100) x join public.reader_preferences p on p.member=x.member;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'direction',case when x.sender=p_member then 'outgoing' else 'incoming' end,'status',case when x.status='pending' and x.expires_at<=now() then 'expired' else x.status end,'book',x.book,'bookTitle',(select left(data->>'title',200) from public.items where id=x.book),'createdAt',x.created_at,'expiresAt',x.expires_at,'person',public.reader_social_person(p_member,case when x.sender=p_member then x.recipient else x.sender end)) order by x.created_at desc),'[]') into requests
 from (select * from public.introduction_requests where (sender=p_member or recipient=p_member) and public.reader_social_person(p_member,case when sender=p_member then recipient else sender end) is not null order by created_at desc limit 100) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'direction',case when sender=p_member then 'outgoing' else 'incoming' end,'book',x.book,'bookTitle',(select left(data->>'title',200) from public.items where id=x.book),'createdAt',x.created_at,'replied',x.replied_at is not null,'canReply',x.recipient=p_member and x.replied_at is null and x.created_at>now()-interval '7 days' and public.reader_social_allowed(p_member,x.sender,'wave'),'person',public.reader_social_person(p_member,case when sender=p_member then recipient else sender end)) order by created_at desc),'[]') into waves
 from (select * from public.reader_waves where (sender=p_member or recipient=p_member) and public.reader_social_person(p_member,case when sender=p_member then recipient else sender end) is not null order by created_at desc limit 100) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'username',m.username)),'[]') into blocked from public.activity a join public.members m on a.subject=m.id::text where a.member=p_member and a.kind='block';
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'username',m.username)),'[]') into muted from public.reader_social_mutes u join public.members m on m.id=u.target where u.member=p_member;
 return jsonb_build_object('preferences',pref,'readers',readers,'readerCount',total_readers,'reader',case when p_target is not null then readers->0 else null end,'requests',requests,'waves',waves,'contacts',coalesce(contacts,'{"instagram":"","discord":""}'::jsonb),'contactSharingAvailable',false,'blocks',blocked,'mutes',muted);
end$$;

create function public.reader_social_block_cleanup() returns trigger language plpgsql set search_path='' as $$
declare other uuid;
begin
 if new.kind='block' and new.subject ~ '^[0-9a-fA-F-]{36}$' then
  other:=new.subject::uuid;
  perform pg_advisory_xact_lock(hashtextextended('reader-pair:'||least(new.member,other)::text||':'||greatest(new.member,other)::text,0));
  update public.introduction_requests set status='withdrawn',answered_at=now() where status='pending' and ((sender=new.member and recipient=other) or (sender=other and recipient=new.member));
  update public.social_share_permissions set revoked_at=now() where revoked_at is null and ((owner_id=new.member and recipient=other) or (owner_id=other and recipient=new.member));
 end if;
 return new;
end$$;
-- Only server-side writes can create activity rows; no trigger privilege escalation.
create trigger reader_social_block_cleanup after insert on public.activity for each row execute function public.reader_social_block_cleanup();

create function public.reader_social_write(p_member uuid,p_action text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare v_target uuid; target_book text; target_chapter text; tab_id uuid; request_id uuid;
 w public.reader_waves; intro public.introduction_requests; expires timestamptz; now_at timestamptz:=now();
 reason text; outcome text; done_id uuid;
begin
 if not public.reader_social_active(p_member) then raise exception 'forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended('reader-actor:'||p_member::text,0));
 if p_action='preferences' then
  if p->>'dndUntil'='forever' then expires:='infinity';
  elsif p->>'dndUntil' is not null then expires:=(p->>'dndUntil')::timestamptz;
   if expires<=now_at then expires:=null;elsif expires>now_at+interval '24 hours 2 minutes' then raise exception 'forbidden';end if;
  end if;
  insert into public.reader_preferences(member,visibility,chapter_visibility,waves,introductions,invisible,dnd_until)
  values(p_member,p->>'visibility',p->>'chapterVisibility',p->>'waves',p->>'introductions',coalesce((p->>'invisible')::boolean,false),expires)
  on conflict(member) do update set visibility=excluded.visibility,chapter_visibility=excluded.chapter_visibility,waves=excluded.waves,introductions=excluded.introductions,invisible=excluded.invisible,dnd_until=excluded.dnd_until;
  if p->>'visibility'='none' or (p->>'invisible')::boolean then delete from public.reader_presence where member=p_member;end if;
 elsif p_action='heartbeat' then
  target_book:=p->>'book';tab_id:=(p->>'tab')::uuid;target_chapter:=nullif(p->>'chapter','');
  if not public.reader_social_book(target_book) then raise exception 'forbidden';end if;
  delete from public.reader_presence where (member,tab) in (select member,tab from public.reader_presence where expires_at<=now_at order by expires_at limit 200);
  if not exists(select 1 from public.reader_preferences r join public.members m on m.id=r.member where r.member=p_member and r.visibility<>'none' and not r.invisible and coalesce(m.profile->>'private','')<>'Evet') then
   delete from public.reader_presence where member=p_member;
   return '{"ok":true}'::jsonb;
  end if;
  if p->>'cid' is not null then
   select coalesce(nullif(c.variant,''),trim_scale(c.num)::text) into target_chapter from public.chapters c where c.id=(p->>'cid')::uuid and c.book=target_book and c.publish_at<=now_at;
  elsif target_chapter is not null then
   if length(target_chapter)>64 or target_chapter ~ '[[:cntrl:]]' then raise exception 'forbidden';end if;
   if not exists(select from public.chapters c where c.book=target_book and c.publish_at<=now_at and coalesce(nullif(c.variant,''),trim_scale(c.num)::text)=target_chapter)
    and not exists(select 1 where p->>'link' is not null and public.moe_panel_valid(target_book,target_chapter,p->>'link')) then target_chapter:=null;end if;
  end if;
  if length(target_chapter)>64 or target_chapter ~ '[[:cntrl:]]' then target_chapter:=null;end if;
  if (select count(*) from public.reader_presence where member=p_member)>=5 then
   delete from public.reader_presence where (member,tab) in (select member,tab from public.reader_presence where member=p_member and tab<>tab_id order by expires_at desc offset 3);
  end if;
  insert into public.reader_presence(member,tab,book,chapter,expires_at) values(p_member,tab_id,target_book,target_chapter,now_at+interval '90 seconds')
  on conflict(member,tab) do update set book=excluded.book,chapter=excluded.chapter,expires_at=excluded.expires_at;
 elsif p_action='leave' then
  delete from public.reader_presence where member=p_member and tab=(p->>'tab')::uuid and book=p->>'book';
 elsif p_action='saveContacts' then
  -- Owner-only private storage; these values cannot be returned to any other account.
  insert into public.private_social_accounts(member,instagram,discord) values(p_member,coalesce(p->>'instagram',''),coalesce(p->>'discord',''))
  on conflict(member) do update set instagram=case when p ? 'instagram' then excluded.instagram else private_social_accounts.instagram end,discord=case when p ? 'discord' then excluded.discord else private_social_accounts.discord end;
 elsif p_action='share' then
  raise exception 'forbidden';
 elsif p_action='revoke' then
  update public.social_share_permissions set revoked_at=now_at where owner_id=p_member and request=(p->>'id')::uuid and revoked_at is null;
 elsif p_action in ('wave','introduce','block','unblock','mute','unmute','report') then
  v_target:=(p->>'target')::uuid;target_book:=p->>'book';
  if v_target=p_member or not exists(select from public.members where id=v_target) then raise exception 'forbidden';end if;
  perform pg_advisory_xact_lock(hashtextextended('reader-pair:'||least(p_member,v_target)::text||':'||greatest(p_member,v_target)::text,0));
  if p_action in ('wave','introduce') then
   if not public.reader_social_book(target_book)
   or not public.reader_social_allowed(p_member,v_target,case p_action when 'wave' then 'wave' else 'intro' end)
   or not public.reader_social_visible(p_member,v_target) or not public.reader_social_visible(v_target,p_member)
   or not exists(select from public.reader_presence where member=v_target and book=target_book and expires_at>now_at)
   or not exists(select from public.reader_presence where member=p_member and book=target_book and expires_at>now_at) then raise exception 'forbidden';end if;
   if p_action='wave' then
    if exists(select from public.reader_waves where sender=p_member and recipient=v_target and created_at>now_at-interval '30 minutes') then raise exception 'conflict';end if;
    if (select count(distinct recipient) from public.reader_waves where sender=p_member and created_at>=date_trunc('day',now_at) and recipient<>v_target)>=30 then raise exception 'rate';end if;
    insert into public.reader_waves(sender,recipient,book) values(p_member,v_target,target_book) returning id into done_id;
    insert into public.alerts(member,body,event) values(v_target,'Bir okuyucu sana el salladı.','social:wave:'||done_id) on conflict(member,event) do nothing;
   else
    update public.introduction_requests set status='expired',answered_at=now_at where status='pending' and expires_at<=now_at and ((sender=p_member and recipient=v_target) or (sender=v_target and recipient=p_member));
    if exists(select from public.introduction_requests where status='pending' and ((sender=p_member and recipient=v_target) or (sender=v_target and recipient=p_member))) then raise exception 'conflict';end if;
    if exists(select from public.introduction_requests where sender=p_member and recipient=v_target and ((status='rejected' and answered_at>now_at-interval '30 days') or created_at>now_at-interval '24 hours')) then raise exception 'rate';end if;
    if not exists(select from public.introduction_requests where sender=p_member and recipient=v_target and created_at>=date_trunc('day',now_at)) and (select count(distinct recipient) from public.introduction_requests where sender=p_member and created_at>=date_trunc('day',now_at))>=5 then raise exception 'rate';end if;
    insert into public.introduction_requests(sender,recipient,book) values(p_member,v_target,target_book) returning id into done_id;
    insert into public.alerts(member,body,event) values(v_target,'Yeni bir tanışma isteğin var.','social:intro:'||done_id) on conflict(member,event) do nothing;
   end if;
  elsif p_action='block' then
   insert into public.activity(member,kind,subject,body) values(p_member,'block',v_target::text,'') on conflict do nothing;
   delete from public.activity where kind='follow' and ((member=p_member and subject=v_target::text) or (member=v_target and subject=p_member::text));
  elsif p_action='unblock' then
   delete from public.activity where member=p_member and kind='block' and subject=v_target::text;
  elsif p_action='mute' then
   insert into public.reader_social_mutes values(p_member,v_target) on conflict do nothing;
  elsif p_action='unmute' then
   delete from public.reader_social_mutes where member=p_member and reader_social_mutes.target=v_target;
  else
   reason:=p->>'reason';
   if not(public.reader_social_visible(p_member,v_target) or public.reader_social_blocked(p_member,v_target) or exists(select from public.reader_waves where (sender=p_member and recipient=v_target) or (sender=v_target and recipient=p_member)) or exists(select from public.introduction_requests where (sender=p_member and recipient=v_target) or (sender=v_target and recipient=p_member))) then raise exception 'forbidden';end if;
   if (select count(*) from public.reader_social_reports where reporter=p_member and created_at>=date_trunc('day',now_at))>=10 then raise exception 'rate';end if;
   insert into public.reader_social_reports(reporter,target,reason) values(p_member,v_target,reason) on conflict do nothing;
  end if;
 elsif p_action='replyWave' then
  request_id:=(p->>'id')::uuid;
  select * into w from public.reader_waves where id=request_id and recipient=p_member for update;
  if not found or w.replied_at is not null or w.created_at<now_at-interval '7 days' then raise exception 'forbidden';end if;
  perform pg_advisory_xact_lock(hashtextextended('reader-pair:'||least(w.sender,w.recipient)::text||':'||greatest(w.sender,w.recipient)::text,0));
  if not public.reader_social_allowed(p_member,w.sender,'wave') then raise exception 'forbidden';end if;
  update public.reader_waves set replied_at=now_at where id=request_id;
  insert into public.alerts(member,body,event) values(w.sender,'Bir okuyucu sana geri el salladı.','social:wave-reply:'||request_id) on conflict(member,event) do nothing;
 elsif p_action in ('respond','withdraw') then
  request_id:=(p->>'id')::uuid;
  select * into intro from public.introduction_requests where id=request_id;
  if not found then raise exception 'forbidden';end if;
  if (p_action='withdraw' and intro.sender<>p_member) or (p_action='respond' and intro.recipient<>p_member) then raise exception 'forbidden';end if;
  perform pg_advisory_xact_lock(hashtextextended('reader-pair:'||least(intro.sender,intro.recipient)::text||':'||greatest(intro.sender,intro.recipient)::text,0));
  select * into intro from public.introduction_requests where id=request_id for update;
  if intro.status<>'pending' or intro.expires_at<=now_at then raise exception 'forbidden';end if;
  outcome:=case when p_action='withdraw' then 'withdrawn' else p->>'decision' end;
  if outcome not in ('withdrawn','accepted','rejected') then raise exception 'forbidden';end if;
  if outcome='accepted' and (not public.reader_social_allowed(p_member,intro.sender,'intro') or not public.reader_social_allowed(intro.sender,p_member,'intro')) then raise exception 'forbidden';end if;
  update public.introduction_requests set status=outcome,answered_at=now_at where id=request_id;
  if outcome='accepted' then insert into public.alerts(member,body,event) values(intro.sender,'Tanışma isteğin kabul edildi.','social:intro-accepted:'||request_id) on conflict(member,event) do nothing;end if;
 else raise exception 'forbidden';
 end if;
 return '{"ok":true}'::jsonb;
end$$;

create function public.reader_social_moderator(p_actor uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.desk_access d where id=p_actor and not suspended and not banned and (founder or 'users'=any(duties))) and public.reader_social_active(p_actor)
$$;
create function public.reader_social_reports_read(p_actor uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;
begin
 if not public.reader_social_moderator(p_actor) then raise exception 'forbidden';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'target',s.target,'username',m.username,'reason',s.reason,'createdAt',s.created_at,'resolvedAt',s.resolved_at) order by s.created_at desc),'[]') into result from (select * from public.reader_social_reports where resolved_at is null order by created_at desc limit 100) s join public.members m on m.id=s.target;
 return jsonb_build_object('reports',result);
end$$;
create function public.reader_social_moderate(p_actor uuid,p_report uuid,p_decision text,p_reason text) returns jsonb language plpgsql set search_path='' as $$
declare r public.reader_social_reports; now_at timestamptz:=now();
begin
 if not public.reader_social_moderator(p_actor) or p_decision not in('resolve','restrict') or length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'forbidden';end if;
 select * into r from public.reader_social_reports where id=p_report and resolved_at is null for update;
 if not found then raise exception 'forbidden';end if;
 if p_decision='restrict' then
  if r.target=p_actor or exists(select from public.foundation where owner_id=r.target) or (exists(select from public.desk_access where id=r.target and cardinality(duties)>0) and not exists(select from public.foundation where owner_id=p_actor)) then raise exception 'forbidden';end if;
  insert into public.reader_social_restrictions(member,ends_at,reason,actor) values(r.target,now_at+interval '24 hours',p_reason,p_actor)
  on conflict(member) do update set ends_at=greatest(reader_social_restrictions.ends_at,excluded.ends_at),reason=excluded.reason,actor=excluded.actor;
  insert into public.alerts(member,body,event) values(r.target,'Sosyal etkileşimlerin geçici olarak kısıtlandı.','social:restriction:'||p_report) on conflict(member,event) do nothing;
 end if;
 update public.reader_social_reports set resolved_at=now_at,resolved_by=p_actor where id=p_report;
 insert into public.admin_activity_logs(actor,role,action,kind,target,reason) values(p_actor,'users','social:'||p_decision,'social_report',p_report::text,p_reason);
 return '{"ok":true}'::jsonb;
end$$;
-- Expired presence rows contain no lasting history; purge independently of new heartbeats when pg_cron is available.
create function public.reader_social_maintenance() returns void language sql set search_path='' as $$
 delete from public.reader_presence where expires_at<=now();
 update public.introduction_requests set status='expired',answered_at=now() where status='pending' and expires_at<=now();
$$;
revoke execute on function public.reader_social_maintenance() from public,anon,authenticated;
grant execute on function public.reader_social_maintenance() to service_role;
do $$ begin if exists(select from pg_extension where extname='pg_cron') then
 perform cron.schedule('moe-social-expiry','* * * * *','select public.reader_social_maintenance()');
end if;end $$;
-- Explicit function ACLs: service role only; invoker functions do not elevate privilege.
revoke execute on function public.reader_social_active(uuid),public.reader_social_restricted(uuid),public.reader_social_following(uuid,uuid),public.reader_social_blocked(uuid,uuid),public.reader_social_scope(uuid,uuid,text),public.reader_social_book(text),public.reader_social_visible(uuid,uuid),public.reader_social_allowed(uuid,uuid,text),public.reader_social_person(uuid,uuid),public.reader_social_read(uuid,text,uuid),public.reader_social_block_cleanup(),public.reader_social_write(uuid,text,jsonb),public.reader_social_moderator(uuid),public.reader_social_reports_read(uuid),public.reader_social_moderate(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reader_social_active(uuid),public.reader_social_restricted(uuid),public.reader_social_following(uuid,uuid),public.reader_social_blocked(uuid,uuid),public.reader_social_scope(uuid,uuid,text),public.reader_social_book(text),public.reader_social_visible(uuid,uuid),public.reader_social_allowed(uuid,uuid,text),public.reader_social_person(uuid,uuid),public.reader_social_read(uuid,text,uuid),public.reader_social_block_cleanup(),public.reader_social_write(uuid,text,jsonb),public.reader_social_moderator(uuid),public.reader_social_reports_read(uuid),public.reader_social_moderate(uuid,uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
