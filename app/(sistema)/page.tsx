'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useBase, usePeriodo, type Periodo } from '@/lib/dados';
import { agrupar, ativo, codigoCriativo, indicadores, selo, somar } from '@/lib/metricas';
import { brl, brl0, diasEntre, fd, fdc, fdh, hojeSP, hora, int, pct, somaDias, x2 } from '@/lib/format';
import { BarrasH, Colunas, LinhaTempo } from '@/components/Graficos';
import { Cobertura, Kpi, SeletorPeriodo, SeloChip } from '@/components/Pecas';
import { MetaMes } from '@/components/MetaMes';
import { useLtv } from '@/lib/ltv';
import { TIPOS_MARCO } from '@/lib/types';
import { textoMarco } from '@/lib/orcamento';

export default function VisaoGeral() {
  const base = useBase();
  const [p, setP] = useState<Periodo>('30d');
  const per = usePeriodo(p);
  const fronts = base.config.produtos_front;
  const s = useMemo(() => somar(per.linhas, fronts), [per.linhas, fronts]);
  const ind = indicadores(s);
  const { eq, ind: ref, meta } = base.ref;
  const r2 = (v: number) => x2(v);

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

      <div className="kpis kpis-principais">
        <Kpi rotulo="Lucro dos anúncios" valor={<span className={ind.lucro >= 0 ? 'bom' : 'mau'}>{brl0(ind.lucro)}</span>} classe="destaque"
          detalhe={<>margem {pct(ind.margem)}{r?.analytics && resumo?.chave === (chaveResumo ?? '') && <><br />operação toda na Utmify: <b>{brl0(r.analytics.lucro / 100)}</b></>}</>}
          titulo="Lucro das vendas atribuídas aos anúncios. O painel da Utmify soma também as vendas sem rastreio (orgânico, link da bio), por isso o total dela é maior." />
        <Kpi rotulo="ROI" valor={<span className={ind.roi == null ? '' : ind.roi >= meta.roi ? 'bom' : ind.roi < 1 ? 'mau' : ''}>{x2(ind.roi)}</span>} classe="destaque"
          detalhe={<>meta <b>{r2(meta.roi)}</b> · empate 1,00 {ind.roi != null && <span className={ind.roi >= meta.roi ? 'bom' : ind.roi < 1 ? 'mau' : ''}>{ind.roi >= meta.roi ? '▲ na meta' : ind.roi >= 1 ? '◐ lucro abaixo da meta' : '▼ prejuízo'}</span>}{r?.analytics && resumo?.chave === (chaveResumo ?? '') && <><br />operação toda na Utmify: <b>{x2(r.analytics.roi)}</b></>}</>}
          titulo="Faturamento líquido ÷ investimento (mesma conta da Utmify). 1,00 = empate; a meta é configurável em Metas." />
        <KpiLtv />
        <Kpi rotulo="Faturamento bruto" valor={brl0(ind.receitaBruta)} detalhe={`líquido ${brl0(ind.receitaLiq)} · ROAS ${x2(ind.roas)}`} />
      </div>
      <div className="kpis kpis-faixa">
        <Kpi rotulo="Investimento" valor={brl0(ind.invest)} detalhe={per.diasTotal > 1 ? `${brl0(ind.invest / Math.max(1, per.diasCom))} por dia` : undefined} />
        <Kpi rotulo="CPA por comprador" valor={brl(ind.cpaComprador)}
          detalhe={<>meta <b>{brl(meta.cpa)}</b> · empate {brl(eq.cpaEq)} {ind.cpaComprador != null && meta.cpa != null && <span className={ind.cpaComprador <= meta.cpa ? 'bom' : ''}>{ind.cpaComprador <= meta.cpa ? '▲' : ''}</span>}</>}
          titulo="Investimento ÷ compradores do produto principal. A Utmify conta cada order bump como uma venda; aqui conta pessoas. Meta = CPA que entrega o ROI meta." />
        <Kpi rotulo="Compradores" valor={int(ind.compradores)} detalhe={`${int(s.vendas)} itens vendidos · ${x2(1 + (ind.extrasPorComprador ?? 0))} por pessoa`} />
        <Kpi rotulo="Ticket por comprador" valor={brl(ind.ticketComprador)} detalhe="bruto, com bumps" />
        <Kpi rotulo="Pix / vendas pendentes" valor={brl0(ind.receitaPend)} detalhe={`${int(ind.pendentes)} pedidos aguardando`} />
      </div>

      <div style={{ marginBottom: 14 }}><MetaMes /></div>


      <div className="grade g21" style={{ marginBottom: 14 }}>
        <GraficoEvolucao p={p} de={per.de} />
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
                    <td className="nome" title={`${m.texto ?? ''}${m.objeto_nome ? `\n${m.objeto_nome}` : ''}`}>{textoMarco(m)}{m.objeto_nome && <div className="mut pequeno corta">{m.objeto_nome}</div>}</td>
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

/* ---------- Evolução: por hora em Hoje/Ontem, por dia nos demais períodos ---------- */
type Modo = '1h' | '2h' | 'acum';
function GraficoEvolucao({ p, de }: { p: Periodo; de: string }) {
  const base = useBase();
  const fronts = base.config.produtos_front;
  const [modo, setModo] = useState<Modo>('1h');
  const curto = p === 'hoje' || p === 'ontem';
  const dia = p === 'hoje' ? hojeSP() : somaDias(hojeSP(), -1);
  const nomes = ['Investimento', 'Faturamento líquido', 'Lucro'];

  const g = useMemo(() => {
    if (curto) {
      const res = base.resumos.get(dia);
      const r = res?.dados;
      if (!r?.invest_acum || !r?.lucro_hora) return null;
      const horaSP = (iso: string) => +new Date(iso).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' }) % 24;
      // Séries por hora da Utmify (operação toda). O lucro por hora da Utmify ainda não desconta o imposto
      // sobre anúncios do Meta; ele é proporcional ao gasto, então sai de cada hora com a taxa real do dia.
      const t = r.ads?.invest ? (r.analytics?.imposto_ads ?? 0) / r.ads.invest : 0;
      // hoje: só até a hora em que o resumo foi copiado (as horas seguintes ainda vêm zeradas)
      const agora = p === 'hoje' ? horaSP(res!.atualizado_em) : 23;
      const inv: number[] = [], luc: number[] = [];
      for (let h = 0; h <= agora; h++) {
        const ih = ((r.invest_acum[h] ?? 0) - (h ? r.invest_acum[h - 1] ?? 0 : 0)) / 100;
        inv.push(ih);
        luc.push((r.lucro_hora[h] ?? 0) / 100 - ih * t);
      }
      const passo = modo === '2h' ? 2 : 1;
      const chaves: string[] = [], vi: number[] = [], vf: number[] = [], vl: number[] = [];
      let ai = 0, al = 0;
      for (let h = 0; h <= agora; h += passo) {
        let si = 0, sl = 0;
        for (let k = h; k < Math.min(h + passo, agora + 1); k++) { si += inv[k]; sl += luc[k]; }
        ai += si; al += sl;
        chaves.push(String(h).padStart(2, '0'));
        const [a, b] = modo === 'acum' ? [ai, al] : [si, sl];
        vi.push(a); vl.push(b); vf.push(a + b);
      }
      const marcos = base.marcos
        .filter((m) => m.data === dia && (m.origem === 'manual' || m.tipo !== 'novo' || m.nivel === 'campaign'))
        .map((m) => {
          const h = horaSP(m.quando);
          return { data: String(h - (h % passo)).padStart(2, '0'), texto: `${TIPOS_MARCO[m.tipo]}: ${m.objeto_nome ?? ''}`.slice(0, 70) };
        });
      return { chaves, vals: [vi, vf, vl], marcos, passo, ate: p === 'hoje' ? res!.atualizado_em : null };
    }
    const dias = diasEntre(de, hojeSP());
    const porDia = agrupar(base.diario.filter((l) => l.data! >= de), (l) => l.data!);
    const sd = dias.map((d) => (porDia.has(d) ? indicadores(somar(porDia.get(d)!, fronts)) : null));
    const marcos = base.marcos
      .filter((m) => m.data >= de && (m.origem === 'manual' || m.tipo !== 'novo' || m.nivel === 'campaign'))
      .map((m) => ({ data: m.data, texto: `${TIPOS_MARCO[m.tipo]}: ${m.objeto_nome ?? ''}`.slice(0, 70) }));
    return {
      chaves: dias,
      vals: [sd.map((x) => x?.invest ?? null), sd.map((x) => x?.receitaLiq ?? null), sd.map((x) => (x ? x.receitaLiq - x.invest : null))],
      marcos, passo: 1, ate: null as string | null,
    };
  }, [curto, dia, p, modo, de, base.resumos, base.diario, base.marcos, fronts]);

  const hh = (k: string) => `${+k}h`;
  return (
    <div className="card">
      <div className="card-cab">
        <h2>Investimento, faturamento líquido e lucro {curto ? (modo === 'acum' ? '· acumulado no dia' : modo === '2h' ? '· a cada 2 horas' : '· por hora') : '· por dia'}</h2>
        {curto ? (
          <div className="seg">
            <button className={modo === '1h' ? 'on' : ''} onClick={() => setModo('1h')}>Por hora</button>
            <button className={modo === '2h' ? 'on' : ''} onClick={() => setModo('2h')}>A cada 2h</button>
            <button className={modo === 'acum' ? 'on' : ''} onClick={() => setModo('acum')}>Acumulado</button>
          </div>
        ) : (
          <Link href="/marcos" className="pequeno">ver marcos</Link>
        )}
      </div>
      {g ? (
        <LinhaTempo
          dias={g.chaves}
          fmt={(v) => brl0(v)}
          series={nomes.map((nome, i) => ({ nome, valores: g.vals[i] }))}
          marcos={g.marcos}
          {...(curto
            ? {
                unidade: 'hora',
                rotulo: hh,
                titulo: (k: string) =>
                  modo === 'acum' ? `${fdc(dia)} · até ${+k}h59` : g.passo === 2 ? `${fdc(dia)} · das ${+k}h às ${+k + 1}h59` : `${fdc(dia)} · das ${+k}h às ${+k}h59`,
              }
            : {})}
        />
      ) : (
        <p className="vazio">
          O resumo por hora de {p === 'hoje' ? 'hoje' : 'ontem'}
          {base.projeto ? ` do ${base.projeto.nome}` : ''} ainda não foi copiado da Utmify. Ele chega na próxima atualização automática.
        </p>
      )}
      <p className="mut pequeno" style={{ marginBottom: 0 }}>
        {curto
          ? `Operação toda na Utmify (inclui vendas sem rastreio), já descontado o imposto sobre anúncios${g?.ate ? `; dados até ${hora(g.ate)}, a próxima atualização completa as horas seguintes` : ''}. Lucro abaixo de zero = a hora deu prejuízo.`
          : 'Vendas atribuídas aos anúncios, dia a dia. Lucro = faturamento líquido − investimento. Dias sem ponto ainda não foram carregados.'}
      </p>
    </div>
  );
}

/* ---------- LTV/CAC dos últimos 30 dias (meta configurável, padrão 5) ---------- */
function KpiLtv() {
  const l = useLtv(30);
  const r = l.carregando || !l.p ? null : (l as any);
  return (
    <Link href="/ltv" className="kpi-link" title="LTV: receita líquida por cliente novo (Kiwify, todas as compras dele). CAC: anúncios + imposto do Meta ÷ clientes novos. Últimos 30 dias.">
      <Kpi
        rotulo="LTV/CAC · 30 dias"
        classe="destaque"
        valor={<span className={r?.razao == null ? '' : r.razao >= r.meta ? 'bom' : r.razao < 1 ? 'mau' : ''}>{r ? x2(r.razao) : '…'}</span>}
        detalhe={r ? <>LTV {brl(r.ltv)} ÷ CAC {brl(r.cac)} · meta {x2(r.meta)}</> : l.erro ? 'sem dados da Kiwify' : 'calculando…'}
      />
    </Link>
  );
}
