CREATE OR REPLACE FUNCTION partman.proteger_telemetria() RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT n.nspname, c.relname FROM pg_catalog.pg_partition_tree('public.telemetria'::regclass) t JOIN pg_catalog.pg_class c ON c.oid=t.relid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE t.level>0 LOOP
 EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',r.nspname,r.relname);
 EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC, anon, authenticated',r.nspname,r.relname);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION partman.proteger_telemetria() FROM PUBLIC, anon, authenticated;
SELECT partman.proteger_telemetria();
REVOKE ALL ON public.telemetria FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.telemetria TO authenticated;
GRANT SELECT, INSERT ON public.telemetria TO service_role;
CREATE POLICY operador_leitura ON public.telemetria FOR SELECT TO authenticated USING ((SELECT public.e_operador()));
REVOKE ALL ON public.dispositivos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dispositivos TO service_role;
UPDATE partman.part_config SET inherit_privileges=true WHERE parent_table='public.telemetria';
CREATE OR REPLACE FUNCTION partman.manter_telemetria() RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$ BEGIN PERFORM partman.run_maintenance(p_parent_table := 'public.telemetria'); PERFORM partman.proteger_telemetria(); END $$;
REVOKE ALL ON FUNCTION partman.manter_telemetria() FROM PUBLIC, anon, authenticated;
SELECT cron.alter_job(jobid, command := 'SELECT partman.manter_telemetria()') FROM cron.job WHERE jobname='manutencao-telemetria';
