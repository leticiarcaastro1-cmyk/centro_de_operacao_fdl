'use client';
import { useMemo } from 'react';
import { useBase } from './dados';
import { codigoCriativo, gargalo, indicadores, selo, somar } from './metricas';
import type { ItemEsteira, Veredito } from './types';

/** Desempenho do criativo desde que entrou em teste (histórico diário da Utmify). */
export function useDesempenho() {
  const base = useBase();
  return useMemo(() => {
    const fronts = base.config.produtos_front;
    const nome = (id: string) => base.objetos.get(id)?.nome ?? id;
    const diaSP = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    return (e: ItemEsteira) => {
      if (!e.em_teste_em) return null;
      const desde = diaSP(e.em_teste_em);
      const ate = e.concluido_em ? diaSP(e.concluido_em) : '9999';
      const ls = base.diario.filter((l) => l.data! >= desde && l.data! <= ate && codigoCriativo(nome(l.objeto_id)) === e.codigo);
      if (!ls.length) return { temDado: false as const };
      const ind = indicadores(somar(ls, fronts));
      return { temDado: true as const, ind, sl: selo(ind, base.ref.eq, base.config), gar: gargalo(ind, base.ref.ind), dias: new Set(ls.map((l) => l.data)).size };
    };
  }, [base.diario, base.objetos, base.config, base.ref]);
}
export type Desempenho = NonNullable<ReturnType<ReturnType<typeof useDesempenho>>>;

/**
 * Veredito sugerido pelo próprio sistema (meta de ROI rígida da configuração).
 * Só fica "pronto" quando o teste já gastou o mínimo para julgar (2× o CPA de empate) ou bateu o stop-loss.
 */
export function sugestaoVeredito(d: Desempenho | null): { pronto: boolean; veredito: Veredito; motivo: string } | null {
  if (!d || !d.temDado) return null;
  const s = d.sl.selo;
  if (s === 'teste') return { pronto: false, veredito: 'pausado', motivo: d.sl.motivo };
  if (s === 'escalar') return { pronto: true, veredito: 'vencedor', motivo: d.sl.motivo };
  if (s === 'manter') return { pronto: true, veredito: 'na_meta', motivo: d.sl.motivo };
  return { pronto: true, veredito: 'reprovado', motivo: d.sl.motivo };
}

/** Foto do resultado guardada quando o teste é concluído. */
export function fotoResultado(d: Desempenho | null) {
  if (!d || !d.temDado) return null;
  const i = d.ind;
  return { invest: i.invest, receita_liq: i.receitaLiq, roi: i.roi, compradores: i.compradores, cpa: i.cpaComprador, ctr: i.ctr ?? null, hook: i.hook ?? null, dias: d.dias, selo: d.sl.selo };
}
