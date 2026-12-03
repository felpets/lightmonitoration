begin;

alter table public.postes add column excluido_em timestamptz;

grant update (rua, bairro_id, latitude, longitude, excluido_em) on public.postes to authenticated;

create policy operador_edicao on public.postes
  for update to authenticated
  using (excluido_em is null and (select public.e_operador()))
  with check ((select public.e_operador()));

create or replace function public.receber_telemetria(
  p_poste integer, p_hash text, p_evento uuid, p_data timestamptz,
  p_pir boolean, p_intensidade smallint, p_falha boolean
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inseridos integer;
begin
  if not exists (
    select 1 from public.dispositivos where poste_id = p_poste and token_hash = p_hash
  ) then
    return 'unauthorized';
  end if;

  if p_evento is null or p_data is null or p_pir is null or p_intensidade is null
    or p_intensidade not in (0, 50, 100) or p_falha is null
    or p_data > now() + interval '5 minutes' or p_data < now() - interval '30 days' then
    return 'invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(81724, p_poste);

  -- Keep the pole active for the duration of ingestion, including concurrent deletion.
  perform 1 from public.postes where id = p_poste and excluido_em is null for share;
  if not found then
    return 'unauthorized';
  end if;

  insert into public.telemetria (evento_id, poste_id, registrado_em, movimento_pir, intensidade, falha)
  values (p_evento, p_poste, p_data, p_pir, p_intensidade, p_falha)
  on conflict (evento_id, registrado_em) do nothing;

  get diagnostics inseridos = row_count;
  if inseridos = 0 then
    if exists (
      select 1 from public.telemetria
      where evento_id = p_evento and registrado_em = p_data and poste_id = p_poste
        and movimento_pir = p_pir and intensidade = p_intensidade and falha = p_falha
    ) then
      return 'duplicate';
    end if;
    return 'conflict';
  end if;

  if p_falha and not exists (
    select 1 from public.telemetria where poste_id = p_poste and registrado_em > p_data
  ) then
    insert into public.chamados (poste_id, descricao, criado_em)
    values (p_poste, 'Falha sinalizada pelo dispositivo IoT', now())
    on conflict (poste_id) where concluido_em is null do nothing;
  end if;

  return 'inserted';
end;
$$;

commit;
