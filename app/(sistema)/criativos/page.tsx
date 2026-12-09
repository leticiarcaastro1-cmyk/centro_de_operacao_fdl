'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useBase, usePeriodo, type Periodo } from '@/lib/dados';
import {
  agrupar, ativo, codigoCriativo, fadiga, gargalo, indicadores, selo, SELOS, somar,
  type PontoDia, type Selo,
} from '@/lib/metricas';
import { brl, brl0, fd, fdh, hojeSP, int, normaliza, pct, relativo, somaDias, x2 } from '@/lib/format';
import { infoOrcamento, textoMarco } from '@/lib/orcamento';
import { Cobertura, SeletorPeriodo, SeloChip } from '@/components/Pecas';

type Col = 'orc' | 'alt' | 'invest' | 'lucro' | 'roi' | 'compradores' | 'cpaComprador' | 'hook' | 'ret75' | 'ctr' | 'connect' | 'taxaIc' | 'convCheckout' | 'idade' | 'selo';

export default function Criativos() {
  const base = useBase();
  const router = useRouter();
  const [p, setP] = useState<Periodo>('30d');
  const per = usePeriodo(p);
  const [busca, setBusca] = useState('');
  const [conta, setConta] = useState('');
  const [soAtivos, setSoAtivos] = useState(false);
  const [filtroSelo, setFiltroSelo] = useState<Selo | ''>('');
  const [ord, setOrd] = useState<{ c: Col; desc: boolean }>({ c: 'invest', desc: true });
  const fronts = base.config.produtos_front;
  const { eq, ind: ref, meta } = base.ref;

  const lista = useMemo(() => {
    const nome = (id: string) => base.objetos.get(id)?.nome ?? id;
    const linhas = per.linhas.filter((l) => !conta || l.conta_id === conta);
    const grupos = agrupar(linhas, (l) => codigoCriativo(nome(l.objeto_id)));
    const d14 = base.diario.filter((l) => l.data! >= somaDias(hojeSP(), -13));
    const g14 = agrupar(d14, (l) => codigoCriativo(nome(l.objeto_id)));
    return [...grupos.entries()].map(([cod, ls]) => {
      const ind = indicadores(somar(ls, fronts));
      const ads = [...new Set(ls.map((l) => l.objeto_id))].map((id) => base.objetos.get(id)).filter(Boolean);
      const ativos = ads.filter((o) => ativo(o));
      const criado = ads.map((o) => o!.criado_meta).filter(Boolean).sort()[0] ?? null;
      const idade = criado ? Math.floor((Date.now() - new Date(criado).getTime()) / 86400000) : null;
      const porDia = agrupar(g14.get(cod) ?? [], (l) => l.data!);
      const serie: PontoDia[] = [...porDia.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([data, x]) => ({ data, soma: somar(x, fronts) }));
      return {
        cod, ind, sl: selo(ind, eq, base.config), gar: gargalo(ind, ref), ads: ads.length, ativos: ativos.length, idade,
        fad: fadiga(serie, base.config), etq: base.etiquetas.get(cod), orc: infoOrcamento(cod, base.objetos, base.marcos),
        contas: [...new Set(ads.map((o) => o!.conta_nome).filter(Boolean))].join(', '),
      };
    });
  }, [per.linhas, conta, base.objetos, base.diario, base.etiquetas, base.config, fronts, eq, ref]);

  const filtrada = lista
    .filter((c) => !soAtivos || c.ativos > 0)
    .filter((c) => !filtroSelo || c.sl.selo === filtroSelo)
    .filter((c) => !busca || normaliza([c.cod, c.etq?.titulo, c.etq?.angulo, c.etq?.formato].join(' ')).includes(normaliza(busca)))
    .sort((a, b) => {
      const v = (x: typeof a) =>
        ord.c === 'orc' ? x.orc.total ?? -1 : ord.c === 'alt' ? (x.orc.ultima ? new Date(x.orc.ultima.quando).getTime() : 0) :
        ord.c === 'idade' ? x.idade ?? 9999 : ord.c === 'selo' ? SELOS[x.sl.selo].ordem : ((x.ind as any)[ord.c] as number | null) ?? -Infinity;
      const r = (v(a) as number) - (v(b) as number);
      return ord.desc ? -r : r;
    });

  const contagem = lista.reduce((a, c) => ((a[c.sl.selo] = (a[c.sl.selo] ?? 0) + 1), a), {} as Record<string, number>);
  const contas = [...base.objetos.values()].filter((o) => o.nivel === 'account');
  const th = (c: Col, rot: string, titulo?: string, num = true) => (
    <th className={`ord ${num ? 'num' : ''}`} title={titulo} onClick={() => setOrd((o) => ({ c, desc: o.c === c ? !o.desc : true }))}>
      {rot}{ord.c === c ? (ord.desc ? ' ↓' : ' ↑') : ''}
    </th>
  );
  const vsRef = (v: number | null, r: number | null, maiorMelhor = true) =>
    v == null || !r ? '' : maiorMelhor ? (v < r * 0.8 ? 'mau' : v > r * 1.15 ? 'bom' : '') : v > r * 1.2 ? 'mau' : v < r * 0.85 ? 'bom' : '';

  return (
    <div>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Criativos</h1>
          <p className="sub-pagina" style={{ margin: 0 }}>
            Cada criativo junta todos os anúncios com o mesmo código no nome (ex.: “165 FDL” e “165”), em qualquer campanha.
          </p>
        </div>
        <SeletorPeriodo valor={p} onChange={setP} />
      </div>

      <div className="barra barra-selos">
        {(Object.keys(SELOS) as Selo[]).sort((a, b) => SELOS[a].ordem - SELOS[b].ordem).map((s) => (
          <button key={s} className={`chip filtro-selo selo-${s} ${filtroSelo === s ? 'on' : ''}`} aria-pressed={filtroSelo === s}
            onClick={() => setFiltroSelo((f) => (f === s ? '' : s))} title="Filtrar">
            <i className="ico">{SELOS[s].ico}</i> {SELOS[s].rotulo} <b>{contagem[s] ?? 0}</b>
          </button>
        ))}
      </div>
      <div className="barra">
        <input className="busca" placeholder="Buscar código, título, ângulo…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={conta} onChange={(e) => setConta(e.target.value)}>
          <option value="">Todas as contas</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={soAtivos} onChange={(e) => setSoAtivos(e.target.checked)} /> Só no ar</label>
        <span className="mut pequeno ref-linha">
          Referência ({base.ref.rotulo}): gancho {pct(ref.hook, 0)} · CTR {pct(ref.ctr, 2)} · página→checkout {pct(ref.taxaIc, 0)} · checkout→compra {pct(ref.convCheckout, 0)}
        </span>
      </div>
      <Cobertura {...per} />

      <div className="card scroll" style={{ padding: 0 }}>
        <table className="tabela fixa1 compacta">
          <thead>
            <tr>
              <th>Criativo</th>
              {th('selo', 'Leitura', 'Selo de decisão (veja Método)', false)}
              <th>Onde perde</th>
              {th('orc', 'Orçam./dia', 'Orçamento diário de onde o criativo roda: conjunto (ABO) ou campanha (CBO, dividido com outros anúncios)')}
              {th('alt', 'Última alteração', 'Mudança mais recente no anúncio, no conjunto ou na campanha', false)}
              {th('invest', 'Invest.')}
              {th('lucro', 'Lucro')}
              {th('roi', 'ROI', 'Faturamento líquido ÷ investimento (1,00 = empate)')}
              {th('compradores', 'Compr.')}
              {th('cpaComprador', 'CPA/compr.')}
              {th('hook', 'Gancho', 'Visualizações de 3s ÷ impressões')}
              {th('ret75', 'Ret. 75%', 'Assistiram 75% ÷ assistiram 3s')}
              {th('ctr', 'CTR')}
              {th('connect', 'Connect')}
              {th('taxaIc', 'Pág→ck')}
              {th('convCheckout', 'Ck→compra')}
              {th('idade', 'Idade', 'Dias desde a criação do anúncio mais antigo')}
            </tr>
          </thead>
          <tbody>
            {filtrada.map((c) => (
              <tr key={c.cod} className="clic" onClick={() => router.push(`/criativo/${encodeURIComponent(c.cod)}`)}>
                <td>
                  <b>{c.cod}</b> {c.etq?.titulo && <span className="mut">· {c.etq.titulo}</span>}
                  <div className="pequeno mut">
                    {c.ativos > 0 ? <span className="chip ativo">no ar em {c.ativos}</span> : <span className="chip pausado">pausado</span>}{' '}
                    {c.etq?.angulo && <span className="chip">{c.etq.angulo}</span>} {c.etq?.formato && <span className="chip">{c.etq.formato}</span>}{' '}
                    {c.fad?.fadigado && <span className="chip selo-fadiga" title={c.fad.sinais.join(' · ')}>◐ fadiga</span>}
                  </div>
                </td>
                <td><SeloChip selo={c.sl.selo} motivo={c.sl.motivo} pausado={c.ativos === 0} /></td>
                <td className="pequeno nowrap" title={c.gar?.problema}>{c.gar ? c.gar.rotulo.split(' (')[0] : <span className="mut">—</span>}</td>
                <td className="num" title={c.orc.fontes.map((f) => `${f.nivel === 'adset' ? 'Conjunto' : 'Campanha (CBO)'} ${f.nome}: ${brl0(f.valor)}`).join('\n')}>
                  {c.orc.total != null ? brl0(c.orc.total) : <span className="mut">—</span>}
                  {c.orc.compartilhado && <div className="mut pequeno">CBO</div>}
                </td>
                <td className="pequeno" title={c.orc.ultima ? `${fdh(c.orc.ultima.quando)} · ${c.orc.ultima.objeto_nome ?? ''}\n${c.orc.ultima.texto ?? ''}` : undefined}>
                  {c.orc.ultima ? <><div className="corta" style={{ maxWidth: 170 }}>{textoMarco(c.orc.ultima)}</div><div className="mut">{relativo(c.orc.ultima.quando)}</div></> : <span className="mut">—</span>}
                </td>
                <td className="num">{brl0(c.ind.invest)}</td>
                <td className={`num ${c.ind.lucro >= 0 ? 'bom' : 'mau'}`}>{brl0(c.ind.lucro)}</td>
                <td className={`num ${c.ind.roi != null && c.ind.roi >= meta.roi ? 'bom' : c.ind.roi != null && c.ind.roi < 1 ? 'mau' : ''}`}>{x2(c.ind.roi)}</td>
                <td className="num">{int(c.ind.compradores)}</td>
                <td className={`num ${vsRef(c.ind.cpaComprador, meta.cpa, false)}`}>{brl(c.ind.cpaComprador)}</td>
                <td className={`num ${vsRef(c.ind.hook, ref.hook)}`}>{pct(c.ind.hook, 0)}</td>
                <td className={`num ${vsRef(c.ind.ret75, ref.ret75)}`}>{pct(c.ind.ret75, 1)}</td>
                <td className={`num ${vsRef(c.ind.ctr, ref.ctr)}`}>{pct(c.ind.ctr, 2)}</td>
                <td className={`num ${vsRef(c.ind.connect, ref.connect)}`}>{pct(c.ind.connect, 0)}</td>
                <td className={`num ${vsRef(c.ind.taxaIc, ref.taxaIc)}`}>{pct(c.ind.taxaIc, 0)}</td>
                <td className={`num ${vsRef(c.ind.convCheckout, ref.convCheckout)}`}>{pct(c.ind.convCheckout, 0)}</td>
                <td className="num">{c.idade != null ? `${c.idade} d` : '—'}</td>
              </tr>
            ))}
            {!filtrada.length && <tr><td colSpan={17} className="vazio">Nenhum criativo com esses filtros.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mut pequeno">
        Período {fd(per.de)} a {fd(per.ate)}. ROI verde = na meta ({x2(meta.roi)}); vermelho = prejuízo. Nas taxas, verde/vermelho = 15% acima / 20% abaixo da referência boa. Passe o mouse no selo para ver o motivo.
      </p>
    </div>
  );
}
