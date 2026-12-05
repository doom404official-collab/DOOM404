-- Proposed isolated legacy invoker search-path hardening. No grants,owners,bodies or data changes.
-- Must be coordinated separately before hosted execution. Never changes scheduler,provider or production configuration.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';
SET LOCAL search_path = pg_catalog;
DO $guard$
DECLARE
 expected jsonb := '{"rc15_validation_denied":{"hash":"5b5387d9a82143d624acd2f200d228a6","acl":"{postgres=X/postgres}","lang":"sql","service":false,"body":"select jsonb_build_object(''status'',''ADMITTED'')"},"rc15_validation_slow":{"hash":"2dc88a69b5cc09861feaeda51cd193e9","acl":"{postgres=X/postgres,service_role=X/postgres}","lang":"plpgsql","service":true,"body":" begin perform pg_sleep(8);return jsonb_build_object(''status'',''ADMITTED'');end "},"rc15_validation_unexpected":{"hash":"57fda4ef46c5185de71f8b82e1376f03","acl":"{postgres=X/postgres,service_role=X/postgres}","lang":"sql","service":true,"body":"select jsonb_build_object(''unexpected'',true)"}}'::jsonb;
 before_catalog jsonb;
 after_catalog jsonb;
 f record;
BEGIN
 SELECT jsonb_agg(to_jsonb(p)-'proconfig' ORDER BY p.oid) INTO before_catalog
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('rc15_validation_denied','rc15_validation_slow','rc15_validation_unexpected');
 IF before_catalog IS NULL OR jsonb_array_length(before_catalog)<>3 THEN RAISE EXCEPTION 'LEGACY_VALIDATION_SCOPE'; END IF;
 FOR f IN
  SELECT p.*,r.rolname owner_name,l.lanname language_name,
   md5(pg_get_functiondef(p.oid)) definition_md5,
   (SELECT count(*) FROM pg_depend d WHERE d.refclassid='pg_proc'::regclass AND d.refobjid=p.oid AND d.deptype<>'i') dependents
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  JOIN pg_roles r ON r.oid=p.proowner JOIN pg_language l ON l.oid=p.prolang
  WHERE n.nspname='public' AND p.proname IN ('rc15_validation_denied','rc15_validation_slow','rc15_validation_unexpected')
 LOOP
  IF NOT (expected ? f.proname::text) OR f.prokind<>'f' OR f.pronargs<>0 OR f.proretset OR f.prorettype<>'jsonb'::regtype
   OR f.owner_name<>'postgres' OR f.prosecdef OR f.dependents<>0 OR f.proconfig IS NOT NULL
   OR f.definition_md5<>expected->f.proname::text->>'hash'
   OR f.prosrc IS DISTINCT FROM expected->f.proname::text->>'body'
   OR f.proacl::text IS DISTINCT FROM expected->f.proname::text->>'acl'
   OR f.language_name<>expected->f.proname::text->>'lang'
   OR has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE')
   OR has_function_privilege('service_role',f.oid,'EXECUTE') IS DISTINCT FROM (expected->f.proname::text->>'service')::boolean
  THEN RAISE EXCEPTION 'LEGACY_VALIDATION_IDENTITY_OR_PRIVILEGE %',f.proname; END IF;
 END LOOP;
 ALTER FUNCTION public.rc15_validation_denied() SET search_path TO pg_catalog;
 ALTER FUNCTION public.rc15_validation_slow() SET search_path TO pg_catalog;
 ALTER FUNCTION public.rc15_validation_unexpected() SET search_path TO pg_catalog;
 SELECT jsonb_agg(to_jsonb(p)-'proconfig' ORDER BY p.oid) INTO after_catalog
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('rc15_validation_denied','rc15_validation_slow','rc15_validation_unexpected');
 IF before_catalog IS DISTINCT FROM after_catalog THEN RAISE EXCEPTION 'LEGACY_VALIDATION_NONCONFIG_CHANGE'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname IN ('rc15_validation_denied','rc15_validation_slow','rc15_validation_unexpected') AND (p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']::text[]))
 THEN RAISE EXCEPTION 'LEGACY_VALIDATION_CONFIG_POSTCONDITION'; END IF;
END
$guard$;
COMMIT;
