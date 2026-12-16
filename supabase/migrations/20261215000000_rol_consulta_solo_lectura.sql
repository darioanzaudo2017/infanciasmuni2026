-- Rol Consulta (id=4, ya existía en la tabla roles pero estaba completamente
-- desconectado): usuario de solo lectura, acotado a un SPD, con acceso temporal
-- de N días (controlado por usuarios.acceso_expira_at).
--
-- Hallazgo que motiva esta migración: puede_leer_datos() y puede_escribir_datos()
-- eran funciones idénticas -- no existía ningún concepto de "solo lectura" en el
-- backend. Un usuario con rol Consulta, tal cual estaba, caía en la rama `else`
-- (igual que Profesional) y podía ESCRIBIR dentro de su SPD.

-- 1. Función es_consulta(), análoga a es_admin()/es_coordinador()
create or replace function public.es_consulta()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.usuarios_roles ur
    join public.roles r on ur.rol_id = r.id
    where ur.usuario_id = auth.uid() and r.nombre = 'Consulta'
  )
$$;

-- 2. Columna de expiración de acceso. Solo se usa para rol Consulta; para el
-- resto de los roles queda null y no se evalúa en ningún lado.
alter table public.usuarios add column if not exists acceso_expira_at timestamptz;

-- 3. puede_leer_datos(): Consulta ve su SPD (mismo alcance que Profesional)
-- pero solo mientras acceso_expira_at no haya pasado. Vencido ese plazo, deja
-- de ver absolutamente todo -- sin cron ni baneo en auth.users, 100% reversible
-- actualizando la columna.
create or replace function public.puede_leer_datos(p_zona_id bigint, p_spd_id bigint)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select case
    when coalesce(r.adm, false)      then true
    when coalesce(r.coord, false)    then coalesce(u.zona_id = p_zona_id, false)
    when coalesce(r.consulta, false) then
      coalesce(u.servicio_proteccion_id = p_spd_id, false)
      and u.acceso_expira_at is not null
      and u.acceso_expira_at > now()
    else                                  coalesce(u.servicio_proteccion_id = p_spd_id, false)
  end
  from (
    select bool_or(ro.nombre = 'Administrador') as adm,
           bool_or(ro.nombre = 'Coordinador')   as coord,
           bool_or(ro.nombre = 'Consulta')      as consulta
    from public.usuarios_roles ur
    join public.roles ro on ur.rol_id = ro.id
    where ur.usuario_id = auth.uid()
  ) r
  left join public.usuarios u on u.id = auth.uid()
$function$;

-- 4. puede_escribir_datos(): Consulta nunca puede escribir, sin excepción.
create or replace function public.puede_escribir_datos(p_zona_id bigint, p_spd_id bigint)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select case
    when coalesce(r.adm, false)      then true
    when coalesce(r.consulta, false) then false
    when coalesce(r.coord, false)    then coalesce(u.zona_id = p_zona_id, false)
    else                                  coalesce(u.servicio_proteccion_id = p_spd_id, false)
  end
  from (
    select bool_or(ro.nombre = 'Administrador') as adm,
           bool_or(ro.nombre = 'Coordinador')   as coord,
           bool_or(ro.nombre = 'Consulta')      as consulta
    from public.usuarios_roles ur
    join public.roles ro on ur.rol_id = ro.id
    where ur.usuario_id = auth.uid()
  ) r
  left join public.usuarios u on u.id = auth.uid()
$function$;

-- 5. 3 políticas de INSERT con with_check = true que no pasaban por
-- puede_escribir_datos() -- cualquier autenticado podía insertar ahí aunque
-- fuera de solo lectura. No cambian para ningún otro rol.
alter policy "INSERT_NINOS" on public.ninos
  with check (not es_consulta());

alter policy "INSERT_NOTIFICACIONES" on public.notificaciones
  with check (not es_consulta());

alter policy "INSERT_NOTIFICACIONES_USUARIOS" on public.notificaciones_usuarios
  with check (not es_consulta());

-- 6. SELECT_NINOS tiene qual = true (bug preexistente ya documentado en
-- CLAUDE.md, afecta a todos los roles y queda pendiente de una decisión de
-- privacidad más amplia con el cliente). No se toca el comportamiento para
-- Admin/Coordinador/Profesional. Se acota únicamente para Consulta, para que
-- el límite de "un solo SPD" sea real también en la tabla más sensible.
alter policy "SELECT_NINOS" on public.ninos
  using (
    case when es_consulta() then exists (
      select 1 from public.expedientes e
      where e.nino_id = ninos.id and puede_leer_datos(e.zona_id, e.servicio_proteccion_id)
    ) else true end
  );

-- 7. Bug preexistente encontrado de paso, sin relación con Consulta: a
-- diferencia de catalogo_derechos/estados/roles/zonas/servicios_proteccion
-- (que usan es_admin() correctamente), la política "ADMIN_ALL" de barrios
-- tenía qual/with_check = true -- cualquier autenticado podía escribir o
-- borrar el catálogo de barrios. La lectura sigue abierta vía la política
-- separada "SELECT_PUBLIC" (qual = true), así que esto solo afecta escritura.
alter policy "ADMIN_ALL" on public.barrios
  using (es_admin())
  with check (es_admin());
