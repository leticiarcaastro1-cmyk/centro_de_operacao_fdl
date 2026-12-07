'use client';
import { SELOS, rotuloStatus, type Selo } from '@/lib/metricas';
import { PERIODOS, type Periodo } from '@/lib/dados';
import type { Objeto } from '@/lib/types';

export function SeletorPeriodo({ valor, onChange, sem }: { valor: Periodo; onChange: (p: Periodo) => void; sem?: Periodo[] }) {
  return (
    <div className="seg" role="group" aria-label="Período">
      {PERIODOS.filter((p) => !sem?.includes(p.k)).map((p) => (
        <button key={p.k} className={valor === p.k ? 'on' : ''} onClick={() => onChange(p.k)} type="button">
          {p.rotulo}
        </button>
      ))}
    </div>
  );
}

/** `pausado`: um vencedor que não está no ar aparece como "Vencedor (pausado)", não como "Escalar". */
export function SeloChip({ selo, motivo, pausado }: { selo: Selo; motivo?: string; pausado?: boolean }) {
  const s = SELOS[selo];
  const rotulo = pausado && selo === 'escalar' ? 'Vencedor (pausado)' : s.rotulo;
  return (
    <span className={`chip selo-${selo}`} title={motivo}>
      <i className="ico" aria-hidden="true">{s.ico}</i>
      {rotulo}
    </span>
  );
}

export function StatusChip({ o }: { o?: Objeto | null }) {
  const s = o?.status_efetivo ?? o?.status;
  return <span className={`chip ${s === 'ACTIVE' ? 'ativo' : 'pausado'}`}>{rotuloStatus(o)}</span>;
}

export function Kpi({ rotulo, valor, detalhe, classe, titulo }: { rotulo: string; valor: React.ReactNode; detalhe?: React.ReactNode; classe?: string; titulo?: string }) {
  return (
    <div className={`kpi ${classe ?? ''}`} title={titulo}>
      <span className="r">{rotulo}</span>
      <span className="v">{valor}</span>
      {detalhe != null && <span className="d">{detalhe}</span>}
    </div>
  );
}

/** Aviso de histórico diário incompleto no período. */
export function Cobertura({ diasCom, diasTotal, fonte }: { diasCom: number; diasTotal: number; fonte: 'janela' | 'diario' }) {
  if (fonte === 'janela' || diasCom >= diasTotal) return null;
  return (
    <div className="aviso alerta pequeno">
      Histórico diário em formação: {diasCom} de {diasTotal} dias deste período já foram carregados da Utmify. A
      atualização automática completa os dias que faltam aos poucos. Para o mês inteiro, use “30 dias”.
    </div>
  );
}
