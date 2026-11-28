-- Snapshot da estrutura da aplicação. Execute somente em uma base Supabase nova.

SET search_path TO public, extensions;

CREATE SCHEMA IF NOT EXISTS partman;

CREATE EXTENSION IF NOT EXISTS pg_partman WITH SCHEMA partman VERSION '5.3.1';

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE public."bairros" (
  "id" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  "nome" text NOT NULL
);

CREATE TABLE public."chamados" (
  "id" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  "poste_id" integer NOT NULL,
  "equipe_id" integer,
  "descricao" text NOT NULL,
  "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
  "concluido_em" timestamp with time zone
);

CREATE TABLE public."dispositivos" (
  "poste_id" integer NOT NULL,
  "token_hash" text NOT NULL
);

CREATE TABLE public."equipes" (
  "id" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  "nome" text NOT NULL
);

CREATE TABLE public."postes" (
  "id" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  "bairro_id" integer NOT NULL,
  "rua" text NOT NULL,
  "x" numeric,
  "y" numeric
);

CREATE TABLE public."telemetria" (
  "evento_id" uuid NOT NULL,
  "poste_id" integer NOT NULL,
  "registrado_em" timestamp with time zone NOT NULL,
  "recebido_em" timestamp with time zone DEFAULT now() NOT NULL,
  "movimento_pir" boolean NOT NULL,
  "intensidade" smallint NOT NULL,
  "falha" boolean DEFAULT false NOT NULL
) PARTITION BY RANGE (registrado_em);

ALTER TABLE public."bairros" ADD CONSTRAINT "bairros_nome_check" CHECK ((length(TRIM(BOTH FROM nome)) > 0));

ALTER TABLE public."bairros" ADD CONSTRAINT "bairros_nome_key" UNIQUE (nome);

ALTER TABLE public."bairros" ADD CONSTRAINT "bairros_pkey" PRIMARY KEY (id);

ALTER TABLE public."chamados" ADD CONSTRAINT "chamados_descricao_check" CHECK (((length(TRIM(BOTH FROM descricao)) >= 1) AND (length(TRIM(BOTH FROM descricao)) <= 500)));

ALTER TABLE public."chamados" ADD CONSTRAINT "chamados_pkey" PRIMARY KEY (id);

ALTER TABLE public."dispositivos" ADD CONSTRAINT "dispositivos_pkey" PRIMARY KEY (poste_id);

ALTER TABLE public."dispositivos" ADD CONSTRAINT "dispositivos_token_hash_check" CHECK ((token_hash ~ '^[a-f0-9]{64}$'::text));

ALTER TABLE public."dispositivos" ADD CONSTRAINT "dispositivos_token_hash_key" UNIQUE (token_hash);

ALTER TABLE public."equipes" ADD CONSTRAINT "equipes_nome_check" CHECK ((length(TRIM(BOTH FROM nome)) > 0));

ALTER TABLE public."equipes" ADD CONSTRAINT "equipes_nome_key" UNIQUE (nome);

ALTER TABLE public."equipes" ADD CONSTRAINT "equipes_pkey" PRIMARY KEY (id);

ALTER TABLE public."postes" ADD CONSTRAINT "postes_check" CHECK (((x IS NULL) = (y IS NULL)));

ALTER TABLE public."postes" ADD CONSTRAINT "postes_pkey" PRIMARY KEY (id);

ALTER TABLE public."postes" ADD CONSTRAINT "postes_rua_check" CHECK ((length(TRIM(BOTH FROM rua)) > 0));

ALTER TABLE public."postes" ADD CONSTRAINT "postes_x_check" CHECK (((x >= (0)::numeric) AND (x <= (100)::numeric)));

ALTER TABLE public."postes" ADD CONSTRAINT "postes_y_check" CHECK (((y >= (0)::numeric) AND (y <= (100)::numeric)));

ALTER TABLE public."telemetria" ADD CONSTRAINT "telemetria_intensidade_check" CHECK ((intensidade = ANY (ARRAY[0, 50, 100])));

ALTER TABLE public."telemetria" ADD CONSTRAINT "telemetria_pkey" PRIMARY KEY (evento_id, registrado_em);

ALTER TABLE public."chamados" ADD CONSTRAINT "chamados_equipe_id_fkey" FOREIGN KEY (equipe_id) REFERENCES public.equipes(id);

ALTER TABLE public."chamados" ADD CONSTRAINT "chamados_poste_id_fkey" FOREIGN KEY (poste_id) REFERENCES public.postes(id);

ALTER TABLE public."dispositivos" ADD CONSTRAINT "dispositivos_poste_id_fkey" FOREIGN KEY (poste_id) REFERENCES public.postes(id);

ALTER TABLE public."postes" ADD CONSTRAINT "postes_bairro_id_fkey" FOREIGN KEY (bairro_id) REFERENCES public.bairros(id);

