import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/admin/guard';
import { metadatosPagina } from '@/lib/seo';
import { createAdminClient } from '@/lib/supabase/admin';
import { FormularioAviso } from './FormularioAviso';

export const metadata: Metadata = metadatosPagina({
  titulo: 'Admin — Avisos push',
  descripcion: 'Enviar un aviso push puntual.',
  ruta: '/admin/avisos',
  noindex: true,
});

export const dynamic = 'force-dynamic';

export default async function AdminAvisosPage() {
  const { user } = await requireAdmin('/admin/avisos');

  // Personas con al menos un dispositivo suscrito (service role: la RLS de
  // push_subscriptions solo deja ver las propias).
  const admin = createAdminClient();
  const { data: subs } = await admin.from('push_subscriptions').select('user_id');
  const porUsuario = new Map<string, number>();
  for (const s of subs ?? []) porUsuario.set(s.user_id as string, (porUsuario.get(s.user_id as string) ?? 0) + 1);
  const todos = [...porUsuario.keys()];
  const { data: off } = todos.length
    ? await admin.from('notification_preferences').select('user_id').in('user_id', todos).eq('push_enabled', false)
    : { data: [] };
  const desactivados = new Set((off ?? []).map((o) => o.user_id as string));
  const ids = todos.filter((id) => !desactivados.has(id));
  const { data: perfiles } = ids.length
    ? await admin.from('profiles').select('id, first_name, last_name, display_name, email').in('id', ids)
    : { data: [] };
  const usuarios = (perfiles ?? [])
    .map((p) => {
      const nombre = [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || p.display_name || p.email || 'Sin nombre';
      const n = porUsuario.get(p.id as string) ?? 0;
      return { id: p.id as string, etiqueta: `${nombre} (${n} dispositivo${n === 1 ? '' : 's'})`, nombre: String(nombre) };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-extrabold text-titular">Avisos push</h1>
        <p className="mt-1 max-w-[70ch] text-[13.5px] text-cuerpo">
          Manda una notificación al móvil u ordenador de quien tenga el push activado. Solo le llega a quien lo
          activó y no lo ha desactivado en su perfil. Prueba primero contigo (opción «Un usuario»).
        </p>
      </div>
      <FormularioAviso usuarios={usuarios} propio={user.id} />
    </div>
  );
}
