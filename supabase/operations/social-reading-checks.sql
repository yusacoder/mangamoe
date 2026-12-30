-- Manga Moe only. Read-only queries. Run preflight before applying the three
-- social-reading migrations, then run the postflight only after all succeed.
-- Keep results private and compare aggregate counts; do not export member data.
-- PRE-FLIGHT
select count(*) as member_count,
 count(*) filter(where username<>lower(username)) as mixed_case,
 count(*)-count(distinct lower(username)) as folded_conflicts
from public.members;
select count(*) as founder_count,
 bool_and(m.role='Kurucu' and not m.banned) as founder_role_intact
from public.foundation f join public.members m on m.id=f.owner_id;
select (select count(*) from public.items) as items,
 (select count(*) from public.chapters) as chapters,
 (select count(*) from public.pages) as pages,
 (select count(*) from public.progress) as native_progress,
 (select count(*) from public.panel_reading_progress) as external_progress,
 (select count(*) from public.manga_comments) as manga_comments,
 (select count(*) from public.activity) as activity_rows;
-- AFTER MIGRATIONS ONLY
select count(*) filter(where username !~ '^[a-z0-9_]{3,30}$') as noncanonical,
 count(*) as member_count,
 count(*)-count(distinct username) as duplicates
from public.members;
select count(*) as founder_count,
 bool_and(m.username='yusha' and m.role='Kurucu' and not m.banned) as founder_intact
from public.foundation f join public.members m on m.id=f.owner_id;
select c.relname,c.relrowsecurity as rls,
 has_table_privilege('anon',c.oid,'SELECT') as anon_can_select,
 has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_can_select
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in(
 'username_history','reader_preferences','reader_presence','reader_waves',
 'introduction_requests','private_social_accounts','social_share_permissions',
 'reader_social_mutes','reader_social_reports','reader_social_restrictions')
order by c.relname;
-- Rollback posture: the new social tables are additive, service-only, and
-- isolated from existing comment/history data. Re-promote the preceding
-- tested Vercel deployment if the app regresses; retain alias history and
-- all new data. Do not drop tables or restore arbitrary usernames. If identity
-- rollback is required, plan it against current rows and username_history so
-- post-release registrations and UUIDs remain intact.
