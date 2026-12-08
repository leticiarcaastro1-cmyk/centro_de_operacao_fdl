'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useBase } from '@/lib/dados';
import { useAuth } from '@/components/Auth';
import { Modal, useToast } from '@/components/ui';
import { Kpi, SeloChip } from '@/components/Pecas';
import { sb } from '@/lib/supabase';
import { codigoCriativo } from '@/lib/metricas';
import { fotoResultado, sugestaoVeredito, useDesempenho } from '@/lib/esteira';
import { brl, brl0, fd, fdh, int, pct, relativo, x2 } from '@/lib/format';
import { VEREDITOS, type ItemEsteira, type Veredito } from '@/lib/types';

const ANGULOS = ['Dor / problema', 'Transformação / resultado', 'Prova / depoimento', 'Curiosidade', 'Autoridade', 'Oferta / preço', 'Comparação', 'Urgência'];
const FORMATOS = ['UGC', 'Vídeo falado', 'Demonstração do app', 'Antes e depois', 'Carrossel', 'Imagem estática', 'Animação', 'VSL curto'];
const DIA = 86400000;
const dias = (de: string, ate?: string | null) => Math.max(0, Math.floor(((ate ? new Date(ate).getTime() : Date.now()) - new Date(de).getTime()) / DIA));

