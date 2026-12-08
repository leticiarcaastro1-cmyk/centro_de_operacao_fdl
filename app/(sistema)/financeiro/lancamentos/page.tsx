'use client';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { Modal, useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { apagarDe, fixoNoMes, gravar, mesAtual, mesesAntes, nomeMes, useFinanceiro } from '@/lib/financeiro';
import { brl, fd, hojeSP } from '@/lib/format';
import type { GastoFixo, GastoVariavel, Socio } from '@/lib/types';

type Aba = 'fixos' | 'variaveis' | 'socios';

export default function Lancamentos() {
  const fin = useFinanceiro();
  const base = useBase();
  const { admin } = useAuth();
  const [aba, setAba] = useState<Aba>('variaveis');
  const [mes, setMes] = useState(mesAtual());
  const [fixo, setFixo] = useState<Partial<GastoFixo> | null>(null);
  const [vari, setVari] = useState<Partial<GastoVariavel> | null>(null);
  const proj = base.projeto;
  const nomeProj = (id: string | null) => (id ? base.projetos.find((p) => p.id === id)?.nome ?? id : 'Empresa');
  const doProj = (pid: string | null) => !proj || pid === proj.id || !pid;

  const fixos = fin.fixos.filter((g) => doProj(g.projeto_id));
  const variaveis = fin.variaveis.filter((g) => g.data.startsWith(mes) && doProj(g.projeto_id));
  const totFixoMes = fixos.filter((g) => fixoNoMes(g, mesAtual())).reduce((s, g) => s + g.valor, 0);
  const totVar = variaveis.reduce((s, g) => s + g.valor, 0);
  const cats = (tipo: 'fixo' | 'variavel') => fin.categorias.filter((c) => c.tipo === 'ambos' || c.tipo === tipo).map((c) => c.nome);

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Gastos fixos e variáveis</h1>
          <p className="sub-pagina">
            Fixos se repetem todo mês (ferramentas, equipe, contador). Variáveis são lançados quando acontecem (freela, compra avulsa).
            Deixe o projeto em “Empresa” quando o gasto é de todos. {!admin && 'Só administradores podem lançar ou alterar.'}
          </p>
        </div>
      </div>
      <div className="barra">
        <div className="seg">
          <button className={aba === 'variaveis' ? 'on' : ''} onClick={() => setAba('variaveis')}>Variáveis</button>
          <button className={aba === 'fixos' ? 'on' : ''} onClick={() => setAba('fixos')}>Fixos</button>
          <button className={aba === 'socios' ? 'on' : ''} onClick={() => setAba('socios')}>Sócios</button>
        </div>
        {aba === 'variaveis' && (
          <select value={mes} onChange={(e) => setMes(e.target.value)}>
            {Array.from({ length: 12 }, (_, i) => mesesAntes(mesAtual(), i)).map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
          </select>
        )}
        <span style={{ flex: 1 }} />
        {admin && aba === 'variaveis' && (
          <button className="b-azul" onClick={() => setVari({ data: mes === mesAtual() ? hojeSP() : `${mes}-01`, categoria: 'Outros', projeto_id: proj?.id ?? null, pago: true })}>+ Gasto variável</button>
        )}
        {admin && aba === 'fixos' && (
          <button className="b-azul" onClick={() => setFixo({ categoria: 'Ferramentas e assinaturas', projeto_id: proj?.id ?? null, inicio: `${mesAtual()}-01`, ativo: true })}>+ Gasto fixo</button>
        )}
      </div>

      {aba === 'variaveis' && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="tabela">
            <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Projeto</th><th>Situação</th><th className="num">Valor</th><th /></tr></thead>
            <tbody>
              {variaveis.map((g) => (
                <tr key={g.id}>
                  <td>{fd(g.data)}</td>
                  <td>{g.link ? <a href={g.link} target="_blank" rel="noreferrer">{g.descricao}</a> : g.descricao}<div className="mut pequeno">{g.criado_por_nome}</div></td>
                  <td>{g.categoria}</td>
                  <td>{nomeProj(g.projeto_id)}</td>
                  <td>{g.pago ? <span className="chip ok">Pago</span> : <span className="chip atencao">A pagar</span>}</td>
                  <td className="num">{brl(g.valor)}</td>
                  <td>{admin && <button className="b-lin mini" onClick={() => setVari(g)}>Editar</button>}</td>
                </tr>
              ))}
              {variaveis.length === 0 && <tr><td colSpan={7} className="mut">Nenhum gasto variável em {nomeMes(mes)}.</td></tr>}
            </tbody>
            {variaveis.length > 0 && <tfoot><tr><td colSpan={5}><b>Total de {nomeMes(mes)}</b></td><td className="num"><b>{brl(totVar)}</b></td><td /></tr></tfoot>}
          </table>
        </div>
      )}

      {aba === 'fixos' && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="tabela">
            <thead><tr><th>Descrição</th><th>Categoria</th><th>Projeto</th><th>Vence</th><th>Vale de</th><th>Situação</th><th className="num">Valor por mês</th><th /></tr></thead>
            <tbody>
              {fixos.map((g) => (
                <tr key={g.id} className={g.ativo && fixoNoMes(g, mesAtual()) ? '' : 'apagado'}>
                  <td>{g.descricao}{g.observacao && <div className="mut pequeno">{g.observacao}</div>}</td>
                  <td>{g.categoria}</td>
                  <td>{nomeProj(g.projeto_id)}</td>
                  <td>{g.dia_venc ? `dia ${g.dia_venc}` : '—'}</td>
                  <td>{fd(g.inicio).slice(3)}{g.fim ? ` até ${fd(g.fim).slice(3)}` : ' em diante'}</td>
                  <td>{!g.ativo ? <span className="chip">Desligado</span> : fixoNoMes(g, mesAtual()) ? <span className="chip ok">Valendo</span> : <span className="chip">Fora do período</span>}</td>
                  <td className="num">{brl(g.valor)}</td>
                  <td>{admin && <button className="b-lin mini" onClick={() => setFixo(g)}>Editar</button>}</td>
                </tr>
              ))}
              {fixos.length === 0 && <tr><td colSpan={8} className="mut">Nenhum gasto fixo cadastrado.</td></tr>}
            </tbody>
            {fixos.length > 0 && <tfoot><tr><td colSpan={6}><b>Total valendo em {nomeMes(mesAtual())}</b></td><td className="num"><b>{brl(totFixoMes)}</b></td><td /></tr></tfoot>}
          </table>
        </div>
      )}

      {aba === 'socios' && <Socios socios={fin.socios} admin={admin} recarregar={fin.recarregar} />}

      <EditarFixo g={fixo} cats={cats('fixo')} onFechar={() => setFixo(null)} recarregar={fin.recarregar} />
      <EditarVariavel g={vari} cats={cats('variavel')} onFechar={() => setVari(null)} recarregar={fin.recarregar} />
    </>
  );
}

