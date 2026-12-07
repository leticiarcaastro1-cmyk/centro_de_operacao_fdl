'use client';
import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { useBase, usePeriodo, type Periodo } from '@/lib/dados';
import { agrupar, codigoCriativo, indicadores, selo, somar, type Indicadores } from '@/lib/metricas';
import { brl, brl0, diasEntre, fd, fdc, fdh, hojeSP, int, pct, somaDias, x2 } from '@/lib/format';
import { Cobertura, SeletorPeriodo, SeloChip, StatusChip } from '@/components/Pecas';
import { LinhaTempo } from '@/components/Graficos';
import { Modal } from '@/components/ui';
import type { Linha, Objeto } from '@/lib/types';
import { TIPOS_MARCO } from '@/lib/types';

type No = { o: Objeto | null; id: string; nome: string; ind: Indicadores; filhos: No[]; linhas: Linha[] };

export default function Campanhas() {
  const base = useBase();
  const [p, setP] = useState<Periodo>('7d');
  const per = usePeriodo(p);
  const [conta, setConta] = useState('');
  const [soAtivas, setSoAtivas] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const fronts = base.config.produtos_front;
  const { eq } = base.ref;

  const arvore = useMemo(() => {
    const linhas = per.linhas.filter((l) => !conta || l.conta_id === conta);
    const porCamp = agrupar(linhas, (l) => l.campanha_id ?? '—');
    const nos: No[] = [];
    for (const [cid, lc] of porCamp) {
      const porSet = agrupar(lc, (l) => l.conjunto_id ?? '—');
      const filhos: No[] = [...porSet.entries()].map(([sid, ls]) => {
        const porAd = agrupar(ls, (l) => l.objeto_id);
        return {
          o: base.objetos.get(sid) ?? null, id: sid, nome: base.objetos.get(sid)?.nome ?? sid, linhas: ls,
          ind: indicadores(somar(ls, fronts)),
          filhos: [...porAd.entries()].map(([aid, la]) => ({
            o: base.objetos.get(aid) ?? null, id: aid, nome: base.objetos.get(aid)?.nome ?? aid, linhas: la,
            ind: indicadores(somar(la, fronts)), filhos: [],
          })).sort((a, b) => b.ind.invest - a.ind.invest),
        };
      }).sort((a, b) => b.ind.invest - a.ind.invest);
      nos.push({ o: base.objetos.get(cid) ?? null, id: cid, nome: base.objetos.get(cid)?.nome ?? cid, linhas: lc, ind: indicadores(somar(lc, fronts)), filhos });
    }
    return nos
      .filter((n) => !soAtivas || (n.o?.status_efetivo ?? n.o?.status) === 'ACTIVE')
      .sort((a, b) => b.ind.invest - a.ind.invest);
  }, [per.linhas, conta, soAtivas, base.objetos, fronts]);

  const total = indicadores(somar(arvore.flatMap((n) => n.linhas), fronts));
  const contas = [...base.objetos.values()].filter((o) => o.nivel === 'account');
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const ultimoMarco = (id: string) => base.marcos.find((m) => m.objeto_id === id && m.tipo !== 'novo');

  const linha = (n: No, nivel: 1 | 2 | 3) => {
    const sl = selo(n.ind, eq, base.config);
    const orc = n.o?.orcamento_dia;
    const um = ultimoMarco(n.id);
    return (
      <tr key={n.id} className={`clic n${nivel}`} onClick={() => (nivel < 3 ? alternar(n.id) : (location.href = `/criativo/${encodeURIComponent(codigoCriativo(n.nome))}`))}>
        <td className="nome" title={n.nome}>
          {nivel < 3 && <span className="seta">{abertos.has(n.id) ? '▾' : '▸'}</span>}
          {nivel === 1 ? <b>{n.nome}</b> : n.nome}
          {nivel === 1 && <div className="mut pequeno">{n.o?.conta_nome ?? ''} {um ? `· último marco ${fdc(um.data)}` : ''}</div>}
        </td>
        <td><StatusChip o={n.o} /></td>
        <td className="num">{orc ? brl0(orc) : <span className="mut">{nivel === 1 ? 'ABO' : nivel === 2 ? 'CBO' : ''}</span>}{n.o?.lance ? <div className="mut pequeno">bid {brl(n.o.lance)}</div> : null}</td>
        <td><SeloChip selo={sl.selo} motivo={sl.motivo} /></td>
        <td className="num">{brl0(n.ind.invest)}</td>
        <td className={`num ${n.ind.lucro >= 0 ? 'bom' : 'mau'}`}>{brl0(n.ind.lucro)}</td>
        <td className={`num ${n.ind.roi != null && n.ind.roi >= base.ref.meta.roi ? 'bom' : n.ind.roi != null && n.ind.roi < 1 ? 'mau' : ''}`}>{x2(n.ind.roi)}</td>
        <td className="num">{int(n.ind.compradores)}</td>
        <td className="num">{brl(n.ind.cpaComprador)}</td>
        <td className="num">{brl(n.ind.cpm)}</td>
        <td className="num">{pct(n.ind.ctr, 2)}</td>
        <td className="num">{pct(n.ind.connect, 0)}</td>
        <td className="num">{pct(n.ind.taxaIc, 0)}</td>
        <td className="num">{pct(n.ind.convCheckout, 0)}</td>
        <td className="acoes-linha">
          {nivel === 1 && (
            <button className="b-lin mini" onClick={(e) => { e.stopPropagation(); setDetalhe(n.id); }}>Dia a dia</button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Campanhas</h1>
          <p className="sub-pagina" style={{ margin: 0 }}>Campanha → conjunto → anúncio. Clique para abrir os níveis; no anúncio, abre o criativo.</p>
        </div>
        <SeletorPeriodo valor={p} onChange={setP} />
      </div>
      <div className="barra">
        <select value={conta} onChange={(e) => setConta(e.target.value)}>
          <option value="">Todas as contas</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={soAtivas} onChange={(e) => setSoAtivas(e.target.checked)} /> Só campanhas ativas</label>
        <span className="mut pequeno">Meta: ROI {x2(base.ref.meta.roi)} · CPA por comprador {brl(base.ref.meta.cpa)} — empate: ROI 1,00 · CPA {brl(eq.cpaEq)}</span>
      </div>
      <Cobertura {...per} />
      <div className="card scroll" style={{ padding: 0 }}>
        <table className="tabela">
          <thead>
            <tr>
              <th>Nome</th><th>Status</th><th className="num">Orçam./dia</th><th>Leitura</th><th className="num">Invest.</th>
              <th className="num">Lucro</th><th className="num">ROI</th><th className="num">Compr.</th><th className="num">CPA/compr.</th>
              <th className="num">CPM</th><th className="num">CTR</th><th className="num" title="Página carregada ÷ cliques">Connect</th>
              <th className="num" title="Inícios de checkout ÷ página">Pág→ck</th><th className="num" title="Compradores ÷ inícios de checkout">Ck→compra</th><th />
            </tr>
          </thead>
          <tbody>
            {arvore.map((c) => (
              <Fragment key={c.id}>
                {linha(c, 1)}
                {abertos.has(c.id) && c.filhos.map((s) => (
                  <Fragment key={s.id}>
                    {linha(s, 2)}
                    {abertos.has(s.id) && s.filhos.map((a) => linha(a, 3))}
                  </Fragment>
                ))}
              </Fragment>
            ))}
            {!arvore.length && <tr><td colSpan={15} className="vazio">Sem investimento neste período.</td></tr>}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td><td /><td /><td />
              <td className="num">{brl0(total.invest)}</td><td className={`num ${total.lucro >= 0 ? 'bom' : 'mau'}`}>{brl0(total.lucro)}</td>
              <td className="num">{x2(total.roi)}</td><td className="num">{int(total.compradores)}</td><td className="num">{brl(total.cpaComprador)}</td>
              <td className="num">{brl(total.cpm)}</td><td className="num">{pct(total.ctr, 2)}</td><td className="num">{pct(total.connect, 0)}</td>
              <td className="num">{pct(total.taxaIc, 0)}</td><td className="num">{pct(total.convCheckout, 0)}</td><td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mut pequeno">
        Período: {fd(per.de)} a {fd(per.ate)}. Orçamento e status são os da última atualização. “ABO” = orçamento no conjunto; “CBO” = orçamento na campanha.
      </p>
      <DetalheCampanha id={detalhe} onFechar={() => setDetalhe(null)} />
    </div>
  );
}

function DetalheCampanha({ id, onFechar }: { id: string | null; onFechar: () => void }) {
  const base = useBase();
  const fronts = base.config.produtos_front;
  const o = id ? base.objetos.get(id) : null;
  const de = somaDias(hojeSP(), -29);
  const dias = diasEntre(de, hojeSP());
  const linhas = id ? base.diario.filter((l) => l.campanha_id === id && l.data! >= de) : [];
  const porDia = agrupar(linhas, (l) => l.data!);
  const serie = dias.map((d) => (porDia.has(d) ? indicadores(somar(porDia.get(d)!, fronts)) : null));
  const filhos = new Set([...base.objetos.values()].filter((x) => x.campanha_id === id).map((x) => x.id));
  const marcos = id ? base.marcos.filter((m) => m.objeto_id === id || m.campanha_id === id || filhos.has(m.objeto_id ?? '')) : [];
  return (
    <Modal aberto={!!id} titulo={o?.nome ?? 'Campanha'} onFechar={onFechar} largura={940}>
      <div className="pilha">
        <div>
          <h3>Investimento × faturamento líquido</h3>
          <LinhaTempo dias={dias} fmt={(v) => brl0(v)} marcos={marcos.filter((m) => m.tipo !== 'novo' || m.nivel !== 'ad').map((m) => ({ data: m.data, texto: `${TIPOS_MARCO[m.tipo]}: ${m.objeto_nome ?? ''}` }))}
            series={[{ nome: 'Investimento', valores: serie.map((x) => x?.invest ?? null) }, { nome: 'Faturamento líquido', valores: serie.map((x) => x?.receitaLiq ?? null) }]} />
        </div>
        <div>
          <h3>CPA por comprador</h3>
          <LinhaTempo dias={dias} fmt={(v) => brl(v)} altura={170} zero={false} marcos={marcos.map((m) => ({ data: m.data, texto: `${TIPOS_MARCO[m.tipo]}: ${m.objeto_nome ?? ''}` }))}
            series={[{ nome: 'CPA por comprador', valores: serie.map((x) => x?.cpaComprador ?? null) }]} />
        </div>
        <div>
          <h3>Marcos desta campanha</h3>
          {marcos.length ? (
            <table className="tabela">
              <tbody>
                {marcos.slice(0, 30).map((m) => (
                  <tr key={m.id}>
                    <td className="mut" style={{ whiteSpace: 'nowrap' }}>{m.origem === 'manual' ? fdh(m.quando) : fdc(m.data)}</td>
                    <td><span className="chip">{TIPOS_MARCO[m.tipo]}</span>{m.reinicia_aprendizado && <span className="chip atencao" style={{ marginLeft: 4 }}>aprendizado</span>}</td>
                    <td>{m.texto} <span className="mut">· {m.objeto_nome}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="vazio">Sem marcos.</p>}
          <Link href="/marcos" className="pequeno">Registrar um marco</Link>
        </div>
      </div>
    </Modal>
  );
}
