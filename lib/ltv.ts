'use client';
import { useEffect, useMemo, useState } from 'react';
import { useBase } from './dados';
import { codigoCriativo, agrupar } from './metricas';
import { sb } from './supabase';
import { hojeSP, somaDias } from './format';

export type PainelLtv = {
  de: string; ate: string; dias: number; novos: number; receita: number; receita_sessao1: number; recompraram: number;
  produtos: { produto: string; clientes: number; receita: number }[];
  criativos: { codigo: string; novos: number; receita: number }[];
  historico_desde: string | null;
};

/**
 * LTV e CAC da janela (padrão 30 dias), sempre de dados reais:
 * - clientes novos e receita por cliente: Kiwify (1ª compra paga na janela + tudo o que pagaram depois);
 * - LTV líquido: receita bruta × (faturamento líquido ÷ bruto da Utmify nos últimos 30 dias), isto é, depois das taxas;
 * - CAC: investimento em anúncios + imposto do Meta na janela ÷ clientes novos.
 */
export function useLtv(dias = 30) {
  const base = useBase();
  const [p, setP] = useState<PainelLtv | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const pid = base.projeto?.id ?? null;
  useEffect(() => {
    let vivo = true;
    sb().rpc('ltv_painel', { p_dias: dias, p_projeto: pid }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) setErro(error.message);
      else if (data && typeof data === 'object' && 'novos' in (data as any)) setP(data as PainelLtv);
      else setErro('resposta inesperada');
    });
    return () => { vivo = false; };
  }, [dias, pid]);

  return useMemo(() => {
    if (!p) return { carregando: !erro, erro, p: null as PainelLtv | null } as const;
    const de = somaDias(hojeSP(), -(dias - 1));
    const linhas = dias === 30 && base.janela30?.linhas.length ? base.janela30.linhas : base.diario.filter((l) => l.data! >= de);
    const custo = linhas.reduce((s, l) => s + l.invest + (l.imposto_ads ?? 0), 0);
    const r30 = (base.resumos.get('30d') ?? base.bruto.resumos.get('30d'))?.dados;
    const fator = r30?.receita?.bruta ? r30.receita.liq / r30.receita.bruta : null;
    const ltvBruto = p.novos ? p.receita / p.novos : null;
    const ltv = ltvBruto != null && fator != null ? ltvBruto * fator : null;
    const cac = p.novos ? custo / p.novos : null;
    const razao = ltv != null && cac ? ltv / cac : null;
    const meta = base.config.ltv_cac_meta ?? 5;
    // por criativo: CAC do criativo = gasto dos anúncios com aquele código ÷ clientes novos que entraram por ele
    const nome = (id: string) => base.objetos.get(id)?.nome ?? base.bruto.objetos.get(id)?.nome ?? id;
    const gastoPorCod = new Map<string, number>();
    for (const [cod, ls] of agrupar(linhas, (l) => codigoCriativo(nome(l.objeto_id)))) gastoPorCod.set(cod, ls.reduce((s, l) => s + l.invest + (l.imposto_ads ?? 0), 0));
    const criativos = p.criativos
      .map((c) => {
        const gasto = gastoPorCod.get(c.codigo) ?? null;
        const ltvC = fator != null ? (c.receita / c.novos) * fator : null;
        const cacC = gasto != null && c.novos ? gasto / c.novos : null;
        return { ...c, gasto, ltv: ltvC, cac: cacC, razao: ltvC != null && cacC ? ltvC / cacC : null };
      })
      .filter((c) => c.gasto != null);
    return {
      carregando: false, erro, p, custo, fator, ltv, ltvBruto, cac, razao, meta, criativos,
      ticket1: p.novos ? p.receita_sessao1 / p.novos : null,
      recompra: p.novos ? p.recompraram / p.novos : null,
      ltvNecessario: cac != null ? cac * meta : null,
    } as const;
  }, [p, erro, dias, base.janela30, base.diario, base.resumos, base.bruto, base.objetos, base.config.ltv_cac_meta]);
}
