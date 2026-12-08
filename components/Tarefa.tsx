'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from './Auth';
import { Avatar } from './Moldura';
import { Modal, useToast } from './ui';
import { useBase } from '@/lib/dados';
import { situacaoPrazo, useComentarios, useTarefas } from '@/lib/tarefas';
import { fdc, hojeSP, relativo, somaDias } from '@/lib/format';
import { AREAS, PRIORIDADES, STATUS_TAREFA, type ItemChecklist, type Prioridade, type Tarefa } from '@/lib/types';

export const ROT_PRAZO: Record<string, string> = { atrasada: 'Atrasada', hoje: 'Hoje', semana: 'Esta semana', depois: 'Depois', sem: 'Sem prazo', feita: 'Feita' };

export function usePessoa() {
  const { pessoas } = useBase();
  return useMemo(() => {
    const m = new Map(pessoas.map((p) => [p.id, p.nome ?? '']));
    return (id: string | null | undefined) => (id ? m.get(id) ?? 'Alguém' : null);
  }, [pessoas]);
}

/** Texto curto do prazo ("hoje", "amanhã", "atrasada 3d", "12/12"). */
export function textoPrazo(t: Pick<Tarefa, 'prazo' | 'status'>) {
  if (!t.prazo) return null;
  const h = hojeSP();
  if (t.status !== 'feito' && t.prazo < h) {
    const d = Math.round((new Date(h).getTime() - new Date(t.prazo).getTime()) / 864e5);
    return `atrasada ${d}d`;
  }
  if (t.prazo === h) return 'hoje';
  if (t.prazo === somaDias(h, 1)) return 'amanhã';
  return fdc(t.prazo);
}

export function ChipPrazo({ t }: { t: Pick<Tarefa, 'prazo' | 'status'> }) {
  const tx = textoPrazo(t);
  if (!tx) return null;
  const s = situacaoPrazo(t);
  return <span className={`chip prazo-${s}`}>⏰ {tx}</span>;
}

export function Progresso({ lista }: { lista: ItemChecklist[] }) {
  if (!lista?.length) return null;
  const ok = lista.filter((x) => x.ok).length;
  return (
    <span className={`chip ${ok === lista.length ? 'ok' : ''}`} title="Checklist">
      ☑ {ok}/{lista.length}
    </span>
  );
}

/** Cartão compacto usado no quadro. */
export function CartaoTarefa({ t, onAbrir, mostrarProjeto }: { t: Tarefa; onAbrir: () => void; mostrarProjeto?: boolean }) {
  const nomeDe = usePessoa();
  const { projetos } = useBase();
  const resp = nomeDe(t.responsavel_id);
  return (
    <button type="button" className={`card-tarefa pri-${t.prioridade}`} onClick={onAbrir}>
      <span className="ct-titulo">{t.titulo}</span>
      <span className="ct-chips">
        {t.prioridade === 'urgente' || t.prioridade === 'alta' ? <span className={`chip pri-chip-${t.prioridade}`}>{PRIORIDADES[t.prioridade].rotulo}</span> : null}
        <span className="chip">{t.area}</span>
        {mostrarProjeto && t.projeto_id && <span className="chip">{projetos.find((p) => p.id === t.projeto_id)?.nome}</span>}
      </span>
      <span className="ct-pe">
        <ChipPrazo t={t} />
        <Progresso lista={t.checklist} />
        <span style={{ flex: 1 }} />
        {t.participantes.length > 0 && <span className="mut pequeno">+{t.participantes.length}</span>}
        {resp ? <Avatar nome={resp} tam={22} titulo={`Responsável: ${resp}`} /> : <span className="sem-resp" title="Sem responsável">?</span>}
      </span>
    </button>
  );
}

/* ===================== Janela da tarefa (criar / editar / conversar) ===================== */
export type Prefill = Partial<Tarefa> & { linkInicial?: string };

