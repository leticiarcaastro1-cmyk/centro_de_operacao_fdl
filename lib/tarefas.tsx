'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { sb } from './supabase';
import { nomeCanal } from './acessos';
import { hojeSP, somaDias } from './format';
import type { ComentarioTarefa, ModeloTarefa, Notificacao, Tarefa } from './types';

/* =====================================================================
   Tarefas (quadro, lista, minhas) e modelos — carregadas uma vez para o sistema todo
   ===================================================================== */
type CtxT = {
  carregando: boolean;
  tarefas: Tarefa[];
  modelos: ModeloTarefa[];
  recarregar: () => void;
  salvar: (t: Partial<Tarefa> & { id?: string }) => Promise<Tarefa>;
  mover: (id: string, status: Tarefa['status'], ordem: number) => Promise<void>;
  apagar: (id: string) => Promise<void>;
  salvarModelo: (m: Partial<ModeloTarefa> & { id?: string }) => Promise<void>;
  apagarModelo: (id: string) => Promise<void>;
  usarModelo: (m: ModeloTarefa, extra?: Partial<Tarefa>) => Promise<Tarefa>;
};
const Ctx = createContext<CtxT | null>(null);

const normT = (t: any): Tarefa => ({ ...t, checklist: t.checklist ?? [], links: t.links ?? [], participantes: t.participantes ?? [], etiquetas: t.etiquetas ?? [], ordem: +t.ordem });

export function TarefasProvider({ children }: { children: React.ReactNode }) {
  const [carregando, setCarregando] = useState(true);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [modelos, setModelos] = useState<ModeloTarefa[]>([]);

  const carregar = useCallback(async () => {
    const c = sb();
    const desde = somaDias(hojeSP(), -45);
    const [a, b, m] = await Promise.all([
      c.from('tarefas').select('*').neq('status', 'feito').order('ordem'),
      c.from('tarefas').select('*').eq('status', 'feito').gte('concluido_em', desde).order('concluido_em', { ascending: false }),
      c.from('tarefa_modelos').select('*').order('nome'),
    ]);
    setTarefas([...(a.data ?? []), ...(b.data ?? [])].map(normT));
    setModelos((m.data ?? []) as ModeloTarefa[]);
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
    const c = sb();
    let t: any;
    const agenda = () => {
      clearTimeout(t);
      t = setTimeout(carregar, 500);
    };
    const ch = c
      .channel(nomeCanal('tarefas'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas' }, agenda)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefa_modelos' }, agenda)
      .subscribe();
    return () => {
      clearTimeout(t);
      c.removeChannel(ch);
    };
  }, [carregar]);

  const salvar = useCallback(async (t: Partial<Tarefa> & { id?: string }) => {
    const c = sb();
    const { id, criado_em, atualizado_em, concluido_em, criado_por, criado_por_nome, ...campos } = t as any;
    const q = id ? c.from('tarefas').update(campos).eq('id', id).select().single() : c.from('tarefas').insert(campos).select().single();
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const nova = normT(data);
    setTarefas((l) => (id ? l.map((x) => (x.id === id ? nova : x)) : [...l, nova]));
    return nova;
  }, []);

  const mover = useCallback(async (id: string, status: Tarefa['status'], ordem: number) => {
    setTarefas((l) => l.map((x) => (x.id === id ? { ...x, status, ordem } : x)));
    const { error } = await sb().from('tarefas').update({ status, ordem }).eq('id', id);
    if (error) {
      carregar();
      throw new Error(error.message);
    }
  }, [carregar]);

  const apagar = useCallback(async (id: string) => {
    const { error } = await sb().from('tarefas').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setTarefas((l) => l.filter((x) => x.id !== id));
  }, []);

  const salvarModelo = useCallback(async (m: Partial<ModeloTarefa> & { id?: string }) => {
    const c = sb();
    const { id, criado_por_nome, ultima_geracao, ...campos } = m as any;
    const { error } = id ? await c.from('tarefa_modelos').update(campos).eq('id', id) : await c.from('tarefa_modelos').insert(campos);
    if (error) throw new Error(error.message);
    carregar();
  }, [carregar]);

  const apagarModelo = useCallback(async (id: string) => {
    const { error } = await sb().from('tarefa_modelos').delete().eq('id', id);
    if (error) throw new Error(error.message);
    carregar();
  }, [carregar]);

  const usarModelo = useCallback(
    (m: ModeloTarefa, extra?: Partial<Tarefa>) =>
      salvar({
        titulo: m.titulo, descricao: m.descricao, area: m.area, prioridade: m.prioridade, projeto_id: m.projeto_id,
        responsavel_id: m.responsavel_id, prazo: somaDias(hojeSP(), m.prazo_dias || 0),
        checklist: (m.checklist ?? []).map((x) => ({ t: x.t, ok: false })), modelo_id: m.id, ...extra,
      }),
    [salvar],
  );

  const v = useMemo(
    () => ({ carregando, tarefas, modelos, recarregar: carregar, salvar, mover, apagar, salvarModelo, apagarModelo, usarModelo }),
    [carregando, tarefas, modelos, carregar, salvar, mover, apagar, salvarModelo, apagarModelo, usarModelo],
  );
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useTarefas() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTarefas fora do TarefasProvider');
  return v;
}

