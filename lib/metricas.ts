import type { Config, Linha, Objeto } from './types';

/* =====================================================================
 * Soma de linhas de anúncio e indicadores derivados.
 * Convenções (iguais às da Utmify):
 *  - ROAS = faturamento bruto ÷ investimento
 *  - Lucro = faturamento líquido − investimento (o líquido já desconta taxas e o imposto sobre anúncios)
 *  - Cada order bump conta como uma "venda". Por isso o sistema usa COMPRADORES = vendas aprovadas do
 *    produto principal (front), e CPA POR COMPRADOR = investimento ÷ compradores.
 * ===================================================================== */

export type Soma = {
  invest: number; impressoes: number; cliques: number; lpv: number; ic: number;
  vendas: number; pendentes: number; recusadas: number; reembolsos: number;
  receita_liq: number; receita_bruta: number; receita_pend: number; lucro: number; imposto_ads: number;
  v3s: number; v75: number; vplays: number; imprVideo: number; freqPond: number; imprFreq: number;
  compradores: number; produtos: Record<string, number>; linhas: number;
};

export const somaVazia = (): Soma => ({
  invest: 0, impressoes: 0, cliques: 0, lpv: 0, ic: 0, vendas: 0, pendentes: 0, recusadas: 0, reembolsos: 0,
  receita_liq: 0, receita_bruta: 0, receita_pend: 0, lucro: 0, imposto_ads: 0, v3s: 0, v75: 0, vplays: 0,
  imprVideo: 0, freqPond: 0, imprFreq: 0, compradores: 0, produtos: {}, linhas: 0,
});

export function compradoresDa(l: Linha, fronts: string[]) {
  if (!l.produtos) return l.vendas; // sem detalhe de produto: cada venda conta como comprador
  let c = 0;
  for (const [p, q] of Object.entries(l.produtos)) if (fronts.includes(p)) c += q;
  return c;
}

export function somar(linhas: Linha[], fronts: string[]): Soma {
  const s = somaVazia();
  for (const l of linhas) {
    s.invest += +l.invest; s.impressoes += +l.impressoes; s.cliques += +l.cliques; s.lpv += +l.lpv; s.ic += +l.ic;
    s.vendas += l.vendas; s.pendentes += l.pendentes; s.recusadas += l.recusadas; s.reembolsos += l.reembolsos;
    s.receita_liq += +l.receita_liq; s.receita_bruta += +l.receita_bruta; s.receita_pend += +l.receita_pend;
    s.lucro += +l.lucro; s.imposto_ads += +l.imposto_ads;
    if (l.v3s != null) { s.v3s += +l.v3s; s.v75 += +(l.v75 ?? 0); s.vplays += +(l.vplays ?? 0); s.imprVideo += +l.impressoes; }
    if (l.freq != null && l.impressoes > 0) { s.freqPond += +l.freq * l.impressoes; s.imprFreq += +l.impressoes; }
    s.compradores += compradoresDa(l, fronts);
    if (l.produtos) for (const [p, q] of Object.entries(l.produtos)) s.produtos[p] = (s.produtos[p] ?? 0) + q;
    s.linhas++;
  }
  return s;
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);

export type Indicadores = ReturnType<typeof indicadores>;
export function indicadores(s: Soma) {
  return {
    invest: s.invest,
    receitaBruta: s.receita_bruta,
    receitaLiq: s.receita_liq,
    lucro: s.receita_liq - s.invest,
    roas: div(s.receita_bruta, s.invest),
    roi: div(s.receita_liq, s.invest),
    margem: div(s.receita_liq - s.invest, s.receita_liq),
    compradores: s.compradores,
    vendas: s.vendas,
    cpaComprador: div(s.invest, s.compradores),
    cpaVenda: div(s.invest, s.vendas),
    extrasPorComprador: div(s.vendas - s.compradores, s.compradores),
    ticketComprador: div(s.receita_bruta, s.compradores),
    cpm: div(s.invest * 1000, s.impressoes),
    ctr: div(s.cliques, s.impressoes),
    cpc: div(s.invest, s.cliques),
    connect: div(s.lpv, s.cliques),
    taxaIc: div(s.ic, s.lpv),
    convCheckout: div(s.compradores, s.ic),
    convPagina: div(s.compradores, s.lpv),
    hook: s.imprVideo > 0 ? div(s.v3s, s.imprVideo) : null,
    ret75: s.imprVideo > 0 ? div(s.v75, s.v3s) : null,
    freq: div(s.freqPond, s.imprFreq),
    pendentes: s.pendentes,
    receitaPend: s.receita_pend,
    recusadas: s.recusadas,
    impressoes: s.impressoes,
    cliques: s.cliques,
    lpv: s.lpv,
    ic: s.ic,
  };
}

