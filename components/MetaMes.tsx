'use client';
import { useState } from 'react';
import { useAuth } from './Auth';
import { useToast } from './ui';
import { useBase } from '@/lib/dados';
import { custosDoMes, diasNoMes, gravar, mesAtual, nomeMes, useFinanceiro } from '@/lib/financeiro';
import { brl0, hojeSP, pct } from '@/lib/format';

const reais = (s: string) => {
  const n = +String(s).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return s.trim() === '' ? null : Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

/** Metas do mês (faturamento bruto e lucro líquido) com barra de progresso e ritmo necessário. */
export function MetaMes({ mes = mesAtual(), fin: finExterno }: { mes?: string; fin?: ReturnType<typeof useFinanceiro> }) {
  const finProprio = useFinanceiro();
  const fin = finExterno ?? finProprio;
  const base = useBase();
  const { admin } = useAuth();
  const toast = useToast();
  const proj = base.projeto;
  const id = `${mes}|${proj?.id ?? 'geral'}`;
  const meta = fin.metas.find((m) => m.id === id) ?? null;
  const [editando, setEditando] = useState(false);
  const [fat, setFat] = useState('');
  const [luc, setLuc] = useState('');

  const r = base.resumos.get('mes:' + mes)?.dados;
  const c = custosDoMes(fin.fixos, fin.variaveis, mes, proj?.id ?? null);
  const fatReal = r ? r.receita.bruta / 100 : null;
  const lucroReal = r ? r.analytics.lucro / 100 - c.totFixo - c.totVar : null;
  const ehAtual = mes === mesAtual();
  const total = diasNoMes(mes);
  const passados = ehAtual ? +hojeSP().slice(8) : total;
  const restantes = Math.max(0, total - passados);
  const frac = passados / total;

  const Barra = ({ rotulo, real, alvo, dica }: { rotulo: string; real: number | null; alvo: number | null; dica: string }) => {
    if (!alvo) return null;
    const p = real != null ? real / alvo : 0;
    const noRitmo = real != null && real >= alvo * frac;
    const falta = real != null ? alvo - real : null;
    return (
      <div className="meta-linha">
        <div className="meta-topo">
          <b>{rotulo}</b>
          <span>{brl0(real)} <span className="mut">de {brl0(alvo)}</span> · <b>{pct(Math.max(0, p), 0)}</b></span>
        </div>
        <div className="meta-trilho" title={dica}>
          <div className={`meta-feito ${noRitmo ? 'ok' : 'atras'}`} style={{ width: `${Math.min(100, Math.max(0, p * 100))}%` }} />
          {ehAtual && <div className="meta-esperado" style={{ left: `${frac * 100}%` }} title={`Esperado até hoje: ${brl0(alvo * frac)}`} />}
        </div>
        <div className="mut pequeno">
          {real == null ? 'Aguardando o resultado do mês na Utmify.'
            : falta! <= 0 ? 'Meta batida. 🎉'
            : ehAtual && restantes > 0 ? <>{noRitmo ? 'No ritmo.' : <span className="txt-ambar">Abaixo do ritmo.</span>} Faltam {brl0(falta)}: {brl0(falta! / restantes)} por dia nos {restantes} dias que restam.</>
            : <>Ficou {brl0(falta)} abaixo da meta.</>}
        </div>
      </div>
    );
  };

  return (
    <div className="card meta-card">
      <div className="card-cab">
        <h2>Metas de {nomeMes(mes)}{proj ? ` · ${proj.nome}` : ''}</h2>
        {admin && !editando && (
          <button className="link" onClick={() => { setFat(meta?.faturamento?.toString().replace('.', ',') ?? ''); setLuc(meta?.lucro?.toString().replace('.', ',') ?? ''); setEditando(true); }}>
            {meta ? 'editar metas' : 'definir metas'}
          </button>
        )}
      </div>
      {editando ? (
        <form className="meta-form" onSubmit={async (e) => {
          e.preventDefault();
          const vf = reais(fat), vl = reais(luc);
          if (Number.isNaN(vf) || Number.isNaN(vl)) return toast('Valor inválido.', 'erro');
          try {
            await gravar('metas_mes', { id, mes: `${mes}-01`, projeto_id: proj?.id ?? null, faturamento: vf, lucro: vl }, meta ? id : undefined);
            fin.recarregar();
            setEditando(false);
            toast('Metas salvas.');
          } catch (er: any) { toast(er.message, 'erro'); }
        }}>
          <label className="campo">Faturamento bruto (R$)<input inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} placeholder="ex.: 120.000" autoFocus /></label>
          <label className="campo">Lucro líquido (R$)<input inputMode="decimal" value={luc} onChange={(e) => setLuc(e.target.value)} placeholder="depois dos gastos" /></label>
          <button type="button" className="b-lin" onClick={() => setEditando(false)}>Cancelar</button>
          <button className="b-azul">Salvar</button>
        </form>
      ) : meta && (meta.faturamento || meta.lucro) ? (
        <>
          <Barra rotulo="Faturamento bruto" real={fatReal} alvo={meta.faturamento} dica="Faturamento bruto do mês na Utmify" />
          <Barra rotulo="Lucro líquido" real={lucroReal} alvo={meta.lucro} dica="Lucro do tráfego na Utmify menos os gastos fixos e variáveis lançados" />
        </>
      ) : (
        <p className="mut pequeno" style={{ margin: 0 }}>
          Sem meta para {nomeMes(mes)}{proj ? ` no ${proj.nome}` : ''}. {admin ? 'Defina faturamento e lucro para acompanhar o ritmo do mês.' : 'Uma administradora pode definir.'}
        </p>
      )}
    </div>
  );
}
