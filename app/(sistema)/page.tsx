'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useBase, usePeriodo, type Periodo } from '@/lib/dados';
import { agrupar, ativo, codigoCriativo, indicadores, selo, somar } from '@/lib/metricas';
import { brl, brl0, diasEntre, fd, fdc, fdh, hojeSP, int, pct, somaDias, x2 } from '@/lib/format';
import { BarrasH, Colunas, LinhaTempo } from '@/components/Graficos';
import { Cobertura, Kpi, SeletorPeriodo, SeloChip } from '@/components/Pecas';
import { TIPOS_MARCO } from '@/lib/types';

export default function VisaoGeral() {
  const base = useBase();
  const [p, setP] = useState<Periodo>('30d');
  const per = usePeriodo(p);
  const fronts = base.config.produtos_front;
  const s = useMemo(() => somar(per.linhas, fronts), [per.linhas, fronts]);
  const ind = indicadores(s);
  const { eq, ind: ref, meta } = base.ref;
  const r2 = (v: number) => x2(v);

  // Série diária (mínimo 14 dias para ver tendência)
  const deSerie = p === 'hoje' || p === 'ontem' || p === '7d' ? somaDias(hojeSP(), -13) : per.de;
  const dias = diasEntre(deSerie, hojeSP());
  const porDia = agrupar(base.diario.filter((l) => l.data! >= deSerie), (l) => l.data!);
  const serieDia = dias.map((d) => (porDia.has(d) ? indicadores(somar(porDia.get(d)!, fronts)) : null));
  const marcosSerie = base.marcos
    .filter((m) => m.data >= deSerie && (m.origem === 'manual' || m.tipo !== 'novo' || m.nivel === 'campaign'))
    .map((m) => ({ data: m.data, texto: `${TIPOS_MARCO[m.tipo]}: ${m.objeto_nome ?? ''}`.slice(0, 70) }));

  // Resumo de pagamentos correspondente ao período
  const chaveResumo = p === '30d' ? '30d' : p === 'hoje' ? hojeSP() : p === 'ontem' ? somaDias(hojeSP(), -1) : null;
  const resumo = (chaveResumo && base.resumos.get(chaveResumo)) || base.resumos.get('30d') || null;
  const r = resumo?.dados;

  // Produtos e order bumps
  const produtos = Object.entries(s.produtos).sort((a, b) => b[1] - a[1]);

  // Contas
  const contas = [...agrupar(per.linhas, (l) => l.conta_id ?? '—').entries()].map(([id, ls]) => ({
    id, nome: base.objetos.get(id)?.nome ?? id, ind: indicadores(somar(ls, fronts)),
  })).sort((a, b) => b.ind.invest - a.ind.invest);

  // Criativos de destaque
  const criativos = [...agrupar(per.linhas, (l) => codigoCriativo(base.objetos.get(l.objeto_id)?.nome ?? l.objeto_id)).entries()]
    .map(([cod, ls]) => {
      const i = indicadores(somar(ls, fronts));
      const noAr = ls.some((l) => ativo(base.objetos.get(l.objeto_id)));
      return { cod, i, sl: selo(i, eq, base.config), noAr };
    })
    .sort((a, b) => b.i.lucro - a.i.lucro);

  const etapas = [
    { t: 'Impressões', n: ind.impressoes, taxa: null, rt: `CPM ${brl(ind.cpm)}`, ref: `ref.: ${brl(ref.cpm)}` },
    { t: 'Cliques no link', n: ind.cliques, taxa: ind.ctr, rt: 'CTR', ref: ref.ctr, inv: false },
    { t: 'Chegaram na página', n: ind.lpv, taxa: ind.connect, rt: 'Connect rate', ref: ref.connect },
    { t: 'Iniciaram checkout', n: ind.ic, taxa: ind.taxaIc, rt: 'Página → checkout', ref: ref.taxaIc },
    { t: 'Compradores', n: ind.compradores, taxa: ind.convCheckout, rt: 'Checkout → compra', ref: ref.convCheckout },
    { t: 'Itens extras', n: s.vendas - s.compradores, taxa: ind.extrasPorComprador, rt: 'Bumps por comprador', ref: ref.extrasPorComprador },
  ];

  const ultimos = base.marcos.filter((m) => m.origem === 'manual' || m.tipo !== 'novo' || m.nivel !== 'ad').slice(0, 6);

  return (
    <div>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Visão geral</h1>
          <p className="sub-pagina" style={{ margin: 0 }}>
            {fd(per.de)}{per.de !== per.ate ? ` a ${fd(per.ate)}` : ''} · Meta Ads, contas habilitadas na Utmify
          </p>
        </div>
        <SeletorPeriodo valor={p} onChange={setP} />
      </div>
      <Cobertura {...per} />

      <div className="kpis">
        <Kpi rotulo="Investimento" valor={brl0(ind.invest)} detalhe={per.diasTotal > 1 ? `${brl0(ind.invest / Math.max(1, per.diasCom))} por dia` : undefined} />
        <Kpi rotulo="Faturamento bruto" valor={brl0(ind.receitaBruta)} detalhe={`líquido ${brl0(ind.receitaLiq)} · ROAS ${x2(ind.roas)}`} />
        <Kpi rotulo="Lucro dos anúncios" valor={<span className={ind.lucro >= 0 ? 'bom' : 'mau'}>{brl0(ind.lucro)}</span>} classe="destaque"
          detalhe={<>margem {pct(ind.margem)}{r?.analytics && resumo?.chave === (chaveResumo ?? '') && <><br />operação toda na Utmify: <b>{brl0(r.analytics.lucro / 100)}</b></>}</>}
          titulo="Lucro das vendas atribuídas aos anúncios. O painel da Utmify soma também as vendas sem rastreio (orgânico, link da bio), por isso o total dela é maior." />
        <Kpi rotulo="ROI" valor={<span className={ind.roi == null ? '' : ind.roi >= meta.roi ? 'bom' : ind.roi < 1 ? 'mau' : ''}>{x2(ind.roi)}</span>} classe="destaque"
          detalhe={<>meta <b>{r2(meta.roi)}</b> · empate 1,00 {ind.roi != null && <span className={ind.roi >= meta.roi ? 'bom' : ind.roi < 1 ? 'mau' : ''}>{ind.roi >= meta.roi ? '▲ na meta' : ind.roi >= 1 ? '◐ lucro abaixo da meta' : '▼ prejuízo'}</span>}{r?.analytics && resumo?.chave === (chaveResumo ?? '') && <><br />operação toda na Utmify: <b>{x2(r.analytics.roi)}</b></>}</>}
          titulo="Faturamento líquido ÷ investimento (mesma conta da Utmify). 1,00 = empate; a meta é configurável em Metas." />
        <Kpi rotulo="CPA por comprador" valor={brl(ind.cpaComprador)}
          detalhe={<>meta <b>{brl(meta.cpa)}</b> · empate {brl(eq.cpaEq)} {ind.cpaComprador != null && meta.cpa != null && <span className={ind.cpaComprador <= meta.cpa ? 'bom' : ''}>{ind.cpaComprador <= meta.cpa ? '▲' : ''}</span>}</>}
          titulo="Investimento ÷ compradores do produto principal. A Utmify conta cada order bump como uma venda; aqui conta pessoas. Meta = CPA que entrega o ROI meta." />
        <Kpi rotulo="Compradores" valor={int(ind.compradores)} detalhe={`${int(s.vendas)} itens vendidos · ${x2(1 + (ind.extrasPorComprador ?? 0))} por pessoa`} />
        <Kpi rotulo="Ticket por comprador" valor={brl(ind.ticketComprador)} detalhe="bruto, com bumps" />
        <Kpi rotulo="Pix / vendas pendentes" valor={brl0(ind.receitaPend)} detalhe={`${int(ind.pendentes)} pedidos aguardando`} />
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-cab">
          <h2>Funil do período</h2>
          <span className="mut pequeno">referência: {base.ref.rotulo}</span>
        </div>
        <div className="funil">
          {etapas.map((e, i) => {
            const refv = typeof e.ref === 'number' ? e.ref : null;
            const cls = e.taxa != null && refv ? (e.taxa < refv * 0.85 ? 'mau' : e.taxa > refv * 1.15 ? 'bom' : '') : '';
            return (
              <div key={i} className={`etapa-funil ${cls}`}>
                <div className="t">{e.t}</div>
                <div className="n">{int(e.n)}</div>
                <div className="taxa">
                  {e.taxa != null ? <>{e.rt} <b>{i === 5 ? x2(e.taxa) : pct(e.taxa)}</b></> : e.rt}
                </div>
                <div className="ref">{typeof e.ref === 'string' ? e.ref : refv != null ? `ref.: ${i === 5 ? x2(refv) : pct(refv)}` : ''}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grade g21" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-cab">
            <h2>Investimento × faturamento líquido por dia</h2>
            <Link href="/marcos" className="pequeno">ver marcos</Link>
          </div>
          <LinhaTempo dias={dias} fmt={(v) => brl0(v)}
            series={[
              { nome: 'Investimento', valores: serieDia.map((x) => x?.invest ?? null) },
              { nome: 'Faturamento líquido', valores: serieDia.map((x) => x?.receitaLiq ?? null) },
            ]}
            marcos={marcosSerie} />
          <p className="mut pequeno" style={{ marginBottom: 0 }}>Quando a linha laranja fica acima da azul, o dia deu lucro. Dias sem ponto ainda não foram carregados.</p>
        </div>
        <div className="card">
          <div className="card-cab">
            <h2>Produtos vendidos</h2>
            <span className="mut pequeno">por comprador</span>
          </div>
          {produtos.length ? (
            <table className="tabela">
              <thead><tr><th>Produto</th><th className="num">Vendas</th><th className="num">Take rate</th></tr></thead>
              <tbody>
                {produtos.map(([nome, q]) => (
                  <tr key={nome}>
                    <td>{nome}{fronts.includes(nome) && <span className="chip" style={{ marginLeft: 6 }}>principal</span>}</td>
                    <td className="num">{int(q)}</td>
                    <td className="num">{fronts.includes(nome) ? '—' : pct(s.compradores ? q / s.compradores : null, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="vazio">Sem vendas no período.</p>}
          <p className="mut pequeno" style={{ marginBottom: 0 }}>Take rate = quantos compradores levaram o bump. Só vendas atribuídas a anúncios.</p>
        </div>
      </div>

      <div className="grade g3" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-cab">
            <h2>Pagamentos</h2>
            <span className="mut pequeno">{resumo ? (resumo.chave === '30d' ? 'últimos 30 dias' : fd(resumo.de)) : ''}</span>
          </div>
          {r ? (
            <table className="tabela">
              <tbody>
                <tr><td>Pix pagos</td><td className="num">{int(r.pix?.aprov)}</td><td className="num">{brl0((r.pix?.valor_aprov ?? 0) / 100)}</td></tr>
                <tr><td>Pix pendentes</td><td className="num">{int(r.pix?.pend)}</td><td className="num">{pct(r.pix ? r.pix.pend / (r.pix.aprov + r.pix.pend) : null, 0)}</td></tr>
                <tr><td>Cartão aprovado</td><td className="num">{int(r.cartao?.aprov)}</td><td className="num">{pct(r.cartao?.total ? r.cartao.aprov / r.cartao.total : null, 0)}</td></tr>
                <tr><td>Cartão recusado</td><td className={`num ${r.cartao?.total && r.cartao.recus / r.cartao.total > 0.25 ? 'mau' : ''}`}>{int(r.cartao?.recus)}</td><td className={`num ${r.cartao?.total && r.cartao.recus / r.cartao.total > 0.25 ? 'mau' : ''}`}>{pct(r.cartao?.total ? r.cartao.recus / r.cartao.total : null, 0)}</td></tr>
                <tr><td>Reembolsos</td><td className="num">{int(r.pedidos?.reemb)}</td><td className="num">{brl0((r.receita?.reemb ?? 0) / 100)}</td></tr>
                <tr><td>Vendas sem rastreio</td><td className="num">{int(r.nao_rastreadas)}</td><td className="num">{pct(r.pedidos ? r.nao_rastreadas / (r.pedidos.aprov + r.pedidos.pend) : null, 0)}</td></tr>
              </tbody>
            </table>
          ) : <p className="vazio">Sem resumo de pagamentos para este período.</p>}
        </div>
        <div className="card">
          <div className="card-cab">
            <h2>Vendas por hora</h2>
            <span className="mut pequeno">{resumo ? (resumo.chave === '30d' ? '30 dias' : fd(resumo.de)) : ''}</span>
          </div>
          {r?.vendas_hora ? (
            <>
              <Colunas valores={r.vendas_hora} rotulos={r.vendas_hora.map((_: number, i: number) => `${i}h`)} fmt={(v) => `${v} vendas`} />
              <p className="mut pequeno" style={{ marginBottom: 0 }}>
                Pico às {r.vendas_hora.indexOf(Math.max(...r.vendas_hora))}h. Ajustes de orçamento costumam render mais antes dos picos.
              </p>
            </>
          ) : <p className="vazio">—</p>}
        </div>
        <div className="card">
          <div className="card-cab"><h2>Por conta de anúncio</h2></div>
          <table className="tabela">
            <thead><tr><th>Conta</th><th className="num">Invest.</th><th className="num">Lucro</th><th className="num">ROI</th></tr></thead>
            <tbody>
              {contas.map((c) => (
                <tr key={c.id}>
                  <td>{c.nome}</td>
                  <td className="num">{brl0(c.ind.invest)}</td>
                  <td className={`num ${c.ind.lucro >= 0 ? 'bom' : 'mau'}`}>{brl0(c.ind.lucro)}</td>
                  <td className="num">{x2(c.ind.roi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grade g2">
        <div className="card">
          <div className="card-cab">
            <h2>Criativos que mais lucraram</h2>
            <Link href="/criativos" className="pequeno">todos os criativos</Link>
          </div>
          <table className="tabela">
            <thead><tr><th>Criativo</th><th>Leitura</th><th className="num">Lucro</th><th className="num">CPA/comprador</th><th className="num">ROI</th></tr></thead>
            <tbody>
              {criativos.slice(0, 6).map((c) => (
                <tr key={c.cod} className="clic" onClick={() => (location.href = `/criativo/${encodeURIComponent(c.cod)}`)}>
                  <td><b>{c.cod}</b> <span className="mut pequeno">{base.etiquetas.get(c.cod)?.titulo ?? ''}</span></td>
                  <td><SeloChip selo={c.sl.selo} motivo={c.sl.motivo} pausado={!c.noAr} /></td>
                  <td className={`num ${c.i.lucro >= 0 ? 'bom' : 'mau'}`}>{brl0(c.i.lucro)}</td>
                  <td className="num">{brl(c.i.cpaComprador)}</td>
                  <td className="num">{x2(c.i.roi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <div className="card-cab">
            <h2>Últimos marcos</h2>
            <Link href="/marcos" className="pequeno">registrar / ver todos</Link>
          </div>
          {ultimos.length ? (
            <table className="tabela">
              <tbody>
                {ultimos.map((m) => (
                  <tr key={m.id}>
                    <td className="mut" style={{ whiteSpace: 'nowrap' }}>{m.origem === 'manual' ? fdh(m.quando) : fdc(m.data)}</td>
                    <td><span className="chip">{TIPOS_MARCO[m.tipo]}</span></td>
                    <td className="nome">{m.texto} · <span className="mut">{m.objeto_nome}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="vazio">Nenhum marco ainda.</p>}
        </div>
      </div>
    </div>
  );
}
