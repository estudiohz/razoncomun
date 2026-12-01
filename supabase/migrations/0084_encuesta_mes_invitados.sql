-- 0084_encuesta_mes_invitados.sql
-- Petición de Sergio (01/12/2026): el invitado (sin cuenta) ve la encuesta
-- del mes y sus resultados, pero SIN cuánta gente votó — solo porcentajes —,
-- con un CTA "Participa" que lleva al registro.
--
-- Antes el anónimo no veía nada: la RLS de surveys/survey_questions filtra por
-- audiencia (0007) y survey_results (0043) corta a auth.uid() null mientras la
-- encuesta está abierta con visibilidad on_close.
--
-- Esta función es la ÚNICA puerta del invitado y expone lo mínimo:
--   * título, descripción, fechas y preguntas de la encuesta del mes;
--   * por opción, solo el % sobre el total de la pregunta (redondeado a
--     entero en BD: el recuento nunca sale del servidor);
--   * nunca preguntas de texto libre (serían respuestas individuales);
--   * nunca encuestas con visibilidad 'internal'.
-- No abre la RLS de las tablas: el resto de lecturas siguen como estaban.

begin;

create or replace function public.encuesta_mes_invitado(p_mes date)
returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (
    select id, title, description, opens_at, closes_at
    from public.surveys
    where featured_month = date_trunc('month', p_mes)::date
      and results_visibility <> 'internal'
    limit 1
  ),
  votos as (
    select r.question_id, trim(both '"' from o.valor::text) as opcion, count(*) as n
    from public.survey_responses r
    join s on s.id = r.survey_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(r.answer) = 'array' then r.answer else jsonb_build_array(r.answer) end
    ) as o(valor)
    group by 1, 2
  ),
  pct as (
    select question_id, opcion,
           round(100.0 * n / nullif(sum(n) over (partition by question_id), 0))::int as pct
    from votos
  )
  select jsonb_build_object(
    'id', s.id,
    'title', s.title,
    'description', s.description,
    'opens_at', s.opens_at,
    'closes_at', s.closes_at,
    'preguntas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id,
        'text', q.text,
        'options', case when jsonb_typeof(q.options) = 'array' then q.options else q.options -> 'options' end,
        'resultados', coalesce((
          select jsonb_agg(jsonb_build_object('opcion', p.opcion, 'pct', p.pct))
          from pct p where p.question_id = q.id
        ), '[]'::jsonb)
      ) order by q.position)
      from public.survey_questions q
      where q.survey_id = s.id and q.kind <> 'text'
    ), '[]'::jsonb)
  )
  from s;
$$;

revoke all on function public.encuesta_mes_invitado(date) from public;
grant execute on function public.encuesta_mes_invitado(date) to anon, authenticated;

comment on function public.encuesta_mes_invitado(date) is
  '0084: vista de invitado de la encuesta del mes — preguntas y % por opción, sin recuentos ni texto libre; excluye visibilidad internal.';

commit;
