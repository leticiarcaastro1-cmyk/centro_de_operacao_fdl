'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Kpi } from '@/components/Pecas';
import { useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { sb } from '@/lib/supabase';
import { brl, brl0, fd, hojeSP, int, normaliza, pct, somaDias } from '@/lib/format';

type Cliente = {
  email: string; nome: string | null; telefone: string | null; primeira: string | null; ultima: string | null;
  total: number; pedidos: number; produtos: string[]; reembolsou: boolean; criativo: string | null;
};
type Filtro = { comprou: string[]; naoComprou: string[]; desde: number | null; ate: number | null; semRecompraDias: number | null; topo: boolean; incluirReembolso: boolean };
const VAZIO: Filtro = { comprou: [], naoComprou: [], desde: null, ate: null, semRecompraDias: null, topo: false, incluirReembolso: false };

const FDL = 'Fórmula da Leitura (LowTicket)';
type Pronto = { id: string; nome: string; para: string; f: Partial<Filtro> };
const PRONTOS: Pronto[] = [
  { id: 'so-front', nome: 'Só o Fórmula, sem nenhum complemento', para: 'Primeira oferta pós-compra: NeuroFoco, Escrita, Aulinhas', f: { comprou: [FDL], naoComprou: ['Aulinhas Animadas', 'Histórias Infantis', 'Fórmula da Escrita', 'NeuroFoco', 'Uno da Matemática'] } },
  { id: 'sem-neuro', nome: 'Fórmula sem NeuroFoco', para: 'Oferecer o NeuroFoco pelo app ou WhatsApp', f: { comprou: [FDL], naoComprou: ['NeuroFoco'] } },
  { id: 'sem-escrita', nome: 'Fórmula sem Fórmula da Escrita', para: 'Próximo passo natural depois da leitura', f: { comprou: [FDL], naoComprou: ['Fórmula da Escrita'] } },
  { id: 'sem-letrix', nome: 'Fórmula sem Letrix', para: 'Venda cruzada para o mesmo público', f: { comprou: [FDL], naoComprou: ['Letrix'] } },
  { id: 'novos7', nome: 'Compraram nos últimos 7 dias', para: 'Boas-vindas e primeiros resultados', f: { desde: 7 } },
  { id: 'parados30', nome: 'Compraram há 30+ dias e nada depois', para: 'Reativar com oferta nova', f: { ate: 30, semRecompraDias: 30 } },
  { id: 'melhores', nome: 'Os 10% que mais gastaram', para: 'Pré-venda do produto de ticket maior', f: { topo: true } },
  { id: 'reembolso', nome: 'Pediram reembolso', para: 'Entender o motivo; fora das ofertas', f: { incluirReembolso: true } },
];

export default function Clientes() {
  const base = useBase();
  const toast = useToast();
  const [todos, setTodos] = useState<Cliente[] | null>(null);
  const [f, setF] = useState<Filtro>({ ...VAZIO, ...PRONTOS[0].f } as Filtro);
  const [pronto, setPronto] = useState<string | null>(PRONTOS[0].id);
  const [busca, setBusca] = useState('');
  const [mostrar, setMostrar] = useState(100);

  const carregar = useCallback(async () => {
    const lista: Cliente[] = [];
    for (let i = 0; i < 50; i++) {
      const { data, error } = await sb().rpc('clientes_base').range(i * 1000, i * 1000 + 999);
      if (error) { toast(error.message, 'erro'); break; }
      const lote = (Array.isArray(data) ? data : []).map((c: any) => ({ ...c, total: +c.total, produtos: c.produtos ?? [] })) as Cliente[];
      lista.push(...lote);
      if (lote.length < 1000) break;
    }
    setTodos(lista);
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);

  // projeto escolhido no menu: cliente que comprou algum produto do projeto
  const daBase = useMemo(() => {
    if (!todos) return [];
    if (!base.projeto) return todos;
    const ps = new Set(base.projeto.produtos);
    return todos.filter((c) => c.produtos.some((p) => ps.has(p)));
  }, [todos, base.projeto]);
  const produtos = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of daBase) for (const p of c.produtos) m.set(p, (m.get(p) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [daBase]);

  const aplicar = (fl: Filtro, lista: Cliente[]) => {
    const hoje = hojeSP();
    const corte = fl.topo ? [...lista].filter((c) => !c.reembolsou).sort((a, b) => b.total - a.total)[Math.max(0, Math.floor(lista.length * 0.1) - 1)]?.total ?? 0 : 0;
    return lista.filter((c) =>
      (fl.incluirReembolso ? c.reembolsou : !c.reembolsou) &&
      fl.comprou.every((p) => c.produtos.includes(p)) &&
      !fl.naoComprou.some((p) => c.produtos.includes(p)) &&
      (fl.desde == null || (c.primeira ?? '') >= somaDias(hoje, -(fl.desde - 1))) &&
      (fl.ate == null || (c.primeira ?? '9999') <= somaDias(hoje, -fl.ate)) &&
      (fl.semRecompraDias == null || (c.ultima ?? '') === (c.primeira ?? '') || (c.ultima ?? '9999') <= somaDias(hoje, -fl.semRecompraDias)) &&
      (!fl.topo || c.total >= corte));
  };
  const seg = useMemo(() => aplicar(f, daBase), [f, daBase]);
  const b = normaliza(busca);
  const visiveis = b ? seg.filter((c) => normaliza(`${c.nome} ${c.email} ${c.telefone}`).includes(b)) : seg;
  const contagem = useMemo(() => Object.fromEntries(PRONTOS.map((p) => [p.id, aplicar({ ...VAZIO, ...p.f } as Filtro, daBase).length])), [daBase]);

  const exportar = () => {
    const linhas = [['nome', 'email', 'telefone', 'primeira_compra', 'ultima_compra', 'total_pago', 'produtos', 'criativo'],
      ...seg.map((c) => [c.nome ?? '', c.email, c.telefone ?? '', c.primeira ?? '', c.ultima ?? '', c.total.toFixed(2).replace('.', ','), c.produtos.join(' + '), c.criativo ?? ''])];
    const csv = '﻿' + linhas.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `clientes-${(PRONTOS.find((p) => p.id === pronto)?.nome ?? 'segmento').toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}-${hojeSP()}.csv`;
    a.click();
  };

  const alternar = (campo: 'comprou' | 'naoComprou', p: string) => {
    setPronto(null);
    setF((x) => {
      const outro = campo === 'comprou' ? 'naoComprou' : 'comprou';
      const tem = x[campo].includes(p);
      return { ...x, [campo]: tem ? x[campo].filter((y) => y !== p) : [...x[campo], p], [outro]: x[outro].filter((y) => y !== p) };
    });
  };

  const receita = seg.reduce((s, c) => s + c.total, 0);
  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Clientes e segmentos</h1>
          <p className="sub-pagina">Toda a base de compradores da Kiwify{base.projeto ? ` de ${base.projeto.nome}` : ''}, separada pelo que cada um já levou. Cada segmento vira uma lista pronta para oferta no app, WhatsApp ou e-mail. Quem pediu reembolso fica fora das ofertas.</p>
        </div>
      </div>

      {!todos ? <p className="mut">Carregando clientes…</p> : (
        <>
          <div className="segmentos">
            {PRONTOS.map((p) => (
              <button key={p.id} className={`segmento ${pronto === p.id ? 'on' : ''}`} onClick={() => { setPronto(p.id); setF({ ...VAZIO, ...p.f } as Filtro); setMostrar(100); }}>
                <b>{int(contagem[p.id])}</b>
                <span>{p.nome}</span>
                <small>{p.para}</small>
              </button>
            ))}
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-cab"><h2>Montar segmento</h2>{pronto === null && <span className="chip">personalizado</span>}<button className="link" onClick={() => { setPronto(null); setF(VAZIO); }}>limpar</button></div>
            <div className="mut pequeno" style={{ marginBottom: 6 }}>Clique uma vez para “comprou”, de novo para “não comprou”, e outra para tirar.</div>
            <div className="pilulas">
              {produtos.map(([p, n]) => {
                const est = f.comprou.includes(p) ? 'sim' : f.naoComprou.includes(p) ? 'nao' : '';
                return (
                  <button key={p} type="button" className={`pilula filtro-${est}`}
                    onClick={() => (est === '' ? alternar('comprou', p) : est === 'sim' ? alternar('naoComprou', p) : (setPronto(null), setF((x) => ({ ...x, naoComprou: x.naoComprou.filter((y) => y !== p) }))))}>
                    {est === 'sim' ? '✓ ' : est === 'nao' ? '✕ ' : ''}{p} <span className="mut">{int(n)}</span>
                  </button>
                );
              })}
            </div>
            <div className="acoes-linha" style={{ marginTop: 10 }}>
              <label className="pequeno">1ª compra nos últimos
                <select value={f.desde ?? ''} onChange={(e) => { setPronto(null); setF((x) => ({ ...x, desde: e.target.value ? +e.target.value : null })); }} style={{ width: 'auto', marginLeft: 6 }}>
                  <option value="">qualquer data</option>{[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} dias</option>)}
                </select>
              </label>
              <label className="pequeno">ou há mais de
                <select value={f.ate ?? ''} onChange={(e) => { setPronto(null); setF((x) => ({ ...x, ate: e.target.value ? +e.target.value : null })); }} style={{ width: 'auto', marginLeft: 6 }}>
                  <option value="">—</option>{[7, 15, 30, 60].map((d) => <option key={d} value={d}>{d} dias</option>)}
                </select>
              </label>
              <label className="check"><input type="checkbox" checked={f.topo} onChange={(e) => { setPronto(null); setF((x) => ({ ...x, topo: e.target.checked })); }} /> só os 10% que mais gastaram</label>
            </div>
          </div>

          <div className="kpis">
            <Kpi rotulo="Clientes no segmento" classe="destaque" valor={int(seg.length)} detalhe={`${pct(daBase.length ? seg.length / daBase.length : null, 0)} da base de ${int(daBase.length)}`} />
            <Kpi rotulo="Já gastaram" valor={brl0(receita)} detalhe={`${brl(seg.length ? receita / seg.length : null)} por cliente`} />
            <Kpi rotulo="Com telefone" valor={int(seg.filter((c) => c.telefone).length)} detalhe="prontos para WhatsApp" />
          </div>

          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <div className="card-cab" style={{ padding: '14px 16px 0', gap: 8, flexWrap: 'wrap' }}>
              <h2>{PRONTOS.find((p) => p.id === pronto)?.nome ?? 'Segmento personalizado'}</h2>
              <div className="acoes-linha">
                <input className="busca" placeholder="Buscar nome, e-mail ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ width: 240 }} />
                <button className="b-lin" onClick={() => navigator.clipboard.writeText(seg.map((c) => c.telefone).filter(Boolean).join('\n')).then(() => toast('Telefones copiados.'))}>Copiar telefones</button>
                <button className="b-azul" onClick={exportar} disabled={!seg.length}>Baixar lista (CSV)</button>
              </div>
            </div>
            <table className="tabela">
              <thead><tr><th>Cliente</th><th>Telefone</th><th>1ª compra</th><th>Última</th><th className="num">Pagou</th><th>Produtos</th><th>Criativo</th></tr></thead>
              <tbody>
                {visiveis.slice(0, mostrar).map((c) => (
                  <tr key={c.email}>
                    <td><b>{c.nome ?? '—'}</b><div className="mut pequeno">{c.email}</div></td>
                    <td className="pequeno">{c.telefone ?? '—'}</td>
                    <td className="pequeno">{c.primeira ? fd(c.primeira) : '—'}</td>
                    <td className="pequeno">{c.ultima && c.ultima !== c.primeira ? fd(c.ultima) : '—'}</td>
                    <td className="num">{brl(c.total)}</td>
                    <td className="pequeno" style={{ maxWidth: 360 }}>{c.produtos.join(' · ')}</td>
                    <td className="pequeno">{c.criativo || '—'}</td>
                  </tr>
                ))}
                {!visiveis.length && <tr><td colSpan={7} className="mut">Ninguém neste segmento.</td></tr>}
              </tbody>
            </table>
            {visiveis.length > mostrar && (
              <div style={{ padding: 12, textAlign: 'center' }}><button className="b-lin" onClick={() => setMostrar((m) => m + 200)}>Mostrar mais ({int(visiveis.length - mostrar)} restantes)</button></div>
            )}
          </div>
          <p className="mut pequeno">Base: compradores da Kiwify desde o início do histórico no sistema. Cliente = e-mail. Quando o WhatsApp oficial estiver ligado, cada segmento vai poder receber a sequência direto daqui.</p>
        </>
      )}
    </>
  );
}
