'use client';
import { useEffect, useState } from 'react';
import { useBase } from '@/lib/dados';
import { useAuth } from '@/components/Auth';
import { useToast } from '@/components/ui';
import { sb } from '@/lib/supabase';
import { brl, brl0, fd, fdh, pct, x2 } from '@/lib/format';

export default function Config() {
  const base = useBase();
  const { admin } = useAuth();
  const toast = useToast();
  const c = base.config;
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => {
    setF({
      produtos_front: c.produtos_front.join('\n'),
      roi_meta: String(c.roi_meta).replace('.', ','), ref_modo: c.ref_modo, ref_de: c.ref_de ?? '', ref_ate: c.ref_ate ?? '',
      cpa_front_alvo: c.cpa_front_alvo?.toString().replace('.', ',') ?? '',
      min_vendas_julgar: String(c.min_vendas_julgar), stop_loss_mult: String(c.stop_loss_mult).replace('.', ','), freq_limite: String(c.freq_limite).replace('.', ','),
      queda_ctr_fadiga: String(Math.round(c.queda_ctr_fadiga * 100)), queda_hook_fadiga: String(Math.round(c.queda_hook_fadiga * 100)),
      alta_cpm_alerta: String(Math.round(c.alta_cpm_alerta * 100)), variacao_orcamento: String(Math.round(c.variacao_orcamento * 100)),
    });
  }, [c]);
  const { eq, meta, ind: r, rotulo, painel } = base.ref;
  const produtos = Object.entries(base.ref.soma.produtos).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  const n = (k: string) => (f[k] === '' || f[k] == null ? null : Number(String(f[k]).replace(',', '.')));
  const set = (k: string) => (e: any) => setF((x) => ({ ...x, [k]: e.target.value }));
  const campo = (k: string, rot: string, ajuda: string, suf = '') => (
    <label className="campo">{rot}{suf && ` (${suf})`}
      <input value={f[k] ?? ''} onChange={set(k)} inputMode="decimal" disabled={!admin} />
      <span className="pequeno">{ajuda}</span>
    </label>
  );

  return (
    <div style={{ maxWidth: 1000 }}>
      <h1 className="h-pagina">Metas e referência</h1>
      <p className="sub-pagina">Esses números alimentam os selos dos criativos, as cores das tabelas e os sinais do dia. {c.atualizado_por && `Última alteração: ${c.atualizado_por}, ${fdh(c.atualizado_em)}.`}</p>

      <div className="grade g2" style={{ marginBottom: 14 }}>
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Meta e empate</h2>
          <p style={{ margin: 0 }}>
            <b>Meta: ROI {x2(meta.roi)}</b> → com o ticket da referência, isso é um <b>CPA por comprador de até {brl(meta.cpa)}</b>.
          </p>
          <p style={{ marginBottom: 0 }}>
            <b>Empate: ROI 1,00</b> (lucro zero) → CPA por comprador de {brl(eq.cpaEq)}. Calculado com as taxas reais: de cada R$ 1,00 bruto sobram {brl(eq.k)} e o Meta cobra {pct(eq.t)} de imposto sobre o investimento.
            O empate só serve para o stop-loss e para separar lucro de prejuízo; quem diz se está bom é a meta.
          </p>
        </div>
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Referência de métricas boas</h2>
          <p className="mut pequeno" style={{ marginTop: 0 }}>Base de comparação do funil e dos criativos: <b>{rotulo}</b> ({fd(base.ref.de)} a {fd(base.ref.ate)}).</p>
          <table className="tabela"><tbody>
            <tr><td>ROI dos anúncios</td><td className="num">{x2(r.roi)}</td><td>CPA por comprador</td><td className="num">{brl(r.cpaComprador)}</td></tr>
            <tr><td>Gancho</td><td className="num">{pct(r.hook)}</td><td>CTR</td><td className="num">{pct(r.ctr, 2)}</td></tr>
            <tr><td>CPM</td><td className="num">{brl(r.cpm)}</td><td>Connect rate</td><td className="num">{pct(r.connect)}</td></tr>
            <tr><td>Página → checkout</td><td className="num">{pct(r.taxaIc)}</td><td>Checkout → compra</td><td className="num">{pct(r.convCheckout)}</td></tr>
            <tr><td>Bumps por comprador</td><td className="num">{x2(r.extrasPorComprador)}</td><td>Lucro dos anúncios</td><td className="num">{brl0(r.lucro)}</td></tr>
          </tbody></table>
          {painel && <p className="mut pequeno" style={{ marginBottom: 0 }}>No painel da Utmify (com vendas sem rastreio) o mesmo período teve ROI {x2(painel.roi)} e lucro de {brl0(painel.lucro)}.</p>}
        </div>
      </div>

      <form className="card" onSubmit={async (e) => {
        e.preventDefault();
        const v = {
          produtos_front: (f.produtos_front || '').split('\n').map((s) => s.trim()).filter(Boolean),
          roi_meta: n('roi_meta') ?? 1.6, ref_modo: f.ref_modo === 'dias_bons' ? 'dias_bons' : 'periodo',
          ref_de: f.ref_de || null, ref_ate: f.ref_ate || null,
          cpa_front_alvo: n('cpa_front_alvo'),
          min_vendas_julgar: n('min_vendas_julgar') ?? 10, stop_loss_mult: n('stop_loss_mult') ?? 2, freq_limite: n('freq_limite') ?? 2.5,
          queda_ctr_fadiga: (n('queda_ctr_fadiga') ?? 20) / 100, queda_hook_fadiga: (n('queda_hook_fadiga') ?? 15) / 100,
          alta_cpm_alerta: (n('alta_cpm_alerta') ?? 18) / 100, variacao_orcamento: (n('variacao_orcamento') ?? 20) / 100,
        };
        const { error } = await sb().from('config').update(v).eq('id', 1);
        if (error) toast(error.message, 'erro');
        else { toast('Metas salvas.'); base.recarregar(); }
      }}>
        {!admin && <div className="aviso">Somente administradoras alteram as metas.</div>}
        <div className="fg">
          {campo('roi_meta', 'ROI meta', 'Faturamento líquido ÷ investimento, igual à Utmify. 1,00 = empate. Acima da meta o criativo fica “Na meta”/“Escalar”.')}
          {campo('cpa_front_alvo', 'CPA meta por comprador (opcional)', `Vazio = calculado pelo ROI meta (${brl(meta.cpa)}).`, 'R$')}
          <label className="campo">Referência de métricas boas
            <select value={f.ref_modo ?? 'periodo'} onChange={set('ref_modo')} disabled={!admin}>
              <option value="periodo">Um período bom (datas abaixo)</option>
              <option value="dias_bons">Só os dias que bateram o ROI meta</option>
            </select>
            <span className="pequeno">“Dias que bateram a meta” passa a valer quando houver pelo menos 5 dias assim no histórico diário; até lá usa o período.</span>
          </label>
          <div className="fg" style={{ gap: 8 }}>
            <label className="campo">Período bom — de<input type="date" value={f.ref_de ?? ''} onChange={set('ref_de')} disabled={!admin} /></label>
            <label className="campo">até (vazio = até hoje)<input type="date" value={f.ref_ate ?? ''} onChange={set('ref_ate')} disabled={!admin} /></label>
          </div>
          {campo('min_vendas_julgar', 'Compradores mínimos para “Escalar”', 'Abaixo disso, um criativo acima da meta fica “Na meta”, sem pedir escala.')}
          {campo('stop_loss_mult', 'Stop-loss', 'Pausa sugerida quando o gasto sem venda passa de N× o CPA de empate.', '× CPA')}
          {campo('variacao_orcamento', 'Passo de escala / aprendizado', 'Aumento sugerido por vez; acima disso o marco é marcado como “reinicia aprendizado”.', '%')}
          {campo('freq_limite', 'Frequência limite', 'Acima disso, alerta de saturação.')}
          {campo('queda_ctr_fadiga', 'Queda de CTR para fadiga', 'Contra o melhor trecho de 3 dias do próprio criativo.', '%')}
          {campo('queda_hook_fadiga', 'Queda do gancho para fadiga', '', '%')}
          {campo('alta_cpm_alerta', 'Alta de CPM para alerta', '', '%')}
          <label className="campo w">Produtos principais (front) — um por linha
            <textarea rows={3} value={f.produtos_front ?? ''} onChange={set('produtos_front')} disabled={!admin} />
            <span className="pequeno">Compradores = vendas desses produtos. Os demais contam como order bump/upsell. Vendidos na referência: {produtos.join(' · ')}</span>
          </label>
        </div>
        {admin && <div className="rodape-modal"><button className="b-azul">Salvar metas</button></div>}
      </form>
    </div>
  );
}
