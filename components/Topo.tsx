'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useAuth } from './Auth';
import { Modal, useToast } from './ui';
import { useSolicitacoes } from '@/lib/acessos';
import { useBase, useNovidadesEsteira, useUltimaAtualizacao } from '@/lib/dados';
import { calcularSinais } from '@/lib/sinais';
import { relativo } from '@/lib/format';
import { BotaoTema } from './Tema';

export function Topo() {
  const path = usePathname();
  const { nome, salvarNome, sair, session, admin } = useAuth();
  const { pendentes } = useSolicitacoes(admin);
  const base = useBase();
  const ultima = useUltimaAtualizacao();
  const novidades = useNovidadesEsteira(session?.user?.id, admin);
  const aguardando = base.esteira.filter((e) => e.etapa === 'novo').length;
  const toast = useToast();
  const [editNome, setEditNome] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const criticos = useMemo(
    () => (base.carregando ? 0 : calcularSinais({ ...base, eq: base.ref.eq }).filter((s) => s.gravidade === 'critico').length),
    [base],
  );
  const velho = ultima ? Date.now() - new Date(ultima).getTime() > 4 * 3600 * 1000 : true;
  const ativo = (p: string) => ((p === '/' ? path === '/' : path.startsWith(p)) ? 'on' : '');

  return (
    <header className="topo">
      <div className="marca">
        <Link href="/" className="titulo">Centro de Operação FDL</Link>
        <span className={`atualizado ${velho ? 'velho' : ''}`} title="Última atualização vinda da Utmify">
          {ultima ? `Utmify atualizada ${relativo(ultima)}` : 'Aguardando a primeira atualização'}
        </span>
      </div>
      <nav className="nav">
        <Link href="/" className={ativo('/')}>Visão geral</Link>
        <Link href="/sinais" className={ativo('/sinais')}>
          Sinais do dia{criticos > 0 && <span className="badge verm" title="Itens para agir agora">{criticos}</span>}
        </Link>
        <Link href="/campanhas" className={ativo('/campanhas')}>Campanhas</Link>
        <Link href="/criativos" className={ativo('/criativo')}>Criativos</Link>
        <Link href="/esteira" className={ativo('/esteira')} title={admin && aguardando ? `${aguardando} criativo(s) aguardando teste` : undefined}>
          Esteira{novidades > 0 ? <span className="badge" title="Novidades desde sua última visita">{novidades}</span> : admin && aguardando > 0 ? <span className="badge cinza">{aguardando}</span> : null}
        </Link>
        <Link href="/marcos" className={ativo('/marcos')}>Marcos</Link>
        <Link href="/metodo" className={ativo('/metodo')}>Método</Link>
        {admin && <Link href="/config" className={ativo('/config')}>Metas</Link>}
        {admin && (
          <Link href="/acessos" className={ativo('/acessos')}>
            Acessos{pendentes.length > 0 && <span className="badge">{pendentes.length}</span>}
          </Link>
        )}
      </nav>
      <div className="usuario">
        <BotaoTema />
        <button className="quem" title={`${session?.user?.email ?? ''} · clique para mudar seu nome`} onClick={() => { setNovoNome(nome); setEditNome(true); }}>
          {nome}
        </button>
        <button className="sair" onClick={sair}>Sair</button>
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
            Nome nos marcos e anotações
            <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} autoFocus maxLength={60} />
          </label>
          <div className="rodape-modal">
            <button type="button" className="b-lin" onClick={() => setEditNome(false)}>Cancelar</button>
            <button className="b-azul">Salvar</button>
          </div>
        </form>
      </Modal>
    </header>
  );
}
