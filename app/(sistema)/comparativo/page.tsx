'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { LinhaTempo } from '@/components/Graficos';
import { SeletorPeriodo } from '@/components/Pecas';
import { intervalo, useBase, type Periodo } from '@/lib/dados';
import { agrupar, codigoCriativo, indicadores, somar, type Indicadores } from '@/lib/metricas';
import { brl, brl0, diasEntre, hojeSP, int, pct, x2 } from '@/lib/format';

type Linha = { rotulo: string; v: (i: Indicadores) => string; melhor?: 'maior' | 'menor'; num?: (i: Indicadores) => number | null; dica?: string };

export default function Comparativo() {
  const base = useBase();
  const [p, setP] = useState<Periodo>('7d');
  const fronts = base.config.produtos_front;
  const meta = base.config.roi_meta;

  const dados = useMemo(() => {
    const { de, ate } = intervalo(p);
    const fonte = p === '30d' && base.bruto.janela30 ? base.bruto.janela30.linhas : base.bruto.diario.filter((l) => l.data! >= de && l.data! <= ate);
    const nome = (id: string) => base.bruto.objetos.get(id)?.nome ?? id;
    return base.projetos.map((pr) => {
      const ls = fonte.filter((l) => base.projetoDe(l) === pr.id);
      const ind = indicadores(somar(ls, fronts));
      // criativos do período, por lucro
      const porCod = [...agrupar(ls, (l) => codigoCriativo(nome(l.objeto_id)) || '—').entries()]
        .map(([cod, x]) => ({ cod, ind: indicadores(somar(x, fronts)) }))
        .filter((c) => c.cod !== '—' && c.ind.invest > 0)
        .sort((a, b) => (b.ind.receitaLiq - b.ind.invest) - (a.ind.receitaLiq - a.ind.invest));
      const est = base.bruto.esteira.filter((e) => e.projeto_id === pr.id);
      const r30 = base.bruto.resumos.get('30d|' + pr.id)?.dados ?? null;
      return {
        pr, ind, criativos: porCod, ativos: porCod.length,
        esteira: { aguardando: est.filter((e) => e.etapa === 'novo').length, teste: est.filter((e) => e.etapa === 'em_teste').length },
        r30,
      };
    });
  }, [p, base.bruto, base.projetos, base.projetoDe, fronts]);

  // lucro por dia de cada projeto (14 dias, atribuído aos anúncios)
  const graf = useMemo(() => {
    const de = p === '30d' ? intervalo('30d').de : intervalo('14d').de;
    const dias = diasEntre(de, hojeSP());
    const series = base.projetos.map((pr) => {
      const porDia = agrupar(base.bruto.diario.filter((l) => l.data! >= de && base.projetoDe(l) === pr.id), (l) => l.data!);
      return { nome: pr.nome, valores: dias.map((d) => (porDia.has(d) ? (() => { const i = indicadores(somar(porDia.get(d)!, fronts)); return i.receitaLiq - i.invest; })() : base.diasComDado.has(d) ? 0 : null)) };
    });
    return { dias, series };
  }, [p, base.bruto.diario, base.projetos, base.projetoDe, base.diasComDado, fronts]);

  const linhas: Linha[] = [
    { rotulo: 'Investimento', v: (i) => brl0(i.invest), num: (i) => i.invest },
    { rotulo: 'Faturamento líquido', v: (i) => brl0(i.receitaLiq), num: (i) => i.receitaLiq, melhor: 'maior' },
    { rotulo: 'Lucro', v: (i) => brl0(i.receitaLiq - i.invest), num: (i) => i.receitaLiq - i.invest, melhor: 'maior' },
    { rotulo: 'ROI', v: (i) => x2(i.roi), num: (i) => i.roi, melhor: 'maior', dica: `meta ${x2(meta)}` },
    { rotulo: 'Compradores', v: (i) => int(i.compradores), num: (i) => i.compradores, melhor: 'maior' },
    { rotulo: 'Custo por comprador', v: (i) => brl(i.cpaComprador), num: (i) => i.cpaComprador, melhor: 'menor' },
    { rotulo: 'Ticket por comprador', v: (i) => brl(i.ticketComprador), num: (i) => i.ticketComprador, melhor: 'maior' },
    { rotulo: 'CTR', v: (i) => pct(i.ctr), num: (i) => i.ctr, melhor: 'maior' },
    { rotulo: 'CPM', v: (i) => brl(i.cpm), num: (i) => i.cpm, melhor: 'menor' },
  ];
  const vencedor = (l: Linha) => {
    if (!l.melhor || !l.num) return null;
    const vals = dados.map((d) => (d.ind.invest > 0 ? l.num!(d.ind) : null));
    const ok = vals.filter((v): v is number => v != null && Number.isFinite(v));
    if (ok.length < 2) return null;
    const alvo = l.melhor === 'maior' ? Math.max(...ok) : Math.min(...ok);
    return vals.indexOf(alvo);
  };

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Comparativo entre projetos</h1>
          <p className="sub-pagina">Os projetos lado a lado, sempre com todos os dados (não depende do projeto escolhido no menu). Vendas atribuídas aos anúncios; o destaque mostra o melhor em cada linha.</p>
        </div>
        <SeletorPeriodo valor={p} onChange={setP} />
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto', marginBottom: 14 }}>
        <table className="tabela comparativo">
          <thead>
            <tr><th />{dados.map((d) => <th key={d.pr.id} className="num">{d.pr.nome}</th>)}</tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const w = vencedor(l);
              return (
                <tr key={l.rotulo}>
                  <td>{l.rotulo}{l.dica && <span className="mut pequeno"> · {l.dica}</span>}</td>
                  {dados.map((d, k) => (
                    <td key={d.pr.id} className={`num ${w === k ? 'melhor' : ''}`}>
                      {d.ind.invest > 0 || l.rotulo === 'Investimento' ? l.v(d.ind) : '—'}
                      {l.rotulo === 'ROI' && d.ind.roi != null && d.ind.invest > 0 && (
                        <span className={`chip ${d.ind.roi >= meta ? 'ok' : d.ind.roi >= 1 ? 'atencao' : 'ruim'}`} style={{ marginLeft: 6 }}>
                          {d.ind.roi >= meta ? 'na meta' : d.ind.roi >= 1 ? 'abaixo da meta' : 'prejuízo'}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
            <tr>
              <td>Criativos com gasto</td>
              {dados.map((d) => <td key={d.pr.id} className="num">{int(d.ativos)}</td>)}
            </tr>
            <tr>
              <td>Melhor criativo (lucro)</td>
              {dados.map((d) => (
                <td key={d.pr.id} className="num">
                  {d.criativos[0] ? <Link href={`/criativo/${encodeURIComponent(d.criativos[0].cod)}`}>{d.criativos[0].cod}</Link> : '—'}
                  {d.criativos[0] && <span className="mut pequeno"> · {brl0(d.criativos[0].ind.receitaLiq - d.criativos[0].ind.invest)}</span>}
                </td>
              ))}
            </tr>
            <tr>
              <td>Pior criativo (lucro)</td>
              {dados.map((d) => {
                const c = d.criativos.length > 1 ? d.criativos[d.criativos.length - 1] : null;
                return <td key={d.pr.id} className="num">{c ? <><Link href={`/criativo/${encodeURIComponent(c.cod)}`}>{c.cod}</Link><span className="mut pequeno"> · {brl0(c.ind.receitaLiq - c.ind.invest)}</span></> : '—'}</td>;
              })}
            </tr>
            <tr>
              <td>Esteira</td>
              {dados.map((d) => <td key={d.pr.id} className="num">{d.esteira.aguardando} aguardando · {d.esteira.teste} em teste</td>)}
            </tr>
            <tr className="sep">
              <td>Operação toda na Utmify · 30 dias<div className="mut pequeno">lucro e ROI do painel, incluindo vendas sem rastreio</div></td>
              {dados.map((d) => (
                <td key={d.pr.id} className="num">
                  {d.r30 ? <>{brl0(d.r30.analytics.lucro / 100)} <span className="mut">· ROI {x2(d.r30.ads.invest ? d.r30.receita.liq / d.r30.ads.invest : null)}</span></> : <span className="mut pequeno">chega na próxima atualização</span>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="card-cab"><h2>Lucro por dia de cada projeto</h2><span className="mut pequeno">{p === '30d' ? '30' : '14'} dias · vendas atribuídas aos anúncios</span></div>
        <div style={{ maxWidth: 980 }}><LinhaTempo dias={graf.dias} series={graf.series} fmt={(v) => brl0(v)} /></div>
      </div>
    </>
  );
}
