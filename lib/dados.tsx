'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { sb } from './supabase';
import { nomeCanal } from './acessos';
import { diasEntre, fdc, hojeSP, somaDias } from './format';
import { agrupar, calcularMeta, equilibrio, indicadores, somar, somaVazia, type Equilibrio, type Indicadores, type Meta, type Soma } from './metricas';
import type { Config, Etiqueta, EventoEsteira, ItemEsteira, Linha, Marco, Objeto, Pessoa, Projeto, Resumo, SyncLog } from './types';

const CAMPOS =
  'objeto_id,conta_id,campanha_id,conjunto_id,invest,impressoes,cliques,lpv,ic,vendas,pendentes,recusadas,reembolsos,receita_liq,receita_bruta,receita_pend,lucro,imposto_ads,v3s,v75,vplays,freq,produtos';

const CONFIG_PADRAO: Config = {
  produtos_front: ['Fórmula da Leitura (LowTicket)', 'Letrix'],
  cpa_front_alvo: null, roas_alvo: null, roi_meta: 1.6, ref_modo: 'periodo', ref_de: '2026-11-27', ref_ate: '2026-12-07', ref_snapshot: null,
  min_vendas_julgar: 10, stop_loss_mult: 2, freq_limite: 2.5,
  queda_ctr_fadiga: 0.2, queda_hook_fadiga: 0.15, alta_cpm_alerta: 0.18, variacao_orcamento: 0.2,
  atualizado_por: null, atualizado_em: '',
};

const num = (l: any): Linha => ({
  ...l,
  invest: +l.invest, receita_liq: +l.receita_liq, receita_bruta: +l.receita_bruta, receita_pend: +l.receita_pend,
  lucro: +l.lucro, imposto_ads: +l.imposto_ads, impressoes: +l.impressoes, cliques: +l.cliques, lpv: +l.lpv, ic: +l.ic,
  v3s: l.v3s == null ? null : +l.v3s, v75: l.v75 == null ? null : +l.v75, vplays: l.vplays == null ? null : +l.vplays,
  freq: l.freq == null ? null : +l.freq,
});

