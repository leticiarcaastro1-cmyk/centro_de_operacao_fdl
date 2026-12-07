'use client';
import { useEffect, useState } from 'react';
import { sb } from './supabase';

export type Solicitacao = { id: string; nome: string; email: string; motivo: string | null; status: string; criado_em: string };

let seq = 0;
export const nomeCanal = (base: string) => `${base}-${Date.now().toString(36)}-${++seq}`;

export function useSolicitacoes(ativo: boolean) {
  const [lista, setLista] = useState<Solicitacao[]>([]);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    if (!ativo) {
      setLista([]);
      return;
    }
    let vivo = true;
    const c = sb();
    const carregar = async () => {
      const { data } = await c
        .from('solicitacoes_acesso')
        .select('id,nome,email,motivo,status,criado_em')
        .eq('status', 'pendente')
        .order('criado_em', { ascending: true });
      if (vivo) setLista((data ?? []) as Solicitacao[]);
    };
    const ch = c
      .channel(nomeCanal('solicitacoes'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitacoes_acesso' }, () => vivo && carregar())
      .subscribe((s) => s === 'SUBSCRIBED' && vivo && carregar());
    carregar();
    return () => {
      vivo = false;
      c.removeChannel(ch);
    };
  }, [ativo, versao]);
  return { pendentes: lista, recarregar: () => setVersao((v) => v + 1) };
}

export async function decidirSolicitacao(id: string, status: 'aprovado' | 'recusado') {
  const { error } = await sb().from('solicitacoes_acesso').update({ status }).eq('id', id);
  if (error) throw new Error(error.message);
}
