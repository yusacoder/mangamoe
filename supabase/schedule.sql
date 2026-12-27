-- Optional. Enable pg_cron in the NEW project first.
select cron.schedule('moe-releases','* * * * *','select public.notify_chapters()');
select cron.schedule('moe-clean-rates','15 * * * *','delete from public.limits where until_at < now()');

-- Optional daily retention; event writes also clean once per day without cron.
select cron.schedule('moe-algorithm-retention','30 3 * * *','select public.clean_algorithm_history()');
