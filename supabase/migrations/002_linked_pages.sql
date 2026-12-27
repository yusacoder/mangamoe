begin;
-- Direct sources are stored only as metadata. Existing rows remain private objects.
alter table public.media add column source_url text;
alter table public.media add constraint moe_source_kind check (
  (source_url is null and path not like 'link:%')
  or (source_url is not null and left(source_url,8)='https://' and length(source_url)<=3000 and path like 'link:%' and bytes=0)
);
commit;
