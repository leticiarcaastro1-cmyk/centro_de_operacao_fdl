import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

/*
 * Busca o histórico de vendas na API pública da Kiwify e grava no banco (só administradores).
 * Vai em lotes de páginas: o navegador chama de novo com a próxima página até terminar.
 * Variáveis na Vercel: KIWIFY_CLIENT_ID, KIWIFY_CLIENT_SECRET, KIWIFY_ACCOUNT_ID (Kiwify → Apps → API → Criar API Key).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const CHAVE = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
// .trim(): um espaço ou quebra de linha colado junto invalida a chave
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_BRUTO = process.env.KIWIFY_CLIENT_ID?.trim();
const SEGREDO_BRUTO = process.env.KIWIFY_CLIENT_SECRET?.trim();
// o client ID da Kiwify é um UUID; se os dois valores foram colados trocados, destroca
const trocados = !!ID_BRUTO && !!SEGREDO_BRUTO && !UUID.test(ID_BRUTO) && UUID.test(SEGREDO_BRUTO);
const CID = trocados ? SEGREDO_BRUTO : ID_BRUTO;
const CSEC = trocados ? ID_BRUTO : SEGREDO_BRUTO;
const CONTA = process.env.KIWIFY_ACCOUNT_ID?.trim();
const CAB = { Accept: 'application/json', 'User-Agent': 'CentralOperacoesMillenium/1.0 (+https://centrodeoperacaofdl.vercel.app)' };
const API = 'https://public-api.kiwify.com/v1';
const POR_PAGINA = 100;
const PAGINAS_POR_CHAMADA = 8;

const json = (status: number, body: unknown) => NextResponse.json(body, { status });
let tokenCache: { t: string; ate: number } | null = null;

/** Pede o token; devolve o motivo exato quando a Kiwify recusa (sem expor as chaves). */
async function pedirToken(): Promise<{ ok: true; t: string; exp: number } | { ok: false; status: number; motivo: string }> {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const r = await fetch(`${API}/oauth/token`, {
      method: 'POST',
      headers: { ...CAB, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CID!, client_secret: CSEC! }).toString(),
      cache: 'no-store',
    });
    const txt = await r.text();
    let j: any = {};
    try { j = JSON.parse(txt); } catch {}
    if (r.ok && j.access_token) return { ok: true, t: j.access_token, exp: Number(j.expires_in) || 3600 };
    if (r.status >= 500 || r.status === 429) { await espera(2500 * (tentativa + 1)); if (tentativa < 2) continue; }
    const motivo = String(j.message || j.error_description || j.error || txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 180);
    return { ok: false, status: r.status, motivo };
  }
  return { ok: false, status: 0, motivo: 'sem resposta' };
}

async function token() {
  if (tokenCache && tokenCache.ate > Date.now() + 60_000) return tokenCache.t;
  const r = await pedirToken();
  if (!r.ok) {
    const dica = r.status === 401 || r.status === 400 || r.status === 403 ? ' Confira client ID e client secret na Vercel.' : r.status >= 500 ? ' É erro do lado da Kiwify; tente de novo em alguns minutos.' : '';
    throw new Error(`Kiwify não liberou o acesso à API (${r.status}: ${r.motivo || 'sem mensagem'}).${dica}`);
  }
  tokenCache = { t: r.t, ate: Date.now() + r.exp * 1000 };
  return tokenCache.t;
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pagina(de: string, ate: string, n: number, formato: 'dia' | 'iso') {
  // a data final da Kiwify não inclui o próprio dia: pede até o dia seguinte para trazer o dia de hoje inteiro
  const mais1 = (d: string) => new Date(new Date(d + 'T12:00:00Z').getTime() + 864e5).toISOString().slice(0, 10);
  const fmt = (d: string, fim: boolean) => (formato === 'dia' ? (fim ? mais1(d) : d) : `${d}T${fim ? '23:59:59.999' : '00:00:00.000'}-03:00`);
  const q = new URLSearchParams({ start_date: fmt(de, false), end_date: fmt(ate, true), page_size: String(POR_PAGINA), page_number: String(n), view_full_sale_details: 'true' });
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const r = await fetch(`${API}/sales?${q}`, { headers: { ...CAB, Authorization: `Bearer ${await token()}`, 'x-kiwify-account-id': CONTA! }, cache: 'no-store' });
    if (r.status === 429 || r.status >= 500) { await espera(4000 * (tentativa + 1)); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false as const, status: r.status, erro: j?.message || j?.error || JSON.stringify(j).slice(0, 200) };
    return { ok: true as const, dados: (j.data ?? []) as unknown[], total: Number(j.pagination?.count ?? 0) };
  }
  return { ok: false as const, status: 429, erro: 'Limite de consultas da Kiwify (100 por minuto). Tente de novo em 1 minuto.' };
}

