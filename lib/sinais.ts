import { brl, fdc, hojeSP, pct, somaDias } from './format';
import {
  agrupar, ativo, codigoCriativo, equilibrio, fadiga, indicadores, selo, somar, somaVazia,
  type Equilibrio, type PontoDia,
} from './metricas';
import type { Config, ItemEsteira, Linha, Marco, Objeto, Resumo } from './types';

export type Gravidade = 'critico' | 'atencao' | 'oportunidade' | 'info';
export const GRAVIDADES: Record<Gravidade, { rotulo: string; ico: string; classe: string }> = {
  critico: { rotulo: 'Agir agora', ico: '■', classe: 'ruim' },
  atencao: { rotulo: 'Atenção', ico: '▲', classe: 'atencao' },
  oportunidade: { rotulo: 'Oportunidade', ico: '●', classe: 'ok' },
  info: { rotulo: 'Para saber', ico: 'i', classe: '' },
};

export type Sinal = {
  id: string;
  gravidade: Gravidade;
  area: 'Criativo' | 'Orçamento' | 'Funil' | 'Pagamento' | 'Rastreamento' | 'Estrutura';
  titulo: string;
  porque: string;
  acao: string;
  link?: string;
};

type Entrada = {
  objetos: Map<string, Objeto>;
  diario: Linha[];
  marcos: Marco[];
  resumos: Map<string, Resumo>;
  config: Config;
  eq: Equilibrio;
  esteira?: ItemEsteira[];
};

const ultimosDias = (diario: Linha[], n: number, ate = hojeSP()) => {
  const de = somaDias(ate, -(n - 1));
  return diario.filter((l) => l.data! >= de && l.data! <= ate);
};

