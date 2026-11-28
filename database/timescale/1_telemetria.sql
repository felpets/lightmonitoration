begin;

create extension if not exists timescaledb;

create table telemetria (
  poste_id integer not null check (poste_id > 0),
  medido_em timestamptz not null,
  recebido_em timestamptz not null default now(),
  movimento boolean not null,
  intensidade smallint not null check (intensidade in (50, 100)),
  falha boolean not null,
  primary key (poste_id, medido_em)
);

select create_hypertable('telemetria', by_range('medido_em'));

create table ultima_telemetria (
  poste_id integer primary key,
  medido_em timestamptz not null,
  movimento boolean not null,
  intensidade smallint not null check (intensidade in (50, 100)),
  falha boolean not null
);

create function registrar_telemetria(
  p_poste_id integer, p_medido_em timestamptz, p_movimento boolean,
  p_intensidade smallint, p_falha boolean
) returns boolean language sql as $$
  with leitura as (
    insert into telemetria (poste_id, medido_em, movimento, intensidade, falha)
    values (p_poste_id, p_medido_em, p_movimento, p_intensidade, p_falha)
    on conflict (poste_id, medido_em) do nothing
    returning poste_id, medido_em, movimento, intensidade, falha
  ), estado as (
    insert into ultima_telemetria (poste_id, medido_em, movimento, intensidade, falha)
    select poste_id, medido_em, movimento, intensidade, falha from leitura
    on conflict (poste_id) do update
    set medido_em = excluded.medido_em, movimento = excluded.movimento,
        intensidade = excluded.intensidade, falha = excluded.falha
    where ultima_telemetria.medido_em < excluded.medido_em
  )
  select exists (select 1 from leitura);
$$;

commit;