function CampoProjeto({ valor, onChange }: { valor: string | null | undefined; onChange: (v: string | null) => void }) {
  const { projetos } = useBase();
  return (
    <label className="campo">Projeto
      <select value={valor ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Empresa (todos)</option>
        {projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
    </label>
  );
}

const reais = (s: string) => {
  const n = +String(s).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

function EditarFixo({ g, cats, onFechar, recarregar }: { g: Partial<GastoFixo> | null; cats: string[]; onFechar: () => void; recarregar: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<GastoFixo>>({});
  const [valor, setValor] = useState('');
  useEffect(() => { if (g) { setF(g); setValor(g.valor != null ? String(g.valor).replace('.', ',') : ''); } }, [g]);
  const set = (k: keyof GastoFixo, v: any) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal aberto={!!g} titulo={g?.id ? 'Editar gasto fixo' : 'Novo gasto fixo'} onFechar={onFechar}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const v = reais(valor);
        if (!f.descricao?.trim() || !(v >= 0)) return toast('Preencha descrição e valor.', 'erro');
        try {
          const { id, criado_por_nome, ...campos } = f as any;
          await gravar('gastos_fixos', { ...campos, descricao: f.descricao.trim(), valor: v, fim: f.fim || null, dia_venc: f.dia_venc || null }, id);
          toast('Gasto fixo salvo.'); recarregar(); onFechar();
        } catch (er: any) { toast(er.message, 'erro'); }
      }}>
        <div className="fg">
          <label className="campo w">Descrição<input value={f.descricao ?? ''} onChange={(e) => set('descricao', e.target.value)} maxLength={120} placeholder="Ex.: Utmify, editor de vídeo, contador" autoFocus /></label>
          <label className="campo">Valor por mês (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" /></label>
          <label className="campo">Dia de vencimento<input type="number" min={1} max={31} value={f.dia_venc ?? ''} onChange={(e) => set('dia_venc', e.target.value ? +e.target.value : null)} /></label>
          <label className="campo">Categoria<select value={f.categoria ?? 'Outros'} onChange={(e) => set('categoria', e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
          <CampoProjeto valor={f.projeto_id} onChange={(v) => set('projeto_id', v)} />
          <label className="campo">Começa em<input type="month" value={(f.inicio ?? '').slice(0, 7)} onChange={(e) => set('inicio', e.target.value ? `${e.target.value}-01` : null)} required /></label>
          <label className="campo">Termina em (opcional)<input type="month" value={(f.fim ?? '').slice(0, 7)} onChange={(e) => set('fim', e.target.value ? `${e.target.value}-01` : null)} /></label>
          <label className="campo w">Observação<input value={f.observacao ?? ''} onChange={(e) => set('observacao', e.target.value)} maxLength={200} /></label>
          <label className="check w"><input type="checkbox" checked={f.ativo ?? true} onChange={(e) => set('ativo', e.target.checked)} /> Ativo (entra no resultado dos meses em que vale)</label>
        </div>
        <div className="rodape-modal" style={{ justifyContent: 'space-between' }}>
          {g?.id ? <button type="button" className="b-lin perigo" onClick={async () => {
            if (!confirm('Apagar este gasto fixo de todos os meses? Para parar de contar só daqui para frente, use “Termina em”.')) return;
            try { await apagarDe('gastos_fixos', { id: g.id! }); toast('Apagado.'); recarregar(); onFechar(); } catch (er: any) { toast(er.message, 'erro'); }
          }}>Apagar</button> : <span />}
          <span style={{ display: 'flex', gap: 8 }}><button type="button" className="b-lin" onClick={onFechar}>Cancelar</button><button className="b-azul">Salvar</button></span>
        </div>
      </form>
    </Modal>
  );
}

function EditarVariavel({ g, cats, onFechar, recarregar }: { g: Partial<GastoVariavel> | null; cats: string[]; onFechar: () => void; recarregar: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<GastoVariavel>>({});
  const [valor, setValor] = useState('');
  useEffect(() => { if (g) { setF(g); setValor(g.valor != null ? String(g.valor).replace('.', ',') : ''); } }, [g]);
  const set = (k: keyof GastoVariavel, v: any) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal aberto={!!g} titulo={g?.id ? 'Editar gasto variável' : 'Novo gasto variável'} onFechar={onFechar}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const v = reais(valor);
        if (!f.descricao?.trim() || !(v >= 0)) return toast('Preencha descrição e valor.', 'erro');
        try {
          const { id, criado_por_nome, ...campos } = f as any;
          await gravar('gastos_variaveis', { ...campos, descricao: f.descricao.trim(), valor: v, link: f.link || null }, id);
          toast('Gasto lançado.'); recarregar(); onFechar();
        } catch (er: any) { toast(er.message, 'erro'); }
      }}>
        <div className="fg">
          <label className="campo w">Descrição<input value={f.descricao ?? ''} onChange={(e) => set('descricao', e.target.value)} maxLength={160} placeholder="Ex.: edição de 4 criativos (freela)" autoFocus /></label>
          <label className="campo">Valor (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" /></label>
          <label className="campo">Data<input type="date" value={f.data ?? ''} onChange={(e) => set('data', e.target.value)} required /></label>
          <label className="campo">Categoria<select value={f.categoria ?? 'Outros'} onChange={(e) => set('categoria', e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
          <CampoProjeto valor={f.projeto_id} onChange={(v) => set('projeto_id', v)} />
          <label className="campo w">Link do comprovante (opcional)<input type="url" value={f.link ?? ''} onChange={(e) => set('link', e.target.value)} placeholder="https://…" /></label>
          <label className="check w"><input type="checkbox" checked={f.pago ?? true} onChange={(e) => set('pago', e.target.checked)} /> Já foi pago</label>
        </div>
        <div className="rodape-modal" style={{ justifyContent: 'space-between' }}>
          {g?.id ? <button type="button" className="b-lin perigo" onClick={async () => {
            if (!confirm('Apagar este lançamento?')) return;
            try { await apagarDe('gastos_variaveis', { id: g.id! }); toast('Apagado.'); recarregar(); onFechar(); } catch (er: any) { toast(er.message, 'erro'); }
          }}>Apagar</button> : <span />}
          <span style={{ display: 'flex', gap: 8 }}><button type="button" className="b-lin" onClick={onFechar}>Cancelar</button><button className="b-azul">Salvar</button></span>
        </div>
      </form>
    </Modal>
  );
}

function Socios({ socios, admin, recarregar }: { socios: Socio[]; admin: boolean; recarregar: () => void }) {
  const toast = useToast();
  const [lista, setLista] = useState<{ id?: string; nome: string; pct: string }[]>([]);
  useEffect(() => setLista(socios.map((s) => ({ id: s.id, nome: s.nome, pct: String(s.pct).replace('.', ',') }))), [socios]);
  const soma = useMemo(() => lista.reduce((s, x) => s + (reais(x.pct) || 0), 0), [lista]);
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <p className="mut pequeno" style={{ marginTop: 0 }}>Usado para dividir o lucro líquido no Resultado do mês.</p>
      {lista.map((s, i) => (
        <div key={s.id ?? i} className="socio-linha">
          <input value={s.nome} disabled={!admin} placeholder="Nome" onChange={(e) => setLista((l) => l.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
          <input value={s.pct} disabled={!admin} inputMode="decimal" style={{ width: 90 }} onChange={(e) => setLista((l) => l.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)))} />
          <span className="mut">%</span>
          {admin && <button className="x" aria-label="Tirar" onClick={() => setLista((l) => l.filter((_, j) => j !== i))}>×</button>}
        </div>
      ))}
      {admin && (
        <div className="acoes-linha" style={{ marginTop: 10 }}>
          <button className="b-lin mini" onClick={() => setLista((l) => [...l, { nome: '', pct: '' }])}>+ Sócio</button>
          <span className={`pequeno ${Math.abs(soma - 100) > 0.01 && lista.length ? 'txt-verm' : 'mut'}`}>Soma: {soma.toLocaleString('pt-BR')}%</span>
          <span style={{ flex: 1 }} />
          <button className="b-azul" disabled={lista.length > 0 && Math.abs(soma - 100) > 0.01} onClick={async () => {
            try {
              for (const s of socios) if (!lista.some((x) => x.id === s.id)) await apagarDe('socios', { id: s.id });
              for (const [i, s] of lista.entries()) {
                if (!s.nome.trim()) continue;
                await gravar('socios', { nome: s.nome.trim(), pct: reais(s.pct), ordem: i }, s.id);
              }
              toast('Divisão salva.'); recarregar();
            } catch (er: any) { toast(er.message, 'erro'); }
          }}>Salvar divisão</button>
        </div>
      )}
    </div>
  );
}