export function calcularSinais({ objetos, diario, marcos, resumos, config, eq, esteira = [] }: Entrada): Sinal[] {
  const out: Sinal[] = [];
  const fronts = config.produtos_front;
  const cpaEq = eq.cpaEq ?? 25;
  const hoje = hojeSP();
  const nomeAd = (id: string) => objetos.get(id)?.nome ?? id;
  const conjuntoDe = (adId: string) => objetos.get(objetos.get(adId)?.conjunto_id ?? '') ?? null;
  const campanhaDe = (adId: string) => objetos.get(objetos.get(adId)?.campanha_id ?? '') ?? null;

  // Objetos em aprendizado (edição significativa ou lançamento nos últimos 3 dias)
  const limiteAprend = somaDias(hoje, -3);
  const emAprendizado = new Map<string, Marco>();
  for (const m of marcos) if (m.reinicia_aprendizado && m.data >= limiteAprend && m.objeto_id && !emAprendizado.has(m.objeto_id)) emAprendizado.set(m.objeto_id, m);

  // 1) Stop-loss de hoje: anúncio ativo que já gastou N× o CPA sem comprador
  const hojeLinhas = diario.filter((l) => l.data === hoje);
  for (const l of hojeLinhas) {
    const o = objetos.get(l.objeto_id);
    if (!ativo(o)) continue;
    const s = somar([l], fronts);
    if (s.compradores === 0 && s.pendentes === 0 && s.invest >= config.stop_loss_mult * cpaEq) {
      out.push({
        id: 'stop-' + l.objeto_id, gravidade: 'critico', area: 'Criativo',
        titulo: `Anúncio ${nomeAd(l.objeto_id)} gastou ${brl(s.invest)} hoje sem nenhuma venda`,
        porque: `Passou de ${config.stop_loss_mult}× o CPA de equilíbrio (${brl(cpaEq)}). A chance de virar lucro no dia é baixa.`,
        acao: `Pausar o anúncio (ou o conjunto ${conjuntoDe(l.objeto_id)?.nome ?? ''}) e registrar o marco.`,
        link: `/criativo/${encodeURIComponent(codigoCriativo(nomeAd(l.objeto_id)))}`,
      });
    }
  }

  // 2) Por criativo (3 dias): sangrando, escala, fadiga, frequência
  const tres = ultimosDias(diario, 3);
  const quatorze = ultimosDias(diario, 14);
  const porCriativo3 = agrupar(tres, (l) => codigoCriativo(nomeAd(l.objeto_id)));
  const porCriativo14 = agrupar(quatorze, (l) => codigoCriativo(nomeAd(l.objeto_id)));
  for (const [cod, linhas] of porCriativo3) {
    const ativos = linhas.filter((l) => ativo(objetos.get(l.objeto_id)));
    if (!ativos.length) continue;
    const s = somar(ativos, fronts);
    const ind = indicadores(s);
    const sl = selo(ind, eq, config);
    const link = `/criativo/${encodeURIComponent(cod)}`;
    if (sl.selo === 'cortar' && s.compradores > 0) {
      out.push({
        id: 'sangra-' + cod, gravidade: 'critico', area: 'Criativo',
        titulo: `Criativo ${cod} dando prejuízo nos últimos 3 dias`,
        porque: `${sl.motivo}. Lucro ${brl(ind.lucro)}.`,
        acao: 'Pausar ou reduzir o orçamento e substituir por um criativo novo.', link,
      });
    }
    if (sl.selo === 'escalar' || (sl.folga != null && sl.folga >= 1.1 && s.compradores >= Math.max(5, Math.ceil(config.min_vendas_julgar / 2)))) {
      // conjunto/campanha que controla o orçamento
      const ref = ativos.map((l) => conjuntoDe(l.objeto_id)).find((o) => o?.orcamento_dia) ?? ativos.map((l) => campanhaDe(l.objeto_id)).find((o) => o?.orcamento_dia) ?? null;
      const travado = ativos.some((l) => emAprendizado.has(l.objeto_id) || emAprendizado.has(objetos.get(l.objeto_id)?.conjunto_id ?? '') || emAprendizado.has(objetos.get(l.objeto_id)?.campanha_id ?? ''));
      const novo = ref?.orcamento_dia ? ref.orcamento_dia * (1 + config.variacao_orcamento) : null;
      out.push({
        id: 'escala-' + cod, gravidade: travado ? 'info' : 'oportunidade', area: 'Orçamento',
        titulo: `Criativo ${cod} acima da meta: espaço para escalar`,
        porque: `ROI ${(ind.roi ?? 0).toFixed(2).replace('.', ',')} em 3 dias (meta ${config.roi_meta.toFixed(2).replace('.', ',')}), ${s.compradores} compradores, CPA por comprador ${brl(ind.cpaComprador)}.`,
        acao: travado
          ? 'Teve edição significativa nos últimos 3 dias: espere o aprendizado assentar antes de subir.'
          : ref && novo
            ? `Subir até ${Math.round(config.variacao_orcamento * 100)}% no orçamento de "${ref.nome}" (${brl(ref.orcamento_dia)} → ${brl(novo)}) e registrar o marco.`
            : `Subir até ${Math.round(config.variacao_orcamento * 100)}% no orçamento (ou duplicar em novo conjunto) e registrar o marco.`,
        link,
      });
    }
    // fadiga
    const l14 = porCriativo14.get(cod) ?? [];
    const porDia = agrupar(l14, (l) => l.data!);
    const serie: PontoDia[] = [...porDia.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([data, ls]) => ({ data, soma: somar(ls, fronts) }));
    const fd = fadiga(serie, config);
    if (fd?.fadigado) {
      out.push({
        id: 'fadiga-' + cod, gravidade: 'atencao', area: 'Criativo',
        titulo: `Criativo ${cod} mostrando fadiga`, porque: fd.sinais.join(' · ') + ' (últimos 3 dias contra o melhor trecho dele).',
        acao: 'Preparar variação com gancho novo (mesmo corpo) ou novo ângulo; não aumentar orçamento dele agora.', link,
      });
    }
    if (ind.freq != null && ind.freq >= config.freq_limite) {
      out.push({
        id: 'freq-' + cod, gravidade: 'atencao', area: 'Criativo',
        titulo: `Frequência alta no criativo ${cod} (${ind.freq.toFixed(2)})`,
        porque: `Acima do limite configurado (${config.freq_limite}). Em público frio, a fadiga costuma começar entre 2,5 e 3.`,
        acao: 'Ampliar público ou renovar o criativo.', link,
      });
    }
  }

  // 3) Aprendizado em curso
  for (const [id, m] of emAprendizado) {
    const o = objetos.get(id);
    if (!o || (m.tipo === 'novo' && m.nivel === 'ad')) continue;
    out.push({
      id: 'aprend-' + id, gravidade: 'info', area: 'Estrutura',
      titulo: `${o.nivel === 'campaign' ? 'Campanha' : o.nivel === 'adset' ? 'Conjunto' : 'Anúncio'} "${o.nome}" em aprendizado`,
      porque: `${m.texto ?? 'Edição significativa'} em ${fdc(m.data)}. Novas edições reiniciam a contagem de ~50 conversões na semana.`,
      acao: `Evitar mexer até ${fdc(somaDias(m.data, 3))}, salvo stop-loss.`,
      link: '/marcos',
    });
  }

  // 4) Funil da conta: últimos 3 dias contra os 7 anteriores
  const ult3 = somar(ultimosDias(diario, 3), fronts);
  const ant7 = somar(ultimosDias(diario, 7, somaDias(hoje, -3)), fronts);
  if (ult3.impressoes > 5000 && ant7.impressoes > 5000) {
    const a = indicadores(ult3), b = indicadores(ant7);
    const comp = (x: number | null, y: number | null) => (x != null && y ? x / y - 1 : null);
    const dCpm = comp(a.cpm, b.cpm);
    if (dCpm != null && dCpm >= config.alta_cpm_alerta)
      out.push({ id: 'cpm', gravidade: 'atencao', area: 'Funil', titulo: `CPM subiu ${Math.round(dCpm * 100)}% nos últimos 3 dias`,
        porque: `${brl(a.cpm)} contra ${brl(b.cpm)} nos 7 dias anteriores. Leilão mais caro ou criativos perdendo relevância.`,
        acao: 'Conferir se o aumento é geral (sazonal) ou concentrado em criativos antigos; renovar criativos.' });
    const dIc = comp(a.taxaIc, b.taxaIc);
    if (dIc != null && dIc <= -0.2)
      out.push({ id: 'ic', gravidade: 'atencao', area: 'Funil', titulo: `Página → checkout caiu ${Math.round(-dIc * 100)}%`,
        porque: `${pct(a.taxaIc)} contra ${pct(b.taxaIc)} nos 7 dias anteriores. Problema costuma estar na página/quiz, não no anúncio.`,
        acao: 'Testar a página no celular, conferir velocidade e se algo mudou na oferta.' });
    const dCk = comp(a.convCheckout, b.convCheckout);
    if (dCk != null && dCk <= -0.2)
      out.push({ id: 'ck', gravidade: 'atencao', area: 'Pagamento', titulo: `Checkout → compra caiu ${Math.round(-dCk * 100)}%`,
        porque: `${pct(a.convCheckout)} contra ${pct(b.convCheckout)}. Olhar Pix pendente e cartão recusado.`,
        acao: 'Testar o checkout, conferir a plataforma de pagamento e a recuperação de Pix.' });
    if (a.connect != null && a.connect < 0.75 && a.cliques > 200)
      out.push({ id: 'connect', gravidade: 'atencao', area: 'Funil', titulo: `Connect rate baixo (${pct(a.connect)})`,
        porque: 'Menos de 75% dos cliques chegam a carregar a página: lentidão, redirecionamento ou link quebrado.',
        acao: 'Medir a velocidade da página no celular e conferir os links/UTMs.' });
  }

  // 5) Pagamentos e rastreamento (resumo do dashboard)
  const r = resumos.get(hoje)?.dados ?? resumos.get('30d')?.dados;
  const rotR = resumos.get(hoje) ? 'hoje' : 'nos últimos 30 dias';
  if (r) {
    const cart = r.cartao;
    if (cart?.total >= 20) {
      const recus = cart.recus / cart.total;
      if (recus > 0.25)
        out.push({ id: 'cartao', gravidade: 'atencao', area: 'Pagamento', titulo: `${pct(recus, 0)} dos cartões recusados ${rotR}`,
          porque: `${cart.recus} de ${cart.total} tentativas no cartão foram recusadas. Referência de mercado: aprovação entre 80% e 85%.`,
          acao: 'Ver motivos de recusa na plataforma (antifraude, limite) e reforçar Pix como opção principal.' });
    }
    const pix = r.pix;
    if (pix && pix.aprov + pix.pend >= 20) {
      const pend = pix.pend / (pix.aprov + pix.pend);
      if (pend > 0.3)
        out.push({ id: 'pix', gravidade: 'atencao', area: 'Pagamento', titulo: `${pct(pend, 0)} dos Pix gerados não foram pagos ${rotR}`,
          porque: `${pix.pend} Pix pendentes (${brl(pix.valor_pend / 100)}). Pix expirado é a venda mais fácil de recuperar.`,
          acao: 'Ativar ou revisar a recuperação de Pix (WhatsApp/e-mail) na plataforma de vendas.' });
    }
    if (r.nao_rastreadas != null && r.pedidos?.aprov) {
      const tx = r.nao_rastreadas / (r.pedidos.aprov + r.pedidos.pend);
      if (tx > 0.08)
        out.push({ id: 'rastreio', gravidade: 'atencao', area: 'Rastreamento', titulo: `${pct(tx, 0)} das vendas sem rastreio (${r.nao_rastreadas})`,
          porque: 'Vendas sem UTM não aparecem nos criativos: o ROAS dos anúncios fica subestimado.',
          acao: 'Conferir UTMs nos anúncios novos, link da bio e campanhas fora do Meta.' });
    }
  }

  // 6) Diversidade e renovação de criativos (Andromeda: variedade real de criativos é a principal alavanca)
  const sete = somar(ultimosDias(diario, 7), fronts);
  if (sete.invest > 0) {
    const porCod = agrupar(ultimosDias(diario, 7), (l) => codigoCriativo(nomeAd(l.objeto_id)));
    const fatias = [...porCod.entries()].map(([k, ls]) => [k, ls.reduce((a, l) => a + l.invest, 0)] as const).sort((a, b) => b[1] - a[1]);
    const [topo, gastoTopo] = fatias[0] ?? ['', 0];
    if (gastoTopo / sete.invest > 0.5)
      out.push({ id: 'concentra', gravidade: 'atencao', area: 'Criativo', titulo: `${Math.round((gastoTopo / sete.invest) * 100)}% do investimento em um só criativo (${topo})`,
        porque: 'Quando ele cansar, a conta inteira sente. O Meta tende a entregar melhor com criativos realmente diferentes entre si.',
        acao: 'Subir 2 a 4 criativos novos com ângulos/formatos distintos (não só variação de texto).' });
  }
  const ultLanc = marcos.filter((m) => m.tipo === 'novo' || m.tipo === 'criativo').map((m) => m.data).sort().pop();
  if (ultLanc && ultLanc < somaDias(hoje, -7))
    out.push({ id: 'renovar', gravidade: 'atencao', area: 'Criativo', titulo: `Nenhum criativo novo desde ${fdc(ultLanc)}`,
      porque: 'Referência de mercado: renovar criativos a cada 7 a 14 dias para não depender de anúncios em fadiga.',
      acao: 'Planejar o próximo lote de testes.' });

  // 7) Esteira: criativo criado e parado aguardando teste
  for (const e of esteira) {
    if (e.etapa !== 'novo') continue;
    const d = Math.floor((Date.now() - new Date(e.criado_em).getTime()) / 86400000);
    if (d >= 2)
      out.push({ id: 'esteira-' + e.id, gravidade: 'atencao', area: 'Criativo', titulo: `Criativo ${e.codigo} parado há ${d} dias aguardando teste`,
        porque: `Criado por ${e.criado_por_nome ?? '—'}${e.titulo ? ` (${e.titulo})` : ''}. Criativo novo parado é a principal causa de depender de anúncios cansados.`,
        acao: 'Subir no próximo lote de teste ou dar retorno na esteira.', link: '/esteira' });
  }

  const ordem: Record<Gravidade, number> = { critico: 0, atencao: 1, oportunidade: 2, info: 3 };
  return out.sort((a, b) => ordem[a.gravidade] - ordem[b.gravidade]);
}

export { somaVazia, equilibrio };
