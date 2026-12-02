-- Additive hosted security qualification ONLY. No cron, provider, worker or production access.
create schema scanner_scheduler_qualification;
revoke all on schema scanner_scheduler_qualification from public,anon,authenticated,service_role;
create table scanner_scheduler_qualification.control(singleton boolean primary key check(singleton),enabled boolean not null default false,revision integer not null default 1,expires_at timestamptz not null default '2026-12-30T00:00Z');
insert into scanner_scheduler_qualification.control(singleton) values(true);
create table scanner_scheduler_qualification.tickets(id uuid primary key,owner uuid not null,revision integer not null,issued_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null,state text not null default 'ISSUED' check(state in('ISSUED','ACCEPTED','REVOKED')),accepted_at timestamptz);
alter table scanner_scheduler_qualification.control enable row level security;
alter table scanner_scheduler_qualification.tickets enable row level security;
revoke all on all tables in schema scanner_scheduler_qualification from public,anon,authenticated,service_role;
-- An existing service role already has Vault SELECT. This RPC exposes ONLY a
-- qualification seal key, never worker/preview/database credentials or general SQL.
create function public.scanner_scheduler_qualification_rpc_v1(p_action text,p_id uuid default null,p_owner uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c scanner_scheduler_qualification.control; k jsonb; n integer;
begin
 select * into c from scanner_scheduler_qualification.control where singleton for update;
 if not c.enabled or c.expires_at<=clock_timestamp() then return '{"allowed":false,"outcome":"DISABLED"}'::jsonb;end if;
 if p_action='key' then
  select decrypted_secret::jsonb into strict k from vault.decrypted_secrets where name='doom404_scheduler_qualification_seal_v1';
  return k;
 elsif p_action='accept' then
  update scanner_scheduler_qualification.tickets set state='ACCEPTED',accepted_at=clock_timestamp() where id=p_id and owner=p_owner and revision=c.revision and state='ISSUED' and expires_at>clock_timestamp();
  get diagnostics n=row_count;
  return jsonb_build_object('allowed',n=1,'outcome',case when n=1 then 'QUALIFIED_NO_DISPATCH' else 'DUPLICATE_EXPIRED_OR_REVOKED' end);
 end if;
 raise exception 'ACTION_NOT_ALLOWED';
exception when no_data_found or too_many_rows or invalid_text_representation then raise exception 'QUALIFICATION_KEY_UNAVAILABLE';
end $$;
revoke all on function public.scanner_scheduler_qualification_rpc_v1(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.scanner_scheduler_qualification_rpc_v1(text,uuid,uuid) to service_role;
-- Generate a NEW qualification-only seal inside Vault. No existing credential is read/copied.
select vault.create_secret(jsonb_build_object('enc',encode(extensions.gen_random_bytes(32),'hex'),'mac',encode(extensions.gen_random_bytes(32),'hex'))::text,'doom404_scheduler_qualification_seal_v1','No provider privileges; hosted no-dispatch scheduler cryptography qualification only');
