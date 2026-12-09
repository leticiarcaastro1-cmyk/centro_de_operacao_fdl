import { ativo, codigoCriativo } from './metricas';
import { TIPOS_MARCO, type Marco, type Objeto } from './types';
import { brl0 } from './format';

export type FonteOrcamento = { id: string; nivel: 'adset' | 'campaign'; nome: string; valor: number; compartilhado: boolean };
export type InfoOrcamento = {
  /** Soma dos orçamentos diários de onde o criativo está rodando (conjunto no ABO, campanha no CBO). */
  total: number | null;
  fontes: FonteOrcamento[];
  /** Algum orçamento é de campanha (CBO): é dividido com os outros anúncios da campanha. */
  compartilhado: boolean;
  /** Última mudança de qualquer tipo no anúncio, no conjunto ou na campanha (status, orçamento, lance, lançamento, marco manual). */
  ultima: Marco | null;
  /** Última mudança de orçamento no conjunto ou na campanha. */
  ultimoOrcamento: Marco | null;
  ativos: number;
};

/** Orçamento e última alteração de um criativo, a partir dos anúncios com o código dele. */
export function infoOrcamento(cod: string, objetos: Map<string, Objeto>, marcos: Marco[], adsDoCriativo?: Objeto[]): InfoOrcamento {
  const ads = adsDoCriativo ?? [...objetos.values()].filter((o) => o.nivel === 'ad' && codigoCriativo(o.nome) === cod);
  const ativos = ads.filter((o) => ativo(o));
  const base = ativos.length ? ativos : ads; // pausado: mostra o orçamento de onde estava rodando
  const fontes = new Map<string, FonteOrcamento>();
  for (const ad of base) {
    const cj = ad.conjunto_id ? objetos.get(ad.conjunto_id) : undefined;
    const cp = ad.campanha_id ? objetos.get(ad.campanha_id) : undefined;
    if (cj?.orcamento_dia != null) fontes.set(cj.id, { id: cj.id, nivel: 'adset', nome: cj.nome, valor: cj.orcamento_dia, compartilhado: false });
    else if (cp?.orcamento_dia != null) fontes.set(cp.id, { id: cp.id, nivel: 'campaign', nome: cp.nome, valor: cp.orcamento_dia, compartilhado: true });
  }
  const fs = [...fontes.values()];
  const ids = new Set(ads.flatMap((a) => [a.id, a.conjunto_id ?? '', a.campanha_id ?? '']).filter(Boolean));
  const camps = new Set(ads.map((a) => a.campanha_id).filter(Boolean) as string[]);
  const rel = marcos
    .filter((m) => (m.objeto_id && ids.has(m.objeto_id)) || (!m.objeto_id && m.campanha_id && camps.has(m.campanha_id)) || (m.tipo === 'criativo' && (m.texto ?? '').includes(cod)))
    .sort((a, b) => b.quando.localeCompare(a.quando));
  return {
    total: fs.length ? fs.reduce((s, f) => s + f.valor, 0) : null,
    fontes: fs,
    compartilhado: fs.some((f) => f.compartilhado),
    ultima: rel[0] ?? null,
    ultimoOrcamento: rel.find((m) => m.tipo === 'orcamento' && m.objeto_id && fontes.has(m.objeto_id)) ?? rel.find((m) => m.tipo === 'orcamento') ?? null,
    ativos: ativos.length,
  };
}

/** Texto curto de um marco: "Orçamento aumentado (R$ 100 → R$ 150)". */
export function textoMarco(m: Marco) {
  // só a primeira frase (marcos antigos trazem um texto longo); o texto completo fica na dica do mouse
  let t = (m.texto ?? TIPOS_MARCO[m.tipo]).split(/\. |\(/)[0].trim().replace(/\.$/, '');
  if (t.length > 42) t = t.slice(0, 40).trimEnd() + '…';
  if ((m.tipo === 'orcamento' || m.tipo === 'lance') && m.de != null && m.para != null && Number.isFinite(+m.de) && Number.isFinite(+m.para))
    return `${t}: ${brl0(+m.de)} → ${brl0(+m.para)}`;
  return t;
}
