'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './Auth';
import { Modal, useToast } from './ui';
import { BotaoTema } from './Tema';
import { Icone, Logo } from './Icones';
import { useSolicitacoes } from '@/lib/acessos';
import { useBase, useNovidadesEsteira, useUltimaAtualizacao } from '@/lib/dados';
import { calcularSinais } from '@/lib/sinais';
import { situacaoPrazo, useNotificacoes, useTarefas } from '@/lib/tarefas';
import { relativo } from '@/lib/format';
import type { Notificacao } from '@/lib/types';

/* ---------- Avatar com iniciais ---------- */
export function Avatar({ nome, tam = 24, titulo }: { nome: string | null | undefined; tam?: number; titulo?: string }) {
  const n = (nome || '?').trim();
  const ini = n.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
  let h = 0;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span className="avatar" title={titulo ?? n} style={{ width: tam, height: tam, fontSize: tam * 0.42, ['--h' as any]: h }}>
      {ini}
    </span>
  );
}

type Badge = { n: number; cls?: string; t?: string } | null;
type Aba = { href: string; rotulo: string; icone?: string; ativoEm?: string[]; badge?: Badge; admin?: boolean };
type Secao = { nome: string; icone: string; abas: Aba[] };

/* ---------- Seletor de projeto (setinha no nome) ---------- */
function SeletorProjeto() {
  const { projetos, projeto, escolherProjeto } = useBase();
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, []);
  const opcoes = [{ id: null as string | null, nome: 'Geral', sub: 'todos os projetos somados' }, ...projetos.map((p) => ({ id: p.id as string | null, nome: p.nome, sub: 'só este projeto' }))];
  return (
    <div className="seletor-proj" ref={ref}>
      <button type="button" className="sp-botao" onClick={() => setAberto((a) => !a)} aria-expanded={aberto} aria-haspopup="listbox">
        <span className="sp-marca">
          <Logo tam={34} />
          <span className="sp-nome">
            Central
            <b>Millenium</b>
          </span>
        </span>
        <span className="sp-proj">
          {projeto ? projeto.nome : 'Geral · todos os projetos'} <Icone nome="seta" tam={13} />
        </span>
      </button>
      {aberto && (
        <div className="sp-menu" role="listbox">
          {opcoes.map((o) => (
            <button
              key={o.id ?? 'geral'}
              role="option"
              aria-selected={(projeto?.id ?? null) === o.id}
              className={(projeto?.id ?? null) === o.id ? 'on' : ''}
              onClick={() => {
                escolherProjeto(o.id);
                setAberto(false);
              }}
            >
              <b>{o.nome}</b>
              <span>{o.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Sino de avisos + recados ---------- */
const ICONE_AVISO: Record<string, string> = { recado: 'recado', tarefa: 'tarefa', prazo: 'prazo', mencao: 'mencao', comentario: 'comentario', esteira: 'criativo', manha: 'manha', aviso: 'aviso' };
const NOME_TIPO: Record<string, string> = { recado: 'Recado', tarefa: 'Tarefa', prazo: 'Prazo', mencao: 'Menção', comentario: 'Comentário', esteira: 'Esteira', manha: 'Resumo da manhã', aviso: 'Aviso' };
const diaSP = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

function agruparPorDia(lista: Notificacao[]) {
  const hoje = diaSP(new Date().toISOString());
  const ontem = diaSP(new Date(Date.now() - 86400000).toISOString());
  const grupos: { titulo: string; itens: Notificacao[] }[] = [
    { titulo: 'Hoje', itens: [] },
    { titulo: 'Ontem', itens: [] },
    { titulo: 'Anteriores', itens: [] },
  ];
  for (const n of lista) {
    const d = diaSP(n.criado_em);
    grupos[d === hoje ? 0 : d === ontem ? 1 : 2].itens.push(n);
  }
  return grupos.filter((g) => g.itens.length);
}

function Sino() {
  const { session } = useAuth();
  const uid = session?.user?.id;
  const { pessoas } = useBase();
  const { lista, naoLidas, marcar, recado } = useNotificacoes(uid);
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<'avisos' | 'recado'>('avisos');
  const [para, setPara] = useState('');
  const [texto, setTexto] = useState('');
  const [comLink, setComLink] = useState(true);
  const [perm, setPerm] = useState<string>('default');
  const router = useRouter();
  const path = usePathname();
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setPerm(typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission);
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, []);
  useEffect(() => setAberto(false), [path]);
  const outros = pessoas.filter((p) => p.id !== uid);
  const grupos = agruparPorDia(lista);

  return (
    <div className="sino" ref={ref}>
      <button type="button" className={`sino-botao ${aberto ? 'on' : ''}`} onClick={() => setAberto((a) => !a)} aria-label={`Avisos${naoLidas ? `: ${naoLidas} não lidos` : ''}`}>
        <Icone nome="sino" tam={19} />
        {naoLidas > 0 && <span className="sino-n">{naoLidas > 99 ? '99+' : naoLidas}</span>}
      </button>
      {aberto && (
        <div className="sino-menu">
          <div className="sino-topo">
            <b>Notificações</b>
            <button type="button" className="sino-fechar" onClick={() => setAberto(false)} aria-label="Fechar">×</button>
          </div>
          <div className="sino-abas">
            <button className={aba === 'avisos' ? 'on' : ''} onClick={() => setAba('avisos')}>
              Avisos{naoLidas ? <span className="sino-cont">{naoLidas}</span> : null}
            </button>
            <button className={aba === 'recado' ? 'on' : ''} onClick={() => setAba('recado')}>Mandar recado</button>
          </div>
          {aba === 'avisos' ? (
            <>
              {(naoLidas > 0 || perm === 'default') && (
                <div className="sino-acoes">
                  {naoLidas > 0 && (
                    <button className="link" onClick={() => marcar(lista.filter((n) => !n.lida).map((n) => n.id))}>
                      <Icone nome="check" tam={14} /> Marcar tudo como lido
                    </button>
                  )}
                  {perm === 'default' && (
                    <button className="link" onClick={async () => setPerm(await Notification.requestPermission())}>Avisar também no navegador</button>
                  )}
                </div>
              )}
              <div className="sino-lista">
                {lista.length === 0 && (
                  <div className="sino-vazio">
                    <span className="sino-vazio-ico"><Icone nome="sino" tam={22} /></span>
                    <p>Nenhum aviso ainda. Aqui aparecem tarefas passadas para você, prazos, menções, recados e novidades da esteira.</p>
                  </div>
                )}
                {grupos.map((g) => (
                  <div key={g.titulo}>
                    <div className="sino-dia">{g.titulo}</div>
                    {g.itens.map((n) => (
                      <button
                        key={n.id}
                        className={`sino-item ${n.lida ? '' : 'nova'}`}
                        onClick={() => {
                          marcar([n.id]);
                          if (n.link) {
                            setAberto(false);
                            router.push(n.link);
                          }
                        }}
                      >
                        <span className={`sino-ico t-${n.tipo}`}>
                          <Icone nome={ICONE_AVISO[n.tipo] ?? 'aviso'} tam={16} />
                        </span>
                        <span className="sino-txt">
                          <span className="sino-tipo">
                            {NOME_TIPO[n.tipo] ?? 'Aviso'}
                            {n.de_nome ? <> · {n.de_nome}</> : null}
                          </span>
                          <span className="sino-msg">
                            {n.texto}
                          </span>
                          <small>{relativo(n.criado_em)}</small>
                        </span>
                        {!n.lida && <span className="sino-ponto" aria-label="Não lido" />}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <form
              className="sino-recado"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!para || !texto.trim()) return;
                try {
                  await recado(para, texto.trim(), comLink ? path : null);
                  toast('Recado enviado.');
                  setTexto('');
                  setAba('avisos');
                } catch (er: any) {
                  toast(er.message, 'erro');
                }
              }}
            >
              <div className="campo">
                Para
                <div className="sino-pessoas" role="radiogroup" aria-label="Para quem">
                  {outros.length === 0 && <span className="mut pequeno">Ninguém mais na equipe ainda.</span>}
                  {outros.map((p) => (
                    <button type="button" key={p.id} role="radio" aria-checked={para === p.id} className={`pilula ${para === p.id ? 'on' : ''}`} onClick={() => setPara(p.id)}>
                      <Avatar nome={p.nome} tam={22} /> {p.nome}
                    </button>
                  ))}
                </div>
              </div>
              <label className="campo">
                Recado
                <textarea rows={4} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: subi os criativos 190 e 191, pode olhar?" />
                <span className="sino-conta">{texto.length}/500</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={comLink} onChange={(e) => setComLink(e.target.checked)} /> Levar junto a tela em que estou
              </label>
              <button className="b-azul" disabled={!para || !texto.trim()}>Enviar recado</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Menu lateral (seções) + abas no topo ---------- */
export function Moldura({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { nome, salvarNome, sair, session, admin } = useAuth();
  const uid = session?.user?.id;
  const { pendentes } = useSolicitacoes(admin);
  const base = useBase();
  const { tarefas } = useTarefas();
  const ultima = useUltimaAtualizacao();
  const novidades = useNovidadesEsteira(uid, admin);
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const [editNome, setEditNome] = useState(false);
  const [novoNome, setNovoNome] = useState('');

  useEffect(() => setMenu(false), [path]);

  const criticos = useMemo(
    () => (base.carregando ? 0 : calcularSinais({ ...base, eq: base.ref.eq }).filter((s) => s.gravidade === 'critico').length),
    [base],
  );
  const aguardando = base.esteira.filter((e) => e.etapa === 'novo').length;
  const minhasUrgentes = tarefas.filter(
    (t) => t.status !== 'feito' && (t.responsavel_id === uid || (!t.responsavel_id && t.participantes.includes(uid ?? ''))) && ['atrasada', 'hoje'].includes(situacaoPrazo(t)),
  ).length;
  const velho = ultima ? Date.now() - new Date(ultima).getTime() > 4 * 3600 * 1000 : true;
  const bd = (n: number, cls = '', t?: string): Badge => (n > 0 ? { n, cls, t } : null);

  const secoesTodas: Secao[] = [
    {
      nome: 'Tráfego',
      icone: 'trafego',
      abas: [
        { href: '/', rotulo: 'Visão geral', icone: 'painel' },
        { href: '/sinais', rotulo: 'Sinais do dia', icone: 'alerta', badge: bd(criticos, 'verm', 'Itens para agir agora') },
        { href: '/campanhas', rotulo: 'Campanhas', icone: 'megafone' },
        { href: '/marcos', rotulo: 'Marcos', icone: 'bandeira' },
      ],
    },
    {
      nome: 'Criativo',
      icone: 'criativo',
      abas: [
        { href: '/criativos', rotulo: 'Desempenho', icone: 'barras', ativoEm: ['/criativo'] },
        { href: '/esteira', rotulo: 'Esteira', icone: 'colunas', badge: novidades > 0 ? bd(novidades, '', 'Novidades desde sua última visita') : admin ? bd(aguardando, 'cinza', 'Aguardando teste') : null },
        { href: '/aprendizados', rotulo: 'Biblioteca de aprendizados', icone: 'livro' },
      ],
    },
    {
      nome: 'Clientes',
      icone: 'clientes',
      abas: [
        { href: '/ltv', rotulo: 'LTV/CAC', icone: 'balanca' },
        { href: '/clientes', rotulo: 'Segmentos', icone: 'filtro' },
        { href: '/recuperacao', rotulo: 'Recuperação de vendas', icone: 'carrinho' },
      ],
    },
    {
      nome: 'Financeiro',
      icone: 'financeiro',
      abas: [
        { href: '/financeiro', rotulo: 'Resultado do mês', icone: 'relatorio' },
        { href: '/financeiro/lancamentos', rotulo: 'Gastos fixos e variáveis', icone: 'recibo' },
      ],
    },
    {
      nome: 'Tarefas',
      icone: 'tarefas',
      abas: [
        { href: '/tarefas', rotulo: 'Quadro', icone: 'colunas' },
        { href: '/tarefas/minhas', rotulo: 'Minhas tarefas', icone: 'tarefa', badge: bd(minhasUrgentes, 'verm', 'Vencem hoje ou atrasadas') },
        { href: '/tarefas/modelos', rotulo: 'Modelos e rotinas', icone: 'repetir' },
      ],
    },
    {
      nome: 'Links úteis',
      icone: 'links',
      abas: [{ href: '/links', rotulo: 'Links úteis' }],
    },
    {
      nome: 'Sistema',
      icone: 'sistema',
      abas: [
        { href: '/metodo', rotulo: 'Método', icone: 'livroAberto' },
        { href: '/config', rotulo: 'Metas e referência', icone: 'alvo', admin: true },
        { href: '/acessos', rotulo: 'Acessos', icone: 'cadeado', admin: true, badge: bd(pendentes.length) },
      ],
    },
  ];
  const secoes: Secao[] = secoesTodas.map((s) => ({ ...s, abas: s.abas.filter((a) => !a.admin || admin) }));

  // aba ativa = a de caminho mais longo que casa com a página atual
  const casa = (h: string) => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'));
  let melhor: { aba: Aba | null; sec: Secao | null; n: number } = { aba: null, sec: null, n: -1 };
  for (const s of secoes)
    for (const a of s.abas)
      for (const h of [a.href, ...(a.ativoEm ?? [])]) if (casa(h) && h.length > melhor.n) melhor = { aba: a, sec: s, n: h.length };
  const secAtual = melhor.sec;
  const somaBadge = (s: Secao) => {
    const bs = s.abas.map((a) => a.badge).filter(Boolean) as { n: number; cls?: string }[];
    if (!bs.length) return null;
    const n = bs.reduce((x, b) => x + b.n, 0);
    const cls = bs.some((b) => b.cls === 'verm') ? 'verm' : bs.every((b) => b.cls === 'cinza') ? 'cinza' : '';
    return { n, cls };
  };
  const Bolinha = ({ b }: { b: Badge | { n: number; cls?: string } | null }) => (b ? <span className={`badge ${b.cls ?? ''}`} title={(b as any).t}>{b.n}</span> : null);

  return (
    <div className={`moldura ${menu ? 'menu-aberto' : ''}`}>
      <aside className="lateral" aria-label="Menu">
        <SeletorProjeto />
        <nav className="lat-nav">
          {secoes.map((s) => {
            const sb = somaBadge(s);
            return (
              <Link key={s.nome} href={s.abas[0].href} className={secAtual === s ? 'on' : ''} aria-current={secAtual === s ? 'page' : undefined}>
                <Icone nome={s.icone} tam={19} />
                <span className="lat-rot">{s.nome}</span>
                <Bolinha b={sb} />
              </Link>
            );
          })}
        </nav>
        <div className="lat-pe">
          <button className="lat-quem" title={`${session?.user?.email ?? ''} · clique para mudar seu nome`} onClick={() => { setNovoNome(nome); setEditNome(true); }}>
            <Avatar nome={nome} tam={28} />
            <span>
              {nome}
              <small>{admin ? 'Admin' : 'Equipe'} · mudar nome</small>
            </span>
          </button>
          <div className="lat-botoes">
            <BotaoTema />
            <button className="sair" onClick={sair}>
              <Icone nome="sair" tam={15} /> Sair
            </button>
          </div>
        </div>
      </aside>
      <div className="fundo-menu" onClick={() => setMenu(false)} />
      <div className="principal">
        <header className="cab">
          <div className="cab-linha">
            <button className="hamburguer" onClick={() => setMenu(true)} aria-label="Abrir menu">
              <Icone nome="menu" tam={20} />
            </button>
            <div className="cab-onde">
              {secAtual && (
                <span className="cab-secao">
                  <Icone nome={secAtual.icone} tam={18} />
                  {secAtual.nome}
                </span>
              )}
              <span className={`chip-proj ${base.projeto ? 'on' : ''}`}>{base.projeto ? base.projeto.nome : 'Geral'}</span>
            </div>
            <span className={`atualizado ${velho ? 'velho' : ''}`} title="Última atualização vinda da Utmify">
              <span className="ponto-at" aria-hidden />
              {ultima ? `Utmify atualizada ${relativo(ultima)}` : 'Aguardando a primeira atualização'}
            </span>
            <Sino />
          </div>
          {secAtual && secAtual.abas.length > 1 && (
            <nav className="abas-secao" aria-label={`Páginas de ${secAtual.nome}`}>
              {secAtual.abas.map((a) => (
                <Link key={a.href} href={a.href} className={melhor.aba === a ? 'on' : ''} aria-current={melhor.aba === a ? 'page' : undefined}>
                  {a.icone && <Icone nome={a.icone} tam={16} />}
                  {a.rotulo}
                  <Bolinha b={a.badge ?? null} />
                </Link>
              ))}
            </nav>
          )}
        </header>
        <main className="conteudo">{children}</main>
        <footer className="rodape">Central Millenium · dados de tráfego e vendas da Utmify</footer>
      </div>
      <nav className="barra-baixo" aria-label="Seções">
        {secoes.map((s) => {
          const sb = somaBadge(s);
          return (
            <Link key={s.nome} href={s.abas[0].href} className={secAtual === s ? 'on' : ''}>
              <span className="bb-ico">
                <Icone nome={s.icone} tam={21} />
                {sb && <span className={`bb-n ${sb.cls}`}>{sb.n}</span>}
              </span>
              <span className="bb-rot">{s.nome === 'Links úteis' ? 'Links' : s.nome}</span>
            </Link>
          );
        })}
      </nav>
      <Modal aberto={editNome} titulo="Como seu nome aparece" onFechar={() => setEditNome(false)} largura={420}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!novoNome.trim()) return;
            try {
              await salvarNome(novoNome);
              toast('Nome atualizado.');
              setEditNome(false);
            } catch (er: any) {
              toast(er.message, 'erro');
            }
          }}
        >
          <label className="campo">
            Nome nos marcos, tarefas e recados
            <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} autoFocus maxLength={60} />
          </label>
          <div className="rodape-modal">
            <button type="button" className="b-lin" onClick={() => setEditNome(false)}>Cancelar</button>
            <button className="b-azul">Salvar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
