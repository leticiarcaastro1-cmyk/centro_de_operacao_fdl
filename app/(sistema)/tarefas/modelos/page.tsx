'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { usePessoa } from '@/components/Tarefa';
import { Modal, useToast } from '@/components/ui';
import { useBase } from '@/lib/dados';
import { useTarefas } from '@/lib/tarefas';
import { AREAS, PRIORIDADES, type ModeloTarefa, type Prioridade } from '@/lib/types';
import { fd } from '@/lib/format';

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function textoRecorrencia(m: Pick<ModeloTarefa, 'recorrencia' | 'dia_semana' | 'dia_mes'>) {
  switch (m.recorrencia) {
    case 'diaria': return 'todo dia';
    case 'dias_uteis': return 'de segunda a sexta';
    case 'semanal': return `toda ${SEMANA[m.dia_semana ?? 1]}`;
    case 'mensal': return `todo dia ${m.dia_mes ?? 1} do mês`;
    default: return 'só quando alguém usar';
  }
}

export default function Modelos() {
  const { modelos, salvarModelo, apagarModelo, usarModelo } = useTarefas();
  const base = useBase();
  const nomeDe = usePessoa();
  const toast = useToast();
  const router = useRouter();
  const [editando, setEditando] = useState<Partial<ModeloTarefa> | null>(null);

  const rotinas = modelos.filter((m) => m.recorrencia !== 'nenhuma');
  const avulsos = modelos.filter((m) => m.recorrencia === 'nenhuma');

  const Cartao = ({ m }: { m: ModeloTarefa }) => (
    <div className={`card modelo ${m.recorrencia !== 'nenhuma' && !m.ativo ? 'pausado' : ''}`}>
      <div className="card-cab">
        <h2>{m.nome}</h2>
        {m.recorrencia !== 'nenhuma' && (
          <span className={`chip ${m.ativo ? 'ok' : ''}`}>{m.ativo ? `🔁 ${textoRecorrencia(m)}` : 'Rotina pausada'}</span>
        )}
      </div>
      <p className="mut pequeno" style={{ margin: '0 0 8px' }}>{m.descricao || 'Sem descrição.'}</p>
      <div className="ct-chips" style={{ marginBottom: 8 }}>
        <span className="chip">{m.area}</span>
        <span className={`chip pri-chip-${m.prioridade}`}>{PRIORIDADES[m.prioridade].rotulo}</span>
        <span className="chip">{m.responsavel_id ? `→ ${nomeDe(m.responsavel_id)}` : 'sem responsável fixo'}</span>
        <span className="chip">prazo: {m.prazo_dias ? `+${m.prazo_dias} dia${m.prazo_dias === 1 ? '' : 's'}` : 'no mesmo dia'}</span>
        {m.projeto_id && <span className="chip">{base.projetos.find((p) => p.id === m.projeto_id)?.nome}</span>}
      </div>
      {m.checklist?.length > 0 && (
        <ul className="modelo-ck">
          {m.checklist.map((c, i) => <li key={i}>{c.t}</li>)}
        </ul>
      )}
      <div className="acoes-linha">
        <button className="b-azul mini" onClick={async () => {
          try {
            const t = await usarModelo(m);
            toast('Tarefa criada.');
            router.push(`/tarefas?t=${t.id}`);
          } catch (e: any) { toast(e.message, 'erro'); }
        }}>Usar agora</button>
        <button className="b-lin mini" onClick={() => setEditando(m)}>Editar</button>
        {m.recorrencia !== 'nenhuma' && (
          <button className="b-lin mini" onClick={() => salvarModelo({ id: m.id, ativo: !m.ativo }).then(() => toast(m.ativo ? 'Rotina pausada.' : 'Rotina ligada: a tarefa vai aparecer sozinha no quadro.')).catch((e) => toast(e.message, 'erro'))}>
            {m.ativo ? 'Pausar rotina' : 'Ligar rotina'}
          </button>
        )}
        <span style={{ flex: 1 }} />
        {m.ultima_geracao && m.recorrencia !== 'nenhuma' && <span className="mut pequeno">última: {fd(m.ultima_geracao)}</span>}
      </div>
    </div>
  );

  return (
    <>
      <div className="cab-pagina">
        <div>
          <h1 className="h-pagina">Modelos e rotinas</h1>
          <p className="sub-pagina">
            Modelo = tarefa pronta com checklist, para não esquecer passo. Com repetição ligada, a tarefa aparece sozinha no quadro no dia certo
            (e quem é responsável recebe o aviso).
          </p>
        </div>
        <button className="b-azul" onClick={() => setEditando({ nome: '', titulo: '', area: 'Operação', prioridade: 'media', prazo_dias: 0, checklist: [], recorrencia: 'nenhuma', ativo: true })}>
          + Novo modelo
        </button>
      </div>
      <h2 className="h-secao">Rotinas que se repetem</h2>
      <div className="grade-modelos">{rotinas.map((m) => <Cartao key={m.id} m={m} />)}{!rotinas.length && <p className="mut">Nenhuma rotina ainda.</p>}</div>
      <h2 className="h-secao">Modelos avulsos</h2>
      <div className="grade-modelos">{avulsos.map((m) => <Cartao key={m.id} m={m} />)}{!avulsos.length && <p className="mut">Nenhum modelo avulso.</p>}</div>
      <EditarModelo m={editando} onFechar={() => setEditando(null)} salvar={salvarModelo} apagar={apagarModelo} />
    </>
  );
}

