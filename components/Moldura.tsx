'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './Auth';
import { Modal, useToast } from './ui';
import { BotaoTema } from './Tema';
import { useSolicitacoes } from '@/lib/acessos';
import { useBase, useNovidadesEsteira, useUltimaAtualizacao } from '@/lib/dados';
import { calcularSinais } from '@/lib/sinais';
import { situacaoPrazo, useNotificacoes, useTarefas } from '@/lib/tarefas';
import { relativo } from '@/lib/format';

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

type Item = { href: string; rotulo: string; ativoEm?: string[]; badge?: React.ReactNode; admin?: boolean };
type Grupo = { nome: string; itens: Item[] };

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
        <span className="sp-nome">
          Central de Operações <b>Millenium</b>
        </span>
        <span className="sp-proj">
          {projeto ? projeto.nome : 'Geral · todos os projetos'} <i aria-hidden>▾</i>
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
  const outros = pessoas.filter((p) => p.id !== uid);
  const ICONE: Record<string, string> = { recado: '✉', tarefa: '☑', prazo: '⏰', mencao: '@', comentario: '💬', esteira: '🎬', manha: '☀', aviso: '•' };

  return (
    <div className="sino" ref={ref}>
      <button type="button" className="sino-botao" onClick={() => setAberto((a) => !a)} aria-label={`Avisos${naoLidas ? `: ${naoLidas} não lidos` : ''}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {naoLidas > 0 && <span className="sino-n">{naoLidas > 99 ? '99+' : naoLidas}</span>}
      </button>
      {aberto && (
        <div className="sino-menu">
          <div className="sino-abas">
            <button className={aba === 'avisos' ? 'on' : ''} onClick={() => setAba('avisos')}>Avisos{naoLidas ? ` (${naoLidas})` : ''}</button>
            <button className={aba === 'recado' ? 'on' : ''} onClick={() => setAba('recado')}>Mandar recado</button>
          </div>
          {aba === 'avisos' ? (
            <>
              <div className="sino-acoes">
                {naoLidas > 0 && <button className="link" onClick={() => marcar(lista.filter((n) => !n.lida).map((n) => n.id))}>Marcar tudo como lido</button>}
                {perm === 'default' && (
                  <button className="link" onClick={async () => setPerm(await Notification.requestPermission())}>Avisar também no navegador</button>
                )}
              </div>
              <div className="sino-lista">
                {lista.length === 0 && <p className="mut pequeno" style={{ padding: 14 }}>Nenhum aviso ainda. Aqui aparecem tarefas passadas para você, prazos, menções, recados e novidades da esteira.</p>}
                {lista.map((n) => (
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
                    <span className="sino-ico" aria-hidden>{ICONE[n.tipo] ?? '•'}</span>
                    <span className="sino-txt">
                      {n.tipo === 'recado' && <b>Recado de {n.de_nome}: </b>}
                      {n.texto}
                      <small>
                        {n.tipo !== 'recado' && n.de_nome ? `${n.de_nome} · ` : ''}
                        {relativo(n.criado_em)}
                      </small>
                    </span>
                  </button>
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
              <label className="campo">
                Para
                <select value={para} onChange={(e) => setPara(e.target.value)} required>
                  <option value="">Escolha a pessoa</option>
                  {outros.map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
              </label>
              <label className="campo">
                Recado
                <textarea rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: subi os criativos 190 e 191, pode olhar?" />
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

/* ---------- Menu lateral + cabeçalho ---------- */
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
  const b = (n: number, cls = '', t?: string) => (n > 0 ? <span className={`badge ${cls}`} title={t}>{n}</span> : null);

  const grupos: Grupo[] = [
    {
      nome: 'Tráfego',
      itens: [
        { href: '/', rotulo: 'Visão geral' },
        { href: '/sinais', rotulo: 'Sinais do dia', badge: b(criticos, 'verm', 'Itens para agir agora') },
        { href: '/campanhas', rotulo: 'Campanhas' },
        { href: '/marcos', rotulo: 'Marcos' },
        { href: '/comparativo', rotulo: 'FDL × Letrix' },
      ],
    },
    {
      nome: 'Criativo',
      itens: [
        { href: '/criativos', rotulo: 'Desempenho', ativoEm: ['/criativo'] },
        { href: '/esteira', rotulo: 'Esteira', badge: novidades > 0 ? b(novidades, '', 'Novidades desde sua última visita') : admin ? b(aguardando, 'cinza', 'Aguardando teste') : null },
        { href: '/aprendizados', rotulo: 'Biblioteca de aprendizados' },
      ],
    },
    {
      nome: 'Clientes',
      itens: [
        { href: '/ltv', rotulo: 'LTV/CAC' },
        { href: '/clientes', rotulo: 'Segmentos' },
        { href: '/recuperacao', rotulo: 'Recuperação de vendas' },
      ],
    },
    {
      nome: 'Financeiro',
      itens: [
        { href: '/financeiro', rotulo: 'Resultado do mês' },
        { href: '/financeiro/lancamentos', rotulo: 'Gastos fixos e variáveis' },
      ],
    },
    {
      nome: 'Tarefas',
      itens: [
        { href: '/tarefas', rotulo: 'Quadro' },
        { href: '/tarefas/minhas', rotulo: 'Minhas tarefas', badge: b(minhasUrgentes, 'verm', 'Vencem hoje ou atrasadas') },
        { href: '/tarefas/modelos', rotulo: 'Modelos e rotinas' },
      ],
    },
    {
      nome: 'Sistema',
      itens: [
        { href: '/metodo', rotulo: 'Método' },
        { href: '/config', rotulo: 'Metas e referência', admin: true },
        { href: '/acessos', rotulo: 'Acessos', admin: true, badge: b(pendentes.length) },
      ],
    },
  ];
  // item ativo = o de caminho mais longo que casa com a página atual
  const casa = (h: string) => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'));
  let melhor: { it: Item | null; g: string; n: number } = { it: null, g: '', n: -1 };
  for (const g of grupos)
    for (const it of g.itens)
      for (const h of [it.href, ...(it.ativoEm ?? [])]) if (casa(h) && h.length > melhor.n) melhor = { it, g: g.nome, n: h.length };
  const eAtivo = (it: Item) => melhor.it === it;
  const atual = { grupo: melhor.g, rotulo: melhor.it?.rotulo ?? '' };

  return (
    <div className={`moldura ${menu ? 'menu-aberto' : ''}`}>
      <aside className="lateral" aria-label="Menu">
        <SeletorProjeto />
        <nav className="lat-nav">
          {grupos.map((g) => (
            <div key={g.nome} className="lat-grupo">
              <div className="lat-titulo">{g.nome}</div>
              {g.itens
                .filter((it) => !it.admin || admin)
                .map((it) => (
                  <Link key={it.href} href={it.href} className={eAtivo(it) ? 'on' : ''}>
                    <span>{it.rotulo}</span>
                    {it.badge}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="lat-pe">
          <button className="lat-quem" title={`${session?.user?.email ?? ''} · clique para mudar seu nome`} onClick={() => { setNovoNome(nome); setEditNome(true); }}>
            <Avatar nome={nome} tam={26} />
            <span>{nome}</span>
          </button>
          <div className="lat-botoes">
            <BotaoTema />
            <button className="sair" onClick={sair}>Sair</button>
          </div>
        </div>
      </aside>
      <div className="fundo-menu" onClick={() => setMenu(false)} />
      <div className="principal">
        <header className="cab">
          <button className="hamburguer" onClick={() => setMenu(true)} aria-label="Abrir menu">☰</button>
          <div className="cab-onde">
            <span className="mut">{atual.grupo}</span>
            {atual.grupo && <span className="mut"> / </span>}
            <b>{atual.rotulo}</b>
            <span className={`chip-proj ${base.projeto ? 'on' : ''}`}>{base.projeto ? base.projeto.nome : 'Geral'}</span>
          </div>
          <span className={`atualizado ${velho ? 'velho' : ''}`} title="Última atualização vinda da Utmify">
            {ultima ? `Utmify atualizada ${relativo(ultima)}` : 'Aguardando a primeira atualização'}
          </span>
          <Sino />
        </header>
        <main className="conteudo">{children}</main>
        <footer className="rodape">Central de Operações Millenium · dados de tráfego e vendas da Utmify</footer>
      </div>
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
