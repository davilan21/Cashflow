-- 0016: extractos de tarjeta y abonos.
-- Spec: docs/superpowers/specs/2026-11-26-a-pagar-extractos-design.md
--
-- Lo que el banco dice que hay que pagar no es el consumo del ciclo (suma saldo
-- arrastrado e intereses y resta abonos). Estas tablas guardan el extracto tal
-- como lo emite el banco y los abonos hechos contra él. `expenses` no cambia.

-- 1. Un extracto por tarjeta y ciclo. `ciclo` es el ciclo de la app que el
-- extracto factura ('YYYY-MM' = mes de cierre); `vence`, la fecha límite.
create table tarjeta_extractos (
  id          uuid primary key default gen_random_uuid(),
  cuenta_id   uuid not null references cuentas(id) on delete cascade,
  tarjeta     text not null check (tarjeta ~ '^[a-z0-9-]{1,40}$'),
  nombre      text not null check (length(trim(nombre)) between 1 and 60),
  ciclo       text not null check (ciclo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  fecha_corte date,
  vence       date not null,
  pago_total  bigint not null check (pago_total >= 0),
  pago_minimo bigint not null check (pago_minimo >= 0 and pago_minimo <= pago_total),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (cuenta_id, tarjeta, ciclo),
  -- Destino de la FK compuesta de tarjeta_abonos.
  unique (id, cuenta_id),
  -- La fecha límite cae en el mes siguiente al ciclo que se factura (un 2 que
  -- el banco corre al 4 por fin de semana sigue siendo válido).
  check (to_char(vence, 'YYYY-MM') = to_char(to_date(ciclo || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM'))
);

-- 2. Abonos contra un extracto. `fecha` la manda siempre el cliente (hoy en
-- Bogotá): sin default, porque current_date es UTC.
create table tarjeta_abonos (
  id          uuid primary key default gen_random_uuid(),
  cuenta_id   uuid not null references cuentas(id) on delete cascade,
  extracto_id uuid not null,
  fecha       date not null,
  monto       bigint not null check (monto > 0),
  nota        text check (nota is null or length(nota) <= 120),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  -- RLS valida el cuenta_id de la fila escrita, no a quién pertenece el
  -- extracto apuntado (las FK se evalúan después de RLS). La FK compuesta
  -- exige que el extracto sea de la MISMA cuenta.
  foreign key (extracto_id, cuenta_id) references tarjeta_extractos (id, cuenta_id) on delete cascade
);

create index tarjeta_abonos_extracto_idx on tarjeta_abonos (extracto_id);

-- 3. Triggers de autoría, como plan_pagos (0013).
create trigger tarjeta_extractos_set_created_by
  before insert on tarjeta_extractos
  for each row execute function set_created_by();

create trigger tarjeta_abonos_set_created_by
  before insert on tarjeta_abonos
  for each row execute function set_created_by();

-- created_by lo fija el insert; un update no puede reasignarlo a otro usuario.
-- Pasar a null sí se deja: es lo que hace el `on delete set null` de la FK.
create or replace function tarjeta_extractos_conservar_created_by()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.created_by is not null then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

create trigger tarjeta_extractos_conservar_created_by
  before update on tarjeta_extractos
  for each row execute function tarjeta_extractos_conservar_created_by();

create or replace function tarjeta_abonos_conservar_created_by()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.created_by is not null then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

create trigger tarjeta_abonos_conservar_created_by
  before update on tarjeta_abonos
  for each row execute function tarjeta_abonos_conservar_created_by();

create trigger tarjeta_extractos_set_updated_at
  before update on tarjeta_extractos
  for each row execute function set_updated_at();

-- 4. RLS: CRUD para miembros de la cuenta.
alter table tarjeta_extractos enable row level security;

create policy "tarjeta_extractos_rw" on tarjeta_extractos
  for all using (cuenta_id = mi_cuenta()) with check (cuenta_id = mi_cuenta());

alter table tarjeta_abonos enable row level security;

create policy "tarjeta_abonos_rw" on tarjeta_abonos
  for all using (cuenta_id = mi_cuenta()) with check (cuenta_id = mi_cuenta());

-- 5. Grants explícitos: el default nuevo de Supabase no expone tablas nuevas y
-- el viejo le daba a anon todo.
revoke all on table tarjeta_extractos from anon, authenticated;
grant select, insert, update, delete on table tarjeta_extractos to authenticated;

revoke all on table tarjeta_abonos from anon, authenticated;
grant select, insert, update, delete on table tarjeta_abonos to authenticated;