/**
 * Ponto de equilíbrio calculado a partir dos números reais (taxas da plataforma de venda e imposto sobre anúncios).
 *  k = parte do bruto que vira líquido antes do imposto de anúncios; t = imposto sobre o investimento.
 *  ROAS de equilíbrio = (1 + t) ÷ k.   CPA de equilíbrio por comprador = receita líquida por comprador ÷ (1 + t).
 */
export function equilibrio(base: Soma) {
  const k = base.receita_bruta > 0 ? (base.receita_liq + base.imposto_ads) / base.receita_bruta : 0.833;
  const t = base.invest > 0 ? base.imposto_ads / base.invest : 0.1215;
  const roasEq = (1 + t) / (k || 0.833);
  const liqPorComprador = base.compradores > 0 ? (base.receita_liq + base.imposto_ads) / base.compradores : null;
  const cpaEq = liqPorComprador != null ? liqPorComprador / (1 + t) : null;
  return { k, t, roasEq, cpaEq, liqPorComprador };
}
export type Equilibrio = ReturnType<typeof equilibrio>;

/* ---------------------------------------------------------------------
 * Criativo = mesmo código no nome do anúncio, em qualquer campanha
 * ("165 FDL" e "165" são o mesmo criativo; "— Cópia 2" é ignorado)
 * --------------------------------------------------------------------- */
export function codigoCriativo(nome: string) {
  const limpo = nome.replace(/\s*[—–-]\s*c[óo]pia(\s*\d+)?\s*$/i, '').trim();
  const m = limpo.match(/^\s*(\d+)\b\s*(.*)$/);
  if (!m) return limpo.toUpperCase();
  const resto = m[2].replace(/\bFDL\b/gi, '').trim().toUpperCase();
  return resto ? `${m[1]} ${resto}` : m[1];
}

/* ---------------------------------------------------------------------
 * Selo de decisão (benchmark: piso de gasto de 2× o CPA antes de julgar;
 * stop-loss sem venda; escalar só com volume e folga sobre o equilíbrio)
 * --------------------------------------------------------------------- */
export type Selo = 'escalar' | 'manter' | 'atencao' | 'abaixo' | 'cortar' | 'teste';
export const SELOS: Record<Selo, { rotulo: string; ico: string; ordem: number }> = {
  escalar: { rotulo: 'Escalar', ico: '▲', ordem: 1 },
  manter: { rotulo: 'Na meta', ico: '●', ordem: 2 },
  atencao: { rotulo: 'Lucro abaixo da meta', ico: '◐', ordem: 3 },
  teste: { rotulo: 'Em teste', ico: '○', ordem: 4 },
  abaixo: { rotulo: 'Prejuízo', ico: '▼', ordem: 5 },
  cortar: { rotulo: 'Cortar', ico: '■', ordem: 6 },
};

/** Metas da operação: ROI meta (configurável) e o CPA por comprador que entrega esse ROI. */
export type Meta = { roi: number; cpa: number | null };
export function calcularMeta(ref: Soma, eq: Equilibrio, cfg: Config): Meta {
  const rpc = ref.compradores > 0 ? (ref.receita_liq + ref.imposto_ads) / ref.compradores : eq.liqPorComprador;
  // ROI = faturamento líquido ÷ investimento; com o imposto do Meta (t): CPA = receita por comprador ÷ (ROI + t)
  const cpa = cfg.cpa_front_alvo ?? (rpc != null ? rpc / (cfg.roi_meta + eq.t) : null);
  return { roi: cfg.roi_meta, cpa };
}

