'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { Modal, useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { useDesempenho } from '@/lib/esteira';
import { sb } from '@/lib/supabase';
import { brl, brl0, fd, int, normaliza, pct, x2 } from '@/lib/format';
import { VEREDITOS, type ItemEsteira, type Veredito } from '@/lib/types';

type Licao = { id: string; texto: string; tema: string; etiquetas: string[]; codigo: string | null; projeto_id: string | null; autor_id: string | null; autor_nome: string | null; criado_em: string };
const TEMAS = ['Criativo', 'Gancho', 'Público', 'Oferta', 'Página / funil', 'Escala', 'Pagamento', 'Outro'];

export default function Aprendizados() {
  const base = useBase();
  const { session, admin } = useAuth();
  const uid = session?.user?.id;
  const toast = useToast();
  const desempenho = useDesempenho();
  const [licoes, setLicoes] = useState<Licao[]>([]);
  const [busca, setBusca] = useState('');
  const [ver, setVer] = useState<'' | Veredito>('');
  const [angulo, setAngulo] = useState('');
  const [formato, setFormato] = useState('');
  const [nova, setNova] = useState<Partial<Licao> | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await sb().from('licoes').select('*').order('criado_em', { ascending: false }).limit(300);
    setLicoes((data ?? []) as Licao[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const b = normaliza(busca);
  const concl = useMemo(() => base.esteira.filter((e) => e.etapa === 'concluido').sort((a, c) => (c.concluido_em ?? '').localeCompare(a.concluido_em ?? '')), [base.esteira]);
  const testes = concl.filter((e) =>
    (!ver || e.veredito === ver) && (!angulo || e.angulo === angulo) && (!formato || e.formato === formato) &&
    (!b || normaliza([e.codigo, e.titulo, e.angulo, e.formato, e.gancho, e.feedback, e.observacao, e.criado_por_nome].join(' ')).includes(b)));
  const lics = licoes.filter((l) => (!base.projeto || !l.projeto_id || l.projeto_id === base.projeto.id) && (!b || normaliza(l.texto + ' ' + l.tema + ' ' + (l.codigo ?? '')).includes(b)));
  const angulos = [...new Set(concl.map((e) => e.angulo).filter(Boolean))] as string[];
  const formatos = [...new Set(concl.map((e) => e.formato).filter(Boolean))] as string[];

  // O que mais funciona: taxa de acerto por ângulo e formato (mín. 2 testes)
  const ranking = (campo: 'angulo' | 'formato' | 'gancho') => {
    const m = new Map<string, { n: number; ok: number }>();
    for (const e of concl) {
      const k = (e[campo] as string | null)?.trim();
      if (!k) continue;
      const x = m.get(k) ?? { n: 0, ok: 0 };
      x.n++;
      if (e.veredito === 'vencedor' || e.veredito === 'na_meta') x.ok++;
      m.set(k, x);
    }
    return [...m.entries()].filter(([, x]) => x.n >= 2).sort((a, c) => c[1].ok / c[1].n - a[1].ok / a[1].n || c[1].n - a[1].n).slice(0, 6);
  };

  const resultado = (e: ItemEsteira) => {
    if (e.resultado) return e.resultado as { invest: number; roi: number | null; compradores: number; cpa: number | null; dias: number };
    const d = desempenho(e);
    return d && d.temDado ? { invest: d.ind.invest, roi: d.ind.roi, compradores: d.ind.compradores, cpa: d.ind.cpaComprador, dias: d.dias } : null;
  };

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Biblioteca de aprendizados</h1>
          <p className="sub-pagina">Tudo que a operação já testou e aprendeu, num lugar só: os testes concluídos da esteira (com o resultado guardado) e as lições anotadas pela equipe.</p>
        </div>
        <button className="b-azul" onClick={() => setNova({ tema: 'Criativo', projeto_id: base.projeto?.id ?? null })}>+ Anotar lição</button>
      </div>

      <div className="barra">
        <input className="busca" placeholder="Buscar por código, ângulo, gancho, feedback…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={ver} onChange={(e) => setVer(e.target.value as any)}>
          <option value="">Todos os vereditos</option>
          {(Object.keys(VEREDITOS) as Veredito[]).map((k) => <option key={k} value={k}>{VEREDITOS[k].rotulo}</option>)}
        </select>
        <select value={angulo} onChange={(e) => setAngulo(e.target.value)}>
          <option value="">Todos os ângulos</option>{angulos.map((a) => <option key={a}>{a}</option>)}
        </select>
        <select value={formato} onChange={(e) => setFormato(e.target.value)}>
          <option value="">Todos os formatos</option>{formatos.map((a) => <option key={a}>{a}</option>)}
        </select>
      </div>

      <div className="grade g3" style={{ marginBottom: 14 }}>
        {(['angulo', 'formato', 'gancho'] as const).map((c) => {
          const r = ranking(c);
          return (
            <div key={c} className="card">
              <div className="card-cab"><h2>O que mais acerta · {c === 'angulo' ? 'ângulo' : c}</h2><span className="mut pequeno">mín. 2 testes</span></div>
              {r.length ? (
                <table className="tabela">
                  <tbody>{r.map(([k, x]) => (
                    <tr key={k}><td>{k}</td><td className="num mut">{x.ok}/{x.n}</td><td className="num"><b>{pct(x.ok / x.n, 0)}</b></td></tr>
                  ))}</tbody>
                </table>
              ) : <p className="mut pequeno">Ainda sem testes suficientes com {c === 'angulo' ? 'ângulo' : c} preenchido.</p>}
            </div>
          );
        })}
      </div>

      <div className="grade g21">
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <div className="card-cab" style={{ padding: '14px 16px 0' }}><h2>Testes concluídos</h2><span className="mut pequeno">{testes.length} de {concl.length}</span></div>
          <table className="tabela">
            <thead><tr><th>Criativo</th><th>Ângulo · formato</th><th>Veredito</th><th className="num">Gasto</th><th className="num">ROI</th><th className="num">Compr.</th><th className="num">CPA</th><th>Aprendizado</th></tr></thead>
            <tbody>
              {testes.map((e) => {
                const r = resultado(e);
                return (
                  <tr key={e.id}>
                    <td><Link href={`/esteira?c=${e.id}`}><b>{e.codigo}</b></Link>{e.titulo && <div className="mut pequeno">{e.titulo}</div>}<div className="mut pequeno">{e.criado_por_nome} · {e.concluido_em ? fd(e.concluido_em) : ''}</div></td>
                    <td>{[e.angulo, e.formato].filter(Boolean).join(' · ') || <span className="mut">—</span>}{e.gancho && <div className="mut pequeno">“{e.gancho}”</div>}</td>
                    <td><span className={`chip ${VEREDITOS[e.veredito ?? 'pausado'].classe}`}>{VEREDITOS[e.veredito ?? 'pausado'].rotulo}</span></td>
                    <td className="num">{r ? brl0(r.invest) : '—'}</td>
                    <td className="num">{r ? x2(r.roi) : '—'}</td>
                    <td className="num">{r ? int(r.compradores) : '—'}</td>
                    <td className="num">{r ? brl(r.cpa) : '—'}</td>
                    <td style={{ maxWidth: 280 }}>{e.feedback || <span className="mut">—</span>}</td>
                  </tr>
                );
              })}
              {!testes.length && <tr><td colSpan={8} className="mut">Nenhum teste concluído com esses filtros. Os testes aparecem aqui quando recebem veredito na esteira.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="card">
          <div className="card-cab"><h2>Lições da equipe</h2><span className="mut pequeno">{lics.length}</span></div>
          {!lics.length && <p className="mut pequeno">Nenhuma lição anotada ainda. Ex.: “Gancho com pergunta para a mãe segura 2× mais nos 3 primeiros segundos”.</p>}
          {lics.map((l) => (
            <div key={l.id} className="licao">
              <div className="ct-chips">
                <span className="chip">{l.tema}</span>
                {l.codigo && <Link href={`/criativo/${encodeURIComponent(l.codigo)}`} className="chip">{l.codigo}</Link>}
                {l.projeto_id && <span className="chip">{base.projetos.find((p) => p.id === l.projeto_id)?.nome}</span>}
              </div>
              <div className="licao-txt">{l.texto}</div>
              <div className="mut pequeno">
                {l.autor_nome} · {fd(l.criado_em)}
                {(l.autor_id === uid || admin) && (
                  <button className="link" onClick={async () => {
                    if (!confirm('Apagar esta lição?')) return;
                    const { error } = await sb().from('licoes').delete().eq('id', l.id);
                    if (error) toast(error.message, 'erro'); else carregar();
                  }}>apagar</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal aberto={!!nova} titulo="Anotar lição" onFechar={() => setNova(null)} largura={560}>
        {nova && (
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (!nova.texto?.trim()) return;
            const { error } = await sb().from('licoes').insert({ texto: nova.texto.trim(), tema: nova.tema, codigo: nova.codigo?.trim() || null, projeto_id: nova.projeto_id || null });
            if (error) return toast(error.message, 'erro');
            toast('Lição guardada.');
            setNova(null);
            carregar();
          }}>
            <label className="campo">O que aprendemos
              <textarea rows={4} autoFocus maxLength={1500} value={nova.texto ?? ''} onChange={(e) => setNova({ ...nova, texto: e.target.value })}
                placeholder="Seja específico: o que foi feito, o que aconteceu, o que fazer da próxima vez." />
            </label>
            <div className="fg3">
              <label className="campo">Tema<select value={nova.tema} onChange={(e) => setNova({ ...nova, tema: e.target.value })}>{TEMAS.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="campo">Criativo (opcional)<input value={nova.codigo ?? ''} onChange={(e) => setNova({ ...nova, codigo: e.target.value })} placeholder="ex.: 165" maxLength={30} /></label>
              <label className="campo">Projeto
                <select value={nova.projeto_id ?? ''} onChange={(e) => setNova({ ...nova, projeto_id: e.target.value || null })}>
                  <option value="">Todos</option>{base.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </label>
            </div>
            <div className="rodape-modal">
              <button type="button" className="b-lin" onClick={() => setNova(null)}>Cancelar</button>
              <button className="b-azul" disabled={!nova.texto?.trim()}>Guardar</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