export default function Esteira() {
  const base = useBase();
  const { admin, session } = useAuth();
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [verTodos, setVerTodos] = useState(false);
  const desempenho = useDesempenho();
  const uid = session?.user?.id;
  const params = useSearchParams();
  const cParam = params.get('c');
  useEffect(() => { if (cParam) setAberto(cParam); }, [cParam]);

  // marca como visto (zera o aviso do menu)
  useEffect(() => {
    if (!uid) return;
    const t = setTimeout(() => sb().from('perfis').update({ esteira_visto_em: new Date().toISOString() }).eq('id', uid).then(() => {}), 2500);
    return () => clearTimeout(t);
  }, [uid]);

  const L = base.esteira;
  const novos = L.filter((e) => e.etapa === 'novo').sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const teste = L.filter((e) => e.etapa === 'em_teste').sort((a, b) => (a.em_teste_em ?? '').localeCompare(b.em_teste_em ?? ''));
  const concl = L.filter((e) => e.etapa === 'concluido').sort((a, b) => (b.concluido_em ?? '').localeCompare(a.concluido_em ?? ''));
  const conclVis = verTodos ? concl : concl.filter((e) => dias(e.concluido_em!) <= 30);

  // Indicadores da esteira
  const ind = useMemo(() => {
    const testados = L.filter((e) => e.em_teste_em && dias(e.em_teste_em) <= 60);
    const lead = testados.map((e) => (new Date(e.em_teste_em!).getTime() - new Date(e.criado_em).getTime()) / DIA);
    const acertos = concl.filter((e) => e.veredito === 'vencedor' || e.veredito === 'na_meta').length;
    const ult28 = L.filter((e) => dias(e.criado_em) < 28).length;
    return {
      lead: lead.length ? lead.reduce((a, b) => a + b, 0) / lead.length : null,
      acerto: concl.length ? acertos / concl.length : null, acertos, concluidos: concl.length,
      porSemana: ult28 / 4, maisAntigo: novos[0] ? dias(novos[0].criado_em) : null,
    };
  }, [L, concl, novos]);

  const atual = L.find((e) => e.id === aberto) ?? null;
  const card = (e: ItemEsteira) => {
    const d = desempenho(e);
    const parado = e.etapa === 'novo' && dias(e.criado_em) >= 3;
    const minimo = 2 * (base.ref.eq.cpaEq ?? 25);
    return (
      <div key={e.id} className={`card-est ${parado ? 'atrasado' : ''}`} onClick={() => setAberto(e.id)}>
        <div className="top">
          <b>{e.codigo}</b>
          {e.veredito ? <span className={`chip ${VEREDITOS[e.veredito].classe}`}>{VEREDITOS[e.veredito].rotulo}</span>
            : e.etapa === 'novo' ? <span className="mut">{dias(e.criado_em) >= 1 ? `criado em ${fd(e.criado_em)}` : `criado ${relativo(e.criado_em)}`}</span>
            : <span className="mut">{dias(e.em_teste_em!)} dia(s) em teste</span>}
        </div>
        {e.titulo && <div>{e.titulo}</div>}
        <div className="linha">
          {e.angulo && <span className="chip">{e.angulo}</span>}
          {e.formato && <span className="chip">{e.formato}</span>}
        </div>
        <div className="linha"><span>por {e.criado_por_nome ?? '—'}</span>{e.etapa !== 'novo' && e.em_teste_em && <span>testado em {fd(e.em_teste_em)}</span>}</div>
        {parado && <div style={{ color: 'var(--ambar)' }}>Parado há {dias(e.criado_em)} dias aguardando teste</div>}
        {e.etapa !== 'novo' && d && (d.temDado ? (
          <>
            <div className="linha">
              <span>Invest. <b>{brl0(d.ind.invest)}</b></span>
              <span>ROI <b>{x2(d.ind.roi)}</b></span>
              <span>Compr. <b>{int(d.ind.compradores)}</b></span>
              <span>CPA <b>{brl(d.ind.cpaComprador)}</b></span>
            </div>
            {e.etapa === 'em_teste' && (
              <>
                <div className="barra-prog" title={`Gasto mínimo para julgar: ${brl(minimo)} (2× o CPA de empate)`}>
                  <div style={{ width: `${Math.min(100, (d.ind.invest / minimo) * 100)}%` }} />
                </div>
                <div className="linha"><SeloChip selo={d.sl.selo} motivo={d.sl.motivo} />{d.gar && <span>perde em: {d.gar.rotulo.split(' (')[0]}</span>}</div>
                {sugestaoVeredito(d)?.pronto && (
                  <div className="pronto-veredito">✔ Pronto para veredito: sugestão <b>{VEREDITOS[sugestaoVeredito(d)!.veredito].rotulo}</b></div>
                )}
              </>
            )}
          </>
        ) : <div className="mut">Ainda sem gasto registrado pela Utmify.</div>)}
      </div>
    );
  };

  return (
    <div>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Esteira de criativos</h1>
          <p className="sub-pagina" style={{ margin: 0 }}>
            Quem cria registra o criativo novo; a gestão de tráfego marca quando entrou em teste e dá o veredito. Quando a Utmify encontra um anúncio
            com o código do criativo no nome, ele passa para “Em teste” sozinho.
          </p>
        </div>
        <button className="b-azul" onClick={() => setNovo(true)}>+ Novo criativo</button>
      </div>

      <div className="kpis">
        <Kpi rotulo="Aguardando teste" valor={int(novos.length)} detalhe={ind.maisAntigo != null ? `mais antigo há ${ind.maisAntigo} dia(s)` : 'nenhum parado'} classe={ind.maisAntigo != null && ind.maisAntigo >= 3 ? 'destaque' : ''} />
        <Kpi rotulo="Da criação ao teste" valor={ind.lead != null ? `${x2(ind.lead)} dias` : '—'} detalhe="média dos últimos 60 dias" titulo="Tempo entre registrar o criativo e ele entrar em teste" />
        <Kpi rotulo="Em teste agora" valor={int(teste.length)} detalhe={(() => { const n = teste.filter((e) => sugestaoVeredito(desempenho(e))?.pronto).length; return n ? `${n} pronto(s) para veredito` : 'nenhum pronto para veredito'; })()} />
        <Kpi rotulo="Taxa de acerto" valor={pct(ind.acerto, 0)} detalhe={`${ind.acertos} de ${ind.concluidos} concluídos · mercado: 5–15%`} titulo="Vencedores + na meta ÷ testes concluídos" />
        <Kpi rotulo="Criativos novos por semana" valor={ind.porSemana.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} detalhe="últimas 4 semanas · referência: renovar a cada 7–14 dias" />
      </div>

      <div className="esteira-cols">
        <section className="col-est">
          <header><h2>Aguardando teste</h2><span className="mut pequeno">{novos.length}</span></header>
          <p className="dica">Criado e pronto para subir.</p>
          {novos.length ? novos.map(card) : <p className="vazio">Nada aguardando.</p>}
        </section>
        <section className="col-est">
          <header><h2>Em teste</h2><span className="mut pequeno">{teste.length}</span></header>
          <p className="dica">A barra mostra o gasto até o mínimo para julgar (2× o CPA de empate).</p>
          {teste.length ? teste.map(card) : <p className="vazio">Nenhum em teste.</p>}
        </section>
        <section className="col-est">
          <header><h2>Concluídos</h2><span className="mut pequeno">{concl.length}</span></header>
          <p className="dica">{verTodos ? 'Todos.' : 'Últimos 30 dias.'} <button className="b-lin mini" onClick={() => setVerTodos((v) => !v)}>{verTodos ? 'só 30 dias' : 'ver todos'}</button></p>
          {conclVis.length ? conclVis.map(card) : <p className="vazio">Nenhum concluído.</p>}
        </section>
      </div>

      <Aprendizados />

      <NovoCriativo aberto={novo} onFechar={() => setNovo(false)} />
      {atual && <Ficha item={atual} admin={admin} uid={uid} onFechar={() => setAberto(null)} />}
    </div>
  );
}

