-- ISOLATED PROPOSAL ONLY; no cron.schedule or extension installation here.
-- Requires control.sql,seal.sql, Vault and pg_net. NOT for live apply.
alter table scanner_scheduler_private.attempts add column transport_request_id bigint;
create function scanner_scheduler_private.issue_tick() returns uuid
language plpgsql security invoker set search_path='' as $$
declare permit record; seal_key jsonb; now_epoch bigint; envelope jsonb; request_id bigint;
begin
 select * into permit from scanner_scheduler_private.claim('supabase');
 if not found then return null;end if;
 -- Claim outside subtransaction: an enqueue/credential failure remains durable.
 begin
  select decrypted_secret::jsonb into strict seal_key from vault.decrypted_secrets where name='doom404_historical_relay_seal_v1';
  now_epoch=floor(extract(epoch from clock_timestamp()));
  envelope=scanner_scheduler_private.seal_envelope(jsonb_build_object('id',permit.id,'owner',permit.owner,'aud','https://acwmtobcbpkjfqiatyke.supabase.co/functions/v1/doom404-historical-relay','target','https://doom404-wallet-signal-nhobtvzw8-doom-404.vercel.app/api/token-investigation','commit','55a126112afdc46453839f96e52381505f2d1840','deployment','dpl_4nmAAqr4e73kcZLGXFACVhbFPKpL','source','supabase','iat',now_epoch,'exp',now_epoch+60),seal_key);
  -- No authorization/worker/preview/database credentials in headers or body.
  request_id=net.http_post(url:='https://acwmtobcbpkjfqiatyke.supabase.co/functions/v1/doom404-historical-relay',body:=envelope,headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=90000);
  update scanner_scheduler_private.attempts set transport_request_id=request_id where id=permit.id;
 exception when others then
  update scanner_scheduler_private.attempts set outcome='ISSUE_FAILED',completed_at=clock_timestamp() where id=permit.id;
  update scanner_scheduler_private.control set enabled=false,active_attempt=null where singleton;
 end;
 return permit.id;
end $$;
revoke all on function scanner_scheduler_private.issue_tick() from public;
