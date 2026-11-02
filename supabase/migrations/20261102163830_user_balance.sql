-- The caller must pass the user id from a verified server-side session.
create function public.eco_user_balance(p_actor uuid)
returns bigint language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
  return (select coalesce(sum(l.halfpoints),0)::bigint from public.eco_ledger l where l.user_id=p_actor);
end $$;
revoke all on function public.eco_user_balance(uuid) from public,anon,authenticated;
grant execute on function public.eco_user_balance(uuid) to service_role;
