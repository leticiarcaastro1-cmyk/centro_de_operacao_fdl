'use client';
import { Suspense } from 'react';
import { Protegido } from '@/components/Auth';
import { Moldura } from '@/components/Moldura';
import { BaseProvider, useBase } from '@/lib/dados';
import { TarefasProvider } from '@/lib/tarefas';

function Conteudo({ children }: { children: React.ReactNode }) {
  const { carregando, erro } = useBase();
  if (erro) return <div className="aviso erro">Não foi possível carregar os dados: {erro}</div>;
  if (carregando) return <div className="centro mut">Carregando dados…</div>;
  return <Suspense fallback={<div className="centro mut">Carregando…</div>}>{children}</Suspense>;
}

export default function SistemaLayout({ children }: { children: React.ReactNode }) {
  return (
    <Protegido>
      <BaseProvider>
        <TarefasProvider>
          <Moldura>
            <Conteudo>{children}</Conteudo>
          </Moldura>
        </TarefasProvider>
      </BaseProvider>
    </Protegido>
  );
}