function EditarModelo({ m, onFechar, salvar, apagar }: {
  m: Partial<ModeloTarefa> | null; onFechar: () => void;
  salvar: (m: Partial<ModeloTarefa>) => Promise<void>; apagar: (id: string) => Promise<void>;
}) {
  const base = useBase();
  const toast = useToast();
  const [f, setF] = useState<Partial<ModeloTarefa>>({});
  const [ck, setCk] = useState('');
  useEffect(() => {
    if (m) {
      setF(m);
      setCk((m.checklist ?? []).map((c) => c.t).join('\n'));
    }
  }, [m]);
  const set = (k: keyof ModeloTarefa, v: any) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal aberto={!!m} titulo={m?.id ? 'Editar modelo' : 'Novo modelo'} onFechar={onFechar} largura={640}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!f.nome?.trim() || !f.titulo?.trim()) return toast('Preencha o nome e o título da tarefa.', 'erro');
        try {
          await salvar({
            ...f, nome: f.nome.trim(), titulo: f.titulo.trim(),
            checklist: ck.split('\n').map((t) => t.trim()).filter(Boolean).map((t) => ({ t })),
            dia_semana: f.recorrencia === 'semanal' ? f.dia_semana ?? 1 : null,
            dia_mes: f.recorrencia === 'mensal' ? f.dia_mes ?? 1 : null,
          });
          toast('Modelo salvo.');
          onFechar();
        } catch (er: any) { toast(er.message, 'erro'); }
      }}>
        <div className="fg">
          <label className="campo">Nome do modelo<input value={f.nome ?? ''} onChange={(e) => set('nome', e.target.value)} maxLength={80} placeholder="Ex.: Subir criativo em teste" /></label>
          <label className="campo">Título da tarefa criada<input value={f.titulo ?? ''} onChange={(e) => set('titulo', e.target.value)} maxLength={150} /></label>
          <label className="campo w">Descrição<textarea rows={2} value={f.descricao ?? ''} onChange={(e) => set('descricao', e.target.value)} maxLength={2000} /></label>
          <label className="campo">Área
            <select value={f.area ?? 'Operação'} onChange={(e) => set('area', e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
          </label>
          <label className="campo">Prioridade
            <select value={f.prioridade ?? 'media'} onChange={(e) => set('prioridade', e.target.value as Prioridade)}>
              {(Object.keys(PRIORIDADES) as Prioridade[]).map((p) => <option key={p} value={p}>{PRIORIDADES[p].rotulo}</option>)}
            </select>
          </label>
          <label className="campo">Responsável
            <select value={f.responsavel_id ?? ''} onChange={(e) => set('responsavel_id', e.target.value || null)}>
              <option value="">Definir na hora</option>
              {base.pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
          <label className="campo">Prazo (dias depois de criada)
            <input type="number" min={0} max={60} value={f.prazo_dias ?? 0} onChange={(e) => set('prazo_dias', Math.max(0, +e.target.value || 0))} />
          </label>
          <label className="campo">Projeto
            <select value={f.projeto_id ?? ''} onChange={(e) => set('projeto_id', e.target.value || null)}>
              <option value="">Empresa (todos)</option>
              {base.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
          <label className="campo">Repetir
            <select value={f.recorrencia ?? 'nenhuma'} onChange={(e) => set('recorrencia', e.target.value)}>
              <option value="nenhuma">Não repete (uso avulso)</option>
              <option value="diaria">Todo dia</option>
              <option value="dias_uteis">Dias úteis (seg a sex)</option>
              <option value="semanal">Toda semana</option>
              <option value="mensal">Todo mês</option>
            </select>
          </label>
          {f.recorrencia === 'semanal' && (
            <label className="campo">Dia da semana
              <select value={f.dia_semana ?? 1} onChange={(e) => set('dia_semana', +e.target.value)}>{SEMANA.map((d, i) => <option key={i} value={i}>{d}</option>)}</select>
            </label>
          )}
          {f.recorrencia === 'mensal' && (
            <label className="campo">Dia do mês
              <input type="number" min={1} max={28} value={f.dia_mes ?? 1} onChange={(e) => set('dia_mes', Math.min(28, Math.max(1, +e.target.value || 1)))} />
            </label>
          )}
          {f.recorrencia !== 'nenhuma' && (
            <label className="check w"><input type="checkbox" checked={f.ativo ?? true} onChange={(e) => set('ativo', e.target.checked)} /> Rotina ligada (cria a tarefa sozinha)</label>
          )}
          <label className="campo w">Checklist (um item por linha)<textarea rows={5} value={ck} onChange={(e) => setCk(e.target.value)} /></label>
        </div>
        <div className="rodape-modal" style={{ justifyContent: 'space-between' }}>
          {m?.id ? (
            <button type="button" className="b-lin perigo" onClick={async () => {
              if (!confirm('Apagar este modelo? As tarefas já criadas continuam.')) return;
              try { await apagar(m.id!); toast('Modelo apagado.'); onFechar(); } catch (er: any) { toast(er.message, 'erro'); }
            }}>Apagar</button>
          ) : <span />}
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="b-lin" onClick={onFechar}>Cancelar</button>
            <button className="b-azul">Salvar</button>
          </span>
        </div>
      </form>
    </Modal>
  );
}
