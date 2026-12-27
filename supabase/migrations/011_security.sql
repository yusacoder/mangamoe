begin;

-- Prevent broad future storage policies from accidentally granting direct access
-- to private manga pages or upload quarantine. Signed tokens are issued only
-- by verified application routes, and readers use short-lived signed links.
create policy moe_page_objects_private on storage.objects
 as restrictive for all to anon,authenticated
 using (bucket_id not in ('moe-pages','moe-incoming'))
 with check (bucket_id not in ('moe-pages','moe-incoming'));

-- An admin badge update cannot overwrite privacy or restore a concurrently
-- replaced/deleted image. The API checks owner/MFA; the RPC is service-only
-- and preserves the founder role/identity checks, with a role CAS.
create function public.save_member_badge(member_id uuid, expected_role text, new_badge text)
returns boolean language plpgsql set search_path='' as $$
begin
 if new_badge is null or length(new_badge)>50 then raise exception 'badge'; end if;
 update public.members set profile=jsonb_set(profile,'{badge}',to_jsonb(new_badge),true)
 where id=member_id and role=expected_role and role<>'Kurucu';
 return found;
end $$;
revoke execute on function public.save_member_badge(uuid,text,text) from public,anon,authenticated;
grant execute on function public.save_member_badge(uuid,text,text) to service_role;

-- A single server-side scoped join instead of shipping a large IN clause or
-- fetching unrelated global reaction records. Return no user-supplied body.
create function public.discussion_reactions(post_kind text, post_subject text)
returns table(id uuid, member uuid, kind text, subject text, created_at timestamptz)
language sql stable set search_path='' as $$
 select a.id,a.member,a.kind,a.subject,a.created_at
 from public.activity p join public.activity a on a.subject=p.id::text
 where p.kind=post_kind and p.subject=post_subject
 and ((post_kind='request' and a.kind='vote') or (post_kind='comment' and a.kind='like'))
 order by a.created_at desc limit 1000;
$$;
revoke execute on function public.discussion_reactions(text,text) from public,anon,authenticated;
grant execute on function public.discussion_reactions(text,text) to service_role;

commit;
