'use client';
import { useMemo, useState } from 'react';
import { useBase } from '@/lib/dados';
import { useAuth } from '@/components/Auth';
import { Modal, useToast } from '@/components/ui';
import { indicadores, somar } from '@/lib/metricas';
import { brl, brl0, diaSemana, fd, fdc, hojeSP, hora, pct, somaDias, var_, x2 } from '@/lib/format';
import { sb } from '@/lib/supabase';
import { TIPOS_MARCO, type Linha, type Marco, type TipoMarco } from '@/lib/types';

const MUDA_APRENDIZADO: TipoMarco[] = ['criativo', 'publico', 'lance', 'estrutura', 'novo'];

export default function Marcos() {
  const base = useBase();
  const { admin, session } = useAuth();
  const toast = useToast();
  const [tipo, setTipo] = useState('');
  const [origem, setOrigem] = useState<'' | 'manual' | 'auto'>('');
  const [camp, setCamp] = useState('');
  const [verLancAd, setVerLancAd] = useState(false);
  const [novo, setNovo] = useState(false);

  const campanhas = [...base.objetos.values()].filter((o) => o.nivel === 'campaign').sort((a, b) => (b.criado_meta ?? '').localeCompare(a.criado_meta ?? ''));
  const lista = base.marcos
    .filter((m) => !tipo || m.tipo === tipo)
    .filter((m) => !origem || m.origem === origem)
    .filter((m) => !camp || m.campanha_id === camp || m.objeto_id === camp)
    .filter((m) => verLancAd || !(m.tipo === 'novo' && m.nivel === 'ad' && m.origem === 'auto'));
  const porDia = new Map<string, Marco[]>();
  for (const m of lista) porDia.set(m.data, [...(porDia.get(m.data) ?? []), m]);

  async function apagar(m: Marco) {
    if (!confirm('Apagar este marco?')) return;
    const { error } = await sb().from('marcos').delete().eq('id', m.id);
    if (error) toast(error.message, 'erro');
    else { toast('Marco apagado.'); base.recarregar(); }
  }

  return (
    <div>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Marcos de alteração</h1>
          <p className="sub-pagina" style={{ margin: 0 }}>
            Tudo o que mudou na operação, com o resultado antes × depois. Mudanças de status, orçamento, lance e lançamentos entram
            sozinhas a cada atualização; troca de página, oferta, checkout e afins a equipe registra.
          </p>
        </div>
        <button className="b-azul" onClick={() => setNovo(true)}>+ Registrar marco</button>
      </div>
      <div className="barra">
        <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {Object.entries(TIPOS_MARCO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={origem} onChange={(e) => setOrigem(e.target.value as any)}>
          <option value="">Automáticos e da equipe</option>
          <option value="manual">Só registrados pela equipe</option>
          <option value="auto">Só automáticos</option>
        </select>
        <select value={camp} onChange={(e) => setCamp(e.target.value)} style={{ maxWidth: 380 }}>
          <option value="">Todas as campanhas</option>
          {campanhas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={verLancAd} onChange={(e) => setVerLancAd(e.target.checked)} /> Mostrar cada anúncio lançado</label>
      </div>

      <div className="card">
        {porDia.size ? (
          <ul className="linha-tempo">
            {[...porDia.entries()].map(([dia, ms]) => (
              <li key={dia}>
                <div className="dia-titulo">{diaSemana(dia)}, {fd(dia)}</div>
                <div className="pilha" style={{ gap: 12 }}>
                  {ms.map((m) => (
                    <div key={m.id} className={`mc ${m.origem} ${m.reinicia_aprendizado ? 'reinicia' : ''}`}>
                      <div className="mc-cab">
                        <span className="chip">{TIPOS_MARCO[m.tipo]}</span>
                        <b>{m.texto}</b>
                        {m.variacao != null && <span className={`chip ${m.variacao > 0 ? 'ok' : 'atencao'}`}>{var_(+m.variacao)}</span>}
                        {m.de && m.para && m.tipo !== 'status' && <span className="mut">{m.tipo === 'orcamento' || m.tipo === 'lance' ? `${brl(+m.de)} → ${brl(+m.para)}` : `${m.de} → ${m.para}`}</span>}
                        {m.reinicia_aprendizado && <span className="chip atencao" title="Edição significativa: o Meta volta para a fase de aprendizado">reinicia aprendizado</span>}
                        <span className="mut pequeno">{m.origem === 'manual' ? `${m.autor_nome ?? ''} · ${hora(m.quando)}` : 'automático'}</span>
                        {m.origem === 'manual' && (admin || m.autor_id === session?.user?.id) && (
                          <button className="b-lin mini" onClick={() => apagar(m)}>apagar</button>
                        )}
                      </div>
                      {m.objeto_nome && <div className="mc-obj">{m.nivel === 'campaign' ? 'Campanha' : m.nivel === 'adset' ? 'Conjunto' : m.nivel === 'ad' ? 'Anúncio' : ''} {m.objeto_nome}</div>}
                      {m.hipotese && <div className="mc-txt"><b>Hipótese:</b> {m.hipotese}</div>}
                      <AntesDepois m={m} />
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="vazio">Nenhum marco com esses filtros.</p>}
      </div>
      <NovoMarco aberto={novo} onFechar={() => setNovo(false)} />
    </div>
  );
}

/** Compara os 3 dias antes com os 3 dias depois do marco (o dia do marco fica de fora). */
function AntesDepois({ m }: { m: Marco }) {
  const base = useBase();
  const fronts = base.config.produtos_front;
  const filtro = useMemo(() => {
    if (!m.objeto_id) return m.campanha_id ? (l: Linha) => l.campanha_id === m.campanha_id : null;
    if (m.nivel === 'campaign') return (l: Linha) => l.campanha_id === m.objeto_id;
    if (m.nivel === 'adset') return (l: Linha) => l.conjunto_id === m.objeto_id;
    if (m.nivel === 'ad') return (l: Linha) => l.objeto_id === m.objeto_id;
    if (m.nivel === 'account') return (l: Linha) => l.conta_id === m.objeto_id;
    return null;
  }, [m]);
  if (!filtro || m.tipo === 'novo') return null;
  const ant = [somaDias(m.data, -3), somaDias(m.data, -1)];
  const dep = [somaDias(m.data, 1), somaDias(m.data, 3)];
  const hoje = hojeSP();
  const la = base.diario.filter((l) => l.data! >= ant[0] && l.data! <= ant[1] && filtro(l));
  const ld = base.diario.filter((l) => l.data! >= dep[0] && l.data! <= dep[1] && l.data! < hoje && filtro(l));
  const diasA = new Set(la.map((l) => l.data)).size, diasD = new Set(ld.map((l) => l.data)).size;
  if (!diasA) return null;
  const a = indicadores(somar(la, fronts)), d = indicadores(somar(ld, fronts));
  const faltam = Math.max(0, 3 - diasD);
  const cel = (rot: string, va: number | null, vd: number | null, f: (v: number | null) => string, menorMelhor = false) => {
    const delta = va && vd != null ? vd / va - 1 : null;
    const bom = delta != null && (menorMelhor ? delta < -0.05 : delta > 0.05);
    const mau = delta != null && (menorMelhor ? delta > 0.05 : delta < -0.05);
    return (
      <div>
        <div className="mut">{rot}</div>
        <b>{f(va)}</b> → <b>{diasD ? f(vd) : '…'}</b>{' '}
        {diasD > 0 && delta != null && <span style={{ color: bom ? 'var(--verde)' : mau ? 'var(--vermelho)' : undefined }}>{var_(delta)}</span>}
      </div>
    );
  };
  return (
    <div>
      <div className="mc-ad">
        {cel('Invest./dia', a.invest / diasA, diasD ? d.invest / diasD : null, brl0)}
        {cel('CPA/comprador', a.cpaComprador, d.cpaComprador, (v) => brl(v), true)}
        {cel('ROAS', a.roas, d.roas, x2)}
        {cel('CTR', a.ctr, d.ctr, (v) => pct(v, 2))}
      </div>
      <div className="mut pequeno" style={{ marginTop: 2 }}>
        3 dias antes ({fdc(ant[0])}–{fdc(ant[1])}) × 3 dias depois{faltam ? ` · aguardando ${faltam} dia(s) completo(s)` : ` (${fdc(dep[0])}–${fdc(dep[1])})`}
      </div>
    </div>
  );
}

function NovoMarco({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const base = useBase();
  const toast = useToast();
  const agora = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [f, setF] = useState({ tipo: 'pagina' as TipoMarco, quando: agora(), campanha: '', conjunto: '', anuncio: '', texto: '', de: '', para: '', hipotese: '', aprend: false });
  const [salvando, setSalvando] = useState(false);
  const objs = [...base.objetos.values()];
  const campanhas = objs.filter((o) => o.nivel === 'campaign').sort((a, b) => (b.criado_meta ?? '').localeCompare(a.criado_meta ?? ''));
  const conjuntos = objs.filter((o) => o.nivel === 'adset' && o.campanha_id === f.campanha);
  const anuncios = objs.filter((o) => o.nivel === 'ad' && (f.conjunto ? o.conjunto_id === f.conjunto : o.campanha_id === f.campanha));
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v, ...(k === 'tipo' ? { aprend: MUDA_APRENDIZADO.includes(v) } : {}), ...(k === 'campanha' ? { conjunto: '', anuncio: '' } : k === 'conjunto' ? { anuncio: '' } : {}) }));

  return (
    <Modal aberto={aberto} titulo="Registrar marco de alteração" onFechar={onFechar} largura={620}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!f.texto.trim()) return toast('Descreva o que mudou.', 'erro');
        const alvo = f.anuncio || f.conjunto || f.campanha || null;
        const o = alvo ? base.objetos.get(alvo) : null;
        const quando = new Date(f.quando);
        setSalvando(true);
        const { error } = await sb().from('marcos').insert({
          tipo: f.tipo, quando: quando.toISOString(), data: quando.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }),
          objeto_id: alvo, nivel: o?.nivel ?? null, objeto_nome: o?.nome ?? null, campanha_id: o?.campanha_id ?? (f.campanha || null),
          texto: f.texto.trim(), de: f.de.trim() || null, para: f.para.trim() || null, hipotese: f.hipotese.trim() || null,
          reinicia_aprendizado: f.aprend,
        });
        setSalvando(false);
        if (error) return toast(error.message, 'erro');
        toast('Marco registrado.');
        setF((x) => ({ ...x, texto: '', de: '', para: '', hipotese: '', quando: agora() }));
        onFechar();
      }}>
        <div className="fg">
          <label className="campo">Tipo
            <select value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>
              {Object.entries(TIPOS_MARCO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="campo">Quando<input type="datetime-local" value={f.quando} onChange={(e) => set('quando', e.target.value)} required /></label>
          <label className="campo w">Campanha (opcional — vazio = conta inteira, ex.: troca de checkout)
            <select value={f.campanha} onChange={(e) => set('campanha', e.target.value)}>
              <option value="">— conta inteira —</option>
              {campanhas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          {f.campanha && (
            <>
              <label className="campo">Conjunto
                <select value={f.conjunto} onChange={(e) => set('conjunto', e.target.value)}>
                  <option value="">— todos —</option>
                  {conjuntos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </label>
              <label className="campo">Anúncio
                <select value={f.anuncio} onChange={(e) => set('anuncio', e.target.value)}>
                  <option value="">— todos —</option>
                  {anuncios.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </label>
            </>
          )}
          <label className="campo w">O que mudou<input value={f.texto} onChange={(e) => set('texto', e.target.value)} maxLength={300} placeholder="Ex.: nova headline no quiz; preço do bump de R$ 19,90 para R$ 14,90" required /></label>
          <label className="campo">De (opcional)<input value={f.de} onChange={(e) => set('de', e.target.value)} maxLength={120} /></label>
          <label className="campo">Para (opcional)<input value={f.para} onChange={(e) => set('para', e.target.value)} maxLength={120} /></label>
          <label className="campo w">Hipótese — o que você espera que aconteça<textarea rows={2} value={f.hipotese} onChange={(e) => set('hipotese', e.target.value)} maxLength={500} placeholder="Ex.: aumentar a taxa página → checkout de 21% para 25%" /></label>
          <label className="check w"><input type="checkbox" checked={f.aprend} onChange={(e) => set('aprend', e.target.checked)} /> Reinicia o aprendizado do Meta (troca de criativo, público, lance, estrutura ou orçamento acima de {Math.round(base.config.variacao_orcamento * 100)}%)</label>
        </div>
        <div className="rodape-modal">
          <button type="button" className="b-lin" onClick={onFechar}>Cancelar</button>
          <button className="b-azul" disabled={salvando}>{salvando ? 'Salvando…' : 'Registrar'}</button>
        </div>
      </form>
    </Modal>
  );
}
