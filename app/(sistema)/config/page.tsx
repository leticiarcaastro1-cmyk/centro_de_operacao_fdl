'use client';
import { useEffect, useState } from 'react';
import { useBase } from '@/lib/dados';
import { useAuth } from '@/components/Auth';
import { useToast } from '@/components/ui';
import { sb } from '@/lib/supabase';
import { brl, fdh, pct, x2 } from '@/lib/format';

export default function Config() {
  const base = useBase();
  const { admin } = useAuth();
  const toast = useToast();
  const c = base.config;
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => {
    setF({
      produtos_front: c.produtos_front.join('\n'),
      cpa_front_alvo: c.cpa_front_alvo?.toString() ?? '', roas_alvo: c.roas_alvo?.toString() ?? '',
      min_vendas_julgar: String(c.min_vendas_julgar), stop_loss_mult: String(c.stop_loss_mult), freq_limite: String(c.freq_limite),
      queda_ctr_fadiga: String(Math.round(c.queda_ctr_fadiga * 100)), queda_hook_fadiga: String(Math.round(c.queda_hook_fadiga * 100)),
      alta_cpm_alerta: String(Math.round(c.alta_cpm_alerta * 100)), variacao_orcamento: String(Math.round(c.variacao_orcamento * 100)),
    });
  }, [c]);
  const { eq, soma } = base.ref;
  const produtos = Object.entries(soma.produtos).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  const n = (k: string) => (f[k] === '' || f[k] == null ? null : Number(String(f[k]).replace(',', '.')));
  const campo = (k: string, rot: string, ajuda: string, suf = '') => (
    <label className="campo">{rot}{suf && ` (${suf})`}
      <input value={f[k] ?? ''} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} inputMode="decimal" disabled={!admin} />
      <span className="pequeno">{ajuda}</span>
    </label>
  );

  return (
    <div style={{ maxWidth: 980 }}>
      <h1 className="h-pagina">Metas e parâmetros</h1>
      <p className="sub-pagina">Esses números alimentam os selos dos criativos e os sinais do dia. {c.atualizado_por && `Última alteração: ${c.atualizado_por}, ${fdh(c.atualizado_em)}.`}</p>
      <div className="card" style={{ marginBottom: 14 }}>
        <h2 style={{ marginBottom: 8 }}>Ponto de equilíbrio calculado (últimos 30 dias)</h2>
        <p style={{ margin: 0 }}>
          De cada R$ 1,00 bruto vendido, sobram <b>{brl(eq.k)}</b> depois das taxas da plataforma de venda; o imposto sobre anúncios no Meta soma
          <b> {pct(eq.t)}</b> ao investimento. Logo, o <b>ROAS de equilíbrio é {x2(eq.roasEq)}</b>. Cada comprador traz em média
          <b> {brl(eq.liqPorComprador)}</b> líquidos (já com os bumps), então o <b>CPA de equilíbrio por comprador é {brl(eq.cpaEq)}</b>.
        </p>
        <p className="mut pequeno" style={{ marginBottom: 0 }}>Deixe as metas abaixo em branco para usar o equilíbrio. Preencha se quiser exigir margem (ex.: ROAS 1,6).</p>
      </div>
      <form className="card" onSubmit={async (e) => {
        e.preventDefault();
        const v = {
          produtos_front: (f.produtos_front || '').split('\n').map((s) => s.trim()).filter(Boolean),
          cpa_front_alvo: n('cpa_front_alvo'), roas_alvo: n('roas_alvo'),
          min_vendas_julgar: n('min_vendas_julgar') ?? 10, stop_loss_mult: n('stop_loss_mult') ?? 2, freq_limite: n('freq_limite') ?? 2.5,
          queda_ctr_fadiga: (n('queda_ctr_fadiga') ?? 20) / 100, queda_hook_fadiga: (n('queda_hook_fadiga') ?? 15) / 100,
          alta_cpm_alerta: (n('alta_cpm_alerta') ?? 18) / 100, variacao_orcamento: (n('variacao_orcamento') ?? 20) / 100,
          atualizado_em: new Date().toISOString(),
        };
        const { error } = await sb().from('config').update(v).eq('id', 1);
        if (error) toast(error.message, 'erro');
        else { toast('Metas salvas.'); base.recarregar(); }
      }}>
        {!admin && <div className="aviso">Somente administradoras alteram as metas.</div>}
        <div className="fg">
          {campo('roas_alvo', 'ROAS alvo', `Vazio = equilíbrio (${x2(eq.roasEq)}).`)}
          {campo('cpa_front_alvo', 'CPA alvo por comprador', `Vazio = equilíbrio (${brl(eq.cpaEq)}). Se preenchido, os selos passam a usar o CPA.`, 'R$')}
          {campo('min_vendas_julgar', 'Compradores mínimos para “Escalar”', 'Abaixo disso o criativo lucrativo fica como “Lucrativo”, sem pedir escala.')}
          {campo('stop_loss_mult', 'Stop-loss', 'Pausa sugerida quando o gasto sem venda passa de N× o CPA de equilíbrio.', '× CPA')}
          {campo('variacao_orcamento', 'Passo de escala / aprendizado', 'Aumento sugerido por vez; acima disso o marco é marcado como “reinicia aprendizado”.', '%')}
          {campo('freq_limite', 'Frequência limite', 'Acima disso, alerta de saturação.')}
          {campo('queda_ctr_fadiga', 'Queda de CTR para fadiga', 'Contra o melhor trecho de 3 dias do próprio criativo.', '%')}
          {campo('queda_hook_fadiga', 'Queda do gancho para fadiga', '', '%')}
          {campo('alta_cpm_alerta', 'Alta de CPM para alerta', '', '%')}
          <label className="campo w">Produtos principais (front) — um por linha
            <textarea rows={3} value={f.produtos_front ?? ''} onChange={(e) => setF((x) => ({ ...x, produtos_front: e.target.value }))} disabled={!admin} />
            <span className="pequeno">Compradores = vendas desses produtos. Os demais contam como order bump/upsell. Vendidos nos últimos 30 dias: {produtos.join(' · ')}</span>
          </label>
        </div>
        {admin && <div className="rodape-modal"><button className="b-azul">Salvar metas</button></div>}
      </form>
    </div>
  );
}
