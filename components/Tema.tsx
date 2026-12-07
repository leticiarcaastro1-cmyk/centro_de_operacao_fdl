'use client';
import { useEffect, useState } from 'react';

type Tema = 'claro' | 'escuro';

/** Script que roda antes da página aparecer, para não piscar o tema errado. */
export const SCRIPT_TEMA = `try{var t=localStorage.getItem('tema');if(t!=='claro'&&t!=='escuro')t=matchMedia('(prefers-color-scheme: dark)').matches?'escuro':'claro';document.documentElement.dataset.tema=t}catch(e){}`;

export function BotaoTema() {
  const [tema, setTema] = useState<Tema>('claro');
  useEffect(() => {
    setTema(document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro');
  }, []);
  const trocar = () => {
    const novo: Tema = tema === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.tema = novo;
    try { localStorage.setItem('tema', novo); } catch {}
    setTema(novo);
  };
  return (
    <button type="button" className="botao-tema" onClick={trocar} aria-label={tema === 'escuro' ? 'Usar modo claro' : 'Usar modo escuro'}
      title={tema === 'escuro' ? 'Usar modo claro' : 'Usar modo escuro'}>
      {tema === 'escuro' ? '☀ Claro' : '☾ Escuro'}
    </button>
  );
}