/**
 * Selo pelo ROI (faturamento líquido ÷ investimento, igual à Utmify):
 *  meta (padrão 1,6) = bom · 1,0 = empate · abaixo de 1,0 = prejuízo.
 * folga = ROI ÷ ROI meta (1 = exatamente na meta).
 */
export function selo(ind: Indicadores, eq: Equilibrio, cfg: Config): { selo: Selo; motivo: string; folga: number | null } {
  const cpaEq = eq.cpaEq ?? 25;
  const meta = cfg.roi_meta;
  const roi = ind.roi;
  const folga = roi != null ? roi / meta : null;
  const gastoEmCpa = ind.invest / cpaEq;
  const r2 = (v: number) => v.toFixed(2).replace('.', ',');

  if (ind.compradores === 0 && ind.pendentes === 0 && gastoEmCpa >= cfg.stop_loss_mult)
    return { selo: 'cortar', motivo: `Gastou ${gastoEmCpa.toFixed(1)}× o CPA de empate sem nenhum comprador`, folga };
  if (gastoEmCpa < 2 && ind.compradores < 3)
    return { selo: 'teste', motivo: 'Ainda não gastou 2× o CPA de empate — cedo para julgar', folga };
  if (roi == null) return { selo: 'teste', motivo: 'Sem dados de venda', folga };
  if (roi >= meta && ind.compradores >= cfg.min_vendas_julgar)
    return { selo: 'escalar', motivo: `ROI ${r2(roi)} (meta ${r2(meta)}) com ${ind.compradores} compradores`, folga };
  if (roi >= meta)
    return { selo: 'manter', motivo: `ROI ${r2(roi)} na meta, mas com poucos compradores (${ind.compradores}) para escalar com segurança`, folga };
  if (roi >= 1)
    return { selo: 'atencao', motivo: `Dá lucro (ROI ${r2(roi)}), mas abaixo da meta de ${r2(meta)}`, folga };
  if (roi < 0.85 && gastoEmCpa >= 3)
    return { selo: 'cortar', motivo: `ROI ${r2(roi)}: prejuízo com gasto de ${gastoEmCpa.toFixed(1)}× o CPA de empate`, folga };
  return { selo: 'abaixo', motivo: `ROI ${r2(roi)}: cada R$ 1 investido volta R$ ${r2(roi)}`, folga };
}

/* ---------------------------------------------------------------------
 * Onde o funil quebra: cada etapa comparada com a média da própria conta
 * --------------------------------------------------------------------- */
export const ETAPAS = [
  { k: 'hook', rotulo: 'Gancho (3s ÷ impressões)', problema: 'O começo do vídeo não para a rolagem', abs: 0.25 },
  { k: 'ret75', rotulo: 'Retenção até 75%', problema: 'O corpo do vídeo não segura quem parou', abs: null },
  { k: 'ctr', rotulo: 'CTR (cliques no link)', problema: 'A chamada não gera clique', abs: 0.01 },
  { k: 'connect', rotulo: 'Connect rate', problema: 'Clique não carrega a página (velocidade, link, bloqueio)', abs: 0.75 },
  { k: 'taxaIc', rotulo: 'Página → checkout', problema: 'A página/quiz não convence a ir ao checkout', abs: null },
  { k: 'convCheckout', rotulo: 'Checkout → compra', problema: 'O checkout perde (preço, Pix, cartão recusado)', abs: null },
] as const;
export type EtapaK = (typeof ETAPAS)[number]['k'];

export function diagnostico(ind: Indicadores, base: Indicadores) {
  return ETAPAS.map((e) => {
    const v = ind[e.k] as number | null;
    const b = base[e.k] as number | null;
    const razao = v != null && b ? v / b : null;
    const mau = (razao != null && razao < 0.8) || (e.abs != null && v != null && v < e.abs);
    const bom = razao != null && razao >= 1.15;
    return { ...e, v, b, razao, mau, bom };
  });
}
export function gargalo(ind: Indicadores, base: Indicadores) {
  const d = diagnostico(ind, base).filter((x) => x.mau && x.razao != null);
  d.sort((a, b) => (a.razao ?? 1) - (b.razao ?? 1));
  return d[0] ?? null;
}

