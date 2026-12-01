import type { Metadata } from 'next';
import Link from 'next/link';
import { Contenedor } from '@/components/layout/Contenedor';
import { EstadoBadge } from '@/components/participacion/EstadoBadge';
import { metadatosPagina } from '@/lib/seo';
import { createClient } from '@/lib/supabase/server';
import {
  obtenerEncuestaDelMes,
  resultadosEncuesta,
  type ResultadoOpcion,
} from '@/lib/participacion/encuesta-mes';
import { EncuestaPlayer } from './EncuestaPlayer';
import { TiraDeslizable } from '@/components/ui/TiraDeslizable';
import { cn } from '@/lib/cn';
import type { Propuesta } from '@/lib/participacion/types';

export const metadata: Metadata = metadatosPagina({
  titulo: 'La encuesta del mes',
  descripcion:
    'Responde la encuesta del mes en dos minutos: preguntas nacidas de propuestas ciudadanas, con su discusión enlazada. Al final del año, el registro completo queda aquí.',
  ruta: '/mes',
});

export const dynamic = 'force-dynamic';

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/**
 * El centro de la app (E1-E3, 02/08/2026). Si el mes tiene encuesta (0041),
 * ella lidera: reproductor con guardado por toque para quien puede responder,
 * resultados segmentados socios/simpatizantes cuando la visibilidad lo
 * permite, y un aterrizaje de registro para el anónimo (la RLS ya le oculta
 * la encuesta; aquí se le cuenta qué se pierde). Las propuestas fijadas del
 * mes (0040) quedan como sección secundaria.
 *
 * `dynamic` y no ISR: el reproductor pinta TUS respuestas — cachear la página
 * mezclaría el progreso de un usuario con el de otro.
 */
