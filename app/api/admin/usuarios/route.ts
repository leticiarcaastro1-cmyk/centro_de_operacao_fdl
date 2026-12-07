import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

/*
 * Gestão de acessos (somente administradoras).
 * Roda no servidor da Vercel com a chave secreta do Supabase, que nunca vai para o navegador.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const CHAVE = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const json = (status: number, body: unknown) => NextResponse.json(body, { status });
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function clienteAdmin() {
  return createClient(URL_SB!, CHAVE!, { auth: { persistSession: false, autoRefreshToken: false } });
}

type Ok = { sa: SupabaseClient; quem: User; quemNome: string };
async function verificar(req: Request): Promise<Ok | NextResponse> {
  if (!URL_SB || !CHAVE)
    return json(503, {
      semChave: true,
      erro: 'Falta configurar a chave secreta do Supabase (SUPABASE_SERVICE_ROLE_KEY) na Vercel.',
    });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { erro: 'Faça login novamente.' });
  const sa = clienteAdmin();
  const { data, error } = await sa.auth.getUser(token);
  const quem = data?.user;
  if (error || !quem?.email) return json(401, { erro: 'Sessão expirada. Faça login novamente.' });
  const { data: reg } = await sa
    .from('emails_autorizados')
    .select('admin')
    .eq('email', quem.email.toLowerCase())
    .maybeSingle();
  if (!reg?.admin) return json(403, { erro: 'Apenas administradoras podem gerenciar acessos.' });
  const { data: perfil } = await sa.from('perfis').select('nome').eq('id', quem.id).maybeSingle();
  return { sa, quem, quemNome: perfil?.nome || quem.email };
}

async function todosUsuarios(sa: SupabaseClient) {
  const lista: User[] = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await sa.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    lista.push(...data.users);
    if (data.users.length < 200) break;
  }
  return lista;
}

async function acharUsuario(sa: SupabaseClient, email: string) {
  return (await todosUsuarios(sa)).find((u) => (u.email || '').toLowerCase() === email) ?? null;
}

async function definirSenha(sa: SupabaseClient, email: string, senha: string, nome?: string | null) {
  const existente = await acharUsuario(sa, email);
  if (existente) {
    const { error } = await sa.auth.admin.updateUserById(existente.id, {
      password: senha,
      email_confirm: true,
      ban_duration: 'none',
    });
    if (error) throw error;
    return existente.id;
  }
  const { data, error } = await sa.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: nome ? { nome } : {},
  });
  if (error) throw error;
  return data.user.id;
}

const erroAmigavel = (e: any) => {
  const m = String(e?.message || e || 'Erro');
  if (/password/i.test(m) && /(short|least|weak)/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/pelo menos uma pessoa administradora/i.test(m)) return 'O sistema precisa ter pelo menos uma administradora.';
  return m;
};

/* Lista quem está autorizado e quem tem login */
export async function GET(req: Request) {
  const v = await verificar(req);
  if (v instanceof NextResponse) return v;
  try {
    const { data: acessos, error } = await v.sa
      .from('emails_autorizados')
      .select('email,nome,admin,autorizado_por,criado_em')
      .order('criado_em');
    if (error) throw error;
    const usuarios = await todosUsuarios(v.sa);
    const porEmail = new Map(usuarios.map((u) => [(u.email || '').toLowerCase(), u]));
    const agora = Date.now();
    const lista = (acessos ?? []).map((a) => {
      const u = porEmail.get(a.email);
      return {
        ...a,
        tem_login: Boolean(u),
        ultimo_acesso: u?.last_sign_in_at ?? null,
        bloqueado: Boolean(u?.banned_until && new Date(u.banned_until).getTime() > agora),
      };
    });
    const autorizados = new Set(lista.map((a) => a.email));
    const semAcesso = usuarios
      .filter((u) => u.email && !autorizados.has(u.email.toLowerCase()))
      .map((u) => ({ email: u.email!.toLowerCase(), criado_em: u.created_at, ultimo_acesso: u.last_sign_in_at ?? null }));
    return json(200, { lista, semAcesso, eu: v.quem.email!.toLowerCase() });
  } catch (e) {
    return json(500, { erro: erroAmigavel(e) });
  }
}

/* Libera acesso (e cria/troca a senha, se informada) */
export async function POST(req: Request) {
  const v = await verificar(req);
  if (v instanceof NextResponse) return v;
  try {
    const b = await req.json();
    const email = String(b.email || '').trim().toLowerCase();
    const nome = String(b.nome || '').trim() || null;
    const senha = String(b.senha || '');
    if (!emailValido(email)) return json(400, { erro: 'E-mail inválido.' });
    if (senha && senha.length < 8) return json(400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' });

    const { error } = await v.sa.from('emails_autorizados').upsert(
      { email, nome, admin: Boolean(b.admin), autorizado_por: v.quemNome },
      { onConflict: 'email' },
    );
    if (error) throw error;
    if (senha) {
      const id = await definirSenha(v.sa, email, senha, nome);
      if (nome) await v.sa.from('perfis').update({ nome }).eq('id', id);
    }
    return json(200, { ok: true });
  } catch (e) {
    return json(400, { erro: erroAmigavel(e) });
  }
}

/* Altera perfil (admin sim/não), nome ou senha */
export async function PATCH(req: Request) {
  const v = await verificar(req);
  if (v instanceof NextResponse) return v;
  try {
    const b = await req.json();
    const email = String(b.email || '').trim().toLowerCase();
    if (!emailValido(email)) return json(400, { erro: 'E-mail inválido.' });
    const patch: Record<string, unknown> = {};
    if (typeof b.admin === 'boolean') {
      if (!b.admin && email === v.quem.email!.toLowerCase())
        return json(400, { erro: 'Você não pode tirar o seu próprio perfil de administradora.' });
      patch.admin = b.admin;
    }
    if (typeof b.nome === 'string') patch.nome = b.nome.trim() || null;
    if (Object.keys(patch).length) {
      const { error } = await v.sa.from('emails_autorizados').update(patch).eq('email', email);
      if (error) throw error;
    }
    if (b.senha) {
      const senha = String(b.senha);
      if (senha.length < 8) return json(400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' });
      await definirSenha(v.sa, email, senha, typeof b.nome === 'string' ? b.nome : null);
    }
    return json(200, { ok: true });
  } catch (e) {
    return json(400, { erro: erroAmigavel(e) });
  }
}

/* Remove o acesso: a pessoa deixa de ver os dados na hora (o login fica bloqueado) */
export async function DELETE(req: Request) {
  const v = await verificar(req);
  if (v instanceof NextResponse) return v;
  try {
    const b = await req.json();
    const email = String(b.email || '').trim().toLowerCase();
    if (email === v.quem.email!.toLowerCase())
      return json(400, { erro: 'Você não pode remover o seu próprio acesso.' });
    const { error } = await v.sa.from('emails_autorizados').delete().eq('email', email);
    if (error) throw error;
    const u = await acharUsuario(v.sa, email);
    if (u) await v.sa.auth.admin.updateUserById(u.id, { ban_duration: '876000h' });
    return json(200, { ok: true });
  } catch (e) {
    return json(400, { erro: erroAmigavel(e) });
  }
}