async function todas<T>(q: (de: number, ate: number) => PromiseLike<{ data: any; error: any }>) {
  const out: T[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await q(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export type Periodo = 'hoje' | 'ontem' | '7d' | '14d' | '30d';
export const PERIODOS: { k: Periodo; rotulo: string }[] = [
  { k: 'hoje', rotulo: 'Hoje' },
  { k: 'ontem', rotulo: 'Ontem' },
  { k: '7d', rotulo: '7 dias' },
  { k: '14d', rotulo: '14 dias' },
  { k: '30d', rotulo: '30 dias' },
];

type Base = {
  carregando: boolean;
  erro: string | null;
  config: Config;
  objetos: Map<string, Objeto>;
  diario: Linha[];
  janela30: { linhas: Linha[]; de: string; ate: string } | null;
  marcos: Marco[];
  etiquetas: Map<string, Etiqueta>;
  resumos: Map<string, Resumo>;
  sync: SyncLog[];
  diasComDado: Set<string>;
  esteira: ItemEsteira[];
  eventosEsteira: EventoEsteira[];
  esteiraVistoEm: string | null;
  /** Projetos (Fórmula da Leitura, Letrix…) e o escolhido no seletor; null = Geral (soma de todos). */
  projetos: Projeto[];
  projeto: Projeto | null;
  escolherProjeto: (id: string | null) => void;
  /** Projeto de uma campanha / objeto / linha (null quando não dá para saber). */
  projetoDe: (o: { campanha_id?: string | null; conta_id?: string | null; id?: string; nivel?: string } | null | undefined) => string | null;
  pessoas: Pessoa[];
  /** Dados sem o filtro de projeto (para comparar projetos lado a lado). */
  bruto: { diario: Linha[]; janela30: { linhas: Linha[]; de: string; ate: string } | null; resumos: Map<string, Resumo>; esteira: ItemEsteira[]; objetos: Map<string, Objeto> };
  /**
   * ref.soma/ind = "métricas boas" de comparação (período bom escolhido ou dias que bateram a meta de ROI);
   * ref.eq = ponto de empate calculado com as taxas reais dos últimos 30 dias; ref.meta = ROI meta e CPA que o entrega.
   */
  ref: { soma: Soma; ind: Indicadores; eq: Equilibrio; meta: Meta; de: string; ate: string; rotulo: string; painel: any | null };
  recarregar: () => void;
};
const Ctx = createContext<Base | null>(null);

export function BaseProvider({ children }: { children: React.ReactNode }) {
  const [versao, setVersao] = useState(0);
  const [st, setSt] = useState<Omit<Base, 'recarregar' | 'ref' | 'projeto' | 'escolherProjeto' | 'projetoDe' | 'bruto'> & { ref?: Base['ref'] }>({
    carregando: true, erro: null, config: CONFIG_PADRAO, objetos: new Map(), diario: [], janela30: null,
    marcos: [], etiquetas: new Map(), resumos: new Map(), sync: [], diasComDado: new Set(),
    esteira: [], eventosEsteira: [], esteiraVistoEm: null, projetos: [], pessoas: [],
  });
  const [projId, setProjId] = useState<string | null>(null);
  useEffect(() => {
    try { const v = localStorage.getItem('projeto'); if (v && v !== 'geral') setProjId(v); } catch {}
  }, []);
  const escolherProjeto = useCallback((id: string | null) => {
    setProjId(id);
    try { localStorage.setItem('projeto', id ?? 'geral'); } catch {}
  }, []);

  const carregar = useCallback(async () => {
    const c = sb();
    try {
      const desde = somaDias(hojeSP(), -60);
      const uid = (await c.auth.getSession()).data.session?.user.id ?? '';
      const [cfg, objs, diario, jan, marcos, etq, res, sync, est, evs, eu, projs, pess] = await Promise.all([
        c.from('config').select('*').eq('id', 1).maybeSingle(),
        todas<Objeto>((a, b) => c.from('objetos').select('*').range(a, b)),
        todas<any>((a, b) => c.from('metricas_dia').select('data,' + CAMPOS).gte('data', desde).order('data').range(a, b)),
        todas<any>((a, b) => c.from('metricas_periodo').select('janela,de,ate,' + CAMPOS).eq('janela', '30d').range(a, b)),
        todas<Marco>((a, b) => c.from('marcos').select('*').gte('data', somaDias(hojeSP(), -120)).order('quando', { ascending: false }).range(a, b)),
        c.from('criativos').select('*'),
        c.from('resumo').select('*'),
        c.from('sync_log').select('*').order('quando', { ascending: false }).limit(20),
        c.from('esteira').select('*').order('criado_em', { ascending: false }),
        c.from('esteira_eventos').select('*').gte('criado_em', somaDias(hojeSP(), -60)).order('criado_em'),
        c.from('perfis').select('esteira_visto_em').eq('id', uid).maybeSingle(),
        c.from('projetos').select('*').eq('ativo', true).order('ordem'),
        c.from('perfis').select('id,email,nome').order('nome'),
      ]);
      const config: Config = { ...CONFIG_PADRAO, ...(cfg.data ?? {}) };
      config.cpa_front_alvo = config.cpa_front_alvo == null ? null : +config.cpa_front_alvo;
      config.roas_alvo = config.roas_alvo == null ? null : +config.roas_alvo;
      for (const k of ['roi_meta', 'stop_loss_mult', 'freq_limite', 'queda_ctr_fadiga', 'queda_hook_fadiga', 'alta_cpm_alerta', 'variacao_orcamento'] as const)
        (config as any)[k] = +(config as any)[k];
      const linhasDia = diario.map(num);
      const j30 = jan.length ? { linhas: jan.map(num), de: jan[0].de, ate: jan[0].ate } : null;
      setSt({
        carregando: false, erro: null, config,
        objetos: new Map(objs.map((o) => [o.id, { ...o, orcamento_dia: o.orcamento_dia == null ? null : +o.orcamento_dia, lance: o.lance == null ? null : +o.lance }])),
        diario: linhasDia, janela30: j30, marcos,
        etiquetas: new Map(((etq.data ?? []) as Etiqueta[]).map((e) => [e.codigo, e])),
        resumos: new Map(((res.data ?? []) as Resumo[]).map((r) => [r.chave, r])),
        sync: (sync.data ?? []) as SyncLog[],
        diasComDado: new Set(linhasDia.map((l) => l.data!)),
        esteira: (est.data ?? []) as ItemEsteira[],
        eventosEsteira: (evs.data ?? []) as EventoEsteira[],
        esteiraVistoEm: (eu.data as any)?.esteira_visto_em ?? null,
        projetos: (projs.data ?? []) as Projeto[],
        pessoas: ((pess.data ?? []) as Pessoa[]).map((p) => ({ ...p, nome: p.nome || p.email?.split('@')[0] || 'Sem nome' })),
      });
    } catch (e: any) {
      setSt((s) => ({ ...s, carregando: false, erro: e.message || String(e) }));
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  // Tarefas recorrentes e avisos de prazo (idempotente; também roda na atualização automática)
  useEffect(() => {
    sb().rpc('gerar_recorrentes').then(() => {});
  }, []);

  // Tempo real: marcos e etiquetas na hora; nova atualização da Utmify recarrega tudo
  useEffect(() => {
    const c = sb();
    let t: any;
    const agenda = () => {
      clearTimeout(t);
      t = setTimeout(carregar, 800);
    };
    const ch = c
      .channel(nomeCanal('base'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'marcos' }, agenda)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'criativos' }, agenda)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'esteira' }, agenda)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'esteira_eventos' }, agenda)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sync_log' }, agenda)
      .subscribe();
    const vis = () => document.visibilityState === 'visible' && agenda();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearTimeout(t);
      c.removeChannel(ch);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [carregar]);

  /* ---------- Projeto de cada campanha: nome da campanha primeiro, depois a conta ---------- */
  const projetoDe = useMemo(() => {
    const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const ps = st.projetos.map((p) => ({ id: p.id, palavras: p.palavras.map(norm), contas: p.contas }));
    const porConta = (conta?: string | null) => (conta ? ps.find((p) => p.contas.includes(conta))?.id ?? null : null);
    const camp = new Map<string, string | null>();
    for (const o of st.objetos.values()) {
      if (o.nivel !== 'campaign') continue;
      const n = norm(o.nome);
      camp.set(o.id, ps.find((p) => p.palavras.some((w) => n.includes(w)))?.id ?? porConta(o.conta_id));
    }
    return (o: { campanha_id?: string | null; conta_id?: string | null; id?: string; nivel?: string } | null | undefined): string | null => {
      if (!o) return null;
      if (o.nivel === 'campaign' && o.id && camp.has(o.id)) return camp.get(o.id)!;
      if (o.campanha_id && camp.has(o.campanha_id)) return camp.get(o.campanha_id)!;
      return porConta(o.conta_id);
    };
  }, [st.objetos, st.projetos]);

  const projeto = useMemo(() => st.projetos.find((p) => p.id === projId) ?? null, [st.projetos, projId]);

  /* ---------- Visão filtrada pelo projeto escolhido (Geral = tudo) ---------- */
  const vis = useMemo(() => {
    if (!projeto) return st;
    const pid = projeto.id;
    const daLinha = (l: Linha) => projetoDe(l) === pid;
    const objetos = new Map([...st.objetos].filter(([, o]) => (o.nivel === 'account' ? projeto.contas.includes(o.conta_id ?? '') : projetoDe(o) === pid)));
    const diario = st.diario.filter(daLinha);
    const janela30 = st.janela30 ? { ...st.janela30, linhas: st.janela30.linhas.filter(daLinha) } : null;
    const marcos = st.marcos.filter((m) => {
      const o = m.objeto_id ? st.objetos.get(m.objeto_id) : null;
      const p = m.campanha_id ? projetoDe({ campanha_id: m.campanha_id, conta_id: o?.conta_id }) : projetoDe(o);
      return p === pid || (!m.campanha_id && !m.objeto_id);
    });
    const esteira = st.esteira.filter((e) => !e.projeto_id || e.projeto_id === pid);
    const ids = new Set(esteira.map((e) => e.id));
    const sufixo = '|' + pid;
    const resumos = new Map<string, Resumo>();
    for (const [k, r] of st.resumos) if (k.endsWith(sufixo)) resumos.set(k.slice(0, -sufixo.length), { ...r, chave: k.slice(0, -sufixo.length) });
    return {
      ...st, objetos, diario, janela30, marcos, esteira, resumos,
      eventosEsteira: st.eventosEsteira.filter((v) => ids.has(v.esteira_id)),
      diasComDado: st.diasComDado,
    };
  }, [st, projeto, projetoDe]);

  const ref = useMemo(() => {
    const cfg = vis.config;
    const fronts = cfg.produtos_front;
    // Empate: taxas reais dos últimos 30 dias (é conta de taxa/imposto, não de desempenho)
    const base30 = somar(vis.janela30?.linhas.length ? vis.janela30.linhas : vis.diario, fronts);
    const eq = equilibrio(base30);
    let soma: Soma | null = null, de = '', ate = '', rotulo = '', painel: any = null;
    if (cfg.ref_modo === 'dias_bons') {
      // dias que bateram a meta de ROI (com investimento relevante)
      const porDia = agrupar(vis.diario, (l) => l.data!);
      const bons = [...porDia.entries()].filter(([, ls]) => {
        const s = somar(ls, fronts);
        return s.invest >= 300 && s.receita_liq / s.invest >= cfg.roi_meta;
      });
      if (bons.length >= 5) {
        soma = somar(bons.flatMap(([, ls]) => ls), fronts);
        const ds = bons.map(([d]) => d).sort();
        de = ds[0]; ate = ds[ds.length - 1];
        rotulo = `${bons.length} dias com ROI ≥ ${cfg.roi_meta.toFixed(2).replace('.', ',')}`;
      }
    }
    if (!soma && cfg.ref_de) {
      de = cfg.ref_de; ate = cfg.ref_ate ?? hojeSP();
      const dias = diasEntre(de, ate);
      const completo = dias.every((d) => vis.diasComDado.has(d));
      const snap = cfg.ref_snapshot;
      if (completo) {
        const s = somar(vis.diario.filter((l) => l.data! >= de && l.data! <= ate), fronts);
        if (s.invest > 0) soma = s;
      } else if (!projeto && snap && snap.de === de && (snap.ate === ate || !cfg.ref_ate)) {
        // a foto do período bom é da conta toda: só vale na visão Geral
        soma = { ...somaVazia(), ...snap, produtos: snap.produtos ?? {} } as Soma;
        painel = snap.painel ?? null;
        if (!cfg.ref_ate) ate = snap.ate;
      }
      if (soma) rotulo = `período bom ${fdc(de)} a ${fdc(ate)}`;
    }
    if (!soma) {
      soma = base30; de = vis.janela30?.de ?? hojeSP(); ate = vis.janela30?.ate ?? hojeSP();
      rotulo = projeto && cfg.ref_de ? 'média dos últimos 30 dias do projeto (período bom ainda sem histórico diário completo)' : 'média dos últimos 30 dias';
    }
    return { soma, ind: indicadores(soma), eq, meta: calcularMeta(soma, eq, cfg), de, ate, rotulo, painel };
  }, [vis.janela30, vis.diario, vis.diasComDado, vis.config, projeto]);

  const valor = useMemo(
    () =>
      ({
        ...vis, ref, projeto, escolherProjeto, projetoDe, recarregar: () => setVersao((v) => v + 1),
        bruto: { diario: st.diario, janela30: st.janela30, resumos: st.resumos, esteira: st.esteira, objetos: st.objetos },
      }) as Base,
    [vis, ref, projeto, escolherProjeto, projetoDe, st],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useBase() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBase fora do BaseProvider');
  return v;
}

/** Intervalo de datas do período escolhido. */
export function intervalo(p: Periodo) {
  const h = hojeSP();
  if (p === 'hoje') return { de: h, ate: h };
  if (p === 'ontem') return { de: somaDias(h, -1), ate: somaDias(h, -1) };
  const n = p === '7d' ? 7 : p === '14d' ? 14 : 30;
  return { de: somaDias(h, -(n - 1)), ate: h };
}

/**
 * Linhas de anúncio do período. Para 30 dias usa a janela fechada da Utmify (números idênticos ao painel);
 * nos demais, soma o histórico diário e informa quantos dias do período já têm dado.
 */
export function usePeriodo(p: Periodo) {
  const b = useBase();
  return useMemo(() => {
    const { de, ate } = intervalo(p);
    if (p === '30d' && b.janela30) {
      return { linhas: b.janela30.linhas, de: b.janela30.de, ate: b.janela30.ate, fonte: 'janela' as const, diasCom: 30, diasTotal: 30 };
    }
    const linhas = b.diario.filter((l) => l.data! >= de && l.data! <= ate);
    const dias = diasEntre(de, ate);
    const diasCom = dias.filter((d) => b.diasComDado.has(d)).length;
    return { linhas, de, ate, fonte: 'diario' as const, diasCom, diasTotal: dias.length };
  }, [b.diario, b.janela30, b.diasComDado, p]);
}

/** Momento da última atualização bem-sucedida vinda da Utmify. */
export function useUltimaAtualizacao() {
  const { sync } = useBase();
  return sync.find((s) => s.ok)?.quando ?? null;
}

/** Novidades da esteira para quem está logado (badge do menu). */
export function useNovidadesEsteira(uid: string | undefined, admin: boolean) {
  const { esteira, eventosEsteira, esteiraVistoEm } = useBase();
  return useMemo(() => {
    const desde = esteiraVistoEm ?? '1970-01-01';
    const meus = new Set(esteira.filter((e) => e.criado_por === uid).map((e) => e.id));
    return eventosEsteira.filter(
      (v) => v.criado_em > desde && v.autor_id !== uid && (admin || meus.has(v.esteira_id)),
    ).length;
  }, [esteira, eventosEsteira, esteiraVistoEm, uid, admin]);
}
