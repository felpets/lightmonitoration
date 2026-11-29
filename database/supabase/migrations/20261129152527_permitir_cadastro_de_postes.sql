grant insert (rua, bairro_id, latitude, longitude) on public.postes to authenticated;

create policy operador_cadastro on public.postes
  for insert to authenticated
  with check ((select public.e_operador()));
