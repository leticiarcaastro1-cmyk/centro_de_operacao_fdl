'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from './supabase';
import { nomeCanal } from './acessos';
import { hojeSP } from './format';
import type { FixoPago, GastoFixo, GastoVariavel, Socio } from './types';

export type MetaMes = { id: string; mes: string; projeto_id: string | null; faturamento: number | null; lucro: number | null; atualizado_por_nome: string | null; atualizado_em: string };

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** '2026-12' → 'dezembro de 2026' */
export const nomeMes = (m: string) => `${MESES[+m.slice(5, 7) - 1]} de ${m.slice(0, 4)}`;
export const mesAtual = () => hojeSP().slice(0, 7);
export const ultimoDia = (m: string) => {
  const [a, mm] = m.split('-').map(Number);
  return `${m}-${String(new Date(a, mm, 0).getDate()).padStart(2, '0')}`;
};
export const diasNoMes = (m: string) => +ultimoDia(m).slice(8);
export const mesesAntes = (m: string, n: number) => {
  const [a, mm] = m.split('-').map(Number);
  const d = new Date(a, mm - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Gasto fixo vale no mês se começou até o fim do mês e não terminou antes do começo. */
export const fixoNoMes = (g: GastoFixo, m: string) => g.ativo && g.inicio <= ultimoDia(m) && (!g.fim || g.fim >= `${m}-01`);

export function useFinanceiro() {
  const [carregando, setCarregando] = useState(true);
  const [fixos, setFixos] = useState<GastoFixo[]>([]);
  const [variaveis, setVariaveis] = useState<GastoVariavel[]>([]);
  const [pagos, setPagos] = useState<FixoPago[]>([]);
  const [socios, setSocios] = useState<Socio[]>([]);
  const [categorias, setCategorias] = useState<{ nome: string; tipo: string }[]>([]);
  const [metas, setMetas] = useState<MetaMes[]>([]);
  const carregar = useCallback(async () => {
    const c = sb();
    const desde = `${mesesAntes(mesAtual(), 13)}-01`;
    const [f, v, p, s, cat, mt] = await Promise.all([
      c.from('gastos_fixos').select('*').order('valor', { ascending: false }),
      c.from('gastos_variaveis').select('*').gte('data', desde).order('data', { ascending: false }),
      c.from('gastos_fixos_pagos').select('*').gte('mes', desde),
      c.from('socios').select('*').order('ordem'),
      c.from('fin_categorias').select('*').order('ordem'),
      c.from('metas_mes').select('*').gte('mes', desde),
    ]);
    setFixos(((f.data ?? []) as any[]).map((x) => ({ ...x, valor: +x.valor })));
    setVariaveis(((v.data ?? []) as any[]).map((x) => ({ ...x, valor: +x.valor })));
    setPagos(((p.data ?? []) as any[]).map((x) => ({ ...x, valor: x.valor == null ? null : +x.valor })));
    setSocios(((s.data ?? []) as any[]).map((x) => ({ ...x, pct: +x.pct })));
    setCategorias((cat.data ?? []) as any[]);
    setMetas(((mt.data ?? []) as any[]).map((x) => ({ ...x, faturamento: x.faturamento == null ? null : +x.faturamento, lucro: x.lucro == null ? null : +x.lucro })));
    setCarregando(false);
  }, []);
  useEffect(() => {
    carregar();
    const c = sb();
    let t: any;
    const ag = () => { clearTimeout(t); t = setTimeout(carregar, 400); };
    const ch = c
      .channel(nomeCanal('fin'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gastos_fixos' }, ag)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gastos_variaveis' }, ag)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gastos_fixos_pagos' }, ag)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'metas_mes' }, ag)
      .subscribe();
    return () => { clearTimeout(t); c.removeChannel(ch); };
  }, [carregar]);
  return useMemo(() => ({ carregando, fixos, variaveis, pagos, socios, categorias, metas, recarregar: carregar }), [carregando, fixos, variaveis, pagos, socios, categorias, metas, carregar]);
}

/** Grava e devolve erro legível. */
export async function gravar(tabela: string, valores: any, id?: string, chave = 'id') {
  const c = sb();
  const { error } = id ? await c.from(tabela).update(valores).eq(chave, id) : await c.from(tabela).insert(valores);
  if (error) throw new Error(/row-level|permission/i.test(error.message) ? 'Só administradores podem alterar o financeiro.' : error.message);
}
export async function apagarDe(tabela: string, filtro: Record<string, string>) {
  let q: any = sb().from(tabela).delete();
  for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

/** Gastos fixos e variáveis que entram no resultado do mês (no projeto: só os do projeto). */
export function custosDoMes(fixos: GastoFixo[], variaveis: GastoVariavel[], mes: string, projetoId: string | null) {
  const doProj = (pid: string | null) => (projetoId ? pid === projetoId : true);
  const f = fixos.filter((g) => fixoNoMes(g, mes) && doProj(g.projeto_id));
  const v = variaveis.filter((g) => g.data.startsWith(mes) && doProj(g.projeto_id));
  return { fixos: f, variaveis: v, totFixo: f.reduce((s, g) => s + g.valor, 0), totVar: v.reduce((s, g) => s + g.valor, 0) };
}
