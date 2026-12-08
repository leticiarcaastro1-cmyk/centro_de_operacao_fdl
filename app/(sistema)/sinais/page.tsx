'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { useBase, useUltimaAtualizacao } from '@/lib/dados';
import { calcularSinais, GRAVIDADES, type Gravidade } from '@/lib/sinais';
import { brl, fdh, x2 } from '@/lib/format';

const ROTINA = [
  { h: 'Manhã (até 9h)', t: 'Fechamento de ontem: lucro, CPA por comprador e criativos com selo “Cortar”. Decidir pausas e escalas do dia antes do pico das 7h–11h.' },
  { h: 'Meio-dia', t: 'Ritmo do dia: investimento × faturamento. Stop-loss de anúncios que já gastaram 2× o CPA sem venda.' },
  { h: 'Fim da tarde', t: 'Conferir Pix pendente e cartão recusado; ajustar orçamento antes do pico da noite (21h).' },
  { h: 'Noite', t: 'Só observar. Evitar mexer em conjuntos em aprendizado; registrar os marcos do dia.' },
  { h: 'Semanal', t: 'Ranking de criativos, ângulos que funcionaram, lote novo de 2–4 criativos realmente diferentes.' },
];

export default function Sinais() {
  const base = useBase();
  const ultima = useUltimaAtualizacao();
  const sinais = useMemo(() => calcularSinais({ ...base, eq: base.ref.eq }), [base]);
  const grupos = (Object.keys(GRAVIDADES) as Gravidade[]).map((g) => ({ g, itens: sinais.filter((s) => s.gravidade === g) }));

  return (
    <div>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Sinais do dia</h1>
          <p className="sub-pagina" style={{ margin: 0 }}>
            O que pede ação agora, calculado a partir das regras do Método. Dados de {ultima ? fdh(ultima) : '—'}.
            Meta: ROI {x2(base.ref.meta.roi)} · CPA por comprador {brl(base.ref.meta.cpa)}. Empate: ROI 1,00 · CPA {brl(base.ref.eq.cpaEq)}.
          </p>
        </div>
      </div>
      <div className="grade g21">
        <div className="pilha">
          {grupos.map(({ g, itens }) => (
            <div key={g} className="card grupo-sinal">
              <div className="card-cab">
                <h2><span className={`chip ${GRAVIDADES[g].classe}`}><i className="ico">{GRAVIDADES[g].ico}</i> {GRAVIDADES[g].rotulo}</span> <span className="mut pequeno">{itens.length}</span></h2>
              </div>
              {itens.length ? itens.map((s) => (
                <div key={s.id} className="sinal">
                  <span className="chip">{s.area}</span>
                  <div>
                    <div className="o-que">{s.titulo}</div>
                    <div className="porque">{s.porque}</div>
                    <div className="acao"><b>O que fazer:</b> {s.acao}</div>
                  </div>
                  <div className="sinal-botoes">
                    {s.link && <Link href={s.link} className="b-lin mini botao">abrir</Link>}
                    <Link
                      className="b-lin mini botao"
                      title="Criar uma tarefa com este sinal e passar para alguém"
                      href={`/tarefas?nova=1&area=${encodeURIComponent(s.area === 'Criativo' ? 'Criativo' : s.area === 'Pagamento' || s.area === 'Funil' ? 'Página / funil' : 'Tráfego')}&prioridade=${s.gravidade === 'critico' ? 'urgente' : 'alta'}&titulo=${encodeURIComponent(s.titulo.slice(0, 190))}&descricao=${encodeURIComponent(`${s.porque}\n\nO que fazer: ${s.acao}`)}${s.link ? `&link=${encodeURIComponent(s.link)}` : ''}`}
                    >
                      virar tarefa
                    </Link>
                  </div>
                </div>
              )) : <p className="vazio">Nada aqui agora.</p>}
            </div>
          ))}
        </div>
        <div className="pilha">
          <div className="card">
            <h2 style={{ marginBottom: 10 }}>Rotina sugerida</h2>
            <table className="tabela"><tbody>
              {ROTINA.map((r) => <tr key={r.h}><td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{r.h}</td><td>{r.t}</td></tr>)}
            </tbody></table>
          </div>
          <div className="card pequeno">
            <h3>Como os sinais são calculados</h3>
            <p className="mut" style={{ marginTop: 0 }}>
              Stop-loss usa o gasto de hoje; escala, fadiga e “sangrando” usam os últimos 3 dias do criativo; funil compara 3 dias com os 7 anteriores.
              Os limites ficam em <Link href="/config">Metas</Link> e a explicação completa em <Link href="/metodo">Método</Link>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