ALTER TABLE public."telemetria" ADD CONSTRAINT "telemetria_poste_id_fkey" FOREIGN KEY (poste_id) REFERENCES public.postes(id);

CREATE INDEX idx_telemetria_poste_data ON public.telemetria USING btree (poste_id, registrado_em DESC);

CREATE UNIQUE INDEX chamado_aberto_por_poste ON public.chamados USING btree (poste_id) WHERE (concluido_em IS NULL);

CREATE TABLE public."telemetria_p20260801" PARTITION OF public."telemetria" FOR VALUES FROM ('2026-08-01 00:00:00+00') TO ('2026-09-01 00:00:00+00');

CREATE TABLE public."telemetria_p20260901" PARTITION OF public."telemetria" FOR VALUES FROM ('2026-09-01 00:00:00+00') TO ('2026-10-01 00:00:00+00');

CREATE TABLE public."telemetria_p20261001" PARTITION OF public."telemetria" FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');

CREATE TABLE public."telemetria_p20261101" PARTITION OF public."telemetria" FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');

CREATE TABLE public."telemetria_p20261201" PARTITION OF public."telemetria" FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE TABLE public."telemetria_p20270101" PARTITION OF public."telemetria" FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');

CREATE TABLE public."telemetria_p20270201" PARTITION OF public."telemetria" FOR VALUES FROM ('2027-02-01 00:00:00+00') TO ('2027-03-01 00:00:00+00');

CREATE TABLE public."telemetria_default" PARTITION OF public."telemetria" DEFAULT;

CREATE TABLE partman.template_public_telemetria (LIKE public.telemetria);

INSERT INTO partman.part_config (
  parent_table, control, time_encoder, time_decoder, partition_interval, partition_type, premake, automatic_maintenance, template_table, retention, retention_schema, retention_keep_index, retention_keep_table, epoch, constraint_cols, optimize_constraint, infinite_time_partitions, datetime_string, jobmon, sub_partition_set_full, undo_in_progress, inherit_privileges, constraint_valid, ignore_default_data, date_trunc_interval, maintenance_order, retention_keep_publication, async_partitioning_in_progress
) VALUES (
  'public.telemetria', 'registrado_em', NULL, NULL, '1 mon', 'range', 3, 'on', 'partman.template_public_telemetria', NULL, NULL, true, true, 'none', NULL, 30, false, 'YYYYMMDD', true, false, false, true, true, true, NULL, NULL, false, NULL
);

CREATE OR REPLACE FUNCTION public.e_operador()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select coalesce((select auth.jwt()) -> 'app_metadata' -> 'operador' = 'true'::jsonb, false) $function$;

REVOKE ALL ON FUNCTION public."e_operador"() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public."e_operador"() TO authenticated;

GRANT EXECUTE ON FUNCTION public."e_operador"() TO service_role;

