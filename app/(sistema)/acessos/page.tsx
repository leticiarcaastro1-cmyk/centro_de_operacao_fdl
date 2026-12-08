'use client';
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { decidirSolicitacao, useSolicitacoes, type Solicitacao } from '@/lib/acessos';
import { fdh } from '@/lib/format';
import { useAuth } from '@/components/Auth';
import { Modal, useToast } from '@/components/ui';

type Acesso = {
  email: string;
  nome: string | null;
  admin: boolean;
  autorizado_por: string | null;
  criado_em: string;
  tem_login?: boolean;
  ultimo_acesso?: string | null;
  bloqueado?: boolean;
};
type SemAcesso = { email: string; criado_em: string; ultimo_acesso: string | null };

function gerarSenha() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const nums = '23456789';
  const a = new Uint32Array(10);
  crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < 10; i++) s += (i % 4 === 3 ? nums : letras)[a[i] % (i % 4 === 3 ? nums.length : letras.length)];
  return s;
}

async function api(metodo: 'GET' | 'POST' | 'PATCH' | 'DELETE', corpo?: unknown) {
  const { data } = await sb().auth.getSession();
  const r = await fetch('/api/admin/usuarios', {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: corpo ? JSON.stringify(corpo) : undefined,
    cache: 'no-store',
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j } as any;
}

export default function Acessos() {
  const { admin, session } = useAuth();
  const toast = useToast();
  const meuEmail = (session?.user.email || '').toLowerCase();

  const [lista, setLista] = useState<Acesso[] | null>(null);
  const [semAcesso, setSemAcesso] = useState<SemAcesso[]>([]);
  const [modoBasico, setModoBasico] = useState(false);
  const [erro, setErro] = useState('');

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [ehAdmin, setEhAdmin] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [credenciais, setCredenciais] = useState<{ email: string; senha: string } | null>(null);

  const [remover, setRemover] = useState<Acesso | null>(null);
  const { pendentes } = useSolicitacoes(admin);
  const [aprovar, setAprovar] = useState<{ s: Solicitacao; senha: string; admin: boolean } | null>(null);
  const [recusar, setRecusar] = useState<Solicitacao | null>(null);
  const [decidindo, setDecidindo] = useState(false);
  const [novaSenha, setNovaSenha] = useState<{ a: Acesso; senha: string } | null>(null);

  const carregar = useCallback(async () => {
    setErro('');
    const r = await api('GET');
    if (r.status === 200) {
      setModoBasico(false);
      setLista(r.lista);
      setSemAcesso(r.semAcesso ?? []);
      return;
    }
    if (r.semChave) {
      // sem a chave secreta: dá para liberar e remover e-mails, mas não criar senhas
      setModoBasico(true);
      const { data, error } = await sb()
        .from('emails_autorizados')
        .select('email,nome,admin,autorizado_por,criado_em')
        .order('criado_em');
      if (error) setErro(error.message);
      else setLista((data ?? []) as Acesso[]);
      setSemAcesso([]);
      return;
    }
    setErro(r.erro || 'Não foi possível carregar os acessos.');
  }, []);

  useEffect(() => {
    if (admin) carregar();
  }, [admin, carregar]);

  if (!admin)
    return (
      <div className="aviso">
        Esta área é só para administradoras do sistema. Se você precisa liberar alguém, fale com a responsável.
      </div>
    );

  async function liberar(e: React.FormEvent) {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!em) return;
    if (!modoBasico && senha && senha.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.', 'erro');
    setSalvando(true);
    try {
      if (modoBasico) {
        const { error } = await sb()
          .from('emails_autorizados')
          .upsert({ email: em, nome: nome.trim() || null, admin: ehAdmin }, { onConflict: 'email' });
        if (error) throw new Error(error.message);
        toast('Acesso liberado. Crie o login dessa pessoa no Supabase (Authentication → Users).');
      } else {
        const r = await api('POST', { email: em, nome, senha, admin: ehAdmin });
        if (r.status !== 200) throw new Error(r.erro);
        toast('Acesso liberado.');
        if (senha) setCredenciais({ email: em, senha });
      }
      setNome('');
      setEmail('');
      setSenha('');
      setEhAdmin(false);
      carregar();
    } catch (er: any) {
      toast(er.message || 'Não foi possível liberar.', 'erro');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAdmin(a: Acesso) {
    try {
      if (modoBasico) {
        const { error } = await sb().from('emails_autorizados').update({ admin: !a.admin }).eq('email', a.email);
        if (error) throw new Error(error.message);
      } else {
        const r = await api('PATCH', { email: a.email, admin: !a.admin });
        if (r.status !== 200) throw new Error(r.erro);
      }
      toast(a.admin ? 'Agora é usuária comum.' : 'Agora é administradora.');
      carregar();
    } catch (er: any) {
      toast(/pelo menos uma/i.test(er.message) ? 'O sistema precisa ter pelo menos uma administradora.' : er.message, 'erro');
    }
  }

  async function confirmarRemocao() {
    if (!remover) return;
    try {
      if (modoBasico) {
        const { error } = await sb().from('emails_autorizados').delete().eq('email', remover.email);
        if (error) throw new Error(error.message);
      } else {
        const r = await api('DELETE', { email: remover.email });
        if (r.status !== 200) throw new Error(r.erro);
      }
      toast('Acesso removido.');
      setRemover(null);
      carregar();
    } catch (er: any) {
      toast(er.message, 'erro');
    }
  }

  async function salvarNovaSenha() {
    if (!novaSenha) return;
    if (novaSenha.senha.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.', 'erro');
    const r = await api('PATCH', { email: novaSenha.a.email, senha: novaSenha.senha });
    if (r.status !== 200) return toast(r.erro, 'erro');
    setCredenciais({ email: novaSenha.a.email, senha: novaSenha.senha });
    setNovaSenha(null);
    toast('Senha definida.');
    carregar();
  }

  async function confirmarAprovacao() {
    if (!aprovar) return;
    const { s: sol, senha: sn, admin: adm } = aprovar;
    if (!modoBasico && sn.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.', 'erro');
    setDecidindo(true);
    try {
      if (modoBasico) {
        const { error } = await sb()
          .from('emails_autorizados')
          .upsert({ email: sol.email, nome: sol.nome, admin: adm }, { onConflict: 'email' });
        if (error) throw new Error(error.message);
      } else {
        const r = await api('POST', { email: sol.email, nome: sol.nome, senha: sn, admin: adm });
        if (r.status !== 200) throw new Error(r.erro);
      }
      await decidirSolicitacao(sol.id, 'aprovado');
      setAprovar(null);
      if (modoBasico) toast('Aprovado. Crie o login dessa pessoa no Supabase (Authentication → Users).');
      else {
        toast('Pedido aprovado.');
        setCredenciais({ email: sol.email, senha: sn });
      }
      carregar();
    } catch (er: any) {
      toast(er.message || 'Não foi possível aprovar.', 'erro');
    } finally {
      setDecidindo(false);
    }
  }

  async function confirmarRecusa() {
    if (!recusar) return;
    setDecidindo(true);
    try {
      await decidirSolicitacao(recusar.id, 'recusado');
      toast('Pedido recusado.');
      setRecusar(null);
    } catch (er: any) {
      toast(er.message, 'erro');
    } finally {
      setDecidindo(false);
    }
  }

  const situacao = (a: Acesso) => {
    if (modoBasico) return <span className="mut">—</span>;
    if (!a.tem_login) return <span className="chip etapa-nova">Sem senha criada</span>;
    if (!a.ultimo_acesso) return <span className="chip">Ainda não entrou</span>;
    return <span className="mut">Último acesso {fdh(a.ultimo_acesso)}</span>;
  };

  const textoCredenciais = credenciais
    ? `Acesso à Central de Operações Millenium\nLink: ${typeof window !== 'undefined' ? window.location.origin : ''}\nE-mail: ${credenciais.email}\nSenha: ${credenciais.senha}`
    : '';

  return (
    <div className="acessos">
      <h1 className="h-pagina">Acessos ao sistema</h1>
      <p className="mut" style={{ marginTop: -6 }}>
        Só quem está nesta lista vê os dados. Remover alguém corta o acesso na hora.
      </p>

      {modoBasico && (
        <div className="aviso alerta">
          <b>Criação de senha pelo sistema ainda desligada.</b> Por enquanto, aqui você libera e remove e-mails; o login
          (e-mail e senha) de cada pessoa ainda precisa ser criado no Supabase em Authentication → Users. Para criar senhas
          direto por aqui, falta colocar a chave secreta do Supabase na Vercel (veja o README).
        </div>
      )}
      {erro && <div className="aviso erro">{erro}</div>}

      {pendentes.length > 0 && (
        <section className="card pedidos" style={{ marginBottom: 14 }}>
          <div className="card-cab">
            <h2>Pedidos pendentes ({pendentes.length})</h2>
            <span className="mut pequeno">Pessoas que pediram acesso pela tela de login</span>
          </div>
          <div className="scroll">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Área / motivo</th>
                  <th>Pedido em</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pendentes.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <b>{p.nome}</b>
                    </td>
                    <td>{p.email}</td>
                    <td className="mut">{p.motivo || '—'}</td>
                    <td className="mut">{fdh(p.criado_em)}</td>
                    <td className="acoes-linha">
                      <button className="b-azul mini" onClick={() => setAprovar({ s: p, senha: gerarSenha(), admin: false })}>
                        Aprovar
                      </button>
                      <button className="b-lin mini perigo" onClick={() => setRecusar(p)}>
                        Recusar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card" style={{ marginBottom: 14 }}>
        <div className="card-cab">
          <h2>Liberar acesso</h2>
        </div>
        <form onSubmit={liberar} className="form-acesso">
          <label className="campo">
            Nome
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Vaina Marcondes" />
          </label>
          <label className="campo">
            E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          {!modoBasico && (
            <label className="campo">
              Senha inicial
              <span className="linha-senha">
                <input
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="mín. 8 caracteres"
                  autoComplete="new-password"
                />
                <button type="button" className="b-lin mini" onClick={() => setSenha(gerarSenha())}>
                  Gerar
                </button>
              </span>
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={ehAdmin} onChange={(e) => setEhAdmin(e.target.checked)} />
            Administradora (pode liberar e remover acessos)
          </label>
          <div className="fa-acoes">
            <button className="b-azul" disabled={salvando || !email.trim()}>
              {salvando ? 'Liberando…' : 'Liberar acesso'}
            </button>
          </div>
        </form>
        {!modoBasico && (
          <p className="mut pequeno" style={{ marginBottom: 0 }}>
            Se a pessoa já tem login, deixe a senha em branco para só liberar o acesso, ou preencha para trocar a senha dela.
          </p>
        )}
      </section>

      <section className="card">
        <div className="card-cab">
          <h2>Quem tem acesso</h2>
          <span className="mut pequeno">{lista ? `${lista.length} pessoa(s)` : ''}</span>
        </div>
        {!lista ? (
          <p className="mut">Carregando…</p>
        ) : (
          <div className="scroll">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Perfil</th>
                  <th>Situação</th>
                  <th>Liberado por</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.map((a) => {
                  const souEu = a.email === meuEmail;
                  return (
                    <tr key={a.email}>
                      <td>
                        <b>{a.nome || '—'}</b>
                        {souEu && <span className="mut"> (você)</span>}
                      </td>
                      <td>{a.email}</td>
                      <td>{a.admin ? <span className="chip etapa-deliberado">Administradora</span> : 'Usuária'}</td>
                      <td>{situacao(a)}</td>
                      <td className="mut">
                        {a.autorizado_por || '—'}
                        <div className="pequeno">{fdh(a.criado_em)}</div>
                      </td>
                      <td className="acoes-linha">
                        {!souEu && (
                          <button className="b-lin mini" onClick={() => alternarAdmin(a)}>
                            {a.admin ? 'Tirar admin' : 'Tornar admin'}
                          </button>
                        )}
                        {!modoBasico && (
                          <button className="b-lin mini" onClick={() => setNovaSenha({ a, senha: gerarSenha() })}>
                            {a.tem_login ? 'Nova senha' : 'Criar senha'}
                          </button>
                        )}
                        {!souEu && (
                          <button className="b-lin mini perigo" onClick={() => setRemover(a)}>
                            Remover acesso
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {semAcesso.length > 0 && (
        <section className="card" style={{ marginTop: 14 }}>
          <div className="card-cab">
            <h2>Logins sem acesso</h2>
            <span className="mut pequeno">Contas que existem mas não veem os dados</span>
          </div>
          <table className="tabela">
            <tbody>
              {semAcesso.map((s) => (
                <tr key={s.email}>
                  <td>{s.email}</td>
                  <td className="mut">{s.ultimo_acesso ? `Último acesso ${fdh(s.ultimo_acesso)}` : 'Nunca entrou'}</td>
                  <td className="acoes-linha">
                    <button
                      className="b-lin mini"
                      onClick={() => {
                        setEmail(s.email);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      Liberar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <Modal aberto={!!remover} titulo="Remover acesso" onFechar={() => setRemover(null)} largura={460}>
        <p>
          <b>{remover?.nome || remover?.email}</b> deixa de ver os dados na hora. O que essa pessoa registrou
          continua no sistema. Dá para liberar de novo depois.
        </p>
        <div className="rodape-modal">
          <button className="b-lin" onClick={() => setRemover(null)}>
            Cancelar
          </button>
          <button className="b-ver" onClick={confirmarRemocao}>
            Remover acesso
          </button>
        </div>
      </Modal>

      <Modal aberto={!!novaSenha} titulo="Definir senha" onFechar={() => setNovaSenha(null)} largura={460}>
        {novaSenha && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              salvarNovaSenha();
            }}
          >
            <p style={{ margin: 0 }}>
              Nova senha para <b>{novaSenha.a.nome || novaSenha.a.email}</b>. A senha antiga deixa de funcionar.
            </p>
            <label className="campo">
              Senha
              <span className="linha-senha">
                <input value={novaSenha.senha} onChange={(e) => setNovaSenha({ ...novaSenha, senha: e.target.value })} />
                <button type="button" className="b-lin mini" onClick={() => setNovaSenha({ ...novaSenha, senha: gerarSenha() })}>
                  Gerar
                </button>
              </span>
            </label>
            <div className="rodape-modal">
              <button type="button" className="b-lin" onClick={() => setNovaSenha(null)}>
                Cancelar
              </button>
              <button className="b-azul">Salvar senha</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal aberto={!!aprovar} titulo="Aprovar pedido de acesso" onFechar={() => setAprovar(null)} largura={480}>
        {aprovar && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmarAprovacao();
            }}
          >
            <p style={{ margin: 0 }}>
              <b>{aprovar.s.nome}</b>
              <br />
              <span className="mut">{aprovar.s.email}</span>
              {aprovar.s.motivo && (
                <>
                  <br />
                  <span className="mut">{aprovar.s.motivo}</span>
                </>
              )}
            </p>
            {!modoBasico && (
              <label className="campo">
                Senha inicial
                <span className="linha-senha">
                  <input value={aprovar.senha} onChange={(e) => setAprovar({ ...aprovar, senha: e.target.value })} />
                  <button type="button" className="b-lin mini" onClick={() => setAprovar({ ...aprovar, senha: gerarSenha() })}>
                    Gerar
                  </button>
                </span>
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={aprovar.admin} onChange={(e) => setAprovar({ ...aprovar, admin: e.target.checked })} />
              Administradora (pode liberar e remover acessos)
            </label>
            <div className="rodape-modal">
              <button type="button" className="b-lin" onClick={() => setAprovar(null)}>
                Cancelar
              </button>
              <button className="b-azul" disabled={decidindo}>
                {decidindo ? 'Aprovando…' : 'Aprovar e liberar'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal aberto={!!recusar} titulo="Recusar pedido" onFechar={() => setRecusar(null)} largura={440}>
        <p>
          Recusar o pedido de <b>{recusar?.nome}</b> ({recusar?.email})? A pessoa não recebe aviso automático.
        </p>
        <div className="rodape-modal">
          <button className="b-lin" onClick={() => setRecusar(null)}>
            Cancelar
          </button>
          <button className="b-ver" onClick={confirmarRecusa} disabled={decidindo}>
            Recusar
          </button>
        </div>
      </Modal>

      <Modal aberto={!!credenciais} titulo="Dados para enviar à pessoa" onFechar={() => setCredenciais(null)} largura={480}>
        <p style={{ marginTop: 0 }}>Copie e envie por um canal seguro. Esta senha não aparece de novo.</p>
        <textarea readOnly rows={4} value={textoCredenciais} onFocus={(e) => e.target.select()} />
        <div className="rodape-modal">
          <button
            className="b-azul"
            onClick={() =>
              navigator.clipboard
                .writeText(textoCredenciais)
                .then(() => toast('Copiado.'))
                .catch(() => toast('Selecione o texto e copie com Ctrl+C.', 'erro'))
            }
          >
            Copiar
          </button>
          <button className="b-lin" onClick={() => setCredenciais(null)}>
            Fechar
          </button>
        </div>
      </Modal>
    </div>
  );
}