export function JanelaTarefa({ id, prefill, aberto, onFechar }: { id: string | null; prefill?: Prefill | null; aberto: boolean; onFechar: () => void }) {
  const { tarefas, salvar, apagar } = useTarefas();
  const base = useBase();
  const { session } = useAuth();
  const uid = session?.user?.id;
  const toast = useToast();
  const existente = id ? tarefas.find((t) => t.id === id) ?? null : null;
  const [f, setF] = useState<Partial<Tarefa>>({});
  const [novoItem, setNovoItem] = useState('');
  const [novoLink, setNovoLink] = useState({ titulo: '', url: '' });
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    if (existente) setF(existente);
    else {
      const { linkInicial, ...p } = prefill ?? {};
      setF({
        titulo: '', descricao: '', status: 'a_fazer', prioridade: 'media', area: 'Operação', projeto_id: base.projeto?.id ?? null,
        responsavel_id: uid ?? null, participantes: [], prazo: null, checklist: [],
        links: linkInicial ? [{ titulo: 'Origem', url: linkInicial }] : [], ...p,
      });
    }
    setNovoItem('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, id, existente?.atualizado_em]);

  if (id && !existente && aberto) {
    return (
      <Modal aberto titulo="Tarefa" onFechar={onFechar} largura={420}>
        <p className="mut">Essa tarefa não foi encontrada (pode ter sido apagada ou concluída há mais de 45 dias).</p>
      </Modal>
    );
  }

  /** Em tarefa existente, salva na hora; em tarefa nova, só guarda no formulário. */
  const mudar = async (campos: Partial<Tarefa>, agora = true) => {
    setF((x) => ({ ...x, ...campos }));
    if (existente && agora) {
      try {
        await salvar({ id: existente.id, ...campos });
      } catch (e: any) {
        toast(e.message, 'erro');
      }
    }
  };
  const textoSaiu = (k: 'titulo' | 'descricao') => {
    if (!existente) return;
    const v = (f[k] ?? '') as string;
    if (k === 'titulo' && v.trim().length < 2) return setF((x) => ({ ...x, titulo: existente.titulo }));
    if (v !== (existente[k] ?? '')) mudar({ [k]: v } as any);
  };

  const checklist = (f.checklist ?? []) as ItemChecklist[];
  const outros = base.pessoas;

  return (
    <Modal aberto={aberto} titulo={existente ? 'Tarefa' : 'Nova tarefa'} onFechar={onFechar} largura={existente ? 980 : 680}>
      <div className={existente ? 'tarefa-grade' : ''}>
        <form
          className="tarefa-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (existente) return;
            if (!f.titulo || f.titulo.trim().length < 2) return toast('Dê um título para a tarefa.', 'erro');
            setSalvando(true);
            try {
              await salvar({ ...f, titulo: f.titulo.trim() });
              toast(f.responsavel_id && f.responsavel_id !== uid ? 'Tarefa criada e responsável avisado.' : 'Tarefa criada.');
              onFechar();
            } catch (er: any) {
              toast(er.message, 'erro');
            }
            setSalvando(false);
          }}
        >
          <input
            className="tarefa-titulo"
            value={f.titulo ?? ''}
            placeholder="O que precisa ser feito?"
            maxLength={200}
            autoFocus={!existente}
            onChange={(e) => setF((x) => ({ ...x, titulo: e.target.value }))}
            onBlur={() => textoSaiu('titulo')}
          />
          <div className="fg3">
            <label className="campo">
              Etapa
              <select value={f.status ?? 'a_fazer'} onChange={(e) => mudar({ status: e.target.value as any })}>
                {STATUS_TAREFA.map((s) => <option key={s.k} value={s.k}>{s.rotulo}</option>)}
              </select>
            </label>
            <label className="campo">
              Prioridade
              <select value={f.prioridade ?? 'media'} onChange={(e) => mudar({ prioridade: e.target.value as Prioridade })}>
                {(Object.keys(PRIORIDADES) as Prioridade[]).map((p) => <option key={p} value={p}>{PRIORIDADES[p].rotulo}</option>)}
              </select>
            </label>
            <label className="campo">
              Prazo
              <input type="date" value={f.prazo ?? ''} onChange={(e) => mudar({ prazo: e.target.value || null })} />
            </label>
            <label className="campo">
              Responsável
              <select value={f.responsavel_id ?? ''} onChange={(e) => mudar({ responsavel_id: e.target.value || null })}>
                <option value="">Ninguém ainda</option>
                {outros.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.id === uid ? ' (você)' : ''}</option>)}
              </select>
            </label>
            <label className="campo">
              Área
              <select value={f.area ?? 'Operação'} onChange={(e) => mudar({ area: e.target.value })}>
                {[...new Set([...AREAS, f.area ?? 'Operação'])].map((a) => <option key={a}>{a}</option>)}
              </select>
            </label>
            <label className="campo">
              Projeto
              <select value={f.projeto_id ?? ''} onChange={(e) => mudar({ projeto_id: e.target.value || null })}>
                <option value="">Empresa (todos)</option>
                {base.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          </div>

          <div className="campo">
            Acompanham (recebem os avisos)
            <div className="pilulas">
              {outros.filter((p) => p.id !== f.responsavel_id).map((p) => {
                const on = (f.participantes ?? []).includes(p.id);
                return (
                  <button type="button" key={p.id} className={`pilula ${on ? 'on' : ''}`}
                    onClick={() => mudar({ participantes: on ? (f.participantes ?? []).filter((x) => x !== p.id) : [...(f.participantes ?? []), p.id] })}>
                    <Avatar nome={p.nome} tam={18} /> {p.nome}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="campo">
            Detalhes
            <textarea rows={4} value={f.descricao ?? ''} maxLength={5000} placeholder="Contexto, critério de pronto, números…"
              onChange={(e) => setF((x) => ({ ...x, descricao: e.target.value }))} onBlur={() => textoSaiu('descricao')} />
          </label>

          <div className="campo">
            Checklist {checklist.length > 0 && <Progresso lista={checklist} />}
            <div className="checklist">
              {checklist.map((it, i) => (
                <div key={i} className={`ck-item ${it.ok ? 'ok' : ''}`}>
                  <input type="checkbox" checked={it.ok} onChange={() => mudar({ checklist: checklist.map((x, j) => (j === i ? { ...x, ok: !x.ok } : x)) })} />
                  <span>{it.t}</span>
                  <button type="button" className="x pequeno" aria-label="Tirar item" onClick={() => mudar({ checklist: checklist.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <div className="ck-novo">
                <input value={novoItem} placeholder="Novo item e Enter" maxLength={200} onChange={(e) => setNovoItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!novoItem.trim()) return;
                      mudar({ checklist: [...checklist, { t: novoItem.trim(), ok: false }] });
                      setNovoItem('');
                    }
                  }} />
              </div>
            </div>
          </div>

          <div className="campo">
            Links
            <div className="links-tarefa">
              {(f.links ?? []).map((l, i) => (
                <div key={i} className="lk">
                  {l.url.startsWith('/') ? <Link href={l.url} onClick={onFechar}>{l.titulo || l.url}</Link> : <a href={l.url} target="_blank" rel="noreferrer">{l.titulo || l.url}</a>}
                  <button type="button" className="x pequeno" aria-label="Tirar link" onClick={() => mudar({ links: (f.links ?? []).filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <div className="lk-novo">
                <input placeholder="Nome (ex.: roteiro)" value={novoLink.titulo} maxLength={60} onChange={(e) => setNovoLink((x) => ({ ...x, titulo: e.target.value }))} />
                <input placeholder="https://…" value={novoLink.url} onChange={(e) => setNovoLink((x) => ({ ...x, url: e.target.value }))} />
                <button type="button" className="b-lin mini" disabled={!/^(https?:\/\/|\/)/.test(novoLink.url.trim())}
                  onClick={() => { mudar({ links: [...(f.links ?? []), { titulo: novoLink.titulo.trim(), url: novoLink.url.trim() }] }); setNovoLink({ titulo: '', url: '' }); }}>
                  Pôr
                </button>
              </div>
            </div>
          </div>

          {existente ? (
            <div className="rodape-modal" style={{ justifyContent: 'space-between' }}>
              <span className="mut pequeno">Criada por {existente.criado_por_nome ?? '—'} {relativo(existente.criado_em)} · as mudanças são salvas na hora</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="b-lin perigo mini" onClick={async () => {
                  if (!confirm('Apagar esta tarefa? Não dá para desfazer.')) return;
                  try { await apagar(existente.id); toast('Tarefa apagada.'); onFechar(); } catch (er: any) { toast(er.message, 'erro'); }
                }}>Apagar</button>
                {existente.status !== 'feito' && (
                  <button type="button" className="b-azul" onClick={() => { mudar({ status: 'feito' }); toast('Tarefa concluída. 🎉'); onFechar(); }}>Marcar como feita</button>
                )}
              </span>
            </div>
          ) : (
            <div className="rodape-modal">
              <button type="button" className="b-lin" onClick={onFechar}>Cancelar</button>
              <button className="b-azul" disabled={salvando}>{salvando ? 'Criando…' : 'Criar tarefa'}</button>
            </div>
          )}
        </form>
        {existente && <Conversa tarefa={existente} />}
      </div>
    </Modal>
  );
}

function Conversa({ tarefa }: { tarefa: Tarefa }) {
  const { lista, comentar, apagar } = useComentarios(tarefa.id);
  const { pessoas } = useBase();
  const { session } = useAuth();
  const uid = session?.user?.id;
  const toast = useToast();
  const [texto, setTexto] = useState('');
  const [avisar, setAvisar] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const envolvidos = new Set([tarefa.responsavel_id, tarefa.criado_por, ...tarefa.participantes]);
  return (
    <div className="conversa">
      <h3>Conversa e histórico</h3>
      <div className="conv-lista">
        {lista.length === 0 && <p className="mut pequeno">Ninguém comentou ainda.</p>}
        {lista.map((c) =>
          c.tipo === 'sistema' ? (
            <div key={c.id} className="conv-sis">
              {c.autor_nome ?? 'Sistema'} · {c.texto} · {relativo(c.criado_em)}
            </div>
          ) : (
            <div key={c.id} className={`conv-msg ${c.autor_id === uid ? 'minha' : ''}`}>
              <Avatar nome={c.autor_nome} tam={24} />
              <div>
                <div className="conv-cab">
                  <b>{c.autor_nome}</b> <span className="mut">{relativo(c.criado_em)}</span>
                  {c.autor_id === uid && <button className="link" onClick={() => apagar(c.id).catch((e) => toast(e.message, 'erro'))}>apagar</button>}
                </div>
                <div className="conv-txt">{c.texto}</div>
              </div>
            </div>
          ),
        )}
      </div>
      <form
        className="conv-nova"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!texto.trim()) return;
          setEnviando(true);
          try {
            await comentar(texto.trim(), avisar);
            setTexto('');
            setAvisar([]);
          } catch (er: any) {
            toast(er.message, 'erro');
          }
          setEnviando(false);
        }}
      >
        <textarea rows={3} value={texto} maxLength={3000} placeholder="Escreva um comentário, uma dúvida, um resultado…" onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement).requestSubmit(); }} />
        <div className="pilulas">
          <span className="mut pequeno">Chamar também:</span>
          {pessoas.filter((p) => p.id !== uid && !envolvidos.has(p.id)).map((p) => {
            const on = avisar.includes(p.id);
            return (
              <button type="button" key={p.id} className={`pilula ${on ? 'on' : ''}`} onClick={() => setAvisar((a) => (on ? a.filter((x) => x !== p.id) : [...a, p.id]))}>
                @{p.nome}
              </button>
            );
          })}
        </div>
        <span className="mut pequeno">Quem é responsável ou acompanha já recebe o aviso.</span>
        <button className="b-azul" disabled={enviando || !texto.trim()}>{enviando ? 'Enviando…' : 'Comentar'}</button>
      </form>
    </div>
  );
}

/** Filtra pelo projeto escolhido no menu (tarefas da empresa aparecem em todos). */
export function useTarefasDoProjeto() {
  const { tarefas } = useTarefas();
  const { projeto } = useBase();
  return useMemo(() => (projeto ? tarefas.filter((t) => !t.projeto_id || t.projeto_id === projeto.id) : tarefas), [tarefas, projeto]);
}

/** Abre a janela a partir do endereço (?t=id ou ?nova=1&titulo=…), vindo de avisos, sinais e esteira. */
export function useJanelaPelaUrl(caminho: string) {
  const params = useSearchParams();
  const router = useRouter();
  const [aberta, setAberta] = useState<{ id: string | null; prefill: Prefill | null } | null>(null);
  useEffect(() => {
    const t = params.get('t');
    if (t) setAberta({ id: t, prefill: null });
    else if (params.get('nova')) {
      const pr: Prefill = {};
      for (const k of ['titulo', 'descricao', 'area', 'prioridade'] as const) if (params.get(k)) (pr as any)[k] = params.get(k);
      if (params.get('projeto')) pr.projeto_id = params.get('projeto');
      if (params.get('link')) pr.linkInicial = params.get('link')!;
      setAberta({ id: null, prefill: pr });
    }
  }, [params]);
  const fechar = () => {
    setAberta(null);
    if (params.get('t') || params.get('nova')) router.replace(caminho, { scroll: false });
  };
  return { aberta, setAberta, fechar };
}