/* ---------------------------------------------------------------------
 * Fadiga: CTR/gancho dos últimos 3 dias contra o melhor trecho de 3 dias
 * do próprio criativo nos 14 dias anteriores (benchmark: queda de 20%+ no
 * CTR sustentada, gancho caindo 15%+, frequência subindo, CPM subindo)
 * --------------------------------------------------------------------- */
export type PontoDia = { data: string; soma: Soma };
export function fadiga(serie: PontoDia[], cfg: Config) {
  const dias = serie.filter((p) => p.soma.impressoes >= 800);
  if (dias.length < 6) return null;
  const janela = (arr: PontoDia[]) => {
    const s = arr.reduce(
      (a, p) => ({ im: a.im + p.soma.impressoes, ck: a.ck + p.soma.cliques, v3: a.v3 + p.soma.v3s, iv: a.iv + p.soma.imprVideo, g: a.g + p.soma.invest }),
      { im: 0, ck: 0, v3: 0, iv: 0, g: 0 },
    );
    return { ctr: s.im ? s.ck / s.im : 0, hook: s.iv ? s.v3 / s.iv : null, cpm: s.im ? (s.g * 1000) / s.im : 0 };
  };
  const ult = janela(dias.slice(-3));
  let melhor = { ctr: 0, hook: null as number | null, cpm: 0 };
  for (let i = 0; i + 3 <= dias.length - 3; i++) {
    const j = janela(dias.slice(i, i + 3));
    if (j.ctr > melhor.ctr) melhor = j;
  }
  if (!melhor.ctr) return null;
  const quedaCtr = 1 - ult.ctr / melhor.ctr;
  const quedaHook = ult.hook != null && melhor.hook ? 1 - ult.hook / melhor.hook : null;
  const altaCpm = melhor.cpm ? ult.cpm / melhor.cpm - 1 : null;
  const sinais: string[] = [];
  if (quedaCtr >= cfg.queda_ctr_fadiga) sinais.push(`CTR ${Math.round(quedaCtr * 100)}% abaixo do melhor momento`);
  if (quedaHook != null && quedaHook >= cfg.queda_hook_fadiga) sinais.push(`gancho ${Math.round(quedaHook * 100)}% abaixo`);
  if (altaCpm != null && altaCpm >= cfg.alta_cpm_alerta) sinais.push(`CPM ${Math.round(altaCpm * 100)}% acima`);
  const fadigado = quedaCtr >= cfg.queda_ctr_fadiga && sinais.length >= 2;
  return { fadigado, sinais, quedaCtr, quedaHook, altaCpm };
}

/* ---------------------------------------------------------------------
 * Agrupamentos
 * --------------------------------------------------------------------- */
export function agrupar<T extends string>(linhas: Linha[], chave: (l: Linha) => T | null) {
  const m = new Map<T, Linha[]>();
  for (const l of linhas) {
    const k = chave(l);
    if (k == null) continue;
    const a = m.get(k);
    if (a) a.push(l);
    else m.set(k, [l]);
  }
  return m;
}

export const ativo = (o?: Objeto | null) => !!o && (o.status_efetivo ?? o.status) === 'ACTIVE';
export const rotuloStatus = (o?: Objeto | null) => {
  const s = o?.status_efetivo ?? o?.status;
  if (!s) return '—';
  return (
    { ACTIVE: 'Ativo', PAUSED: 'Pausado', CAMPAIGN_PAUSED: 'Campanha pausada', ADSET_PAUSED: 'Conjunto pausado',
      DELETED: 'Excluído', ARCHIVED: 'Arquivado', WITH_ISSUES: 'Com problema', DISAPPROVED: 'Reprovado',
      PENDING_REVIEW: 'Em análise', IN_PROCESS: 'Processando' } as Record<string, string>
  )[s] ?? s;
};
