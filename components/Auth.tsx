'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { configurado, sb } from '@/lib/supabase';
import type { Perfil } from '@/lib/types';

interface AuthCtx {
  session: Session | null | undefined; // undefined = ainda carregando
  perfil: Perfil | null;
  acesso: boolean | null; // null = verificando
  admin: boolean;
  nome: string;
  salvarNome: (n: string) => Promise<void>;
  sair: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [acesso, setAcesso] = useState<boolean | null>(null);
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    if (!configurado()) {
      setSession(null);
      return;
    }
    const c = sb();
    c.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = c.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user?.id;
  useEffect(() => {
    if (!uid) {
      setPerfil(null);
      setAcesso(null);
      setAdmin(false);
      return;
    }
    let vivo = true;
    (async () => {
      const c = sb();
      const { data: ok } = await c.rpc('tem_acesso');
      if (!vivo) return;
      setAcesso(Boolean(ok));
      const { data: adm } = await c.rpc('eh_admin');
      if (!vivo) return;
      setAdmin(Boolean(adm));
      const { data } = await c.from('perfis').select('id,email,nome').eq('id', uid).maybeSingle();
      if (vivo) setPerfil((data as Perfil) ?? null);
    })();
    return () => {
      vivo = false;
    };
  }, [uid]);

  const salvarNome = useCallback(
    async (n: string) => {
      if (!uid) return;
      const { data, error } = await sb()
        .from('perfis')
        .update({ nome: n.trim() })
        .eq('id', uid)
        .select('id,email,nome')
        .single();
      if (error) throw new Error(error.message);
      setPerfil(data as Perfil);
    },
    [uid],
  );

  const sair = useCallback(async () => {
    await sb().auth.signOut();
  }, []);

  const nome = (perfil?.nome || session?.user?.email?.split('@')[0] || 'Você').trim();

  return (
    <Ctx.Provider value={{ session, perfil, acesso, admin, nome, salvarNome, sair }}>{children}</Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fora do AuthProvider');
  return v;
}

/** Só mostra o conteúdo para quem está logado E autorizado. */
export function Protegido({ children }: { children: React.ReactNode }) {
  const { session, acesso, sair } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  if (!configurado())
    return (
      <div className="centro">
        <div className="caixa">
          <h2>Falta configurar o banco</h2>
          <p>
            As variáveis <code>NEXT_PUBLIC_SUPABASE_URL</code> e <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{' '}
            não estão definidas na Vercel. Veja o passo a passo do README.
          </p>
        </div>
      </div>
    );
  if (session === undefined || (session && acesso === null))
    return <div className="centro mut">Carregando…</div>;
  if (!session) return <div className="centro mut">Redirecionando para o login…</div>;
  if (acesso === false)
    return (
      <div className="centro">
        <div className="caixa">
          <h2>Acesso não liberado</h2>
          <p>
            O e-mail <b>{session.user.email}</b> ainda não está autorizado. Peça para a administradora do sistema
            liberar seu e-mail.
          </p>
          <button className="b-lin" onClick={sair}>
            Sair
          </button>
        </div>
      </div>
    );
  return <>{children}</>;
}
