'use client';
import { Logo } from '@/components/Icones';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { configurado, sb } from '@/lib/supabase';
import { useAuth } from '@/components/Auth';
import { Rodape } from '@/components/Rodape';
import { BotaoTema } from '@/components/Tema';

export default function Login() {
  const { session } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (session) router.replace('/');
  }, [session, router]);

  return (
    <div className="login">
      <div style={{ position: 'absolute', top: 14, right: 16 }}><BotaoTema /></div>
      <form
        className="login-caixa"
        onSubmit={async (e) => {
          e.preventDefault();
          setErro('');
          if (!configurado()) {
            setErro('O sistema ainda não foi ligado ao banco (variáveis do Supabase na Vercel).');
            return;
          }
          setEnviando(true);
          const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password: senha });
          setEnviando(false);
          if (error)
            setErro(
              /invalid/i.test(error.message)
                ? 'E-mail ou senha incorretos.'
                : /confirm/i.test(error.message)
                  ? 'E-mail ainda não confirmado. Peça para a responsável confirmar seu usuário.'
                  : error.message,
            );
        }}
      >
        <div className="login-marca">
          <Logo tam={44} />
          <div>
            <span>Operação Millenium</span>
            <h1>Central Millenium</h1>
          </div>
        </div>
        <label className="campo">
          E-mail
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="campo">
          Senha
          <input
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
          />
        </label>
        {erro && <p className="erro">{erro}</p>}
        <button className="b-azul grande" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="mut pequeno" style={{ margin: 0 }}>
          Acesso restrito à equipe.{' '}
          <Link href="/solicitar">Não tenho acesso – solicitar</Link>
        </p>
      </form>
      <Rodape />
    </div>
  );
}
