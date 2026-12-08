'use client';
import { useMemo } from 'react';
import { useAuth } from '@/components/Auth';
import { Avatar } from '@/components/Moldura';
import { ChipPrazo, JanelaTarefa, Progresso, ROT_PRAZO, useJanelaPelaUrl, usePessoa, useTarefasDoProjeto } from '@/components/Tarefa';
import { useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { situacaoPrazo, useTarefas } from '@/lib/tarefas';
import { PRIORIDADES, STATUS_TAREFA, type Tarefa } from '@/lib/types';
import { hojeSP, relativo } from '@/lib/format';

const ORDEM_GRUPOS = ['atrasada', 'hoje', 'semana', 'depois', 'sem'] as const;

export default function Minhas() {
  const tarefas = useTarefasDoProjeto();
  const { salvar } = useTarefas();
  const { session, nome } = useAuth();
  const uid = session?.user?.id ?? '';
  const nomeDe = usePessoa();
  const toast = useToast();
  const { aberta, setAberta, fechar } = useJanelaPelaUrl('/tarefas/minhas');
  const base = useBase();

  const minhas = tarefas.filter((t) => t.status !== 'feito' && t.responsavel_id === uid);
  const acompanho = tarefas.filter((t) => t.status !== 'feito' && t.responsavel_id !== uid && t.participantes.includes(uid));
  const pedi = tarefas.filter((t) => t.status !== 'feito' && t.criado_por === uid && t.responsavel_id && t.responsavel_id !== uid);
  const feitasHoje = tarefas.filter((t) => t.status === 'feito' && t.responsavel_id === uid && !!t.concluido_em && new Date(t.concluido_em).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) === hojeSP());

  const grupos = useMemo(() => {
    const g = new Map<string, Tarefa[]>();
    for (const t of minhas) {
      const s = situacaoPrazo(t);
      g.set(s, [...(g.get(s) ?? []), t]);
    }
    for (const l of g.values()) l.sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? '') || PRIORIDADES[a.prioridade].ordem - PRIORIDADES[b.prioridade].ordem);
    return ORDEM_GRUPOS.filter((k) => g.get(k)?.length).map((k) => ({ k, itens: g.get(k)! }));
  }, [minhas]);

  const concluir = async (t: Tarefa) => {
    try {
      await salvar({ id: t.id, status: 'feito' });
      toast(`“${t.titulo}” feita. 🎉`);
    } catch (e: any) {
      toast(e.message, 'erro');
    }
  };

  const Linha = ({ t, comCheck = true, quem }: { t: Tarefa; comCheck?: boolean; quem?: string | null }) => (
    <div className="minha-linha">
      {comCheck ? (
        <input type="checkbox" aria-label="Marcar como feita" title="Marcar como feita" onChange={() => concluir(t)} />
      ) : (
        <Avatar nome={quem} tam={22} />
      )}
      <button className="minha-tit" onClick={() => setAberta({ id: t.id, prefill: null })}>
        <span>{t.titulo}</span>
        <span className="ct-chips">
          {(t.prioridade === 'urgente' || t.prioridade === 'alta') && <span className={`chip pri-chip-${t.prioridade}`}>{PRIORIDADES[t.prioridade].rotulo}</span>}
          <span className="chip">{STATUS_TAREFA.find((s) => s.k === t.status)?.rotulo}</span>
          <ChipPrazo t={t} />
          <Progresso lista={t.checklist} />
          {!base.projeto && t.projeto_id && <span className="chip">{base.projetos.find((p) => p.id === t.projeto_id)?.nome}</span>}
          {quem && <span className="mut pequeno">com {quem}</span>}
        </span>
      </button>
    </div>
  );

  const atrasadas = grupos.find((g) => g.k === 'atrasada')?.itens.length ?? 0;
  const hoje = grupos.find((g) => g.k === 'hoje')?.itens.length ?? 0;

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Minhas tarefas</h1>
          <p className="sub-pagina">
            {nome}, você tem {minhas.length} tarefa{minhas.length === 1 ? '' : 's'} aberta{minhas.length === 1 ? '' : 's'}
            {hoje ? `, ${hoje} para hoje` : ''}
            {atrasadas ? ` e ${atrasadas} atrasada${atrasadas === 1 ? '' : 's'}` : ''}.
            {feitasHoje.length > 0 && ` Já concluiu ${feitasHoje.length} hoje.`}
          </p>
        </div>
        <button className="b-azul" onClick={() => setAberta({ id: null, prefill: { responsavel_id: uid } })}>+ Nova tarefa</button>
      </div>

      <div className="grade g21">
        <div className="pilha">
          {grupos.length === 0 && (
            <div className="card">
              <p className="mut">Nada com você agora. Bom momento para olhar o Quadro ou os Sinais do dia.</p>
            </div>
          )}
          {grupos.map((g) => (
            <div key={g.k} className={`card grupo-minhas g-${g.k}`}>
              <div className="card-cab">
                <h2>{ROT_PRAZO[g.k]}</h2>
                <span className="mut pequeno">{g.itens.length}</span>
              </div>
              {g.itens.map((t) => <Linha key={t.id} t={t} />)}
            </div>
          ))}
        </div>
        <div className="pilha">
          <div className="card">
            <div className="card-cab"><h2>Pedi para outras pessoas</h2><span className="mut pequeno">{pedi.length}</span></div>
            {pedi.length ? pedi.map((t) => <Linha key={t.id} t={t} comCheck={false} quem={nomeDe(t.responsavel_id)} />) : <p className="mut pequeno">Nenhuma tarefa sua com outra pessoa.</p>}
          </div>
          <div className="card">
            <div className="card-cab"><h2>Acompanho</h2><span className="mut pequeno">{acompanho.length}</span></div>
            {acompanho.length ? acompanho.map((t) => <Linha key={t.id} t={t} comCheck={false} quem={nomeDe(t.responsavel_id)} />) : <p className="mut pequeno">Você não está acompanhando nenhuma tarefa.</p>}
          </div>
          {feitasHoje.length > 0 && (
            <div className="card">
              <div className="card-cab"><h2>Feitas hoje</h2></div>
              {feitasHoje.map((t) => (
                <div key={t.id} className="minha-linha feita">
                  <span>✓</span>
                  <button className="minha-tit" onClick={() => setAberta({ id: t.id, prefill: null })}>
                    <span>{t.titulo}</span>
                    <span className="mut pequeno">{relativo(t.concluido_em!)}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <JanelaTarefa aberto={!!aberta} id={aberta?.id ?? null} prefill={aberta?.prefill} onFechar={fechar} />
    </>
  );
}
