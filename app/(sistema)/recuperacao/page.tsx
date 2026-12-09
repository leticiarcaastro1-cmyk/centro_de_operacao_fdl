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
type Item = {
  chave: string; tipo: 'cartao' | 'pix' | 'misto' | 'carrinho'; email: string | null; nome: string | null; telefone: string | null;
  produto: string | null; complementos: string[]; motivo: string; valor: number | null; valorPix: number | null; tentativas: number; quando: string; contato: Contato | null;
};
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
const reais = (v: number | null) => (v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const juntar = (l: string[]) => (l.length <= 1 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]);
/** Primeira mensagem da recuperação: oferece o valor final da compra inteira (produto principal + complementos). */
function mensagemRecuperacao(i: Pick<Item, 'tipo' | 'nome' | 'produto' | 'complementos' | 'valor' | 'valorPix'>) {
  const primeiro = (i.nome ?? '').trim().split(/\s+/)[0] || '';
  const oi = `Oi${primeiro ? ', ' + primeiro : ''}! Tudo bem?`;
  const compra = juntar([i.produto ?? 'seu pedido', ...i.complementos]);
  if (i.tipo === 'cartao' || i.tipo === 'misto')
    return `${oi} Vi que o pagamento no cartão da sua compra (${compra}) não foi aprovado pelo banco. Dá para finalizar agora pelo Pix${i.valorPix ? `, no total de ${reais(i.valorPix)}` : ''}. Quer que eu te mande o Pix?`;
  if (i.tipo === 'pix')
    return `${oi} Vi que o Pix da sua compra (${compra})${i.valor ? ` de ${reais(i.valor)}` : ''} ainda não foi pago. Se o código venceu, eu te mando um novo agora. Posso mandar?`;
  return `${oi} Vi que você começou a compra de ${compra} e não chegou a finalizar${i.valorPix ? ` (${reais(i.valorPix)} no Pix)` : ''}. Ficou alguma dúvida? Posso te ajudar a concluir.`;
}
const whats = (tel: string | null, texto: string) => {
  if (!tel) return null;
  let d = tel.replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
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
  const [aba, setAba] = useState<'principal' | 'complementos'>('principal');
  const [verMsg, setVerMsg] = useState<string | null>(null);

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

  const fronts = useMemo(() => new Set(base.config.produtos_front), [base.config.produtos_front]);
  const pixMin = base.config.recup_pix_min ?? 30;

  const a = useMemo(() => {
    const de = somaDias(hojeSP(), -DIAS[per]);
    const doProj = (produto: string | null) => !base.projeto || projDoProduto(produto) === base.projeto.id;
    const pago = (s: string | null) => s === 'paid' || s === 'refunded' || s === 'chargedback';
    const tel = (t: string | null) => (t ? t.replace(/\D/g, '').slice(-11) || null : null);
    const ms = (iso: string) => new Date(iso).getTime();
    const agora = Date.now();

    // preço de cada produto no Pix = valor mais frequente entre os Pix pagos (para oferecer o Pix a quem teve o cartão recusado)
    const contaPix = new Map<string, Map<number, number>>();
    for (const x of pedidos) if (x.produto && x.metodo === 'pix' && pago(x.status) && x.valor != null) {
      const m = contaPix.get(x.produto) ?? new Map<number, number>();
      m.set(x.valor, (m.get(x.valor) ?? 0) + 1);
      contaPix.set(x.produto, m);
    }
    const precoPix = (produto: string | null) => {
      const m = produto ? contaPix.get(produto) : null;
      return m && m.size ? [...m.entries()].sort((u, v) => v[1] - u[1])[0][0] : null;
    };

    // quem já comprou cada produto (por e-mail e por telefone) — usa todo o período carregado
    const porEmail = new Map<string, Set<string>>(), porTel = new Map<string, Set<string>>();
    for (const x of pedidos) if (pago(x.status)) {
      if (x.email) porEmail.set(x.email, (porEmail.get(x.email) ?? new Set()).add(x.produto ?? ''));
      const t = tel(x.telefone);
      if (t) porTel.set(t, (porTel.get(t) ?? new Set()).add(x.produto ?? ''));
    }
    const jaComprou = (email: string | null, telefone: string | null, produto: string | null) =>
      (!!email && !!porEmail.get(email)?.has(produto ?? '')) || (!!tel(telefone) && !!porTel.get(tel(telefone)!)?.has(produto ?? ''));

    const P = pedidos.filter((x) => x.criado_em && diaSP(x.criado_em) >= de && doProj(x.produto));
    const PF = P.filter((x) => fronts.has(x.produto ?? ''));
    const C = carrinhos.filter((x) => diaSP(x.recebido_em) >= de && doProj(x.produto));

    // indicadores do produto principal
    const cartao = PF.filter((x) => x.metodo === 'credit_card');
    const recus = cartao.filter((x) => x.status === 'refused');
    const pix = PF.filter((x) => x.metodo === 'pix');
    const pixPago = pix.filter((x) => pago(x.status));
    const motivos = new Map<string, number>();
    for (const x of recus) { const m = motivo(x.motivo_recusa) || '(sem motivo informado)'; motivos.set(m, (motivos.get(m) ?? 0) + 1); }
    const recusaPorCliente = new Map<string, Pedido[]>();
    for (const x of recus) { const k = x.email ?? tel(x.telefone); if (k) recusaPorCliente.set(k, [...(recusaPorCliente.get(k) ?? []), x]); }
    const clientesRecusa = [...recusaPorCliente.values()];
    const recuperouSozinho = clientesRecusa.filter((ls) => ls.some((l) => jaComprou(l.email, l.telefone, l.produto))).length;
    const multi = clientesRecusa.filter((ls) => ls.length >= 2).length;

    // tipo de falha de um pedido (null = não é para recuperar)
    const falha = (x: Pedido): Item['tipo'] | null => {
      if (x.metodo === 'credit_card' && x.status === 'refused') return 'cartao';
      if (x.metodo === 'card_pix' && (x.status === 'refused' || x.status === 'waiting_payment') && agora - ms(x.criado_em!) > pixMin * 60000) return 'misto';
      if (x.metodo === 'pix' && x.status === 'waiting_payment' && agora - ms(x.criado_em!) > pixMin * 60000) return 'pix';
      if (x.metodo === 'pix' && x.status === 'refused') return 'pix';
      return null;
    };
    // complementos (order bumps) da mesma compra: mesmo cliente, criados até 3 min antes ou depois do produto principal, também não pagos
    const mesmoLead = (u: Pedido, v: Pedido) => (!!u.email && u.email === v.email) || (!!tel(u.telefone) && tel(u.telefone) === tel(v.telefone));
    const naoPagos = P.filter((x) => !fronts.has(x.produto ?? '') && (x.status === 'refused' || x.status === 'waiting_payment'));
    const usados = new Set<string>();

    const ultimoContato = new Map<string, Contato>();
    for (const k of contatos) if (!ultimoContato.has(k.email)) ultimoContato.set(k.email, k);
    const itens = new Map<string, Item>();
    const registrarItem = (it: Omit<Item, 'chave' | 'tentativas' | 'contato'>) => {
      if (jaComprou(it.email, it.telefone, it.produto)) return;
      const ch = (it.email ?? tel(it.telefone) ?? '?') + '|' + (it.produto ?? '');
      const cur = itens.get(ch);
      if (!cur) return void itens.set(ch, { ...it, chave: ch, tentativas: 1, contato: it.email ? ultimoContato.get(it.email) ?? null : null });
      cur.tentativas++;
      if (it.quando > cur.quando) Object.assign(cur, { ...it, nome: it.nome ?? cur.nome, telefone: it.telefone ?? cur.telefone, email: it.email ?? cur.email });
    };
    for (const x of PF) {
      const tipo = falha(x);
      if (!tipo) continue;
      const compl = naoPagos.filter((o) => mesmoLead(o, x) && Math.abs(ms(o.criado_em!) - ms(x.criado_em!)) <= 180000);
      compl.forEach((o) => usados.add(o.order_id));
      const valor = (x.valor ?? 0) + compl.reduce((s, o) => s + (o.valor ?? 0), 0);
      const pixTotal = [x, ...compl].reduce((s, o) => s + (precoPix(o.produto) ?? o.valor ?? 0), 0);
      registrarItem({
        tipo, email: x.email, nome: x.nome, telefone: x.telefone, produto: x.produto, complementos: compl.map((o) => o.produto ?? '?'),
        motivo: tipo === 'cartao' ? `Cartão recusado${x.motivo_recusa ? ': ' + motivo(x.motivo_recusa) : ''}` : tipo === 'misto' ? 'Pagamento cartão + Pix não concluído' : x.status === 'refused' ? 'Pix vencido sem pagamento' : 'Pix gerado e não pago',
        valor, valorPix: tipo === 'pix' ? valor : pixTotal, quando: x.criado_em!,
      });
    }
    for (const x of C) {
      if (x.produto && !fronts.has(x.produto)) continue;
      registrarItem({ tipo: 'carrinho', email: x.email, nome: x.nome, telefone: x.telefone, produto: x.produto, complementos: [], motivo: 'Carrinho abandonado', valor: null, valorPix: precoPix(x.produto), quando: x.recebido_em });
    }
    const lista = [...itens.values()].sort((u, v) => v.quando.localeCompare(u.quando));

    // complementos soltos (ex.: oferta depois da compra principal) — ficam à parte
    const soltos = new Map<string, Item>();
    for (const o of naoPagos) {
      if (usados.has(o.order_id) || jaComprou(o.email, o.telefone, o.produto)) continue;
      if (o.status === 'waiting_payment' && agora - ms(o.criado_em!) <= pixMin * 60000) continue;
      const ch = (o.email ?? tel(o.telefone) ?? '?') + '|' + o.produto;
      const cur = soltos.get(ch);
      if (cur) { cur.tentativas++; continue; }
      soltos.set(ch, {
        chave: ch, tipo: o.metodo === 'credit_card' ? 'cartao' : 'pix', email: o.email, nome: o.nome, telefone: o.telefone, produto: o.produto, complementos: [],
        motivo: o.metodo === 'credit_card' ? `Cartão recusado${o.motivo_recusa ? ': ' + motivo(o.motivo_recusa) : ''}` : 'Pix gerado e não pago',
        valor: o.valor, valorPix: precoPix(o.produto) ?? o.valor, quando: o.criado_em!, tentativas: 1, contato: o.email ? ultimoContato.get(o.email) ?? null : null,
      });
    }
    return {
      total: PF.length, pagos: PF.filter((x) => pago(x.status)).length, cartao: cartao.length, recus: recus.length, pix: pix.length, pixPago: pixPago.length,
      motivos: [...motivos.entries()].sort((u, v) => v[1] - u[1]),
      clientesRecusa: clientesRecusa.length, recuperouSozinho, multi, carrinhos: C.length, lista,
      soltos: [...soltos.values()].sort((u, v) => v.quando.localeCompare(u.quando)),
      valorAberto: lista.reduce((s, i) => s + (i.valorPix ?? i.valor ?? 0), 0),
    };
  }, [pedidos, carrinhos, contatos, per, base.projeto, projDoProduto, fronts, pixMin]);

  const registrar = async (email: string, resultado: Contato['resultado']) => {
    const { error } = await sb().from('kiwify_contatos').insert({ email, resultado });
    if (error) toast(error.message, 'erro');
    else { toast(`Marcado: ${ROT_CONTATO[resultado]}.`); carregar(); }
  };

  const semDados = !carregando && pedidos.length === 0 && carrinhos.length === 0;
  const filtrar = (l: Item[]) => (esconder ? l.filter((i) => !i.contato || i.contato.resultado === 'sem_resposta') : l);
  const lista = filtrar(aba === 'principal' ? a.lista : a.soltos);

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
        <Kpi rotulo="Pedidos do produto principal" valor={int(a.total)} detalhe={`${int(a.pagos)} aprovados (${a.total ? pct(a.pagos / a.total, 0) : '—'})`} />
        <Kpi rotulo="Cartão recusado" valor={a.cartao ? pct(a.recus / a.cartao, 0) : '—'} detalhe={`${int(a.recus)} de ${int(a.cartao)} tentativas no cartão`} />
        <Kpi rotulo="Pix pago" valor={a.pix ? pct(a.pixPago / a.pix, 0) : '—'} detalhe={`${int(a.pixPago)} de ${int(a.pix)} Pix gerados`} />
        <Kpi rotulo="Recusou e comprou depois" valor={a.clientesRecusa ? pct(a.recuperouSozinho / a.clientesRecusa, 0) : '—'} detalhe={`${int(a.recuperouSozinho)} de ${int(a.clientesRecusa)} clientes · ${int(a.multi)} tentaram 2+ vezes`} />
        <Kpi rotulo="Para recuperar" classe="destaque" valor={int(a.lista.length)} detalhe={`${brl(a.valorAberto)} no Pix, contando os complementos · ${int(a.carrinhos)} carrinhos`} />
      </div>

      <div className="pilha">
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <div className="card-cab" style={{ padding: '14px 16px 0', flexWrap: 'wrap', gap: 8 }}>
            <div className="seg">
              <button className={aba === 'principal' ? 'on' : ''} onClick={() => setAba('principal')}>Produto principal ({a.lista.length})</button>
              <button className={aba === 'complementos' ? 'on' : ''} onClick={() => setAba('complementos')} title="Complementos não pagos que não fazem parte de uma compra principal em aberto (ex.: oferta depois da compra)">Complementos soltos ({a.soltos.length})</button>
            </div>
            <label className="check"><input type="checkbox" checked={esconder} onChange={(e) => setEsconder(e.target.checked)} /> esconder quem já foi contatado</label>
          </div>
          <p className="mut pequeno" style={{ margin: '6px 16px 0' }}>
            {aba === 'principal'
              ? `Uma linha por cliente, pelo produto principal. Os complementos (order bumps) da mesma compra vêm juntos e entram no valor oferecido. Pix só entra depois de ${pixMin} minutos sem pagamento.`
              : 'Complementos que ficaram sem pagar fora de uma compra principal em aberto — normalmente a oferta depois de uma compra aprovada. Ficam à parte para não gastar mensagem à toa.'}
          </p>
          <table className="tabela">
            <thead><tr><th>Cliente</th><th>O que aconteceu</th><th className="num">Valor da compra</th><th className="num">No Pix</th><th>Quando</th><th>Contato</th><th /></tr></thead>
            <tbody>
              {lista.map((i) => {
                const msg = mensagemRecuperacao(i);
                const w = whats(i.telefone, msg);
                return (
                  <tr key={i.chave}>
                    <td><b>{i.nome ?? '—'}</b><div className="mut pequeno">{i.email ?? i.telefone}</div></td>
                    <td>
                      {i.motivo}
                      <div className="mut pequeno">
                        {i.produto}
                        {i.complementos.length > 0 && <> + {i.complementos.join(', ')}</>}
                        {i.tentativas > 1 ? ` · ${i.tentativas} tentativas` : ''}
                      </div>
                    </td>
                    <td className="num">{i.valor != null ? brl(i.valor) : '—'}</td>
                    <td className="num">{i.valorPix != null ? <b>{brl(i.valorPix)}</b> : '—'}</td>
                    <td title={fdh(i.quando)}>{relativo(i.quando)}</td>
                    <td>{i.contato ? <span className="chip">{ROT_CONTATO[i.contato.resultado]} · {i.contato.por_nome} {relativo(i.contato.em)}</span> : <span className="mut">—</span>}</td>
                    <td>
                      <div className="acoes-linha" style={{ flexWrap: 'nowrap' }}>
                        <button className="b-lin mini" onClick={() => setVerMsg(verMsg === i.chave ? null : i.chave)}>{verMsg === i.chave ? 'fechar' : 'mensagem'}</button>
                        {w && i.email && <a className="b-azul mini botao" href={w} target="_blank" rel="noreferrer" onClick={() => !i.contato && registrar(i.email!, 'contatado')}>WhatsApp</a>}
                        {i.email && (
                          <select value="" style={{ width: 'auto' }} onChange={(e) => e.target.value && registrar(i.email!, e.target.value as Contato['resultado'])}>
                            <option value="">marcar…</option>
                            {(Object.keys(ROT_CONTATO) as Contato['resultado'][]).map((k) => <option key={k} value={k}>{ROT_CONTATO[k]}</option>)}
                          </select>
                        )}
                      </div>
                      {verMsg === i.chave && <div className="msg-previa">{msg}</div>}
                    </td>
                  </tr>
                );
              })}
              {!lista.length && <tr><td colSpan={7} className="mut">{carregando ? 'Carregando…' : 'Ninguém para recuperar neste período.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ maxWidth: 720 }}>
          <div className="card-cab"><h2>Motivos de recusa do cartão</h2><span className="mut pequeno">{int(a.recus)} recusas</span></div>
          {a.motivos.length ? <BarrasH itens={a.motivos.map(([rotulo, valor]) => ({ rotulo, valor }))} fmt={(v) => int(v)} /> : <p className="mut pequeno">Nenhuma recusa no período.</p>}
          <p className="mut pequeno">
            Dica: “recusado pelo banco” e “saldo ou limite” costumam se resolver oferecendo Pix ou outro cartão; bloqueio por muitos pedidos no mesmo CPF é antifraude da Kiwify e pede contato direto com o cliente.
          </p>
          {admin && <EsperaPix atual={pixMin} />}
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

/* ---------- Tempo de espera do Pix antes de entrar na lista (admin) ---------- */
function EsperaPix({ atual }: { atual: number }) {
  const base = useBase();
  const toast = useToast();
  const [v, setV] = useState(String(atual));
  useEffect(() => setV(String(atual)), [atual]);
  return (
    <form className="acoes-linha" style={{ marginTop: 10, borderTop: '1px solid var(--borda)', paddingTop: 10 }} onSubmit={async (e) => {
      e.preventDefault();
      const n = Math.round(+v);
      if (!(n >= 5 && n <= 1440)) return toast('Use entre 5 e 1440 minutos.', 'erro');
      const { error } = await sb().from('config').update({ recup_pix_min: n }).eq('id', 1);
      if (error) return toast(error.message, 'erro');
      toast('Tempo de espera do Pix salvo.');
      base.recarregar();
    }}>
      <span className="pequeno">Pix entra na lista depois de</span>
      <input type="number" min={5} max={1440} value={v} onChange={(e) => setV(e.target.value)} style={{ width: 80 }} />
      <span className="pequeno">min sem pagamento</span>
      {+v !== atual && <button className="b-azul mini">Salvar</button>}
    </form>
  );
}
