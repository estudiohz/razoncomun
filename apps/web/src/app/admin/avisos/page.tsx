import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/admin/guard';
import { metadatosPagina } from '@/lib/seo';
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
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-extrabold text-titular">Avisos push</h1>
        <p className="mt-1 max-w-[70ch] text-[13.5px] text-cuerpo">
          Manda una notificación al móvil u ordenador de quien tenga el push activado. Solo le llega a quien lo
          activó y no lo ha desactivado en su perfil. Prueba primero contigo (opción «Un usuario»).
        </p>
      </div>
      <FormularioAviso emailPropio={user.email ?? null} />
    </div>
  );
}