export async function POST(req: Request) {
  if (!URL_SB || !CHAVE) return json(503, { erro: 'Falta SUPABASE_SERVICE_ROLE_KEY na Vercel.' });
  if (!CID || !CSEC || !CONTA) return json(503, { erro: 'Faltam KIWIFY_CLIENT_ID, KIWIFY_CLIENT_SECRET e KIWIFY_ACCOUNT_ID na Vercel.', faltaConfig: true });
  const sa = createClient(URL_SB, CHAVE, { auth: { persistSession: false, autoRefreshToken: false } });

  // só administradores
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u } = await sa.auth.getUser(jwt);
  if (!u?.user?.email) return json(401, { erro: 'Sessão inválida. Entre de novo.' });
  const { data: adm } = await sa.rpc('email_eh_admin', { p_email: u.user.email });
  if (!adm) return json(403, { erro: 'Só administradores podem buscar o histórico.' });

  const b = await req.json().catch(() => ({}));
  const de = String(b.de ?? ''), ate = String(b.ate ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate)) return json(400, { erro: 'Datas inválidas.' });
  let formato: 'dia' | 'iso' = b.formato === 'iso' ? 'iso' : 'dia';
  let n = Math.max(1, Number(b.pagina) || 1);
  let gravados = 0, total = Number(b.total) || 0;

  try {
    for (let i = 0; i < PAGINAS_POR_CHAMADA; i++) {
      let r = await pagina(de, ate, n, formato);
      if (!r.ok && r.status === 400 && formato === 'dia' && n === 1) { formato = 'iso'; r = await pagina(de, ate, n, formato); }
      if (!r.ok) return json(502, { erro: `Kiwify respondeu ${r.status}: ${r.erro}`, pagina: n, gravados, formato });
      total = r.total || total;
      if (r.dados.length) {
        const { data, error } = await sa.rpc('kiwify_importar', { p: r.dados });
        if (error) return json(500, { erro: error.message, pagina: n, gravados, formato });
        gravados += Number(data) || 0;
      }
      if (r.dados.length < POR_PAGINA) return json(200, { fim: true, gravados, total, formato });
      n++;
    }
  } catch (e: any) {
    return json(502, { erro: e.message, pagina: n, gravados, formato });
  }
  return json(200, { fim: false, proxima: n, gravados, total, formato });
}

export async function GET(req: Request) {
  const configurado = !!(CID && CSEC && CONTA && CHAVE);
  // ?teste=1: testa só a troca das chaves por um token (não mostra chave nenhuma nem dado de venda)
  if (configurado && new URL(req.url).searchParams.get('teste')) {
    try {
      const t0 = Date.now();
      const r = await fetch(`${API}/oauth/token`, {
        method: 'POST',
        headers: { ...CAB, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CID!, client_secret: CSEC! }).toString(),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const txt = await r.text();
      let j: any = {};
      try { j = JSON.parse(txt); } catch {}
      return json(200, {
        configurado, status: r.status, ms: Date.now() - t0, token_ok: !!j.access_token,
        servidor: r.headers.get('server'), tipo: r.headers.get('content-type'),
        motivo: j.access_token ? null : String(j.message || j.error_description || j.error || txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 200),
        tamanhos: { client_id: CID!.length, client_secret: CSEC!.length, account_id: CONTA!.length }, trocados,
      });
    } catch (e: any) {
      return json(200, { configurado, falha_de_rede: String(e?.cause?.code || e?.name || ''), mensagem: String(e?.message || e).slice(0, 200) });
    }
  }
  return json(200, { configurado });
}