function Aprendizados() {
  const { esteira } = useBase();
  const linhas = (campo: 'angulo' | 'formato' | 'criado_por_nome') => {
    const m = new Map<string, { criados: number; testados: number; concl: number; acertos: number }>();
    for (const e of esteira) {
      const k = (e[campo] as string | null) || '(sem)';
      const x = m.get(k) ?? { criados: 0, testados: 0, concl: 0, acertos: 0 };
      x.criados++;
      if (e.em_teste_em) x.testados++;
      if (e.etapa === 'concluido') { x.concl++; if (e.veredito === 'vencedor' || e.veredito === 'na_meta') x.acertos++; }
      m.set(k, x);
    }
    return [...m.entries()].sort((a, b) => b[1].criados - a[1].criados);
  };
  if (!esteira.length) return null;
  const tabela = (titulo: string, campo: 'angulo' | 'formato' | 'criado_por_nome') => (
    <div>
      <h3>{titulo}</h3>
      <table className="tabela">
        <thead><tr><th>{titulo.replace('Por ', '').replace(/^./, (c) => c.toUpperCase())}</th><th className="num">Criados</th><th className="num">Testados</th><th className="num">Acertos</th><th className="num">Taxa</th></tr></thead>
        <tbody>{linhas(campo).map(([k, x]) => (
          <tr key={k}><td>{k}</td><td className="num">{x.criados}</td><td className="num">{x.testados}</td><td className="num">{x.acertos}</td><td className="num">{x.concl ? pct(x.acertos / x.concl, 0) : '—'}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
  return (
    <div className="card">
      <div className="card-cab"><h2>Aprendizados</h2><span className="mut pequeno">acerto = vencedor ou na meta, entre os testes concluídos</span></div>
      <div className="grade g3">{tabela('Por ângulo', 'angulo')}{tabela('Por formato', 'formato')}{tabela('Por criador', 'criado_por_nome')}</div>
    </div>
  );
}

function proximoCodigo(nomes: string[]) {
  let max = 0;
  for (const n of nomes) {
    const m = n.match(/^\s*(\d+)/);
    if (m && m[1].length <= 4) max = Math.max(max, +m[1]);
  }
  return String(max + 1);
}

function CamposCriativo({ f, set, desab }: { f: Record<string, string>; set: (k: string, v: string) => void; desab?: boolean }) {
  const { etiquetas } = useBase();
  const angulos = useMemo(() => [...new Set([...ANGULOS, ...[...etiquetas.values()].map((e) => e.angulo).filter(Boolean) as string[]])], [etiquetas]);
  const formatos = useMemo(() => [...new Set([...FORMATOS, ...[...etiquetas.values()].map((e) => e.formato).filter(Boolean) as string[]])], [etiquetas]);
  const c = (k: string) => ({ value: f[k] ?? '', onChange: (e: any) => set(k, e.target.value), disabled: desab });
  return (
    <div className="fg">
      <label className="campo w">Título curto<input {...c('titulo')} maxLength={80} placeholder="Ex.: mãe mostrando o app na mesa do café" /></label>
      <label className="campo">Ângulo<input list="est-angulos" {...c('angulo')} maxLength={60} /></label>
      <label className="campo">Formato<input list="est-formatos" {...c('formato')} maxLength={60} /></label>
      <label className="campo w">Gancho (primeiros 3 segundos)<input {...c('gancho')} maxLength={200} /></label>
      <label className="campo">Link do arquivo (Drive)<input type="url" {...c('link')} placeholder="https://…" /></label>
      <label className="campo">Produto<input {...c('produto')} maxLength={80} placeholder="Fórmula da Leitura" /></label>
      <label className="campo w">Observação<textarea rows={2} {...c('observacao')} maxLength={1000} /></label>
      <datalist id="est-angulos">{angulos.map((a) => <option key={a} value={a} />)}</datalist>
      <datalist id="est-formatos">{formatos.map((a) => <option key={a} value={a} />)}</datalist>
    </div>
  );
}

function NovoCriativo({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const base = useBase();
  const toast = useToast();
  const sugestao = useMemo(
    () => proximoCodigo([...[...base.objetos.values()].filter((o) => o.nivel === 'ad').map((o) => o.nome), ...base.esteira.map((e) => e.codigo)]),
    [base.objetos, base.esteira],
  );
  const [f, setF] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const projPadrao = base.projeto?.id ?? 'fdl';
  useEffect(() => {
    if (aberto) setF({ codigo: sugestao, projeto_id: projPadrao, produto: base.projetos.find((p) => p.id === projPadrao)?.nome ?? '' });
  }, [aberto, sugestao, projPadrao, base.projetos]);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal aberto={aberto} titulo="Registrar criativo novo" onFechar={onFechar} largura={640}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const codigo = codigoCriativo(f.codigo || '');
        if (!codigo) return toast('Informe o código.', 'erro');
        if (base.esteira.some((x) => x.codigo === codigo)) return toast(`O código ${codigo} já está na esteira.`, 'erro');
        setSalvando(true);
        const v = Object.fromEntries(['titulo', 'angulo', 'formato', 'gancho', 'link', 'produto', 'observacao'].map((k) => [k, (f[k] ?? '').trim() || null]));
        const { error } = await sb().from('esteira').insert({ codigo, ...v, projeto_id: f.projeto_id || null });
        setSalvando(false);
        if (error) return toast(/duplicate|23505/.test(error.message) ? `O código ${codigo} já existe.` : error.message, 'erro');
        toast(`Criativo ${codigo} registrado. A gestão de tráfego já foi avisada.`);
        onFechar();
      }}>
        <label className="campo">Código do criativo
          <input value={f.codigo ?? ''} onChange={(e) => set('codigo', e.target.value)} required maxLength={40} style={{ fontSize: 18, fontWeight: 700, width: 160 }} />
          <span className="pequeno">Sugestão: próximo número livre. Use exatamente este código no começo do nome do anúncio no Meta (ex.: “{codigoCriativo(f.codigo || sugestao)} FDL”) — é assim que o sistema reconhece quando ele entra no ar.</span>
        </label>
        <label className="campo">Projeto
          <select value={f.projeto_id ?? ''} onChange={(e) => setF((x) => ({ ...x, projeto_id: e.target.value, produto: base.projetos.find((p) => p.id === e.target.value)?.nome ?? x.produto }))} style={{ width: 240 }}>
            {base.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        <CamposCriativo f={f} set={set} />
        <div className="rodape-modal">
          <button type="button" className="b-lin" onClick={onFechar}>Cancelar</button>
          <button className="b-azul" disabled={salvando}>{salvando ? 'Salvando…' : 'Registrar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function Ficha({ item: e, admin, uid, onFechar }: { item: ItemEsteira; admin: boolean; uid?: string; onFechar: () => void }) {
  const base = useBase();
  const toast = useToast();
  const d = useDesempenho()(e);
  const podeEditar = admin || (e.criado_por === uid && e.etapa === 'novo');
  const [f, setF] = useState<Record<string, string>>({});
  const [onde, setOnde] = useState('');
  const [ver, setVer] = useState<Veredito>('vencedor');
  const [feedback, setFeedback] = useState('');
  const [coment, setComent] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const sug = e.etapa === 'em_teste' ? sugestaoVeredito(d) : null;
  useEffect(() => {
    if (sug?.pronto && !e.veredito) setVer(sug.veredito);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.id, sug?.pronto, sug?.veredito]);
  useEffect(() => {
    setF({ titulo: e.titulo ?? '', angulo: e.angulo ?? '', formato: e.formato ?? '', gancho: e.gancho ?? '', link: e.link ?? '', produto: e.produto ?? '', observacao: e.observacao ?? '' });
    setOnde(e.teste_onde ?? '');
    setFeedback(e.feedback ?? '');
    if (e.veredito) setVer(e.veredito);
  }, [e]);
  const eventos = base.eventosEsteira.filter((v) => v.esteira_id === e.id);
  const campanhas = [...base.objetos.values()].filter((o) => o.nivel === 'campaign' && (o.status_efetivo ?? o.status) === 'ACTIVE');
  const sujo = ['titulo', 'angulo', 'formato', 'gancho', 'link', 'produto', 'observacao'].some((k) => (f[k] ?? '') !== ((e as any)[k] ?? ''));

  const atualizar = async (patch: Partial<ItemEsteira>, ok: string) => {
    setOcupado(true);
    const { error } = await sb().from('esteira').update(patch).eq('id', e.id);
    setOcupado(false);
    if (error) toast(/SO_ADMIN/.test(error.message) ? 'Só a administradora muda a etapa e o veredito.' : /SO_AUTOR/.test(error.message) ? 'Só quem criou edita, e só enquanto aguarda teste.' : error.message, 'erro');
    else toast(ok);
  };

  return (
    <Modal aberto titulo={`Criativo ${e.codigo}${e.titulo ? ' · ' + e.titulo : ''}`} onFechar={onFechar} largura={820}>
      <div className="ficha-est">
        <p className="mut pequeno" style={{ marginTop: 0 }}>
          Criado por {e.criado_por_nome ?? '—'} em {fdh(e.criado_em)}
          {e.em_teste_em && <> · em teste desde {fdh(e.em_teste_em)} ({e.em_teste_origem === 'auto' ? 'detectado no Meta' : e.em_teste_por_nome}){e.teste_onde && <> em <b>{e.teste_onde}</b></>}</>}
          {e.concluido_em && <> · concluído em {fdh(e.concluido_em)} por {e.concluido_por_nome}</>}
        </p>

        {e.etapa !== 'novo' && d && (d.temDado ? (() => { const dd = d as any; const motivoGar: string = dd.gar ? `perde em: ${dd.gar.rotulo.split(' (')[0]}` : dd.sl.motivo; return (
          <div className="kpis" style={{ marginBottom: 8 }}>
            <Kpi rotulo="Investimento no teste" valor={brl0(d.ind.invest)} detalhe={`${d.dias} dia(s) com gasto`} />
            <Kpi rotulo="ROI" valor={x2(d.ind.roi)} detalhe={`meta ${x2(base.ref.meta.roi)}`} />
            <Kpi rotulo="Compradores" valor={int(d.ind.compradores)} detalhe={`CPA ${brl(d.ind.cpaComprador)}`} />
            <Kpi rotulo="Leitura" valor={<SeloChip selo={d.sl.selo} />} detalhe={motivoGar} />
          </div>
        ); })() : <p className="mut">A Utmify ainda não registrou gasto para o código {e.codigo}.</p>)}

        {admin && e.etapa === 'novo' && (
          <div className="acoes">
            <label className="campo">Onde entrou em teste (campanha ou conjunto)
              <input list="est-camps" value={onde} onChange={(x) => setOnde(x.target.value)} placeholder="Escolha ou escreva" />
            </label>
            <datalist id="est-camps">{campanhas.map((c) => <option key={c.id} value={c.nome} />)}</datalist>
            <button className="b-azul" disabled={ocupado} onClick={() => atualizar({ etapa: 'em_teste', teste_onde: onde.trim() || null }, `${e.codigo} marcado como em teste.`)}>Entrou em teste</button>
          </div>
        )}
        {e.etapa === 'em_teste' && sug && (
          <div className={`sugestao ${sug.pronto ? 'pronta' : ''}`}>
            {sug.pronto ? (
              <>Sugestão do sistema: <b>{VEREDITOS[sug.veredito].rotulo}</b> — {sug.motivo}. {admin ? 'Confira e conclua abaixo.' : 'A gestão de tráfego confirma o veredito.'}</>
            ) : (
              <>Ainda cedo para julgar: {sug.motivo}.</>
            )}
          </div>
        )}
        {admin && e.etapa === 'em_teste' && (
          <div className="acoes">
            <label className="campo" style={{ maxWidth: 180 }}>Veredito
              <select value={ver} onChange={(x) => setVer(x.target.value as Veredito)}>
                {(Object.keys(VEREDITOS) as Veredito[]).map((k) => <option key={k} value={k}>{VEREDITOS[k].rotulo}</option>)}
              </select>
            </label>
            <label className="campo">Feedback para quem criou<input value={feedback} onChange={(x) => setFeedback(x.target.value)} maxLength={500} placeholder="Ex.: gancho forte, corpo longo — testar versão de 30s" /></label>
            <button className="b-azul" disabled={ocupado} onClick={() => atualizar({ etapa: 'concluido', veredito: ver, feedback: feedback.trim() || null, resultado: { ...fotoResultado(d as any), sugerido: sug?.pronto ? sug.veredito : null } } as any, 'Teste concluído.')}>Concluir teste</button>
            <button className="b-lin" disabled={ocupado} onClick={() => atualizar({ etapa: 'novo' }, 'Voltou para aguardando teste.')}>Voltar para aguardando</button>
          </div>
        )}
        {e.etapa === 'concluido' && (
          <div className="acoes">
            <span className={`chip ${VEREDITOS[e.veredito ?? 'pausado'].classe}`}>{VEREDITOS[e.veredito ?? 'pausado'].rotulo}</span>
            <span style={{ flex: 1 }}>{e.feedback || <span className="mut">Sem feedback.</span>}</span>
            {admin && <button className="b-lin mini" disabled={ocupado} onClick={() => atualizar({ etapa: 'em_teste' }, 'Teste reaberto.')}>Reabrir teste</button>}
          </div>
        )}

        <CamposCriativo f={f} set={(k, v) => setF((x) => ({ ...x, [k]: v }))} desab={!podeEditar} />
        <div className="rodape-modal" style={{ justifyContent: 'space-between' }}>
          <span>
            <Link href={`/criativo/${encodeURIComponent(e.codigo)}`} className="pequeno">Abrir a ficha completa do criativo</Link>
            {' · '}
            <Link className="pequeno" href={`/tarefas?nova=1&area=Criativo&titulo=${encodeURIComponent(`Criativo ${e.codigo}: `)}&link=${encodeURIComponent(`/esteira?c=${e.id}`)}&projeto=${e.projeto_id ?? ''}`}>Criar tarefa ligada a este criativo</Link>
            {f.link && <> · <a href={f.link} target="_blank" rel="noreferrer" className="pequeno">abrir arquivo</a></>}
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            {(admin || (e.criado_por === uid && e.etapa === 'novo')) && (
              <button className="b-lin perigo mini" onClick={async () => {
                if (!confirm(`Excluir o criativo ${e.codigo} da esteira?`)) return;
                const { error } = await sb().from('esteira').delete().eq('id', e.id);
                if (error) toast(error.message, 'erro'); else { toast('Excluído.'); onFechar(); }
              }}>Excluir</button>
            )}
            {podeEditar && (
              <button className="b-azul" disabled={!sujo || ocupado} onClick={() =>
                atualizar(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null])) as any, 'Alterações salvas.')}>Salvar alterações</button>
            )}
          </span>
        </div>

        <h3 style={{ marginTop: 14 }}>Conversa e histórico</h3>
        <form onSubmit={async (x) => {
          x.preventDefault();
          if (!coment.trim()) return;
          const { error } = await sb().from('esteira_eventos').insert({ esteira_id: e.id, tipo: 'comentario', texto: coment.trim() });
          if (error) toast(error.message, 'erro'); else setComent('');
        }} style={{ display: 'flex', flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          <input value={coment} onChange={(x) => setComent(x.target.value)} placeholder="Escreva um comentário para a equipe…" maxLength={1000} />
          <button className="b-azul" disabled={!coment.trim()}>Enviar</button>
        </form>
        {[...eventos].reverse().map((v) => (
          <div key={v.id} className={`coment ${v.tipo === 'comentario' ? '' : 'sis'}`}>
            <div className="quem">{v.autor_nome ?? '—'} · {fdh(v.criado_em)}</div>
            <div>{v.tipo === 'comentario' ? v.texto : `● ${v.texto}`}</div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
