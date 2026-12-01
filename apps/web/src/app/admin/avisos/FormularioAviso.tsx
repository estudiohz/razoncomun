'use client';

import { useState, useTransition } from 'react';
import { enviarAvisoPush, type DestinoAviso, type ResultadoAviso } from './actions';

const DESTINOS: { valor: DestinoAviso; etiqueta: string; ayuda: string }[] = [
  { valor: 'todos', etiqueta: 'Todos', ayuda: 'Cualquier persona con cuenta' },
  { valor: 'socios', etiqueta: 'Socios', ayuda: 'Solo quien es socio' },
  { valor: 'registrados', etiqueta: 'Solo registrados', ayuda: 'Con cuenta pero sin ser socios' },
  { valor: 'usuario', etiqueta: 'Un usuario', ayuda: 'Una cuenta concreta, para pruebas' },
];

const campo = 'w-full rounded-boton border border-linea px-4 py-2.5 text-[14px]';

export function FormularioAviso({ usuarios, propio }: { usuarios: { id: string; etiqueta: string }[]; propio: string }) {
  const [destino, setDestino] = useState<DestinoAviso>('usuario');
  const [resultado, setResultado] = useState<ResultadoAviso | null>(null);
  const [pendiente, start] = useTransition();

  function enviar(formData: FormData) {
    if (destino !== 'usuario') {
      const nombre = DESTINOS.find((d) => d.valor === destino)?.etiqueta ?? destino;
      if (!window.confirm(`¿Enviar este aviso a «${nombre}»? No se puede deshacer.`)) return;
    }
    start(async () => setResultado(await enviarAvisoPush(formData)));
  }

  return (
    <form action={enviar} className="max-w-[640px] space-y-5">
      <label className="block space-y-1.5">
        <span className="text-[13px] font-bold text-titular">Título</span>
        <input name="title" required maxLength={80} className={campo} placeholder="Nueva encuesta del mes" />
      </label>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-bold text-titular">Texto</span>
        <textarea name="body" required maxLength={200} rows={3} className={campo} placeholder="Ya puedes participar…" />
      </label>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-bold text-titular">Enlace al pulsar</span>
        <input name="url" className={campo} placeholder="/encuestas (vacío = portada)" />
      </label>

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-bold text-titular">Para quién</legend>
        {DESTINOS.map((d) => (
          <label key={d.valor} className="flex items-center gap-2.5 text-[13.5px] text-cuerpo">
            <input
              type="radio"
              name="destino"
              value={d.valor}
              checked={destino === d.valor}
              onChange={() => setDestino(d.valor)}
              className="h-4 w-4 text-accion"
            />
            <span>
              {d.etiqueta} <span className="text-[11.5px] text-gris">— {d.ayuda}</span>
            </span>
          </label>
        ))}
        {destino === 'usuario' &&
          (usuarios.length === 0 ? (
            <p className="text-[12.5px] text-magenta">Nadie tiene todavía el push activado.</p>
          ) : (
            <select
              name="user_id"
              required
              defaultValue={usuarios.some((u) => u.id === propio) ? propio : usuarios[0].id}
              className={campo}
            >
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.etiqueta}
                </option>
              ))}
            </select>
          ))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-boton bg-accion px-5 py-2.5 text-[14px] font-bold text-white disabled:opacity-50"
        >
          {pendiente ? 'Enviando…' : 'Enviar aviso'}
        </button>
        {resultado && (
          <span className={`text-[13px] ${resultado.ok ? 'text-teal-texto' : 'text-magenta'}`}>{resultado.mensaje}</span>
        )}
      </div>
    </form>
  );
}
