'use client';
import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useBase, usePeriodo, type Periodo } from '@/lib/dados';
import { agrupar, codigoCriativo, diagnostico, fadiga, indicadores, selo, somar, type PontoDia } from '@/lib/metricas';
import { brl, brl0, diasEntre, fd, fdc, fdh, hojeSP, int, pct, relativo, somaDias, x2 } from '@/lib/format';
import { Cobertura, Kpi, SeletorPeriodo, SeloChip, StatusChip } from '@/components/Pecas';
import { infoOrcamento, textoMarco } from '@/lib/orcamento';
import { LinhaTempo } from '@/components/Graficos';
import { useToast } from '@/components/ui';
import { sb } from '@/lib/supabase';
import { TIPOS_MARCO } from '@/lib/types';

const ANGULOS = ['Dor / problema', 'Transformação / resultado', 'Prova / depoimento', 'Curiosidade', 'Autoridade', 'Oferta / preço', 'Comparação', 'Urgência'];
const FORMATOS = ['UGC', 'Vídeo falado', 'Demonstração do app', 'Antes e depois', 'Carrossel', 'Imagem estática', 'Animação', 'VSL curto'];

export default function Criativo({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo: bruto } = use(params);
  const codigo = decodeURIComponent(bruto);
  const base = useBase();
  const toast = useToast();
  const [p, setP] = useState<Periodo>('30d');
  const per = usePeriodo(p);
  const fronts = base.config.produtos_front;
  const { eq, ind: ref, meta } = base.ref;
  const doCriativo = (id: string) => codigoCriativo(base.objetos.get(id)?.nome ?? id) === codigo;

  const linhas = per.linhas.filter((l) => doCriativo(l.objeto_id));
  const ind = indicadores(somar(linhas, fronts));
  const sl = selo(ind, eq, base.config);
  const diag = diagnostico(ind, ref);

  const de30 = somaDias(hojeSP(), -29);
  const dias = diasEntre(de30, hojeSP());
  const diario = base.diario.filter((l) => l.data! >= de30 && doCriativo(l.objeto_id));
  const porDia = agrupar(diario, (l) => l.data!);
  const serie = dias.map((d) => (porDia.has(d) ? indicadores(somar(porDia.get(d)!, fronts)) : null));
  const pontos: PontoDia[] = dias.filter((d) => d >= somaDias(hojeSP(), -13) && porDia.has(d)).map((d) => ({ data: d, soma: somar(porDia.get(d)!, fronts) }));
  const fd_ = fadiga(pontos, base.config);

  const ads = [...base.objetos.values()].filter((o) => o.nivel === 'ad' && doCriativo(o.id));
  const idsRel = new Set(ads.flatMap((a) => [a.id, a.conjunto_id ?? '', a.campanha_id ?? '']).filter(Boolean));
  const marcos = base.marcos.filter((m) => idsRel.has(m.objeto_id ?? '') || (m.tipo === 'criativo' && (m.texto ?? '').includes(codigo)));
  const orc = infoOrcamento(codigo, base.objetos, base.marcos, ads);
  const mg = marcos.map((m) => ({ data: m.data, texto: `${TIPOS_MARCO[m.tipo]}: ${m.texto ?? ''}` }));
  const porAd = agrupar(linhas, (l) => l.objeto_id);
  const criado = ads.map((a) => a.criado_meta).filter(Boolean).sort()[0];

  const naEsteira = base.esteira.find((x) => x.codigo === codigo);
  if (!ads.length && !linhas.length && !naEsteira)
    return <div className="caixa">Criativo “{codigo}” não encontrado. <Link href="/criativos">Voltar</Link></div>;

  return (
    <div>
      <Link href="/criativos" className="pequeno">← Criativos</Link>
      <div className="cr-cab" style={{ marginTop: 6 }}>
        <div>
          <h1>Criativo {codigo} {base.etiquetas.get(codigo)?.titulo && <span className="mut" style={{ fontWeight: 400 }}>· {base.etiquetas.get(codigo)!.titulo}</span>}</h1>
          <p className="mut" style={{ margin: '4px 0 0' }}>
            <SeloChip selo={sl.selo} /> {sl.motivo}. {criado && <>No ar desde {fd(criado)}.</>} {ads.length} anúncio(s).
            {naEsteira && <> · <Link href="/esteira">na esteira: {naEsteira.etapa === 'novo' ? 'aguardando teste' : naEsteira.etapa === 'em_teste' ? 'em teste' : 'teste concluído'}{naEsteira.criado_por_nome ? `, criado por ${naEsteira.criado_por_nome}` : ''}</Link></>}
          </p>
        </div>
        <SeletorPeriodo valor={p} onChange={setP} />
      </div>
      <Cobertura {...per} />

      <div className="kpis">
        <Kpi
          rotulo="Orçamento por dia"
          valor={orc.total != null ? brl0(orc.total) : '—'}
          detalhe={orc.fontes.length ? orc.fontes.map((f) => `${f.nivel === 'adset' ? 'conjunto' : 'campanha CBO'} ${f.nome}`).join(' · ') + (orc.ativos ? '' : ' (pausado)') : 'sem orçamento registrado'}
          titulo={orc.compartilhado ? 'Orçamento de campanha (CBO): é dividido entre os anúncios da campanha.' : 'Orçamento do conjunto (ABO).'}
        />
        <Kpi
          rotulo="Última alteração"
          valor={orc.ultima ? relativo(orc.ultima.quando) : '—'}
          detalhe={orc.ultima ? <>{textoMarco(orc.ultima)} · {orc.ultima.objeto_nome}{orc.ultimoOrcamento && orc.ultimoOrcamento !== orc.ultima && <><br />orçamento: {textoMarco(orc.ultimoOrcamento)} {relativo(orc.ultimoOrcamento.quando)}</>}</> : 'nenhuma mudança registrada'}
          titulo={orc.ultima ? fdh(orc.ultima.quando) : undefined}
        />
        <Kpi rotulo="Investimento" valor={brl0(ind.invest)} />
        <Kpi rotulo="Lucro" valor={<span className={ind.lucro >= 0 ? 'bom' : 'mau'}>{brl0(ind.lucro)}</span>} detalhe={`margem ${pct(ind.margem)}`} />
        <Kpi rotulo="ROI" valor={<span className={ind.roi != null && ind.roi >= meta.roi ? 'bom' : ind.roi != null && ind.roi < 1 ? 'mau' : ''}>{x2(ind.roi)}</span>} detalhe={`meta ${x2(meta.roi)} · ROAS ${x2(ind.roas)}`} />
        <Kpi rotulo="Compradores" valor={int(ind.compradores)} detalhe={`${x2(1 + (ind.extrasPorComprador ?? 0))} itens por pessoa`} />
        <Kpi rotulo="CPA por comprador" valor={brl(ind.cpaComprador)} detalhe={`meta ${brl(meta.cpa)} · empate ${brl(eq.cpaEq)}`} />
        <Kpi rotulo="CPM" valor={brl(ind.cpm)} detalhe={`ref. ${brl(ref.cpm)}`} />
        <Kpi rotulo="Frequência" valor={x2(ind.freq)} detalhe={`limite ${x2(base.config.freq_limite)}`} />
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-cab">
          <h2>Onde este criativo ganha e perde</h2>
          <span className="mut pequeno">comparado com a referência: {base.ref.rotulo}</span>
        </div>
        <div className="diag">
          {diag.map((d) => (
            <div key={d.k} className={d.mau ? 'mau' : d.bom ? 'bom' : ''} title={d.mau ? d.problema : undefined}>
              <div className="t">{d.rotulo}</div>
              <div className="v">{d.k === 'ctr' ? pct(d.v, 2) : pct(d.v, d.k === 'ret75' ? 1 : 0)}</div>
              <div className="c">ref. {d.k === 'ctr' ? pct(d.b, 2) : pct(d.b, d.k === 'ret75' ? 1 : 0)} {d.razao != null && `· ${d.razao >= 1 ? '+' : ''}${Math.round((d.razao - 1) * 100)}%`}</div>
              {d.mau && <div className="pequeno" style={{ color: 'var(--vermelho)', marginTop: 4 }}>{d.problema}</div>}
            </div>
          ))}
        </div>
        {fd_ && (
          <p className={fd_.fadigado ? 'aviso alerta' : 'mut pequeno'} style={{ marginBottom: 0 }}>
            {fd_.fadigado ? '◐ Sinais de fadiga: ' : 'Fadiga: sem sinal forte. '}
            {fd_.sinais.length ? fd_.sinais.join(' · ') : `CTR ${Math.round(-fd_.quedaCtr * 100)}% em relação ao melhor trecho de 3 dias`}
          </p>
        )}
      </div>

      <div className="grade g2" style={{ marginBottom: 14 }}>
        <div className="card">
          <h3>CPA por comprador por dia</h3>
          <LinhaTempo dias={dias} fmt={(v) => brl(v)} zero={false} marcos={mg}
            series={[{ nome: 'CPA por comprador', valores: serie.map((x) => x?.cpaComprador ?? null) }]} />
        </div>
        <div className="card">
          <h3>Gancho e CTR por dia</h3>
          <LinhaTempo dias={dias} fmt={(v) => pct(v, 1)} marcos={mg}
            series={[{ nome: 'Gancho (3s ÷ impressões)', valores: serie.map((x) => x?.hook ?? null) }, { nome: 'CTR', valores: serie.map((x) => x?.ctr ?? null) }]} />
        </div>
      </div>

      <div className="grade g21">
        <div className="pilha">
          <div className="card scroll">
            <h3>Onde ele está rodando</h3>
            <table className="tabela">
              <thead><tr><th>Anúncio</th><th>Campanha / conjunto</th><th>Status</th><th className="num">Invest.</th><th className="num">Compr.</th><th className="num">CPA/compr.</th><th className="num">ROI</th></tr></thead>
              <tbody>
                {ads.map((a) => {
                  const i = indicadores(somar(porAd.get(a.id) ?? [], fronts));
                  return (
                    <tr key={a.id}>
                      <td>{a.nome}</td>
                      <td className="nome pequeno" title={base.objetos.get(a.campanha_id ?? '')?.nome}>
                        {base.objetos.get(a.campanha_id ?? '')?.nome ?? '—'}<div className="mut">{base.objetos.get(a.conjunto_id ?? '')?.nome}</div>
                      </td>
                      <td><StatusChip o={a} /></td>
                      <td className="num">{brl0(i.invest)}</td>
                      <td className="num">{int(i.compradores)}</td>
                      <td className="num">{brl(i.cpaComprador)}</td>
                      <td className="num">{x2(i.roi)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="card">
            <div className="card-cab"><h3 style={{ margin: 0 }}>Marcos ligados a este criativo</h3><Link href="/marcos" className="pequeno">registrar</Link></div>
            {marcos.length ? (
              <table className="tabela"><tbody>
                {marcos.map((m) => (
                  <tr key={m.id}>
                    <td className="mut" style={{ whiteSpace: 'nowrap' }}>{m.origem === 'manual' ? fdh(m.quando) : fdc(m.data)}</td>
                    <td><span className="chip">{TIPOS_MARCO[m.tipo]}</span></td>
                    <td>{m.texto} <span className="mut">· {m.objeto_nome}</span></td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p className="vazio">Nenhum marco.</p>}
          </div>
        </div>
        <Etiquetas codigo={codigo} onSalvo={() => toast('Etiquetas salvas.')} />
      </div>
    </div>
  );
}

function Etiquetas({ codigo, onSalvo }: { codigo: string; onSalvo: () => void }) {
  const base = useBase();
  const toast = useToast();
  const atual = base.etiquetas.get(codigo);
  const [f, setF] = useState({ titulo: '', angulo: '', formato: '', gancho: '', link: '', notas: '' });
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    setF({ titulo: atual?.titulo ?? '', angulo: atual?.angulo ?? '', formato: atual?.formato ?? '', gancho: atual?.gancho ?? '', link: atual?.link ?? '', notas: atual?.notas ?? '' });
  }, [atual]);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const angulos = useMemo(() => [...new Set([...ANGULOS, ...[...base.etiquetas.values()].map((e) => e.angulo).filter(Boolean) as string[]])], [base.etiquetas]);
  const formatos = useMemo(() => [...new Set([...FORMATOS, ...[...base.etiquetas.values()].map((e) => e.formato).filter(Boolean) as string[]])], [base.etiquetas]);
  return (
    <form className="card" onSubmit={async (e) => {
      e.preventDefault();
      setSalvando(true);
      const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.trim() || null]));
      const { error } = await sb().from('criativos').upsert({ codigo, ...v }, { onConflict: 'codigo' });
      setSalvando(false);
      if (error) toast(error.message, 'erro');
      else onSalvo();
    }}>
      <div className="card-cab"><h3 style={{ margin: 0 }}>Etiquetas do criativo</h3>{atual && <span className="mut pequeno">por {atual.atualizado_por} · {fdh(atual.atualizado_em)}</span>}</div>
      <p className="mut pequeno" style={{ marginTop: 0 }}>Servem para comparar ângulos e formatos que funcionam (no estilo das ferramentas de análise de criativos).</p>
      <div className="fg">
        <label className="campo w">Título curto<input {...campo('titulo')} maxLength={80} placeholder="Ex.: mãe mostrando o app na mesa" /></label>
        <label className="campo">Ângulo<input list="angulos" {...campo('angulo')} maxLength={60} /></label>
        <label className="campo">Formato<input list="formatos" {...campo('formato')} maxLength={60} /></label>
        <label className="campo w">Gancho (primeiros 3 segundos)<input {...campo('gancho')} maxLength={200} /></label>
        <label className="campo w">Link do arquivo (Drive)<input {...campo('link')} type="url" placeholder="https://…" /></label>
        <label className="campo w">Notas<textarea rows={3} {...campo('notas')} maxLength={2000} /></label>
      </div>
      <datalist id="angulos">{angulos.map((a) => <option key={a} value={a} />)}</datalist>
      <datalist id="formatos">{formatos.map((a) => <option key={a} value={a} />)}</datalist>
      <div className="rodape-modal">
        {f.link && <a href={f.link} target="_blank" rel="noreferrer" className="b-lin botao">Abrir arquivo</a>}
        <button className="b-azul" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar etiquetas'}</button>
      </div>
    </form>
  );
}
