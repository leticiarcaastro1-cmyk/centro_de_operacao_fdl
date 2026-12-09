'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/Auth';
import { BarrasH } from '@/components/Graficos';
import { Kpi } from '@/components/Pecas';
import { useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { nomeCanal } from '@/lib/acessos';
import { sb } from '@/lib/supabase';
import { brl, fdh, hojeSP, int, pct, relativo, somaDias } from '@/lib/format';

type Pedido = { order_id: string; status: string | null; metodo: string | null; produto: string | null; nome: string | null; email: string | null; telefone: string | null; valor: number | null; parcelas: number | null; motivo_recusa: string | null; utm_content: string | null; criado_em: string | null; aprovado_em: string | null };
type Evento = { id: string; order_id: string | null; tipo: string; email: string | null; nome: string | null; telefone: string | null; produto: string | null; recebido_em: string };
type Contato = { id: string; email: string; resultado: 'contatado' | 'recuperado' | 'sem_resposta' | 'nao_quer'; nota: string | null; por_nome: string | null; em: string };
const ROT_CONTATO: Record<Contato['resultado'], string> = { contatado: 'Contatado', recuperado: 'Recuperado', sem_resposta: 'Sem resposta', nao_quer: 'Não quer' };
type Per = 'hoje' | '7d' | '30d' | '90d';
const DIAS: Record<Per, number> = { hoje: 0, '7d': 6, '30d': 29, '90d': 89 };

// códigos de recusa da Kiwify em português (o que não estiver aqui aparece como veio)
const MOTIVOS: Record<string, string> = {
  refused_bank: 'Recusado pelo banco',
  insufficient_funds: 'Saldo ou limite insuficiente',
  multiple_created_order_cpf: 'Muitos pedidos no mesmo CPF (antifraude)',
  duplicate_link_order_email: 'Pedido repetido no mesmo e-mail',
  error_on_reveal: 'Erro ao processar o cartão',
  pix_not_paid_in_24hrs: 'Pix não pago em 24h',
  expired_card: 'Cartão vencido',
  invalid_card: 'Cartão inválido',
  invalid_cvv: 'Código de segurança inválido',
  high_risk: 'Risco alto (antifraude)',
  do_not_honor: 'Recusado pelo banco',
};
const motivo = (m: string | null) => (m ? MOTIVOS[m] ?? m.replace(/_/g, ' ') : null);
const diaSP = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const whats = (tel: string | null, nome: string | null, produto: string | null) => {
  if (!tel) return null;
  let d = tel.replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  const primeiro = (nome ?? '').trim().split(/\s+/)[0] || '';
  const msg = `Oi${primeiro ? ', ' + primeiro : ''}! Tudo bem? Vi que sua compra${produto ? ' do ' + produto : ''} não foi concluída. Posso te ajudar a finalizar?`;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
};

export default function Recuperacao() {
  const base = useBase();
  const { admin } = useAuth();
  const toast = useToast();
  const [per, setPer] = useState<Per>('7d');
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [carrinhos, setCarrinhos] = useState<Evento[]>([]);
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [configurado, setConfigurado] = useState<boolean | null>(null);
  const [esconder, setEsconder] = useState(true);

  const carregar = useCallback(async () => {
    const c = sb();
    // pedidos do período + 30 dias antes (para saber quem já comprou), em blocos de 1000
    const desde = new Date(new Date(somaDias(hojeSP(), -DIAS[per] - 30) + 'T00:00:00-03:00').getTime()).toISOString();
    const todos: Pedido[] = [];
    for (let i = 0; i < 40; i++) {
      const { data } = await c.from('kiwify_pedidos')
        .select('order_id,status,metodo,produto,nome,email,telefone,valor,parcelas,motivo_recusa,utm_content,criado_em,aprovado_em')
        .gte('criado_em', desde).order('criado_em', { ascending: false }).range(i * 1000, i * 1000 + 999);
      const lote = ((data ?? []) as any[]).map((x) => ({ ...x, valor: x.valor == null ? null : +x.valor }));
      todos.push(...lote);
      if (lote.length < 1000) break;
    }
    const [e, k] = await Promise.all([
      c.from('kiwify_eventos').select('id,order_id,tipo,email,nome,telefone,produto,recebido_em').eq('tipo', 'carrinho_abandonado').gte('recebido_em', desde).limit(1000),
      c.from('kiwify_contatos').select('*').gte('em', new Date(Date.now() - 120 * 864e5).toISOString()).order('em', { ascending: false }).limit(1000),
    ]);
    setPedidos(todos);
    setCarrinhos((e.data ?? []) as Evento[]);
    setContatos((k.data ?? []) as Contato[]);
    setCarregando(false);
  }, [per]);
  useEffect(() => {
    carregar();
    fetch('/api/kiwify').then((r) => r.json()).then((j) => setConfigurado(!!j.configurado)).catch(() => setConfigurado(null));
    const c = sb();
    let t: any;
    const ag = () => { clearTimeout(t); t = setTimeout(carregar, 800); };
    const ch = c.channel(nomeCanal('kiwify'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kiwify_pedidos' }, ag)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kiwify_contatos' }, ag)
      .subscribe();
    return () => { clearTimeout(t); c.removeChannel(ch); };
  }, [carregar]);

  const projDoProduto = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of base.projetos) for (const nome of p.produtos) m.set(nome, p.id);
    return (produto: string | null) => (produto ? m.get(produto) ?? null : null);
  }, [base.projetos]);

  const a = useMemo(() => {
    const de = somaDias(hojeSP(), -DIAS[per]);
    const doProj = (produto: string | null) => !base.projeto || projDoProduto(produto) === base.projeto.id;
    const P = pedidos.filter((x) => x.criado_em && diaSP(x.criado_em) >= de && doProj(x.produto));
    const C = carrinhos.filter((x) => diaSP(x.recebido_em) >= de && doProj(x.produto));
    const pagos = P.filter((x) => x.status === 'paid' || x.status === 'refunded' || x.status === 'chargedback');
    const cartao = P.filter((x) => x.metodo === 'credit_card');
    const recus = cartao.filter((x) => x.status === 'refused');
    const pix = P.filter((x) => x.metodo === 'pix');
    const pixPago = pix.filter((x) => x.status === 'paid' || x.status === 'refunded' || x.status === 'chargedback');
    const motivos = new Map<string, number>();
    for (const x of recus) { const m = motivo(x.motivo_recusa) || '(sem motivo informado)'; motivos.set(m, (motivos.get(m) ?? 0) + 1); }

    // por cliente: tentativas e se acabou comprando
    const compradoPor = new Map<string, Set<string>>(); // email -> produtos pagos (30 dias inteiros, para não cobrar quem já comprou)
    for (const x of pedidos) if (x.email && (x.status === 'paid' || x.status === 'refunded' || x.status === 'chargedback')) {
      compradoPor.set(x.email, (compradoPor.get(x.email) ?? new Set()).add(x.produto ?? ''));
    }
    const recusaPorCliente = new Map<string, Pedido[]>();
    for (const x of recus) if (x.email) recusaPorCliente.set(x.email, [...(recusaPorCliente.get(x.email) ?? []), x]);
    const clientesRecusa = [...recusaPorCliente.entries()];
    const recuperouSozinho = clientesRecusa.filter(([em, ls]) => ls.some((l) => compradoPor.get(em)?.has(l.produto ?? ''))).length;
    const multi = clientesRecusa.filter(([, ls]) => ls.length >= 2).length;

    // lista para recuperar (um por cliente + produto)
    const ultimoContato = new Map<string, Contato>();
    for (const k of contatos) if (!ultimoContato.has(k.email)) ultimoContato.set(k.email, k);
    const agora = Date.now();
    type Item = { chave: string; email: string; nome: string | null; telefone: string | null; produto: string | null; motivo: string; valor: number | null; tentativas: number; quando: string; contato: Contato | null };
    const itens = new Map<string, Item>();
    const por = (email: string, produto: string | null, x: Omit<Item, 'chave' | 'tentativas' | 'contato'>) => {
      if (compradoPor.get(email)?.has(produto ?? '')) return;
      const ch = email + '|' + (produto ?? '');
      const cur = itens.get(ch);
      if (cur) {
        cur.tentativas++;
        if (x.quando > cur.quando) Object.assign(cur, { ...x, tentativas: cur.tentativas, chave: ch, contato: cur.contato });
        cur.telefone = cur.telefone ?? x.telefone;
        cur.nome = cur.nome ?? x.nome;
      } else itens.set(ch, { ...x, chave: ch, tentativas: 1, contato: ultimoContato.get(email) ?? null });
    };
    for (const x of recus) if (x.email) por(x.email, x.produto, { email: x.email, nome: x.nome, telefone: x.telefone, produto: x.produto, motivo: `Cartão recusado${x.motivo_recusa ? ': ' + motivo(x.motivo_recusa) : ''}`, valor: x.valor, quando: x.criado_em! });
    for (const x of pix) if (x.email && x.status === 'waiting_payment' && agora - new Date(x.criado_em!).getTime() > 30 * 60000)
      por(x.email, x.produto, { email: x.email, nome: x.nome, telefone: x.telefone, produto: x.produto, motivo: 'Pix gerado e não pago', valor: x.valor, quando: x.criado_em! });
    for (const x of C) if (x.email) por(x.email, x.produto, { email: x.email, nome: x.nome, telefone: x.telefone, produto: x.produto, motivo: 'Carrinho abandonado', valor: null, quando: x.recebido_em });
    const lista = [...itens.values()].sort((x, y) => y.quando.localeCompare(x.quando));
    return {
      total: P.length, pagos: pagos.length, cartao: cartao.length, recus: recus.length, pix: pix.length, pixPago: pixPago.length,
      motivos: [...motivos.entries()].sort((x, y) => y[1] - x[1]),
      clientesRecusa: clientesRecusa.length, recuperouSozinho, multi, carrinhos: C.length, lista,
      valorAberto: lista.reduce((s, i) => s + (i.valor ?? 0), 0),
    };
  }, [pedidos, carrinhos, contatos, per, base.projeto, projDoProduto]);

  const registrar = async (email: string, resultado: Contato['resultado']) => {
    const { error } = await sb().from('kiwify_contatos').insert({ email, resultado });
    if (error) toast(error.message, 'erro');
    else { toast(`Marcado: ${ROT_CONTATO[resultado]}.`); carregar(); }
  };

  const semDados = !carregando && pedidos.length === 0 && carrinhos.length === 0;
  const lista = esconder ? a.lista.filter((i) => !i.contato || i.contato.resultado === 'sem_resposta') : a.lista;

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Recuperação de vendas</h1>
          <p className="sub-pagina">Direto da Kiwify, em tempo real: cartões recusados e o motivo, Pix gerados e não pagos, carrinhos abandonados e quem tentou mais de uma vez. Quem compra depois sai da lista sozinho.</p>
        </div>
        <div className="seg">
          {(['hoje', '7d', '30d', '90d'] as Per[]).map((k) => (
            <button key={k} className={per === k ? 'on' : ''} onClick={() => setPer(k)}>{k === 'hoje' ? 'Hoje' : k === '7d' ? '7 dias' : k === '30d' ? '30 dias' : '90 dias'}</button>
          ))}
        </div>
      </div>

      {semDados && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-cab"><h2>Ligar a Kiwify</h2><span className={`chip ${configurado ? 'ok' : 'atencao'}`}>{configurado ? 'Vercel pronta, aguardando a primeira venda' : 'falta configurar'}</span></div>
          <ol className="passos">
            <li>Na Kiwify, em <b>Apps → Webhooks</b>, crie um webhook com a URL <code>https://centrodeoperacaofdl.vercel.app/api/kiwify</code>, todos os produtos e todos os eventos (compra aprovada, recusada, Pix gerado, boleto gerado, reembolso, chargeback e carrinho abandonado).</li>
            <li>Copie o <b>token</b> que a Kiwify mostra para esse webhook.</li>
            <li>Na Vercel, em Settings → Environment Variables, crie <code>KIWIFY_WEBHOOK_TOKEN</code> com esse token. Confira se <code>SUPABASE_SERVICE_ROLE_KEY</code> também está lá (é a mesma chave usada na tela de Acessos).</li>
            <li>Faça um novo deploy (Deployments → Redeploy). A partir daí, cada venda ou tentativa aparece aqui na hora.</li>
          </ol>
          <p className="mut pequeno" style={{ marginBottom: 0 }}>A assinatura de cada envio é conferida com o token; o que não vier da Kiwify é recusado.</p>
        </div>
      )}

      {admin && <Historico aoTerminar={carregar} />}

      <div className="kpis">
        <Kpi rotulo="Pedidos na Kiwify" valor={int(a.total)} detalhe={`${int(a.pagos)} aprovados (${a.total ? pct(a.pagos / a.total, 0) : '—'})`} />
        <Kpi rotulo="Cartão recusado" valor={a.cartao ? pct(a.recus / a.cartao, 0) : '—'} detalhe={`${int(a.recus)} de ${int(a.cartao)} tentativas no cartão`} />
        <Kpi rotulo="Pix pago" valor={a.pix ? pct(a.pixPago / a.pix, 0) : '—'} detalhe={`${int(a.pixPago)} de ${int(a.pix)} Pix gerados`} />
        <Kpi rotulo="Recusou e comprou depois" valor={a.clientesRecusa ? pct(a.recuperouSozinho / a.clientesRecusa, 0) : '—'} detalhe={`${int(a.recuperouSozinho)} de ${int(a.clientesRecusa)} clientes · ${int(a.multi)} tentaram 2+ vezes`} />
        <Kpi rotulo="Para recuperar" classe="destaque" valor={int(a.lista.length)} detalhe={`${brl(a.valorAberto)} em pedidos não pagos · ${int(a.carrinhos)} carrinhos`} />
      </div>

      <div className="grade g21">
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <div className="card-cab" style={{ padding: '14px 16px 0' }}>
            <h2>Lista de recuperação</h2>
            <label className="check"><input type="checkbox" checked={esconder} onChange={(e) => setEsconder(e.target.checked)} /> esconder quem já foi contatado</label>
          </div>
          <table className="tabela">
            <thead><tr><th>Cliente</th><th>O que aconteceu</th><th className="num">Valor</th><th>Quando</th><th>Contato</th><th /></tr></thead>
            <tbody>
              {lista.map((i) => {
                const w = whats(i.telefone, i.nome, i.produto);
                return (
                  <tr key={i.chave}>
                    <td><b>{i.nome ?? '—'}</b><div className="mut pequeno">{i.email}</div></td>
                    <td>{i.motivo}<div className="mut pequeno">{i.produto}{i.tentativas > 1 ? ` · ${i.tentativas} tentativas` : ''}</div></td>
                    <td className="num">{i.valor != null ? brl(i.valor) : '—'}</td>
                    <td title={fdh(i.quando)}>{relativo(i.quando)}</td>
                    <td>{i.contato ? <span className="chip">{ROT_CONTATO[i.contato.resultado]} · {i.contato.por_nome} {relativo(i.contato.em)}</span> : <span className="mut">—</span>}</td>
                    <td>
                      <div className="acoes-linha" style={{ flexWrap: 'nowrap' }}>
                        {w && <a className="b-azul mini botao" href={w} target="_blank" rel="noreferrer" onClick={() => !i.contato && registrar(i.email, 'contatado')}>WhatsApp</a>}
                        <select value="" style={{ width: 'auto' }} onChange={(e) => e.target.value && registrar(i.email, e.target.value as Contato['resultado'])}>
                          <option value="">marcar…</option>
                          {(Object.keys(ROT_CONTATO) as Contato['resultado'][]).map((k) => <option key={k} value={k}>{ROT_CONTATO[k]}</option>)}
                        </select>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!lista.length && <tr><td colSpan={6} className="mut">{carregando ? 'Carregando…' : 'Ninguém para recuperar neste período.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card">
          <div className="card-cab"><h2>Motivos de recusa do cartão</h2><span className="mut pequeno">{int(a.recus)} recusas</span></div>
          {a.motivos.length ? <BarrasH itens={a.motivos.map(([rotulo, valor]) => ({ rotulo, valor }))} fmt={(v) => int(v)} /> : <p className="mut pequeno">Nenhuma recusa no período.</p>}
          <p className="mut pequeno">
            Dica: “recusado pelo banco” e “saldo ou limite” costumam se resolver oferecendo Pix ou outro cartão; bloqueio por muitos pedidos no mesmo CPF é antifraude da Kiwify e pede contato direto com o cliente.
          </p>
        </div>
      </div>
    </>
  );
}

/* ---------- Busca do histórico pela API da Kiwify (admin) ---------- */
function Historico({ aoTerminar }: { aoTerminar: () => void }) {
  const toast = useToast();
  const [config, setConfig] = useState<boolean | null>(null);
  const [dias, setDias] = useState(90);
  const [rodando, setRodando] = useState(false);
  const [prog, setProg] = useState<{ gravados: number; total: number } | null>(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    fetch('/api/kiwify/historico').then((r) => r.json()).then((j) => setConfig(!!j.configurado)).catch(() => setConfig(false));
  }, []);

  const buscar = async () => {
    setRodando(true);
    setProg({ gravados: 0, total: 0 });
    const { data } = await sb().auth.getSession();
    const jwt = data.session?.access_token;
    const ate = hojeSP(), de = somaDias(ate, -(dias - 1));
    let pagina = 1, formato = 'dia', gravados = 0, total = 0;
    try {
      for (let i = 0; i < 400; i++) {
        const r = await fetch('/api/kiwify/historico', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
          body: JSON.stringify({ de, ate, pagina, formato, total }),
        });
        const j = await r.json().catch(() => ({}));
        gravados += j.gravados || 0;
        total = j.total || total;
        formato = j.formato || formato;
        setProg({ gravados, total });
        if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
        if (j.fim) break;
        pagina = j.proxima;
      }
      toast(`Histórico importado: ${int(gravados)} pedidos.`);
      aoTerminar();
    } catch (e: any) {
      toast(e.message, 'erro');
    }
    setRodando(false);
  };

  if (config === null) return null;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-cab">
        <h2>Histórico da Kiwify</h2>
        {config ? <span className="chip ok">API ligada</span> : <button className="link" onClick={() => setAberto((a) => !a)}>{aberto ? 'fechar' : 'como ligar'}</button>}
      </div>
      {config ? (
        <div className="acoes-linha">
          <span className="pequeno">Trazer os pedidos dos últimos</span>
          <select value={dias} onChange={(e) => setDias(+e.target.value)} style={{ width: 'auto' }} disabled={rodando}>
            {[7, 30, 60, 90].map((d) => <option key={d} value={d}>{d} dias</option>)}
          </select>
          <button className="b-azul" onClick={buscar} disabled={rodando}>{rodando ? 'Buscando…' : 'Buscar histórico'}</button>
          {prog && <span className="mut pequeno">{int(prog.gravados)}{prog.total ? ` de ${int(prog.total)}` : ''} pedidos gravados{rodando ? '…' : ''}</span>}
          <span className="mut pequeno" style={{ flexBasis: '100%' }}>Pode buscar de novo quando quiser: o que já existe é atualizado, nada duplica. Daqui para frente o webhook traz tudo sozinho.</span>
        </div>
      ) : (
        <>
          <p className="mut pequeno" style={{ margin: 0 }}>O webhook só traz o que acontece a partir de agora. Para puxar os pedidos antigos (até 90 dias) é preciso a chave de API da Kiwify.</p>
          {aberto && (
            <ol className="passos" style={{ marginTop: 10 }}>
              <li>Na Kiwify, em <b>Apps → API → Criar API Key</b>, crie uma chave e copie o <b>client ID</b>, o <b>client secret</b> e o <b>account ID</b> (aparece no mesmo lugar).</li>
              <li>Na Vercel, em Settings → Environment Variables, crie <code>KIWIFY_CLIENT_ID</code>, <code>KIWIFY_CLIENT_SECRET</code> e <code>KIWIFY_ACCOUNT_ID</code> com esses valores.</li>
              <li>Faça Redeploy e volte aqui: vai aparecer o botão “Buscar histórico”.</li>
            </ol>
          )}
        </>
      )}
    </div>
  );
}