export default async function MesPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const { m } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const ahora = new Date();
  const mesActual = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
  const mes = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : mesActual;
  const [anyo, numMes] = mes.split('-').map(Number);

  const [encuesta, { data: fijadas }, { data: delAnyo }] = await Promise.all([
    obtenerEncuestaDelMes(supabase, mes, user?.id ?? null),
    supabase
      .from('proposals')
      .select('id, title, slug, status, support_count, oppose_count')
      .eq('featured_month', `${mes}-01`)
      .order('support_count', { ascending: false }),
    supabase
      .from('surveys')
      .select('featured_month')
      .gte('featured_month', `${anyo}-01-01`)
      .lte('featured_month', `${anyo}-12-01`),
  ]);

  // ¿Este usuario ha completado todas las preguntas?
  const completada =
    Boolean(encuesta && user) &&
    encuesta!.preguntas.length > 0 &&
    encuesta!.misRespuestas.size >= encuesta!.preguntas.length;

  // El RPC (0043) es la autoridad: en on_close+abierta solo devuelve datos a
  // quien completó. Aquí solo se decide si merece la pena llamarlo.
  const resultados =
    // El invitado nunca recibe recuentos: va por VistaInvitado (solo %).
    user && encuesta && (!encuesta.abierta || encuesta.results_visibility === 'live' || completada)
      ? await resultadosEncuesta(supabase, encuesta.id)
      : [];

  // Invitado (0084): solo porcentajes, nunca recuentos. La RLS le oculta la
  // encuesta salvo audiencia pública, así que va por su propio RPC.
  const invitado: EncuestaInvitado | null = user
    ? null
    : ((await supabase.rpc('encuesta_mes_invitado', { p_mes: `${mes}-01` })).data as EncuestaInvitado | null);
  const tituloEncuesta = encuesta?.title ?? invitado?.title;
  const descripcionEncuesta = encuesta?.description ?? invitado?.description;

  const mesesConEncuesta = new Set((delAnyo ?? []).map((s) => s.featured_month?.slice(0, 7)));
  const esActual = mes === mesActual;
  const pinned = (fijadas ?? []) as Pick<
    Propuesta,
    'id' | 'title' | 'slug' | 'status' | 'support_count' | 'oppose_count'
  >[];

  // Modo asistente = estás respondiendo. Ahí la pantalla es para la pregunta
  // (petición de Sergio, 02/08): fuera el titular grande y fuera la cinta de
  // meses — navegar el archivo mientras respondes no tiene sentido, y roban
  // el espacio que necesita la pregunta. Queda una etiqueta discreta.
  const respondiendo = Boolean(encuesta && encuesta.abierta && user);

  // Dos columnas cuando estás respondiendo Y ya hay resultados que enseñar
  // (izquierda la encuesta con scroll de página, derecha los resultados fijos).
  const dosColumnas = Boolean(encuesta?.abierta && user && resultados.length > 0);

  const playerNode =
    encuesta && encuesta.abierta && user ? (
      <EncuestaPlayer
        surveyId={encuesta.id}
        preguntas={encuesta.preguntas}
        respuestasIniciales={Object.fromEntries(encuesta.misRespuestas)}
        cierra={encuesta.closes_at}
      />
    ) : null;

  const resultadosNode =
    encuesta && resultados.length > 0 ? (
      <section>
        <h2 className="text-[20px] font-extrabold text-titular">
          {!encuesta.abierta
            ? 'Resultados'
            : completada && encuesta.results_visibility !== 'live'
              ? 'Así van los resultados — gracias por completarla'
              : 'Resultados en directo'}
        </h2>
        <p className="mt-1 text-[13px] text-gris">
          El voto de los simpatizantes se publica junto al de los socios — así lo dice nuestro
          ideario. Socios en teal, simpatizantes en gris.
          {encuesta.abierta && completada && ' El marcador puede seguir moviéndose hasta el cierre.'}
        </p>
        <div className="mt-4 space-y-5">
          {encuesta.preguntas.map((p) => (
            <ResultadoPregunta
              key={p.id}
              pregunta={p}
              filas={resultados.filter((r) => r.question_id === p.id)}
              miRespuesta={encuesta.misRespuestas.get(p.id) ?? null}
            />
          ))}
        </div>
      </section>
    ) : null;

  return (
    <Contenedor as="section" className={respondiendo ? 'py-5 min-[720px]:py-10' : 'py-10 min-[720px]:py-14'}>
      {respondiendo ? (
        <p className="mx-auto max-w-[640px] text-[12px] font-bold uppercase tracking-[.14em] text-gris">
          {encuesta!.title}
        </p>
      ) : (
        <>
          <header className="mx-auto max-w-[720px] text-center">
            <p className="text-[12px] font-semibold text-gris">
              {esActual ? 'Participa ahora en la encuesta' : 'Histórico'}
            </p>
            <h1 className="mt-1 text-[clamp(24px,4.4vw,38px)] font-extrabold leading-[1.12] text-titular">
              {MESES[numMes - 1].charAt(0).toUpperCase() + MESES[numMes - 1].slice(1)} {anyo}
            </h1>
            {tituloEncuesta && (
              <p className="mx-auto mt-2 max-w-[560px] text-[15px] font-bold text-cuerpo">{tituloEncuesta}</p>
            )}
            {descripcionEncuesta && (
              <p className="mx-auto mt-1.5 max-w-[560px] text-[14.5px] text-cuerpo">{descripcionEncuesta}</p>
            )}
          </header>

          {/* Cinta de meses: el registro anual. Solo en modo consulta. */}
          <div className="mt-7 min-[720px]:mx-auto min-[720px]:max-w-[820px]">
            <TiraDeslizable alinear="centro">
              {MESES.map((nombre, i) => {
                const k = `${anyo}-${String(i + 1).padStart(2, '0')}`;
                const activo = k === mes;
                const tiene = mesesConEncuesta.has(k);
                if (k > mesActual && !tiene) return null;
                return (
                  <Link
                    key={k}
                    href={`/mes?m=${k}`}
                    aria-current={activo ? 'page' : undefined}
                    className={cn(
                      'shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-bold no-underline transition-colors min-[720px]:shrink',
                      activo
                        ? 'bg-accion text-white'
                        : tiene
                          ? 'bg-white text-titular ring-1 ring-linea hover:ring-titular'
                          : 'bg-fondo text-gris',
                    )}
                  >
                    {nombre.slice(0, 3)}
                  </Link>
                );
              })}
            </TiraDeslizable>
          </div>
        </>
      )}

      {dosColumnas ? (
        /* Dos columnas ocupando el contenedor: izquierda la encuesta (scroll
           normal de la página), derecha los resultados FIJOS (sticky, con
           scroll propio si son largos). En móvil se apilan. */
        <div className="mx-auto mt-4 grid max-w-wrap items-start gap-8 lg:grid-cols-2">
          <div className="min-w-0">{playerNode}</div>
          <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100vh-2.5rem)] lg:overflow-y-auto lg:pr-1">
            {resultadosNode}
          </div>
        </div>
      ) : (
        <div className={cn('mx-auto max-w-[640px]', respondiendo ? 'mt-3' : 'mt-8')}>
          {playerNode}

          {/* Caso 2: invitado → resultados en % (sin recuentos) + CTA */}
          {invitado && <VistaInvitado encuesta={invitado} />}

          {/* Caso 3: sin encuesta este mes */}
          {!encuesta && !invitado && (
            <p className="rounded-tarjeta border border-linea bg-panel p-8 text-center text-[14.5px] text-gris">
              {esActual
                ? 'La encuesta de este mes todavía no está publicada. El tablero de propuestas está siempre abierto.'
                : 'Este mes no tuvo encuesta.'}
            </p>
          )}

          {/* Encuesta CERRADA con sesión: recordatorio de solo-lectura. */}
          {encuesta && !encuesta.abierta && user && encuesta.misRespuestas.size > 0 && (
            <p className="rounded-tarjeta border border-linea bg-panel px-5 py-3.5 text-[13.5px] text-cuerpo">
              Respondiste {encuesta.misRespuestas.size} de {encuesta.preguntas.length} pregunta
              {encuesta.preguntas.length === 1 ? '' : 's'}. Tu respuesta aparece marcada en cada
              resultado — la encuesta está cerrada y ya no puede editarse.
            </p>
          )}

          {resultadosNode && <div className="mt-8">{resultadosNode}</div>}
        </div>
      )}

      {/* Secciones secundarias: solo en modo consulta — mientras respondes,
          la pantalla es de la pregunta. */}
      {!respondiendo && pinned.length > 0 && (
        <section className="mx-auto mt-12 max-w-[640px]">
          <h2 className="text-[17px] font-extrabold text-titular">También destacadas este mes</h2>
          <div className="mt-4 grid gap-3">
            {pinned.map((p) => (
              <Link
                key={p.id}
                href={`/propuestas/${p.slug ?? p.id}`}
                className="flex items-start justify-between gap-3 rounded-tarjeta border border-linea bg-panel p-4 no-underline hover:border-titular"
              >
                <span className="min-w-0">
                  <EstadoBadge status={p.status} className="mb-1.5" />
                  <span className="line-clamp-2 text-[15px] font-bold text-titular">{p.title}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span
                    aria-label={`${p.support_count} a favor`}
                    className="inline-flex items-center gap-1 rounded-full bg-accion px-2.5 py-1 text-[12px] font-extrabold text-white"
                  >
                    👍 {p.support_count}
                  </span>
                  <span
                    aria-label={`${p.oppose_count} en contra`}
                    className="inline-flex items-center gap-1 rounded-full bg-accion px-2.5 py-1 text-[12px] font-extrabold text-white"
                  >
                    👎 {p.oppose_count}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!respondiendo && (
      <p className="mx-auto mt-12 max-w-[560px] text-center text-[13px] text-gris">
        Las decisiones cerradas, con sus informes y actas, están en{' '}
        <Link href="/cambios" className="font-semibold text-titular underline">
          Qué cambió gracias a ti
        </Link>
        .
      </p>
      )}
    </Contenedor>
  );
}

/**
 * Resultados de una pregunta al estilo clásico de encuesta (rediseño pedido
 * por Sergio, 02/08/2026: "las típicas barras respecto al 100%"):
 *
 * - El PORCENTAJE sobre el total de votos de la pregunta manda: número grande
 *   y ancho de barra = ese %. Antes la barra se escalaba contra la opción más
 *   votada, que no es lo que espera nadie de una encuesta.
 * - TODAS las opciones de la pregunta aparecen, también las de 0% — el
 *   agregado solo trae lo votado, así que se parte de `pregunta.options` y se
 *   mezcla (una opción con 0 votos que desaparece parece un error, no un 0).
 * - La segmentación socios/simpatizantes se conserva DENTRO de la barra
 *   (teal/gris proporcional) y en el detalle pequeño; el % es del total.
 *
 * Server component, sin JS. `miRespuesta` chip "Tu respuesta" (vista de solo
 * lectura al cierre y acompañante del marcador al completar).
 */
function ResultadoPregunta({
  pregunta,
  filas,
  miRespuesta,
}: {
  pregunta: { text: string; options: string[] | null };
  filas: ResultadoOpcion[];
  miRespuesta: unknown;
}) {
  const porOpcion = new Map(filas.map((f) => [f.option_value, f]));
  // Las opciones definidas mandan el orden; cualquier valor extra del
  // agregado (texto libre, opciones antiguas) se añade detrás.
  const opciones = [
    ...(pregunta.options ?? []),
    ...filas.map((f) => f.option_value).filter((v) => !(pregunta.options ?? []).includes(v)),
  ];
  const totalPregunta = filas.reduce((a, f) => a + f.afiliados + f.simpatizantes, 0);
  const esMia = (opcion: string) =>
    Array.isArray(miRespuesta) ? (miRespuesta as string[]).includes(opcion) : miRespuesta === opcion;

  return (
    <div className="rounded-tarjeta border border-linea bg-panel p-5">
      <h3 className="text-[15px] font-extrabold text-titular">{pregunta.text}</h3>
      <p className="mt-0.5 text-[12px] text-gris">
        {totalPregunta} voto{totalPregunta === 1 ? '' : 's'}
      </p>
      <div className="mt-3 space-y-3">
        {opciones.map((opcion) => {
          const f = porOpcion.get(opcion);
          const afiliados = f?.afiliados ?? 0;
          const simpatizantes = f?.simpatizantes ?? 0;
          const total = afiliados + simpatizantes;
          const pct = totalPregunta > 0 ? Math.round((total / totalPregunta) * 100) : 0;
          return (
            <div key={opcion}>
              <div className="flex items-start justify-between gap-2 text-[13.5px]">
                {/* flex-wrap: si no cabe, "Tu respuesta" baja entera a su propia
                    línea (whitespace-nowrap evita que se parta a media palabra,
                    como pasaba antes) — el % de al lado no se mueve de sitio. */}
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-cuerpo">
                  <span>{opcion}</span>
                  {esMia(opcion) && (
                    <span className="whitespace-nowrap rounded-full bg-accion px-2 py-0.5 text-[10.5px] font-bold text-white">
                      Tu respuesta
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-[16px] font-extrabold tabular-nums text-titular">
                  {pct}%
                </span>
              </div>
              {/* Relleno con el degradado de marca del hero (petición de
                  Sergio). El intento anterior partía la barra en teal/gris
                  por segmento y el gris (bg-linea) era casi invisible sobre
                  el carril — su voto de "simpatizante" parecía una barra
                  vacía. La partición vive ahora solo en el texto de abajo. */}
              <div className="mt-1 h-3.5 overflow-hidden rounded-full bg-fondo ring-1 ring-inset ring-linea/60">
                {total > 0 && (
                  <div className="h-full rounded-full bg-hero" style={{ width: `${pct}%` }} />
                )}
              </div>
              <p className="mt-0.5 text-[11.5px] text-gris">
                {total} voto{total === 1 ? '' : 's'} · {afiliados} soc. / {simpatizantes} simp.
              </p>
            </div>
          );
        })}
        {opciones.length === 0 && <p className="text-[13px] text-gris">Sin respuestas registradas.</p>}
      </div>
    </div>
  );
}

interface EncuestaInvitado {
  id: string;
  title: string;
  description: string | null;
  opens_at: string;
  closes_at: string;
  preguntas: { id: string; text: string; options: string[] | null; resultados: { opcion: string; pct: number }[] }[];
}

/**
 * Vista del invitado (Sergio, 01/12/2026): ve las preguntas y por dónde van,
 * pero SOLO en porcentaje — cuánta gente votó no sale del servidor (0084).
 * El CTA "Participa" lleva al registro y vuelve a /mes.
 */
function VistaInvitado({ encuesta }: { encuesta: EncuestaInvitado }) {
  const abierta = Date.now() <= new Date(encuesta.closes_at).getTime();
  const cta = (
    <div className="rounded-tarjeta border border-teal/40 bg-teal/[.06] p-6 text-center">
      <p className="mx-auto max-w-[46ch] text-[14px] text-cuerpo">
        {abierta
          ? 'Cada pregunta nace de una propuesta ciudadana. Crea una cuenta gratuita y tu opinión cuenta — 2 minutos.'
          : 'Esta encuesta está cerrada. Crea una cuenta gratuita para participar en la próxima.'}
      </p>
      <Link
        href={`/registro?next=${encodeURIComponent('/mes')}`}
        className="mt-4 inline-block rounded-boton bg-accion px-6 py-3 text-[14.5px] font-bold text-white no-underline shadow-boton"
      >
        Participa
      </Link>
      <p className="mt-3 text-[12.5px] text-gris">
        ¿Ya tienes cuenta?{' '}
        <Link href={`/entrar?next=${encodeURIComponent('/mes')}`} className="font-semibold text-titular underline">
          Entra
        </Link>
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      {cta}
      <section>
        <h2 className="text-[20px] font-extrabold text-titular">{abierta ? 'Así van los resultados' : 'Resultados'}</h2>
        <div className="mt-4 space-y-5">
          {encuesta.preguntas.map((p) => {
            const porOpcion = new Map(p.resultados.map((r) => [r.opcion, r.pct]));
            const opciones = [
              ...(p.options ?? []),
              ...p.resultados.map((r) => r.opcion).filter((v) => !(p.options ?? []).includes(v)),
            ];
            return (
              <div key={p.id} className="rounded-tarjeta border border-linea bg-panel p-5">
                <h3 className="text-[15px] font-extrabold text-titular">{p.text}</h3>
                <div className="mt-3 space-y-3">
                  {opciones.map((opcion) => {
                    const pct = porOpcion.get(opcion) ?? 0;
                    return (
                      <div key={opcion}>
                        <div className="flex items-start justify-between gap-2 text-[13.5px]">
                          <span className="min-w-0 font-semibold text-cuerpo">{opcion}</span>
                          <span className="shrink-0 text-[16px] font-extrabold tabular-nums text-titular">{pct}%</span>
                        </div>
                        <div className="mt-1 h-3.5 overflow-hidden rounded-full bg-fondo ring-1 ring-inset ring-linea/60">
                          {pct > 0 && <div className="h-full rounded-full bg-hero" style={{ width: `${pct}%` }} />}
                        </div>
                      </div>
                    );
                  })}
                  {opciones.length === 0 && <p className="text-[13px] text-gris">Aún no hay respuestas.</p>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {encuesta.preguntas.length > 2 && cta}
    </div>
  );
}
