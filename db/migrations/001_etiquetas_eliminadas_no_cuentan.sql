-- Migración 001: las etiquetas eliminadas (borrado lógico) NO cuentan
-- para el avance, el estatus ni la validación del límite de cajas.
--
-- Motivo: en schema.sql, recalcular_estatus(), validar_etiqueta() y la vista
-- pedido_avance cuentan TODAS las filas de etiqueta, incluidas las que tienen
-- eliminada = true, y el trigger de estatus no se dispara al cambiar "eliminada".
-- Los requerimientos (RF-10, RF-22 y "Datos del sistema") piden lo contrario.
--
-- NO modifica schema.sql. Ejecutar UNA vez en el SQL Editor de Supabase
-- después de schema.sql. Es idempotente (se puede correr de nuevo).

begin;

create or replace function public.recalcular_estatus(p integer) returns void
    language plpgsql
    as $$
declare
  total int;
  hechas int;
begin
  select numero_cajas into total from pedido where numero = p;
  select count(*) into hechas from etiqueta
   where pedido_numero = p and eliminada = false;

  update pedido set estatus = case
    when hechas = 0 then 'no_iniciada'::estatus_enum
    when hechas >= total then 'terminado'::estatus_enum
    else 'progreso'::estatus_enum
  end
  where numero = p;
end $$;

create or replace function public.validar_etiqueta() returns trigger
    language plpgsql
    as $$
declare
  cajas int;
  ppc int;
  hechas int;
begin
  if tg_op = 'UPDATE' and new.pedido_numero = old.pedido_numero then
    return new;
  end if;

  select numero_cajas, piezas_por_caja into cajas, ppc
  from pedido where numero = new.pedido_numero;

  select count(*) into hechas
  from etiqueta
  where pedido_numero = new.pedido_numero and eliminada = false;

  if hechas >= cajas then
    raise exception 'Ya se generaron todas las etiquetas de este pedido';
  end if;

  if new.piezas > ppc then
    raise exception 'Una caja no puede llevar más de % piezas', ppc;
  end if;

  return new;
end $$;

create or replace view public.pedido_avance with (security_invoker = 'true') as
 select p.numero as pedido_numero,
    p.numero_cajas as cajas_totales,
    count(e.id) as etiquetas_hechas,
    round(((100.0 * (count(e.id))::numeric) / (p.numero_cajas)::numeric), 2) as porcentaje_avance
   from (public.pedido p
     left join public.etiqueta e on ((e.pedido_numero = p.numero) and (e.eliminada = false)))
  group by p.numero, p.numero_cajas;

-- El trigger de estatus también debe reaccionar al borrado lógico.
drop trigger if exists trg_actualizar_estatus on public.etiqueta;
create trigger trg_actualizar_estatus
  after insert or delete or update of pedido_numero, eliminada
  on public.etiqueta
  for each row execute function public.actualizar_estatus();

commit;
