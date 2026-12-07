'use client';
import { useBase } from '@/lib/dados';
import { brl, fd, pct, x2 } from '@/lib/format';

const FONTES = [
  ['Meta Ads creative benchmarks 2026 (Taylor Sicard)', 'https://taylorsicard.com/blog/meta-ads-creative-benchmarks-2026'],
  ['Hook rate, hold rate e ThruPlay para DTC 2026 (Jetfuel)', 'https://jetfuel.agency/creative-performance-metrics-for-dtc-video-ads-hold-rate-thumbstop-and-thruplay-benchmarks-2026/'],
  ['Creative fatigue: limites de detecção (Adsights)', 'https://www.adsights.ai/blog/topics/creative-strategy/creative-fatigue-in-meta-ads-detection-and-management-strategies'],
  ['Fadiga criativa e Andromeda (GoodMorning)', 'https://goodmorningco.com/blog/meta-creative-fatigue-andromeda'],
  ['Quão rápido um anúncio vencedor cansa (Jetfuel)', 'https://jetfuel.agency/how-fast-does-a-winning-ad-fatigue-the-refresh-cadence-we-use/'],
  ['Andromeda e “Entity ID”: o que é confirmado e o que é jargão (AdsUploader)', 'https://adsuploader.com/blog/meta-andromeda'],
  ['Teste de criativos depois do Andromeda (TheOptimizer)', 'https://theoptimizer.io/blog/how-to-test-ad-creatives-on-meta-after-the-andromeda-update-2026-playbook'],
  ['Fase de aprendizado: regra das ~50 conversões (Theory Road)', 'https://www.theoryroad.com/insights/meta-ads-learning-phase'],
  ['Mudanças de orçamento e aprendizado: os 20% são convenção (Zephra)', 'https://zephraai.com/guides/meta-ads-academy/meta-ads-budget-guide'],
  ['Regras de cortar / manter / iterar (Young Urban Project)', 'https://www.youngurbanproject.com/how-to-build-a-meta-ads-creative-decision-framework/'],
  ['Regras automáticas de teste e escala 2026 (AdBid)', 'https://adbid.me/blog/meta-ads-automated-rules-guide-2026'],
  ['As 17 métricas do infoprodutor (HeroSpark)', 'https://herospark.com/guias/metricas-do-infoprodutor'],
  ['Ferramentas de detecção de fadiga, incluindo Motion (Segwise)', 'https://segwise.ai/blog/best-creative-fatigue-detection-tools'],
];

