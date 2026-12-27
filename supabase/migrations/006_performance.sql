begin;
-- The previous metrics view correlated shelf counts with every item and joined
-- individual visits before grouping. Aggregate once instead; preserve every
-- metric, type, rating exclusion, RLS and publication behavior.
create index if not exists shelf_favorites_by_book on public.shelf(book)
  where status = 'Favorilerim';
create index if not exists visits_by_item_day on public.visits(item,day);
create or replace view public.metrics with (security_invoker=true) as
select i.id, r.stars,
       coalesce(f.fans,0)::int fans,
       coalesce(v.views,0)::int views,
       coalesce(v.daily,0)::int daily,
       coalesce(v.weekly,0)::int weekly
from public.items i
left join public.review_public_metrics r on r.book=i.id
left join (
  select book,count(*)::int fans
  from public.shelf
  where status='Favorilerim'
  group by book
) f on f.book=i.id
left join (
  select item,count(day)::int views,
         count(day) filter(where day=current_date)::int daily,
         count(day) filter(where day>current_date-7)::int weekly
  from public.visits
  group by item
) v on v.item=i.id;
revoke all on public.metrics from public,anon,authenticated;
grant select on public.metrics to service_role;
commit;
