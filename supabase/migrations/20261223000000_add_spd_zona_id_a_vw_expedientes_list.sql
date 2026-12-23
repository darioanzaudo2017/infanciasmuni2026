-- Agrega servicio_proteccion_id, zona_id y zona_nombre a vw_expedientes_list para
-- poder filtrar la Bandeja de Expedientes por SPD y por Zona (antes la vista solo
-- exponía spd_nombre como texto, sin id, y no tenía ningún dato de zona).
-- Columnas nuevas agregadas al final -- no cambia el orden de las existentes, por
-- lo que CREATE OR REPLACE VIEW es seguro acá (ver regla en CLAUDE.md).

create or replace view vw_expedientes_list
with (security_invoker = true)
as
 SELECT e.id,
    e.numero,
    e.fecha_apertura,
    e.anulado,
    e.motivo_anulacion,
    e.anulado_at,
    (EXISTS ( SELECT 1
           FROM ingresos i
          WHERE i.expediente_id = e.id AND i.estado::text <> 'cerrado'::text)) AS activo,
    n.nombre AS nino_nombre,
    n.apellido AS nino_apellido,
    n.dni AS nino_dni,
    COALESCE(u_ultimo.nombre_completo, u_creador.nombre_completo) AS ultimo_profesional,
    s.nombre AS spd_nombre,
    e.created_at,
    um.seccion AS ultima_seccion,
    um.created_at AS ultima_seccion_fecha,
    um.creado_por_nombre,
    um.creado_por_fecha,
    n.dni::text AS nino_dni_texto,
    gf.grupo_familiar_texto,
    rf.referentes_texto,
    unaccent(lower(COALESCE(n.nombre, ''::character varying)::text)) AS nino_nombre_normalizado,
    unaccent(lower(COALESCE(n.apellido, ''::character varying)::text)) AS nino_apellido_normalizado,
    unaccent(lower(COALESCE(gf.grupo_familiar_texto, ''::text))) AS grupo_familiar_normalizado,
    unaccent(lower(COALESCE(rf.referentes_texto, ''::text))) AS referentes_normalizado,
    e.servicio_proteccion_id,
    e.zona_id,
    z.nombre AS zona_nombre
   FROM expedientes e
     JOIN ninos n ON e.nino_id = n.id
     LEFT JOIN servicios_proteccion s ON e.servicio_proteccion_id = s.id
     LEFT JOIN zonas z ON e.zona_id = z.id
     LEFT JOIN usuarios u_creador ON e.profesional_id = u_creador.id
     LEFT JOIN LATERAL ( SELECT i.id,
            i.ultimo_usuario_id
           FROM ingresos i
          WHERE i.expediente_id = e.id
          ORDER BY i.id DESC
         LIMIT 1) ult ON true
     LEFT JOIN usuarios u_ultimo ON ult.ultimo_usuario_id = u_ultimo.id
     LEFT JOIN vw_ultima_modificacion_ingreso um ON um.ingreso_id = ult.id
     LEFT JOIN LATERAL ( SELECT string_agg(DISTINCT concat_ws(' '::text, gc.nombre, gc.apellido, gc.dni::text), ' | '::text) AS grupo_familiar_texto
           FROM grupo_conviviente gc
          WHERE gc.expediente_id = e.id) gf ON true
     LEFT JOIN LATERAL ( SELECT string_agg(DISTINCT concat_ws(' '::text, rc.nombre, rc.apellido, rc.dni::text), ' | '::text) AS referentes_texto
           FROM referentes_comunitarios rc
          WHERE rc.expediente_id = e.id) rf ON true;
