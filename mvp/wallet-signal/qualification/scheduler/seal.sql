-- ISOLATED PROPOSAL. Requires pgcrypto in extensions + control.sql.
-- p_key is synthetic in tests; hosted issuer MUST read exact fixed-name Vault
-- secret internally, never accept public caller key/claims or return plaintext.
create function scanner_scheduler_private.seal_envelope(p_claim jsonb,p_key jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare iv bytea; cipher bytea; iv_hex text; cipher_hex text; mac text;
begin
 if p_key->>'enc' !~ '^[a-f0-9]{64}$' or p_key->>'mac' !~ '^[a-f0-9]{64}$' or p_key->>'enc' is null or p_key->>'mac' is null then raise exception 'INVALID_SEAL_KEY';end if;
 iv=extensions.gen_random_bytes(16);
 cipher=extensions.encrypt_iv(convert_to(p_claim::text,'UTF8'),decode(p_key->>'enc','hex'),iv,'aes-cbc/pad:pkcs');
 iv_hex=encode(iv,'hex');cipher_hex=encode(cipher,'hex');
 mac=encode(extensions.hmac(convert_to('v1.'||iv_hex||'.'||cipher_hex,'UTF8'),decode(p_key->>'mac','hex'),'sha256'),'hex');
 return jsonb_build_object('version',1,'iv',iv_hex,'ciphertext',cipher_hex,'mac',mac);
end $$;
revoke all on function scanner_scheduler_private.seal_envelope(jsonb,jsonb) from public;
-- Accept only the original committed lease. Replay cannot issue/claim new work.
create function scanner_scheduler_private.accept_ticket(p_id uuid,p_owner uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform 1 from scanner_scheduler_private.control where singleton for update;
 update scanner_scheduler_private.attempts a set outcome='RELAY_ACCEPTED'
 from scanner_scheduler_private.control c where c.singleton and c.enabled and c.source='supabase' and c.active_attempt=a.id and c.expires_at>clock_timestamp() and a.id=p_id and a.owner=p_owner and a.outcome='CLAIMED' and a.started_at+interval '60 seconds'>clock_timestamp() and a.lease_until>clock_timestamp() and a.completed_at is null;
 get diagnostics n=row_count;return n=1;
end $$;
revoke all on function scanner_scheduler_private.accept_ticket(uuid,uuid) from public;