export default function Metodo() {
  const { ref } = useBase();
  const i = ref.ind;
  const linhas: [string, string, string, string, string][] = [
    ['Gancho (hook rate)', 'visualizações de 3s ÷ impressões', 'bom a partir de ~30%; atenção abaixo de 25%', pct(i.hook, 0), 'Começo do vídeo não para a rolagem → testar novos 3 primeiros segundos mantendo o corpo.'],
    ['Retenção até 75%', 'assistiram 75% ÷ assistiram 3s', 'varia muito com a duração; compare com a sua média', pct(i.ret75, 1), 'Corpo não segura → encurtar, mudar ordem da prova/benefício.'],
    ['CTR (link)', 'cliques no link ÷ impressões', '1,5% a 4% em público frio; queda de 20%+ do próprio pico = fadiga', pct(i.ctr, 2), 'Chamada fraca ou criativo cansado.'],
    ['CPM', 'investimento ÷ impressões × 1000', 'subida de ~18%+ em duas semanas sem motivo de leilão = alerta', brl(i.cpm), 'Leilão caro (data sazonal) ou criativos perdendo relevância.'],
    ['Connect rate', 'página carregada ÷ cliques', 'abaixo de 75–80% indica perda técnica', pct(i.connect, 0), 'Página lenta, redirecionamentos, link/UTM quebrado.'],
    ['Página → checkout', 'inícios de checkout ÷ página carregada', 'compare com a sua média (quiz muda muito a taxa)', pct(i.taxaIc, 0), 'Problema de página/quiz/oferta, não do anúncio.'],
    ['Checkout → compra', 'compradores ÷ inícios de checkout', 'checkout de produto digital costuma converter 30–50%', pct(i.convCheckout, 0), 'Preço, Pix não pago, cartão recusado, checkout lento.'],
    ['Itens por comprador', 'vendas ÷ compradores', 'quanto maior, mais o order bump paga o tráfego', x2(i.extrasPorComprador != null ? 1 + i.extrasPorComprador : null), 'Testar oferta e ordem dos bumps.'],
    ['CPA por comprador', 'investimento ÷ compradores do produto principal', `meta: ${brl(ref.meta.cpa)} · empate: ${brl(ref.eq.cpaEq)}`, brl(i.cpaComprador), 'Métrica final de compra de mídia.'],
    ['ROI', 'faturamento líquido ÷ investimento (igual à Utmify)', `meta da operação: ${x2(ref.meta.roi)} · empate: 1,00`, x2(i.roi), 'Abaixo de 1,00 = cada R$ investido perde dinheiro.'],
    ['ROAS', 'faturamento bruto ÷ investimento', 'informativo (o ROI já desconta taxas e imposto)', x2(i.roas), '—'],
    ['Frequência', 'impressões ÷ pessoas alcançadas', 'público frio: atenção acima de 2,5–3', i.freq ? i.freq.toFixed(2) : '—', 'Saturação: ampliar público ou renovar criativo.'],
  ];

  return (
    <div className="metodo">
      <h1 className="h-pagina">Método</h1>
      <p className="sub-pagina">
        O benchmark de mercado de tráfego direct response que embasa o sistema, e como cada regra foi traduzida para a sua operação.
        A coluna “sua referência” vem de um período em que a operação deu lucro bom ({ref.rotulo}: {fd(ref.de)} a {fd(ref.ate)}),
        e não da média do histórico, que inclui meses ruins. A referência e a meta de ROI se ajustam em Metas.
      </p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>1. As quatro camadas que um gestor de direct response acompanha</h2>
        <ol>
          <li><b>Dinheiro</b> — investimento, faturamento, lucro, ROAS e CPA contra o ponto de equilíbrio real (com taxas e imposto). É o que decide escalar ou cortar.</li>
          <li><b>Funil</b> — impressão → clique → página → checkout → compra. Mostra <i>onde</i> está o problema: anúncio, página ou checkout.</li>
          <li><b>Criativo</b> — gancho, retenção, CTR e fadiga por criativo. Desde o Andromeda (2025), a variedade real de criativos é a principal alavanca de escala no Meta.</li>
          <li><b>Mudanças (marcos)</b> — toda edição relevante com data e hipótese, para saber o que causou cada virada. É o que quase nenhum painel faz e o que mais evita repetir erro.</li>
        </ol>
      </div>

      <h2>2. Métricas, fórmula, referência de mercado e a sua</h2>
      <div className="card scroll" style={{ padding: 0 }}>
        <table className="tabela">
          <thead><tr><th>Métrica</th><th>Como calcula</th><th>Referência de mercado (2026)</th><th className="num">Sua referência boa</th><th>Se estiver ruim, costuma ser…</th></tr></thead>
          <tbody>{linhas.map((l) => <tr key={l[0]}><td><b>{l[0]}</b></td><td>{l[1]}</td><td>{l[2]}</td><td className="num">{l[3]}</td><td>{l[4]}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="fonte">Referências de mercado são pontos de partida, não metas: o próprio histórico da conta é a comparação que vale. Por isso as cores do sistema comparam com a sua média.</p>

      <h2>3. Regras de decisão usadas nos selos e sinais</h2>
      <div className="card">
        <ul style={{ margin: 0 }}>
          <li><b>Não julgar cedo.</b> O mercado usa um piso de gasto de 2× a 3× o CPA alvo por criativo antes de decidir. Abaixo de 2× o CPA de equilíbrio o criativo fica “Em teste”.</li>
          <li><b>Stop-loss.</b> Gastou 2× o CPA sem nenhuma venda: pausar. É a regra de corte mais citada por gestores e ferramentas de regras automáticas (ajustável em Metas).</li>
          <li><b>Meta de ROI, não empate.</b> O selo “Escalar” exige ROI na meta (padrão 1,6) e um mínimo de compradores; “Lucro abaixo da meta” é ROI entre 1,0 e a meta; abaixo de 1,0 é prejuízo. O sinal de escala sugere subir até 20% por vez.</li>
          <li><b>Comparar com o que deu certo.</b> Gancho, CTR, connect, página → checkout e checkout → compra de cada criativo são comparados com o período bom, não com a média dos meses ruins.</li>
          <li><b>Fase de aprendizado.</b> O Meta diz que o conjunto sai do aprendizado com cerca de 50 resultados na semana após a última edição significativa, e não publica um percentual fixo de orçamento. Os 20% são convenção de mercado; o sistema marca como “reinicia aprendizado” edições acima disso, trocas de criativo, público, lance e estrutura, e sugere não mexer por 3 dias.</li>
          <li><b>Fadiga.</b> Sinais que aparecem antes do CPA piorar: CTR caindo 20%+ do melhor momento do próprio criativo, gancho caindo 15%+, CPM subindo ~18%+, frequência acima de 2,5–3 em público frio. O sistema exige queda de CTR mais um segundo sinal.</li>
          <li><b>Renovação.</b> Referência de 7 a 14 dias entre lotes de criativos novos e alerta quando mais de metade do investimento depende de um único criativo.</li>
          <li><b>Variedade real.</b> Anúncios muito parecidos (mesmo cenário, mesma pessoa, só muda o texto) tendem a ser tratados como o mesmo criativo pelo Meta. “Entity ID” é jargão de mercado, não termo oficial; o que o Meta confirma é que criativos semelhantes compartilham aprendizado e entrega. Por isso as etiquetas de ângulo e formato.</li>
        </ul>
      </div>

      <h2>4. Particularidades da sua operação (lidas dos dados)</h2>
      <div className="card">
        <ul style={{ margin: 0 }}>
          <li><b>Order bump conta como venda na Utmify.</b> Por isso o CPA da Utmify (por item) parece menor que o real. O sistema separa <b>compradores</b> (produto principal) de itens e usa o CPA por comprador.</li>
          <li><b>Empate com taxas reais:</b> sobram {brl(ref.eq.k)} de cada R$ 1,00 bruto após taxas e o Meta cobra {pct(ref.eq.t)} de imposto sobre o investimento → ROI 1,00 equivale a CPA de {brl(ref.eq.cpaEq)} por comprador. Usado só para stop-loss e para separar lucro de prejuízo.</li>
          <li><b>ROI dos anúncios × ROI da Utmify:</b> o painel da Utmify soma vendas sem rastreio (orgânico, link da bio), por isso o ROI total dela fica um pouco acima do ROI atribuído aos anúncios.</li>
          <li><b>Pagamento é parte do funil:</b> Pix pendente e cartão recusado aparecem na Visão geral e viram sinal quando passam do normal.</li>
          <li><b>Vendas sem rastreio</b> não entram em nenhum criativo; acima de ~8% o sistema avisa para conferir UTMs.</li>
          <li><b>Código do criativo no nome do anúncio</b> (“165 FDL”, “172”) é o que junta o mesmo criativo em campanhas diferentes. Mantenha esse padrão nos próximos.</li>
        </ul>
      </div>

      <h2>5. De onde vêm os dados e quando atualizam</h2>
      <div className="card">
        <p style={{ marginTop: 0 }}>
          Uma rotina automática consulta a Utmify a cada 2 horas, das 7h às 23h: métricas do dia e do dia anterior por anúncio, estado de campanhas e conjuntos
          (status, orçamento, lance) e o resumo de pagamentos. Comparando com a leitura anterior, ela registra sozinha os marcos de status, orçamento, lance e lançamentos.
          A janela de 30 dias é fechada uma vez por dia e é a mesma que aparece no painel da Utmify.
        </p>
        <p style={{ marginBottom: 0 }}>Trocas de página, oferta, checkout, público e criativo a Utmify não enxerga — por isso o botão “Registrar marco”.</p>
      </div>

      <h2>Fontes do benchmark</h2>
      <ul className="fonte">{FONTES.map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{t}</a></li>)}</ul>
    </div>
  );
}
