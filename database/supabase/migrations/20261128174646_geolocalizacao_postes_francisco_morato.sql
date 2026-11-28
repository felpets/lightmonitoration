alter table public.postes
  add column latitude numeric,
  add column longitude numeric,
  add constraint postes_coordenadas_validas check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null
        and latitude between -90 and 90 and longitude between -180 and 180)
  );

insert into public.bairros (nome) values ('Centro'), ('Jardim Professor Francisco Morato')
on conflict (nome) do nothing;

update public.postes as p
set rua = local.rua, bairro_id = bairro.id,
    latitude = local.latitude, longitude = local.longitude
from (values
  ('Poste de teste de telemetria', 'Rua Gerônimo Caetano Garcia', 'Centro', -23.2809675, -46.7430443),
  ('Poste virtual Wokwi - teste', 'Rua João Mendes Júnior', 'Jardim Professor Francisco Morato', -23.2804911, -46.7479231)
) as local(rua_anterior, rua, bairro, latitude, longitude)
join public.bairros as bairro on bairro.nome = local.bairro
where p.rua = local.rua_anterior
  and p.latitude is null and p.longitude is null
  and exists (
    select 1 from public.bairros as anterior
    where anterior.id = p.bairro_id and anterior.nome = 'Validacao de telemetria'
  );