/** Situação do prazo de uma tarefa aberta. */
export function situacaoPrazo(t: Pick<Tarefa, 'prazo' | 'status'>): 'atrasada' | 'hoje' | 'semana' | 'depois' | 'sem' | 'feita' {
  if (t.status === 'feito') return 'feita';
  if (!t.prazo) return 'sem';
  const h = hojeSP();
  if (t.prazo < h) return 'atrasada';
  if (t.prazo === h) return 'hoje';
  if (t.prazo <= somaDias(h, 7)) return 'semana';
  return 'depois';
}

/** Comentários e histórico de uma tarefa, em tempo real. */
export function useComentarios(tarefaId: string | null) {
  const [lista, setLista] = useState<ComentarioTarefa[]>([]);
  const carregar = useCallback(async () => {
    if (!tarefaId) return setLista([]);
    const { data } = await sb().from('tarefa_comentarios').select('*').eq('tarefa_id', tarefaId).order('criado_em');
    setLista((data ?? []) as ComentarioTarefa[]);
  }, [tarefaId]);
  useEffect(() => {
    carregar();
    if (!tarefaId) return;
    const c = sb();
    const ch = c
      .channel(nomeCanal('coment-' + tarefaId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefa_comentarios', filter: `tarefa_id=eq.${tarefaId}` }, carregar)
      .subscribe();
    return () => {
      c.removeChannel(ch);
    };
  }, [tarefaId, carregar]);
  const comentar = useCallback(
    async (texto: string, avisados: string[]) => {
      const { error } = await sb().from('tarefa_comentarios').insert({ tarefa_id: tarefaId, texto, avisados });
      if (error) throw new Error(error.message);
      carregar();
    },
    [tarefaId, carregar],
  );
  const apagar = useCallback(async (id: string) => {
    const { error } = await sb().from('tarefa_comentarios').delete().eq('id', id);
    if (error) throw new Error(error.message);
    carregar();
  }, [carregar]);
  return { lista, comentar, apagar };
}

/* =====================================================================
   Notificações (sino) e recados entre a equipe
   ===================================================================== */
export function useNotificacoes(uid: string | undefined) {
  const [lista, setLista] = useState<Notificacao[]>([]);
  const carregar = useCallback(async () => {
    if (!uid) return;
    const { data } = await sb().from('notificacoes').select('*').eq('para', uid).order('criado_em', { ascending: false }).limit(60);
    setLista((data ?? []) as Notificacao[]);
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    carregar();
    const c = sb();
    const ch = c
      .channel(nomeCanal('notif'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notificacoes', filter: `para=eq.${uid}` }, (p: any) => {
        carregar();
        // aviso do navegador quando a aba não está aberta na frente
        if (p.eventType === 'INSERT' && typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
          try {
            const n = new Notification(p.new.de_nome ? `${p.new.de_nome}` : 'Central de Operações', { body: p.new.texto, tag: p.new.id });
            n.onclick = () => {
              window.focus();
              if (p.new.link) window.location.href = p.new.link;
            };
          } catch {}
        }
      })
      .subscribe();
    return () => {
      c.removeChannel(ch);
    };
  }, [uid, carregar]);

  const naoLidas = lista.filter((n) => !n.lida).length;

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = naoLidas ? `(${naoLidas}) ${base}` : base;
  }, [naoLidas]);

  const marcar = useCallback(async (ids: string[], lida = true) => {
    if (!ids.length) return;
    setLista((l) => l.map((n) => (ids.includes(n.id) ? { ...n, lida } : n)));
    await sb().from('notificacoes').update({ lida }).in('id', ids);
  }, []);

  const recado = useCallback(async (para: string, texto: string, link: string | null) => {
    const { error } = await sb().from('notificacoes').insert({ para, tipo: 'recado', texto, link });
    if (error) throw new Error(error.message);
  }, []);

  return { lista, naoLidas, marcar, recado, recarregar: carregar };
}
