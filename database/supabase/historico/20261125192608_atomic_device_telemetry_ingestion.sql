CREATE OR REPLACE FUNCTION public.receber_telemetria(p_poste integer,p_hash text,p_evento uuid,p_data timestamptz,p_pir boolean,p_intensidade smallint,p_falha boolean) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.receber_telemetria(integer,text,uuid,timestamptz,boolean,smallint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.receber_telemetria(integer,text,uuid,timestamptz,boolean,smallint,boolean) TO service_role;
GRANT SELECT,INSERT ON public.chamados TO service_role;
