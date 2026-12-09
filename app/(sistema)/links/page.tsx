'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { Modal, useToast } from '@/components/ui';
import { Icone } from '@/components/Icones';
import { sb } from '@/lib/supabase';
import { nomeCanal } from '@/lib/acessos';
import { fd, normaliza, relativo } from '@/lib/format';

type Etiqueta = { id: string; nome: string; ordem: number };
type LinkUtil = { id: string; titulo: string; url: string; observacao: string | null; etiquetas: string[]; autor_id: string | null; autor_nome: string | null; criado_em: string; atualizado_em: string };
type Rascunho = { id?: string; titulo: string; url: string; observacao: string; etiquetas: string[] };

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};
const idYoutube = (u: string) => {
  try {
    const x = new URL(u);
    const h = x.hostname.replace(/^www\.|^m\./, '');
    if (h === 'youtu.be') return x.pathname.slice(1).split('/')[0] || null;
    if (h.endsWith('youtube.com')) {
      if (x.searchParams.get('v')) return x.searchParams.get('v');
      const m = x.pathname.match(/^\/(shorts|embed|live)\/([^/?]+)/);
      if (m) return m[2];
    }
  } catch {}
  return null;
};
const comProtocolo = (u: string) => (/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);

function Capa({ url }: { url: string }) {
  const yt = idYoutube(url);
  const [falhou, setFalhou] = useState(false);
  if (yt && !falhou)
    return (
      <div className="lu-capa video">
        <img src={`https://i.ytimg.com/vi/${yt}/mqdefault.jpg`} alt="" loading="lazy" onError={() => setFalhou(true)} />
        <span className="lu-play" aria-hidden>▶</span>
      </div>
    );
  return (
    <div className="lu-capa site">
      {!falhou ? (
        <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host(url))}&sz=64`} alt="" loading="lazy" onError={() => setFalhou(true)} />
      ) : (
        <Icone nome="links" tam={26} />
      )}
      <span>{host(url)}</span>
    </div>
  );
}

export default function LinksUteis() {
  const { session, admin } = useAuth();
  const uid = session?.user?.id;
  const toast = useToast();
  const [links, setLinks] = useState<LinkUtil[]>([]);
  const [etqs, setEtqs] = useState<Etiqueta[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [aba, setAba] = useState<string>('todos');
  const [busca, setBusca] = useState('');
  const [rasc, setRasc] = useState<Rascunho | null>(null);
  const [gerir, setGerir] = useState(false);
  const [novaEtq, setNovaEtq] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [l, e] = await Promise.all([
      sb().from('links_uteis').select('*').order('criado_em', { ascending: false }).limit(1000),
      sb().from('link_etiquetas').select('*').order('ordem').order('nome'),
    ]);
    if (l.error) toast(l.error.message, 'erro');
    setLinks((l.data ?? []) as LinkUtil[]);
    setEtqs((e.data ?? []) as Etiqueta[]);
    setCarregado(true);
  }, [toast]);

  useEffect(() => {
    carregar();
    const c = sb();
    const ch = c
      .channel(nomeCanal('links'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'links_uteis' }, () => carregar())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'link_etiquetas' }, () => carregar())
      .subscribe();
    return () => {
      c.removeChannel(ch);
    };
  }, [carregar]);

  useEffect(() => {
    if (aba !== 'todos' && aba !== 'sem' && !etqs.some((e) => e.id === aba)) setAba('todos');
  }, [etqs, aba]);

  const nomeEtq = useMemo(() => new Map(etqs.map((e) => [e.id, e.nome])), [etqs]);
  const conta = (id: string) => links.filter((l) => l.etiquetas.includes(id)).length;
  const semEtq = links.filter((l) => !l.etiquetas.some((id) => nomeEtq.has(id))).length;
  const b = normaliza(busca);
  const visiveis = links.filter(
    (l) =>
      (aba === 'todos' || (aba === 'sem' ? !l.etiquetas.some((id) => nomeEtq.has(id)) : l.etiquetas.includes(aba))) &&
      (!b || normaliza([l.titulo, l.url, l.observacao, l.autor_nome, ...l.etiquetas.map((id) => nomeEtq.get(id) ?? '')].join(' ')).includes(b)),
  );
  const podeEditar = (l: LinkUtil) => admin || l.autor_id === uid;

  async function criarEtiqueta(nome: string) {
    const n = nome.trim();
    if (!n) return null;
    const existe = etqs.find((e) => normaliza(e.nome) === normaliza(n));
    if (existe) return existe;
    const { data, error } = await sb().from('link_etiquetas').insert({ nome: n, ordem: etqs.length }).select().single();
    if (error) {
      toast(error.message, 'erro');
      return null;
    }
    setEtqs((x) => [...x, data as Etiqueta]);
    return data as Etiqueta;
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!rasc) return;
    const url = comProtocolo(rasc.url);
    try {
      new URL(url);
    } catch {
      toast('Esse endereço não parece um link válido.', 'erro');
      return;
    }
    const linha = { titulo: rasc.titulo.trim() || host(url), url, observacao: rasc.observacao.trim() || null, etiquetas: rasc.etiquetas };
    setSalvando(true);
    const r = rasc.id ? await sb().from('links_uteis').update(linha).eq('id', rasc.id) : await sb().from('links_uteis').insert(linha);
    setSalvando(false);
    if (r.error) return toast(r.error.message, 'erro');
    toast(rasc.id ? 'Link atualizado.' : 'Link adicionado.');
    setRasc(null);
    carregar();
  }

  async function apagar(l: LinkUtil) {
    if (!confirm(`Apagar o link "${l.titulo}"?`)) return;
    const { error } = await sb().from('links_uteis').delete().eq('id', l.id);
    if (error) return toast(error.message, 'erro');
    toast('Link apagado.');
    setRasc(null);
    carregar();
  }

  async function renomear(et: Etiqueta, nome: string) {
    const n = nome.trim();
    if (!n || n === et.nome) return;
    const { error } = await sb().from('link_etiquetas').update({ nome: n }).eq('id', et.id);
    if (error) return toast(error.message, 'erro');
    carregar();
  }
  async function apagarEtq(et: Etiqueta) {
    if (!confirm(`Apagar a etiqueta "${et.nome}"? Os links continuam salvos, só perdem essa etiqueta.`)) return;
    const { error } = await sb().from('link_etiquetas').delete().eq('id', et.id);
    if (error) return toast(error.message, 'erro');
    carregar();
  }

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Links úteis</h1>
          <p className="sub-pagina">Referências da equipe num lugar só: vídeos, sites, ofertas e o que mais valer guardar. Organize com etiquetas.</p>
        </div>
        <div className="acoes-cab">
          <button className="b-lin" onClick={() => setGerir(true)}>
            <Icone nome="etiqueta" tam={16} /> Etiquetas
          </button>
          <button className="b-azul" onClick={() => setRasc({ titulo: '', url: '', observacao: '', etiquetas: aba !== 'todos' && aba !== 'sem' ? [aba] : [] })}>
            <Icone nome="mais" tam={16} /> Adicionar link
          </button>
        </div>
      </div>

      <div className="lu-filtros">
        <div className="lu-abas" role="tablist">
          <button role="tab" aria-selected={aba === 'todos'} className={aba === 'todos' ? 'on' : ''} onClick={() => setAba('todos')}>
            Todos <span>{links.length}</span>
          </button>
          {etqs.map((e) => (
            <button key={e.id} role="tab" aria-selected={aba === e.id} className={aba === e.id ? 'on' : ''} onClick={() => setAba(e.id)}>
              {e.nome} <span>{conta(e.id)}</span>
            </button>
          ))}
          {semEtq > 0 && etqs.length > 0 && (
            <button role="tab" aria-selected={aba === 'sem'} className={aba === 'sem' ? 'on' : ''} onClick={() => setAba('sem')}>
              Sem etiqueta <span>{semEtq}</span>
            </button>
          )}
        </div>
        <label className="lu-busca">
          <Icone nome="busca" tam={16} />
          <input placeholder="Buscar por título, observação ou site" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
      </div>

      {carregado && links.length === 0 ? (
        <div className="card lu-vazio">
          <span className="lu-vazio-ico"><Icone nome="links" tam={28} /></span>
          <h2>Comece a guardar referências</h2>
          <p className="mut">Um vídeo com gancho bom, a página de uma oferta concorrente, um site que vale estudar. Tudo fica aqui para a equipe.</p>
          <button className="b-azul" onClick={() => setRasc({ titulo: '', url: '', observacao: '', etiquetas: [] })}>
            <Icone nome="mais" tam={16} /> Adicionar o primeiro link
          </button>
        </div>
      ) : carregado && visiveis.length === 0 ? (
        <p className="vazio">Nenhum link encontrado {busca ? 'com essa busca' : 'nesta etiqueta'}.</p>
      ) : (
        <div className="lu-grade">
          {visiveis.map((l) => (
            <article key={l.id} className="lu-card">
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="lu-abrir" title={l.url}>
                <Capa url={l.url} />
              </a>
              <div className="lu-corpo">
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="lu-titulo" title={l.url}>
                  {l.titulo}
                  <Icone nome="externo" tam={14} />
                </a>
                <span className="lu-host">{host(l.url)}</span>
                {l.observacao && <p className="lu-obs">{l.observacao}</p>}
                {l.etiquetas.some((id) => nomeEtq.has(id)) && (
                  <div className="lu-etqs">
                    {l.etiquetas
                      .filter((id) => nomeEtq.has(id))
                      .map((id) => (
                        <button key={id} className="chip" onClick={() => setAba(id)}>
                          {nomeEtq.get(id)}
                        </button>
                      ))}
                  </div>
                )}
                <div className="lu-pe">
                  <span title={fd(l.criado_em)}>
                    {l.autor_nome ?? 'Alguém da equipe'} · {relativo(l.criado_em)}
                  </span>
                  {podeEditar(l) && (
                    <button className="lu-editar" onClick={() => setRasc({ id: l.id, titulo: l.titulo, url: l.url, observacao: l.observacao ?? '', etiquetas: l.etiquetas.filter((id) => nomeEtq.has(id)) })} aria-label={`Editar ${l.titulo}`}>
                      <Icone nome="editar" tam={15} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal aberto={!!rasc} titulo={rasc?.id ? 'Editar link' : 'Adicionar link'} onFechar={() => setRasc(null)} largura={520}>
        {rasc && (
          <form onSubmit={salvar}>
            <label className="campo">
              Link
              <input value={rasc.url} onChange={(e) => setRasc({ ...rasc, url: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" required autoFocus={!rasc.id} />
            </label>
            <label className="campo">
              Título
              <input value={rasc.titulo} onChange={(e) => setRasc({ ...rasc, titulo: e.target.value })} maxLength={160} placeholder={rasc.url ? host(comProtocolo(rasc.url)) : 'Ex.: Anúncio da concorrente com gancho de pergunta'} />
            </label>
            <label className="campo">
              Observação
              <textarea rows={3} maxLength={1000} value={rasc.observacao} onChange={(e) => setRasc({ ...rasc, observacao: e.target.value })} placeholder="Por que vale guardar? Ex.: gancho forte nos 3 primeiros segundos." />
            </label>
            <div className="campo">
              Etiquetas
              <div className="pilulas">
                {etqs.map((et) => {
                  const on = rasc.etiquetas.includes(et.id);
                  return (
                    <button type="button" key={et.id} className={`pilula sem-av ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setRasc({ ...rasc, etiquetas: on ? rasc.etiquetas.filter((x) => x !== et.id) : [...rasc.etiquetas, et.id] })}>
                      {on && <Icone nome="check" tam={13} />} {et.nome}
                    </button>
                  );
                })}
                <NovaEtiquetaInline
                  onCriar={async (n) => {
                    const et = await criarEtiqueta(n);
                    if (et) setRasc((r) => (r ? { ...r, etiquetas: [...new Set([...r.etiquetas, et.id])] } : r));
                  }}
                />
              </div>
            </div>
            <div className="rodape-modal entre">
              {rasc.id ? (
                <button type="button" className="b-lin perigo" onClick={() => { const l = links.find((x) => x.id === rasc.id); if (l) apagar(l); }}>Apagar</button>
              ) : (
                <span />
              )}
              <span style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="b-lin" onClick={() => setRasc(null)}>Cancelar</button>
                <button className="b-azul" disabled={salvando || !rasc.url.trim()}>{salvando ? 'Salvando…' : 'Salvar'}</button>
              </span>
            </div>
          </form>
        )}
      </Modal>

      <Modal aberto={gerir} titulo="Etiquetas" onFechar={() => setGerir(false)} largura={460}>
        <div className="etq-lista">
          <p className="mut pequeno" style={{ margin: 0 }}>Cada etiqueta vira uma aba no topo dos Links úteis. Clique no nome para renomear.</p>
          {etqs.length === 0 && <p className="vazio">Nenhuma etiqueta ainda.</p>}
          {etqs.map((et) => (
            <div key={et.id} className="etq-linha">
              <Icone nome="etiqueta" tam={16} />
              <input defaultValue={et.nome} maxLength={40} onBlur={(e) => renomear(et, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label={`Nome da etiqueta ${et.nome}`} />
              <span className="mut pequeno">{conta(et.id)} links</span>
              <button className="x" onClick={() => apagarEtq(et)} aria-label={`Apagar etiqueta ${et.nome}`}>×</button>
            </div>
          ))}
          <form
            className="etq-nova"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await criarEtiqueta(novaEtq)) setNovaEtq('');
            }}
          >
            <input value={novaEtq} onChange={(e) => setNovaEtq(e.target.value)} maxLength={40} placeholder="Nova etiqueta, ex.: Ofertas" />
            <button className="b-azul" disabled={!novaEtq.trim()}>Criar</button>
          </form>
        </div>
      </Modal>
    </>
  );
}

function NovaEtiquetaInline({ onCriar }: { onCriar: (nome: string) => Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  if (!aberto)
    return (
      <button type="button" className="pilula sem-av tracejada" onClick={() => setAberto(true)}>
        <Icone nome="mais" tam={13} /> Nova etiqueta
      </button>
    );
  return (
    <span className="etq-inline">
      <input
        autoFocus
        value={nome}
        maxLength={40}
        placeholder="Nome da etiqueta"
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (nome.trim()) await onCriar(nome);
            setNome('');
            setAberto(false);
          }
          if (e.key === 'Escape') setAberto(false);
        }}
      />
      <button
        type="button"
        className="b-lin mini"
        onClick={async () => {
          if (nome.trim()) await onCriar(nome);
          setNome('');
          setAberto(false);
        }}
      >
        Criar
      </button>
    </span>
  );
}
