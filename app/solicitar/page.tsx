'use client';
import { Logo } from '@/components/Icones';
import Link from 'next/link';
import { useState } from 'react';
import { configurado, sb } from '@/lib/supabase';
import { Rodape } from '@/components/Rodape';
import { BotaoTema } from '@/components/Tema';

export default function SolicitarAcesso() {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  return (
    <div className="login">
      <div style={{ position: 'absolute', top: 14, right: 16 }}><BotaoTema /></div>
      {enviado ? (
        <div className="login-caixa">
          <div className="login-marca">
            <Logo tam={44} />
            <div>
            <span>Central Millenium</span>
            <h1>Pedido enviado</h1>
            </div>
          </div>
          <p style={{ margin: 0 }}>
            Seu pedido de acesso foi para a responsável pelo sistema. Quando for aprovado, você recebe dela o link, o e-mail
            e a senha para entrar.
          </p>
          <Link href="/login" className="b-lin botao">
            Voltar para o login
          </Link>
        </div>
      ) : (
        <form
          className="login-caixa"
          onSubmit={async (e) => {
            e.preventDefault();
            setErro('');
            if (!configurado()) return setErro('O sistema ainda não foi ligado ao banco.');
            setEnviando(true);
            const { error } = await sb()
              .from('solicitacoes_acesso')
              .insert({ nome: nome.trim(), email: email.trim().toLowerCase(), motivo: motivo.trim() || null });
            setEnviando(false);
            if (!error) return setEnviado(true);
            const m = `${error.code ?? ''} ${error.message ?? ''}`;
            if (/23505|duplicate/i.test(m)) setErro('Já existe um pedido seu aguardando aprovação.');
            else if (/JA_TEM_ACESSO/.test(m)) setErro('Este e-mail já tem acesso. Use a tela de login.');
            else if (/MUITOS_PEDIDOS/.test(m)) setErro('Muitos pedidos agora. Tente de novo mais tarde.');
            else if (/check/i.test(m)) setErro('Confira o nome e o e-mail.');
            else setErro('Não foi possível enviar. Tente de novo.');
          }}
        >
          <div className="login-marca">
            <Logo tam={44} />
            <div>
            <span>Central Millenium</span>
            <h1>Solicitar acesso</h1>
            </div>
          </div>
          <label className="campo">
            Nome completo
            <input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={120} />
          </label>
          <label className="campo">
            E-mail
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="campo">
            Área ou motivo (opcional)
            <textarea
              rows={3}
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: gestor de tráfego, sócia, editor de criativos…"
            />
          </label>
          {erro && <p className="erro">{erro}</p>}
          <button className="b-azul grande" disabled={enviando || !nome.trim() || !email.trim()}>
            {enviando ? 'Enviando…' : 'Enviar pedido'}
          </button>
          <p className="mut pequeno" style={{ margin: 0 }}>
            Você só consegue ver os dados depois que a responsável aprovar. <Link href="/login">Já tenho acesso</Link>
          </p>
        </form>
      )}
      <Rodape />
    </div>
  );
}
