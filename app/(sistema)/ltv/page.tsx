'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { Kpi } from '@/components/Pecas';
import { useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { useLtv } from '@/lib/ltv';
import { sb } from '@/lib/supabase';
import { brl, fd, int, pct, x2 } from '@/lib/format';

export default function Ltv() {
  const base = useBase();
  const { admin } = useAuth();
  const [dias, setDias] = useState(30);
  const l = useLtv(dias) as any;
  const r = l.carregando || !l.p ? null : l;
  const meta = base.config.ltv_cac_meta ?? 5;
  const cor = (v: number | null) => (v == null ? '' : v >= meta ? 'bom' : v < 1 ? 'mau' : '');

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">LTV e clientes</h1>
          <p className="sub-pagina">
            Quanto cada cliente novo deixa de receita (somando tudo o que comprou depois) contra quanto custou trazê-lo. Clientes e compras vêm da Kiwify; investimento e taxas, da Utmify.
          </p>
        </div>
        <div className="seg">
          {[30, 60, 90].map((d) => <button key={d} className={dias === d ? 'on' : ''} onClick={() => setDias(d)}>{d} dias</button>)}
        </div>
      </div>

      {l.erro && <div className="aviso erro">Não foi possível calcular: {l.erro}</div>}
      {!r && !l.erro && <p className="mut">Calculando…</p>}
      {r && (
        <>
          <div className="kpis">
            <Kpi rotulo="LTV/CAC" classe="destaque" valor={<span className={cor(r.razao)}>{x2(r.razao)}</span>} detalhe={`meta ${x2(meta)}`} />
            <Kpi rotulo="LTV por cliente" valor={brl(r.ltv)} detalhe={`líquido de taxas · bruto ${brl(r.ltvBruto)}`} />
            <Kpi rotulo="CAC" valor={brl(r.cac)} detalhe={`${brl(r.custo)} em anúncios + imposto ÷ ${int(r.p.novos)} clientes`} />
            <Kpi rotulo="Clientes novos" valor={int(r.p.novos)} detalhe={`1ª compra entre ${fd(r.p.de).slice(0, 5)} e ${fd(r.p.ate).slice(0, 5)}`} />
            <Kpi rotulo="Ticket da 1ª compra" valor={brl(r.ticket1)} detalhe={`bruto, com bumps e upsells · ${pct(r.ltvBruto ? r.ticket1 / r.ltvBruto : null, 0)} do LTV`} />
            <Kpi rotulo="Compraram de novo" valor={pct(r.recompra, 1)} detalhe={`${int(r.p.recompraram)} clientes em outro dia`} />
          </div>

          <div className="grade g2" style={{ marginBottom: 14 }}>
            <div className="card">
              <div className="card-cab"><h2>O que falta para a meta de {x2(meta)}</h2></div>
              {r.razao != null && r.razao >= meta ? (
                <p>Meta batida nesta janela. 🎉</p>
              ) : (
                <table className="tabela">
                  <tbody>
                    <tr>
                      <td>Com o CAC de hoje ({brl(r.cac)}), o LTV líquido precisa ser</td>
                      <td className="num"><b>{brl(r.ltvNecessario)}</b></td>
                    </tr>
                    <tr>
                      <td>Faltam por cliente</td>
                      <td className="num"><b>{brl(r.ltvNecessario != null && r.ltv != null ? r.ltvNecessario - r.ltv : null)}</b></td>
                    </tr>
                    <tr>
                      <td>Em faturamento bruto, isso é (taxa líquida de {pct(r.fator, 0)})</td>
                      <td className="num">{brl(r.ltvNecessario != null && r.ltv != null && r.fator ? (r.ltvNecessario - r.ltv) / r.fator : null)}</td>
                    </tr>
                    <tr>
                      <td>Ou, com o LTV de hoje ({brl(r.ltv)}), o CAC teria que cair para</td>
                      <td className="num">{brl(r.ltv != null ? r.ltv / meta : null)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
              <p className="mut pequeno" style={{ marginBottom: 0 }}>
                Hoje {pct(r.ltvBruto ? r.ticket1 / r.ltvBruto : null, 0)} da receita de cada cliente acontece na primeira compra. O LTV só sobe de verdade com venda depois dela.
              </p>
            </div>
            <div className="card">
              <div className="card-cab"><h2>Do que é feito o LTV</h2><span className="mut pequeno">por cliente novo</span></div>
              <table className="tabela">
                <thead><tr><th>Produto</th><th className="num">Levaram</th><th className="num">R$ por cliente</th><th className="num">Parte do LTV</th></tr></thead>
                <tbody>
                  {r.p.produtos.map((x: any) => (
                    <tr key={x.produto}>
                      <td>{x.produto}</td>
                      <td className="num">{pct(x.clientes / r.p.novos, 0)}</td>
                      <td className="num">{brl(x.receita / r.p.novos)}</td>
                      <td className="num">{pct(x.receita / r.p.receita, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mut pequeno" style={{ marginBottom: 0 }}>Valores brutos (o que o cliente pagou). “Levaram” = % dos clientes novos que compraram o produto.</p>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <div className="card-cab" style={{ padding: '14px 16px 0' }}>
              <h2>LTV/CAC por criativo</h2>
              <span className="mut pequeno">cliente conta para o criativo do anúncio da 1ª compra</span>
            </div>
            <table className="tabela">
              <thead><tr><th>Criativo</th><th className="num">Clientes novos</th><th className="num">Gasto</th><th className="num">CAC</th><th className="num">LTV</th><th className="num">LTV/CAC</th></tr></thead>
              <tbody>
                {r.criativos.map((c: any) => (
                  <tr key={c.codigo}>
                    <td><Link href={`/criativo/${encodeURIComponent(c.codigo)}`}><b>{c.codigo}</b></Link></td>
                    <td className="num">{int(c.novos)}</td>
                    <td className="num">{brl(c.gasto)}</td>
                    <td className="num">{brl(c.cac)}</td>
                    <td className="num">{brl(c.ltv)}</td>
                    <td className={`num ${cor(c.razao)}`}><b>{x2(c.razao)}</b></td>
                  </tr>
                ))}
                {!r.criativos.length && <tr><td colSpan={6} className="mut">Sem clientes com criativo identificado nesta janela.</td></tr>}
              </tbody>
            </table>
            <p className="mut pequeno" style={{ margin: '0 16px 14px' }}>
              O criativo vem do utm_content da venda na Kiwify. Clientes que chegaram sem anúncio (orgânico, link da bio) entram no total, mas não aqui.
            </p>
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <div className="card-cab"><h2>Como é calculado</h2>{admin && <MetaLtv atual={meta} />}</div>
            <ul className="pequeno" style={{ margin: 0, paddingLeft: 18 }}>
              <li><b>Cliente novo:</b> e-mail com a 1ª compra paga dentro da janela. O histórico da Kiwify no sistema começa em {r.p.historico_desde ? fd(r.p.historico_desde) : '—'}; quem comprou antes disso e voltou conta como novo.</li>
              <li><b>LTV:</b> tudo o que esses clientes pagaram até hoje (1ª compra, bumps, upsells e recompras), convertido para líquido com a taxa real da Utmify nos últimos 30 dias (faturamento líquido ÷ bruto = {pct(r.fator, 1)}).</li>
              <li><b>CAC:</b> investimento nos anúncios + imposto do Meta na mesma janela ÷ clientes novos{base.projeto ? ` (só ${base.projeto.nome})` : ''}.</li>
              <li>Janelas recentes ainda não tiveram tempo de recomprar; com a recompra baixa de hoje, isso quase não muda o número.</li>
            </ul>
          </div>
        </>
      )}
    </>
  );
}

function MetaLtv({ atual }: { atual: number }) {
  const base = useBase();
  const toast = useToast();
  const [v, setV] = useState(String(atual).replace('.', ','));
  useEffect(() => setV(String(atual).replace('.', ',')), [atual]);
  return (
    <form className="acoes-linha" onSubmit={async (e) => {
      e.preventDefault();
      const n = +v.replace(',', '.');
      if (!(n > 0 && n < 100)) return toast('Meta inválida.', 'erro');
      const { error } = await sb().from('config').update({ ltv_cac_meta: n }).eq('id', 1);
      if (error) return toast(error.message, 'erro');
      toast('Meta de LTV/CAC salva.');
      base.recarregar();
    }}>
      <span className="pequeno">Meta LTV/CAC</span>
      <input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" style={{ width: 70 }} />
      {+v.replace(',', '.') !== atual && <button className="b-azul mini">Salvar</button>}
    </form>
  );
}
