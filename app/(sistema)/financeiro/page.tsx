'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { BarrasH } from '@/components/Graficos';
import { Kpi } from '@/components/Pecas';
import { MetaMes } from '@/components/MetaMes';
import { useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { apagarDe, diasNoMes, fixoNoMes, gravar, mesAtual, mesesAntes, nomeMes, useFinanceiro } from '@/lib/financeiro';
import { brl, brl0, fdh, hojeSP, pct } from '@/lib/format';

export default function Resultado() {
  const base = useBase();
  const fin = useFinanceiro();
  const { admin } = useAuth();
  const toast = useToast();
  const [mes, setMes] = useState(mesAtual());
  const opcoesMes = Array.from({ length: 12 }, (_, i) => mesesAntes(mesAtual(), i));
  const proj = base.projeto;
  const resumo = base.resumos.get('mes:' + mes) ?? null;
  const r = resumo?.dados;

  const c = useMemo(() => {
    const doProjeto = (pid: string | null) => (proj ? pid === proj.id : true);
    const fixosMes = fin.fixos.filter((g) => fixoNoMes(g, mes));
    const varMes = fin.variaveis.filter((g) => g.data.startsWith(mes));
    const fixosConta = fixosMes.filter((g) => doProjeto(g.projeto_id));
    const varConta = varMes.filter((g) => doProjeto(g.projeto_id));
    // no projeto, os custos da empresa (sem projeto) aparecem à parte e não são descontados
    const fixosEmpresa = proj ? fixosMes.filter((g) => !g.projeto_id) : [];
    const varEmpresa = proj ? varMes.filter((g) => !g.projeto_id) : [];
    const totFixo = fixosConta.reduce((s, g) => s + g.valor, 0);
    const totVar = varConta.reduce((s, g) => s + g.valor, 0);
    const porCat = new Map<string, number>();
    for (const g of [...fixosConta, ...varConta]) porCat.set(g.categoria, (porCat.get(g.categoria) ?? 0) + g.valor);
    return {
      fixosConta, varConta, totFixo, totVar, custos: totFixo + totVar,
      empresa: [...fixosEmpresa, ...varEmpresa].reduce((s, g) => s + g.valor, 0),
      porCat: [...porCat.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [fin.fixos, fin.variaveis, mes, proj]);

  const fat = r ? r.receita.bruta / 100 : null;
  const liq = r ? r.receita.liq / 100 : null;
  const invest = r ? r.ads.invest / 100 : null;
  const lucroUtm = r ? r.analytics.lucro / 100 : null;
  const outros = r ? lucroUtm! - (liq! - invest!) : 0;
  const lucroFinal = lucroUtm == null ? null : lucroUtm - c.custos;
  const ehAtual = mes === mesAtual();
  const diasPassados = ehAtual ? +hojeSP().slice(8) : diasNoMes(mes);
  // ritmo: lucro do tráfego por dia corrido; projeção só para o mês em andamento
  const lucroDia = lucroUtm != null && diasPassados ? lucroUtm / diasPassados : null;
  const projecao = ehAtual && lucroDia != null ? lucroDia * diasNoMes(mes) - c.totFixo - c.totVar : null;
  const diasParaFixos = lucroDia && lucroDia > 0 ? c.totFixo / lucroDia : null;
  const pagosMes = new Set(fin.pagos.filter((p) => p.mes.startsWith(mes)).map((p) => p.gasto_id));

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Resultado do mês {proj ? `· ${proj.nome}` : '· empresa'}</h1>
          <p className="sub-pagina">
            Lucro do tráfego vem da Utmify (faturamento líquido − anúncios). Daqui saem os gastos fixos e variáveis lançados no sistema.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }}>
            {opcoesMes.map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
          </select>
          <Link href="/financeiro/lancamentos" className="b-lin botao">Lançar gastos</Link>
        </div>
      </div>

      {!r && (
        <div className="aviso alerta">
          O resultado da Utmify de {nomeMes(mes)}{proj ? ` para ${proj.nome}` : ''} ainda não foi copiado. A atualização automática traz o mês corrente e fecha o mês
          anterior; os gastos abaixo já valem.
        </div>
      )}

      <div className="kpis">
        <Kpi rotulo="Lucro líquido do mês" classe="destaque" valor={<span className={lucroFinal != null && lucroFinal < 0 ? 'mau' : ''}>{brl0(lucroFinal)}</span>}
          detalhe={fat ? <>margem {pct(lucroFinal! / fat)} do faturamento</> : 'aguardando a Utmify'} />
        <Kpi rotulo="Lucro do tráfego (Utmify)" valor={brl0(lucroUtm)} detalhe={invest ? <>ROI {(liq! / invest).toFixed(2).replace('.', ',')} · anúncios {brl0(invest)}</> : '—'} />
        <Kpi rotulo="Gastos fixos" valor={brl0(c.totFixo)} detalhe={`${c.fixosConta.length} lançamentos · ${[...c.fixosConta].filter((g) => pagosMes.has(g.id)).length} pagos`} />
        <Kpi rotulo="Gastos variáveis" valor={brl0(c.totVar)} detalhe={`${c.varConta.length} lançamentos`} />
        {ehAtual ? (
          <Kpi rotulo="Projeção do mês (ritmo atual)" valor={brl0(projecao)} titulo="Lucro do tráfego por dia até hoje × dias do mês − gastos já lançados. É projeção, não resultado."
            detalhe={lucroDia != null ? <>{brl0(lucroDia)} de lucro por dia</> : '—'} />
        ) : (
          <Kpi rotulo="Lucro por dia" valor={brl0(lucroDia)} detalhe={`${diasPassados} dias`} />
        )}
        <Kpi rotulo="Dias de lucro para pagar os fixos" valor={diasParaFixos != null ? diasParaFixos.toFixed(1).replace('.', ',') : '—'}
          detalhe={diasParaFixos != null ? `de ${diasNoMes(mes)} dias do mês` : 'precisa de lucro no tráfego'} />
      </div>

      <div style={{ marginBottom: 14 }}><MetaMes mes={mes} fin={fin} /></div>

      <div className="grade g21">
        <div className="card">
          <div className="card-cab">
            <h2>Demonstrativo</h2>
            {resumo && <span className="mut pequeno">Utmify de {resumo.de.slice(8, 10)}/{resumo.de.slice(5, 7)} a {resumo.ate.slice(8, 10)}/{resumo.ate.slice(5, 7)} · copiado {fdh(resumo.atualizado_em)}</span>}
          </div>
          <table className="tabela dre">
            <tbody>
              <tr><td>Faturamento bruto</td><td className="num">{brl(fat)}</td><td className="num mut"></td></tr>
              <tr><td className="rec">(−) Taxas da plataforma, impostos e devoluções</td><td className="num">{fat != null ? brl(-(fat - liq!)) : '—'}</td><td className="num mut">{fat ? pct((fat - liq!) / fat) : ''}</td></tr>
              <tr className="sub"><td>Faturamento líquido</td><td className="num">{brl(liq)}</td><td className="num mut"></td></tr>
              <tr><td className="rec">(−) Investimento em anúncios</td><td className="num">{invest != null ? brl(-invest) : '—'}</td><td className="num mut">{fat ? pct(invest! / fat) : ''}</td></tr>
              {Math.abs(outros) >= 1 && <tr><td className="rec">(±) Outros ajustes da Utmify</td><td className="num">{brl(outros)}</td><td /></tr>}
              <tr className="sub"><td>Lucro do tráfego</td><td className="num">{brl(lucroUtm)}</td><td className="num mut">{fat ? pct(lucroUtm! / fat) : ''}</td></tr>
              <tr><td className="rec">(−) Gastos fixos</td><td className="num">{brl(-c.totFixo)}</td><td className="num mut">{fat ? pct(c.totFixo / fat) : ''}</td></tr>
              <tr><td className="rec">(−) Gastos variáveis</td><td className="num">{brl(-c.totVar)}</td><td className="num mut">{fat ? pct(c.totVar / fat) : ''}</td></tr>
              <tr className="total"><td>Lucro líquido</td><td className={`num ${lucroFinal != null && lucroFinal < 0 ? 'txt-verm' : ''}`}>{brl(lucroFinal)}</td><td className="num mut">{fat ? pct(lucroFinal! / fat) : ''}</td></tr>
            </tbody>
          </table>
          {proj && c.empresa > 0 && (
            <p className="mut pequeno" style={{ marginTop: 8 }}>
              Gastos da empresa (sem projeto) no mês: {brl0(c.empresa)}. Eles entram no resultado da visão Geral e não são descontados aqui.
            </p>
          )}
          {fin.socios.length > 0 && lucroFinal != null && (
            <>
              <h3 style={{ marginTop: 16 }}>Divisão entre sócios</h3>
              <table className="tabela">
                <tbody>
                  {fin.socios.map((s) => (
                    <tr key={s.id}><td>{s.nome}</td><td className="num mut">{s.pct.toLocaleString('pt-BR')}%</td><td className="num"><b>{brl(lucroFinal * s.pct / 100)}</b></td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        <div className="pilha">
          <div className="card">
            <div className="card-cab"><h2>Gastos por categoria</h2><span className="mut pequeno">{brl0(c.custos)}</span></div>
            {c.porCat.length ? <BarrasH itens={c.porCat.map(([rotulo, valor]) => ({ rotulo, valor }))} fmt={brl0} /> : <p className="mut pequeno">Nenhum gasto lançado em {nomeMes(mes)}.</p>}
          </div>
          <div className="card">
            <div className="card-cab"><h2>Fixos do mês</h2><span className="mut pequeno">pago / a pagar</span></div>
            {c.fixosConta.length === 0 && <p className="mut pequeno">Nenhum gasto fixo cadastrado. <Link href="/financeiro/lancamentos">Cadastrar</Link></p>}
            {[...c.fixosConta].sort((a, b) => (a.dia_venc ?? 99) - (b.dia_venc ?? 99)).map((g) => {
              const pago = pagosMes.has(g.id);
              const vencido = !pago && ehAtual && g.dia_venc != null && g.dia_venc < +hojeSP().slice(8);
              return (
                <label key={g.id} className={`fixo-linha ${pago ? 'pago' : ''}`}>
                  <input type="checkbox" checked={pago} disabled={!admin}
                    onChange={async () => {
                      try {
                        if (pago) await apagarDe('gastos_fixos_pagos', { gasto_id: g.id, mes: `${mes}-01` });
                        else await gravar('gastos_fixos_pagos', { gasto_id: g.id, mes: `${mes}-01`, valor: g.valor });
                        fin.recarregar();
                      } catch (e: any) { toast(e.message, 'erro'); }
                    }} />
                  <span className="fx-desc">{g.descricao}<small className="mut">{g.dia_venc ? ` · vence dia ${g.dia_venc}` : ''}{vencido && <b className="txt-verm"> · vencido</b>}</small></span>
                  <span className="num">{brl(g.valor)}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