CREATE OR REPLACE FUNCTION public.concluir_chamado(p_id integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.e_operador() then
    raise exception 'Acesso restrito a operadores' using errcode = '42501';
  end if;

  update public.chamados set concluido_em = now()
  where id = p_id and concluido_em is null;
end;
$function$;

REVOKE ALL ON FUNCTION public."concluir_chamado"(integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public."concluir_chamado"(integer) TO authenticated;

GRANT EXECUTE ON FUNCTION public."concluir_chamado"(integer) TO service_role;

CREATE OR REPLACE FUNCTION partman.proteger_telemetria()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE r record;
BEGIN
 FOR r IN SELECT n.nspname, c.relname FROM pg_catalog.pg_partition_tree('public.telemetria'::regclass) t JOIN pg_catalog.pg_class c ON c.oid=t.relid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE t.level>0 LOOP
 EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',r.nspname,r.relname);
 EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC, anon, authenticated',r.nspname,r.relname);
 END LOOP;
END $function$;

REVOKE ALL ON FUNCTION partman."proteger_telemetria"() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.receber_telemetria(p_poste integer, p_hash text, p_evento uuid, p_data timestamp with time zone, p_pir boolean, p_intensidade smallint, p_falha boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inseridos integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.dispositivos WHERE poste_id=p_poste AND token_hash=p_hash) THEN RETURN 'unauthorized'; END IF;
 IF p_evento IS NULL OR p_data IS NULL OR p_pir IS NULL OR p_intensidade IS NULL OR p_intensidade NOT IN (0,50,100) OR p_falha IS NULL OR p_data > now()+interval '5 minutes' OR p_data < now()-interval '30 days' THEN RETURN 'invalid'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(81724,p_poste);
 INSERT INTO public.telemetria(evento_id,poste_id,registrado_em,movimento_pir,intensidade,falha) VALUES(p_evento,p_poste,p_data,p_pir,p_intensidade,p_falha) ON CONFLICT(evento_id,registrado_em) DO NOTHING;
 GET DIAGNOSTICS inseridos=ROW_COUNT;
 IF inseridos=0 THEN
 IF EXISTS (SELECT 1 FROM public.telemetria WHERE evento_id=p_evento AND registrado_em=p_data AND poste_id=p_poste AND movimento_pir=p_pir AND intensidade=p_intensidade AND falha=p_falha) THEN RETURN 'duplicate'; ELSE RETURN 'conflict'; END IF;
 END IF;
 IF p_falha AND NOT EXISTS(SELECT 1 FROM public.telemetria WHERE poste_id=p_poste AND registrado_em>p_data) THEN
 INSERT INTO public.chamados(poste_id,descricao,criado_em) VALUES(p_poste,'Falha sinalizada pelo dispositivo IoT',now()) ON CONFLICT (poste_id) WHERE concluido_em IS NULL DO NOTHING;
 END IF;
 RETURN 'inserted';
END $function$;

REVOKE ALL ON FUNCTION public."receber_telemetria"(integer, text, uuid, timestamp with time zone, boolean, smallint, boolean) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public."receber_telemetria"(integer, text, uuid, timestamp with time zone, boolean, smallint, boolean) TO service_role;

CREATE OR REPLACE FUNCTION partman.manter_telemetria()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ BEGIN PERFORM partman.run_maintenance(p_parent_table := 'public.telemetria'); PERFORM partman.proteger_telemetria(); END $function$;

REVOKE ALL ON FUNCTION partman."manter_telemetria"() FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public."bairros" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."bairros" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public."bairros" TO authenticated;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."bairros" TO service_role;

REVOKE ALL ON SEQUENCE public."bairros_id_seq" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."bairros_id_seq" TO anon;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."bairros_id_seq" TO authenticated;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."bairros_id_seq" TO service_role;

ALTER TABLE public."chamados" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."chamados" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public."chamados" TO authenticated;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."chamados" TO service_role;

REVOKE ALL ON SEQUENCE public."chamados_id_seq" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."chamados_id_seq" TO anon;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."chamados_id_seq" TO authenticated;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."chamados_id_seq" TO service_role;

ALTER TABLE public."dispositivos" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."dispositivos" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."dispositivos" TO service_role;

ALTER TABLE public."equipes" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."equipes" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public."equipes" TO authenticated;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."equipes" TO service_role;

REVOKE ALL ON SEQUENCE public."equipes_id_seq" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."equipes_id_seq" TO anon;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."equipes_id_seq" TO authenticated;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."equipes_id_seq" TO service_role;

ALTER TABLE public."postes" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."postes" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public."postes" TO authenticated;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."postes" TO service_role;

REVOKE ALL ON SEQUENCE public."postes_id_seq" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."postes_id_seq" TO anon;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."postes_id_seq" TO authenticated;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE public."postes_id_seq" TO service_role;

ALTER TABLE public."telemetria" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria" FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public."telemetria" TO authenticated;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria" TO service_role;

ALTER TABLE public."telemetria_default" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_default" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_default" TO service_role;

ALTER TABLE public."telemetria_p20260801" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20260801" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20260801" TO service_role;

ALTER TABLE public."telemetria_p20260901" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20260901" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20260901" TO service_role;

ALTER TABLE public."telemetria_p20261001" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20261001" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20261001" TO service_role;

ALTER TABLE public."telemetria_p20261101" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20261101" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20261101" TO service_role;

ALTER TABLE public."telemetria_p20261201" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20261201" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20261201" TO service_role;

ALTER TABLE public."telemetria_p20270101" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20270101" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20270101" TO service_role;

ALTER TABLE public."telemetria_p20270201" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."telemetria_p20270201" FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public."telemetria_p20270201" TO service_role;

GRANT INSERT (poste_id, equipe_id, descricao) ON TABLE public.chamados TO authenticated;

CREATE POLICY "operador_leitura" ON public."equipes" AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT e_operador() AS e_operador));

CREATE POLICY "operador_leitura" ON public."bairros" AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT e_operador() AS e_operador));

CREATE POLICY "operador_leitura" ON public."postes" AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT e_operador() AS e_operador));

CREATE POLICY "operador_leitura" ON public."telemetria" AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT e_operador() AS e_operador));

CREATE POLICY "operador_abertura" ON public."chamados" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT e_operador() AS e_operador));

CREATE POLICY "operador_leitura" ON public."chamados" AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT e_operador() AS e_operador));

ALTER PUBLICATION "supabase_realtime" ADD TABLE public."bairros";

ALTER PUBLICATION "supabase_realtime" ADD TABLE public."equipes";

ALTER PUBLICATION "supabase_realtime" ADD TABLE public."postes";

ALTER PUBLICATION "supabase_realtime" ADD TABLE public."chamados";

SELECT cron.schedule('manutencao-telemetria', '0 3 * * *', 'SELECT partman.manter_telemetria()');

RESET search_path;
