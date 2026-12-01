'use server';

import { conAviso } from '@/lib/avisos/servidor';
import { requireAdmin } from '@/lib/admin/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { enviarPush, pushConfigurado } from '@/lib/push/send';

export type DestinoAviso = 'todos' | 'socios' | 'registrados' | 'usuario';

export interface ResultadoAviso {
  ok: boolean;
  mensaje: string;
}

/**
 * Aviso push puntual desde /admin/avisos. Solo admin: llega al móvil de
 * mucha gente de golpe y no se puede deshacer.
 * - todos: cualquier perfil con cuenta
 * - socios: nivel member o verified
 * - registrados: SOLO nivel registered (con cuenta pero sin ser socio)
 * - usuario: una cuenta concreta por correo (para pruebas)
 * Respeta igual que el resto el opt-in `push_enabled` de cada persona.
 */
export async function enviarAvisoPush(formData: FormData): Promise<ResultadoAviso> {
  return conAviso<ResultadoAviso>((r) => r.mensaje, async () => {
    await requireAdmin('/admin/avisos');

    const title = String(formData.get('title') ?? '').trim();
    const body = String(formData.get('body') ?? '').trim();
    let url = String(formData.get('url') ?? '').trim() || '/';
    const destino = String(formData.get('destino') ?? '') as DestinoAviso;
    const email = String(formData.get('email') ?? '').trim().toLowerCase();

    if (!title) return { ok: false, mensaje: 'Falta el título del aviso.' };
    if (title.length > 80) return { ok: false, mensaje: 'El título no puede pasar de 80 caracteres.' };
    if (!body) return { ok: false, mensaje: 'Falta el texto del aviso.' };
    if (body.length > 200) return { ok: false, mensaje: 'El texto no puede pasar de 200 caracteres.' };
    // Solo rutas de la propia web: el clic en la notificación no debe sacar a nadie fuera.
    try {
      const u = new URL(url, 'https://razoncomun.com');
      if (!/(^|\.)razoncomun\.com$/.test(u.hostname)) {
        return { ok: false, mensaje: 'El enlace debe ser de razoncomun.com o una ruta como /encuestas.' };
      }
      url = u.pathname + u.search + u.hash;
    } catch {
      return { ok: false, mensaje: 'El enlace no es válido.' };
    }
    if (!pushConfigurado()) {
      return { ok: false, mensaje: 'Este entorno no tiene las claves VAPID configuradas: no sale ningún push.' };
    }

    const admin = createAdminClient();
    let query = admin.from('profiles').select('id');
    if (destino === 'socios') query = query.in('level', ['member', 'verified']);
    else if (destino === 'registrados') query = query.eq('level', 'registered');
    else if (destino === 'usuario') {
      if (!email) return { ok: false, mensaje: 'Escribe el correo del usuario.' };
      query = query.ilike('email', email);
    } else if (destino !== 'todos') {
      return { ok: false, mensaje: 'Elige a quién va el aviso.' };
    }

    const { data, error } = await query;
    if (error) throw error;
    const ids = (data ?? []).map((p) => (p as { id: string }).id);
    if (ids.length === 0) {
      return {
        ok: false,
        mensaje: destino === 'usuario' ? `No hay ninguna cuenta con el correo ${email}.` : 'No hay nadie en ese grupo.',
      };
    }

    const entregados = await enviarPush(admin, ids, { title, body, url });
    if (entregados === 0) {
      return {
        ok: false,
        mensaje:
          destino === 'usuario'
            ? 'Esa cuenta no tiene el push activado en ningún dispositivo.'
            : `Nadie de ese grupo (${ids.length} cuentas) tiene el push activado.`,
      };
    }
    return {
      ok: true,
      mensaje: `Aviso enviado a ${entregados} dispositivo${entregados === 1 ? '' : 's'} (${ids.length} cuenta${ids.length === 1 ? '' : 's'} en el grupo).`,
    };
  });
}
