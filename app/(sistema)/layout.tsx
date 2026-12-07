'use client';
import { Protegido } from '@/components/Auth';
import { Topo } from '@/components/Topo';
import { Rodape } from '@/components/Rodape';
import { BaseProvider, useBase } from '@/lib/dados';

function Conteudo({ children }: { children: React.ReactNode }) {
  const { carregando, erro } = useBase();
  if (erro) return <div className="aviso erro">Não foi possível carregar os dados: {erro}</div>;
  if (carregando) return <div className="centro mut">Carregando dados…</div>;
  return <>{children}</>;
}

export default function SistemaLayout({ children }: { children: React.ReactNode }) {
  return (
    <Protegido>
      <BaseProvider>
        <Topo />
        <main className="conteudo">
          <Conteudo>{children}</Conteudo>
        </main>
        <Rodape />
      </BaseProvider>
    </Protegido>
  );
}
