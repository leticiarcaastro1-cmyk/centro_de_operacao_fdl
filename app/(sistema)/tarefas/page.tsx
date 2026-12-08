'use client';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { Avatar } from '@/components/Moldura';
import { CartaoTarefa, ChipPrazo, JanelaTarefa, Progresso, useJanelaPelaUrl, usePessoa, useTarefasDoProjeto } from '@/components/Tarefa';
import { useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { situacaoPrazo, useTarefas } from '@/lib/tarefas';
import { AREAS, PRIORIDADES, STATUS_TAREFA, type StatusTarefa, type Tarefa } from '@/lib/types';
import { normaliza } from '@/lib/format';

export default function Quadro() {
  const { carregando, mover, modelos, usarModelo, tarefas: todas } = useTarefas();
  const tarefas = useTarefasDoProjeto();
  const base = useBase();
  const { session } = useAuth();
  const uid = session?.user?.id ?? '';
  const nomeDe = usePessoa();
  const toast = useToast();
  const { aberta, setAberta, fechar } = useJanelaPelaUrl('/tarefas');
  const [vista, setVista] = useState<'quadro' | 'lista'>('quadro');
  const [quem, setQuem] = useState('');
  const [area, setArea] = useState('');
  const [busca, setBusca] = useState('');
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<{ status: StatusTarefa; antes: string | null } | null>(null);
  const [verFeitas, setVerFeitas] = useState(false);

  useEffect(() => {
    try { const v = localStorage.getItem('tarefas-vista'); if (v === 'lista' || v === 'quadro') setVista(v); } catch {}
  }, []);

  const filtradas = useMemo(() => {
    const b = normaliza(busca);
    return tarefas.filter(
      (t) =>
        (!quem || (quem === 'eu' ? t.responsavel_id === uid || t.participantes.includes(uid) : quem === 'sem' ? !t.responsavel_id : t.responsavel_id === quem)) &&
        (!area || t.area === area) &&
        (!b || normaliza(t.titulo + ' ' + (t.descricao ?? '')).includes(b)),
    );
  }, [tarefas, quem, area, busca, uid]);

  const colunas = useMemo(
    () =>
      STATUS_TAREFA.map((s) => {
        let itens = filtradas.filter((t) => t.status === s.k);
        if (s.k === 'feito') itens = itens.sort((a, b) => (b.concluido_em ?? '').localeCompare(a.concluido_em ?? ''));
        else itens = itens.sort((a, b) => a.ordem - b.ordem);
        return { ...s, itens };
      }),
    [filtradas],
  );

  // Carga da equipe: tarefas abertas e atrasadas por pessoa
  const carga = useMemo(() => {
    const m = new Map<string, { abertas: number; atrasadas: number; hoje: number }>();
    for (const t of tarefas) {
      if (t.status === 'feito' || !t.responsavel_id) continue;
      const c = m.get(t.responsavel_id) ?? { abertas: 0, atrasadas: 0, hoje: 0 };
      c.abertas++;
      const s = situacaoPrazo(t);
      if (s === 'atrasada') c.atrasadas++;
      if (s === 'hoje') c.hoje++;
      m.set(t.responsavel_id, c);
    }
    return [...m.entries()].sort((a, b) => b[1].abertas - a[1].abertas);
  }, [tarefas]);
  const semDono = tarefas.filter((t) => t.status !== 'feito' && !t.responsavel_id).length;

  const soltar = async (status: StatusTarefa, antes: string | null) => {
    const id = arrastando;
    setArrastando(null);
    setAlvo(null);
    if (!id) return;
    const t = todas.find((x) => x.id === id);
    if (!t) return;
    const lista = todas.filter((x) => x.status === status && x.id !== id).sort((a, b) => a.ordem - b.ordem);
    const i = antes ? lista.findIndex((x) => x.id === antes) : lista.length;
    const ant = lista[i - 1]?.ordem, prox = lista[i]?.ordem;
    const ordem = ant == null && prox == null ? Date.now() / 1000 : ant == null ? prox! - 1000 : prox == null ? ant + 1000 : (ant + prox) / 2;
    if (t.status === status && t.ordem === ordem) return;
    try {
      await mover(id, status, ordem);
      if (t.status !== status && status === 'feito') toast('Feito! 🎉');
    } catch (e: any) {
      toast(e.message, 'erro');
    }
  };

  const trocarVista = (v: 'quadro' | 'lista') => {
    setVista(v);
    try { localStorage.setItem('tarefas-vista', v); } catch {}
  };

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Tarefas da operação</h1>
          <p className="sub-pagina">
            Arraste os cartões entre as colunas. Quem é responsável ou acompanha recebe aviso no sino a cada mudança e comentário.
            {base.projeto && <> Mostrando {base.projeto.nome} + tarefas da empresa.</>}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value=""
            style={{ width: 'auto' }}
            onChange={async (e) => {
              const m = modelos.find((x) => x.id === e.target.value);
              if (!m) return;
              try {
                const t = await usarModelo(m, base.projeto && !m.projeto_id ? { projeto_id: base.projeto.id } : undefined);
                toast(`Tarefa criada a partir de “${m.nome}”.`);
                setAberta({ id: t.id, prefill: null });
              } catch (er: any) {
                toast(er.message, 'erro');
              }
            }}
          >
            <option value="">Usar um modelo…</option>
            {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <button className="b-azul" onClick={() => setAberta({ id: null, prefill: null })}>+ Nova tarefa</button>
        </div>
      </div>

      <div className="carga">
        {carga.map(([id, c]) => (
          <button key={id} className={`carga-pessoa ${quem === id ? 'on' : ''}`} onClick={() => setQuem(quem === id ? '' : id)} title="Filtrar por esta pessoa">
            <Avatar nome={nomeDe(id)} tam={28} />
            <span>
              <b>{nomeDe(id)}</b>
              <small>
                {c.abertas} aberta{c.abertas === 1 ? '' : 's'}
                {c.hoje > 0 && <> · <span className="txt-ambar">{c.hoje} hoje</span></>}
                {c.atrasadas > 0 && <> · <span className="txt-verm">{c.atrasadas} atrasada{c.atrasadas === 1 ? '' : 's'}</span></>}
              </small>
            </span>
          </button>
        ))}
        {semDono > 0 && (
          <button className={`carga-pessoa ${quem === 'sem' ? 'on' : ''}`} onClick={() => setQuem(quem === 'sem' ? '' : 'sem')}>
            <span className="sem-resp grande-resp">?</span>
            <span><b>Sem responsável</b><small>{semDono} para distribuir</small></span>
          </button>
        )}
      </div>

      <div className="barra">
        <div className="seg">
          <button className={vista === 'quadro' ? 'on' : ''} onClick={() => trocarVista('quadro')}>Quadro</button>
          <button className={vista === 'lista' ? 'on' : ''} onClick={() => trocarVista('lista')}>Lista</button>
        </div>
        <input className="busca" placeholder="Buscar tarefa…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={quem} onChange={(e) => setQuem(e.target.value)}>
          <option value="">Todas as pessoas</option>
          <option value="eu">Comigo</option>
          <option value="sem">Sem responsável</option>
          {base.pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">Todas as áreas</option>
          {AREAS.map((a) => <option key={a}>{a}</option>)}
        </select>
      </div>

      {carregando ? (
        <p className="mut">Carregando tarefas…</p>
      ) : vista === 'quadro' ? (
        <div className="kanban">
          {colunas.map((c) => {
            const vis = c.k === 'feito' && !verFeitas ? c.itens.slice(0, 8) : c.itens;
            return (
              <div
                key={c.k}
                className={`kb-col ${alvo?.status === c.k ? 'alvo' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (alvo?.status !== c.k || alvo.antes !== null) setAlvo({ status: c.k, antes: null });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  soltar(c.k, alvo?.status === c.k ? alvo.antes : null);
                }}
              >
                <div className="kb-cab">
                  <b>{c.rotulo}</b> <span className="mut">{c.itens.length}</span>
                </div>
                <div className="kb-lista">
                  {vis.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      className={`kb-item ${arrastando === t.id ? 'arrastando' : ''} ${alvo?.antes === t.id ? 'antes' : ''}`}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', t.id);
                        setArrastando(t.id);
                      }}
                      onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (alvo?.antes !== t.id) setAlvo({ status: c.k, antes: t.id });
                      }}
                    >
                      <CartaoTarefa t={t} mostrarProjeto={!base.projeto} onAbrir={() => setAberta({ id: t.id, prefill: null })} />
                    </div>
                  ))}
                  {c.itens.length === 0 && <p className="kb-vazio">{c.k === 'a_fazer' ? 'Nada na fila.' : 'Arraste para cá.'}</p>}
                  {c.k === 'feito' && c.itens.length > 8 && (
                    <button className="link" onClick={() => setVerFeitas((v) => !v)}>{verFeitas ? 'Mostrar menos' : `Ver todas (${c.itens.length})`}</button>
                  )}
                </div>
                {c.k === 'a_fazer' && (
                  <button className="kb-add" onClick={() => setAberta({ id: null, prefill: { status: 'a_fazer' } })}>+ Adicionar</button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <Lista tarefas={filtradas} abrir={(id) => setAberta({ id, prefill: null })} />
      )}

      <JanelaTarefa aberto={!!aberta} id={aberta?.id ?? null} prefill={aberta?.prefill} onFechar={fechar} />
    </>
  );
}

function Lista({ tarefas, abrir }: { tarefas: Tarefa[]; abrir: (id: string) => void }) {
  const nomeDe = usePessoa();
  const { projetos } = useBase();
  const ordemStatus = Object.fromEntries(STATUS_TAREFA.map((s, i) => [s.k, i]));
  const L = [...tarefas].sort(
    (a, b) =>
      ordemStatus[a.status] - ordemStatus[b.status] ||
      (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') ||
      PRIORIDADES[a.prioridade].ordem - PRIORIDADES[b.prioridade].ordem,
  );
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="tabela">
        <thead>
          <tr>
            <th>Tarefa</th><th>Etapa</th><th>Prioridade</th><th>Responsável</th><th>Prazo</th><th>Checklist</th><th>Área</th><th>Projeto</th>
          </tr>
        </thead>
        <tbody>
          {L.map((t) => (
            <tr key={t.id} className="clicavel" onClick={() => abrir(t.id)}>
              <td style={{ fontWeight: 600 }}>{t.titulo}</td>
              <td>{STATUS_TAREFA.find((s) => s.k === t.status)?.rotulo}</td>
              <td><span className={`chip pri-chip-${t.prioridade}`}>{PRIORIDADES[t.prioridade].rotulo}</span></td>
              <td>{nomeDe(t.responsavel_id) ?? <span className="mut">—</span>}</td>
              <td><ChipPrazo t={t} /></td>
              <td><Progresso lista={t.checklist} /></td>
              <td>{t.area}</td>
              <td>{t.projeto_id ? projetos.find((p) => p.id === t.projeto_id)?.nome : <span className="mut">Empresa</span>}</td>
            </tr>
          ))}
          {L.length === 0 && <tr><td colSpan={8} className="mut">Nenhuma tarefa com esses filtros.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
