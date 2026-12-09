import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { createClient } from '@supabase/supabase-js';

/*
 * Webhook da Kiwify → banco do sistema.
 * A Kiwify assina cada envio com HMAC-SHA1 do corpo (chave = token do webhook) no parâmetro ?signature=.
 * Configure na Vercel: KIWIFY_WEBHOOK_TOKEN (o token que a Kiwify mostra) e SUPABASE_SERVICE_ROLE_KEY.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const CHAVE = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const TOKEN = process.env.KIWIFY_WEBHOOK_TOKEN?.trim();

const json = (status: number, body: unknown) => NextResponse.json(body, { status });

function assinaturaOk(corpo: string, recebida: string | null) {
  if (!TOKEN || !recebida) return false;
  const esperada = createHmac('sha1', TOKEN).update(corpo, 'utf8').digest('hex');
  const a = Buffer.from(esperada, 'utf8');
  const b = Buffer.from(recebida.trim().toLowerCase(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!URL_SB || !CHAVE || !TOKEN) return json(503, { erro: 'Integração Kiwify ainda não configurada na Vercel.' });
  const corpo = await req.text(); // bytes exatamente como chegaram (a assinatura é sobre eles)
  const sig = new URL(req.url).searchParams.get('signature');
  if (!assinaturaOk(corpo, sig)) return json(401, { erro: 'Assinatura inválida.' });
  let p: unknown;
  try {
    p = JSON.parse(corpo);
  } catch {
    return json(400, { erro: 'JSON inválido.' });
  }
  const sa = createClient(URL_SB, CHAVE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sa.rpc('kiwify_receber', { p });
  if (error) return json(500, { erro: error.message });
  return json(200, { ok: true, resultado: data });
}

export async function GET() {
  return json(200, { ok: true, configurado: !!(URL_SB && CHAVE && TOKEN) });
}
