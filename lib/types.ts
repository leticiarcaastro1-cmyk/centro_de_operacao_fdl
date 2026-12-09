export type Perfil = { id: string; email: string | null; nome: string | null };

export type Nivel = 'account' | 'campaign' | 'adset' | 'ad';

export type Objeto = {
  id: string;
  nivel: Nivel;
  conta_id: string | null;
  conta_nome: string | null;
  campanha_id: string | null;
  conjunto_id: string | null;
  nome: string;
  status: string | null;
  status_efetivo: string | null;
  orcamento_dia: number | null;
  lance: number | null;
  criado_meta: string | null;
  ultimo_visto: string;
};

/** Uma linha de métricas de anúncio (dia ou janela). Valores em R$. */
export type Linha = {
  data?: string;
  objeto_id: string;
  conta_id: string | null;
  campanha_id: string | null;
  conjunto_id: string | null;
  invest: number;
  impressoes: number;
  cliques: number;
  lpv: number;
  ic: number;
  vendas: number;
  pendentes: number;
  recusadas: number;
  reembolsos: number;
  receita_liq: number;
  receita_bruta: number;
  receita_pend: number;
  lucro: number;
  imposto_ads: number;
  v3s: number | null;
  v75: number | null;
  vplays: number | null;
  freq: number | null;
  produtos: Record<string, number> | null;
};

export type Marco = {
  id: string;
  quando: string;
  data: string;
  origem: 'auto' | 'manual';
  tipo: TipoMarco;
  objeto_id: string | null;
  nivel: Nivel | null;
  objeto_nome: string | null;
  campanha_id: string | null;
  de: string | null;
  para: string | null;
  variacao: number | null;
  reinicia_aprendizado: boolean;
  texto: string | null;
  hipotese: string | null;
  autor_id: string | null;
  autor_nome: string | null;
  criado_em: string;
};

export type TipoMarco =
  | 'status' | 'orcamento' | 'lance' | 'novo' | 'criativo' | 'pagina' | 'oferta'
  | 'checkout' | 'publico' | 'estrutura' | 'rastreamento' | 'outro';

export const TIPOS_MARCO: Record<TipoMarco, string> = {
  novo: 'Lançamento',
  status: 'Ativar / pausar',
  orcamento: 'Orçamento',
  lance: 'Lance (bid)',
  criativo: 'Criativo trocado',
  pagina: 'Página / quiz',
  oferta: 'Oferta / preço',
  checkout: 'Checkout / pagamento',
  publico: 'Público / segmentação',
  estrutura: 'Estrutura (CBO/ABO, duplicação)',
  rastreamento: 'Rastreamento / pixel',
  outro: 'Outro',
};

export type Etiqueta = {
  codigo: string;
  titulo: string | null;
  angulo: string | null;
  formato: string | null;
  gancho: string | null;
  notas: string | null;
  link: string | null;
  atualizado_por: string | null;
  atualizado_em: string;
};

export type Config = {
  produtos_front: string[];
  recup_pix_min?: number;
  ltv_cac_meta?: number;
  cpa_front_alvo: number | null;
  roas_alvo: number | null;
  /** ROI (faturamento líquido ÷ investimento) considerado bom. 1,0 = empate. */
  roi_meta: number;
  /** Referência de "métricas boas": um período bom ou os dias que bateram a meta de ROI. */
  ref_modo: 'periodo' | 'dias_bons';
  ref_de: string | null;
  ref_ate: string | null;
  ref_snapshot: any | null;
  min_vendas_julgar: number;
  stop_loss_mult: number;
  freq_limite: number;
  queda_ctr_fadiga: number;
  queda_hook_fadiga: number;
  alta_cpm_alerta: number;
  variacao_orcamento: number;
  atualizado_por: string | null;
  atualizado_em: string;
};

export type Resumo = { chave: string; de: string; ate: string; dados: any; atualizado_em: string };
export type SyncLog = { id: number; quando: string; etapa: string | null; detalhe: string | null; ok: boolean };

export type EtapaEsteira = 'novo' | 'em_teste' | 'concluido';
export type Veredito = 'vencedor' | 'na_meta' | 'reprovado' | 'pausado';
export const VEREDITOS: Record<Veredito, { rotulo: string; classe: string }> = {
  vencedor: { rotulo: 'Vencedor', classe: 'ok' },
  na_meta: { rotulo: 'Na meta', classe: 'ok' },
  reprovado: { rotulo: 'Reprovado', classe: 'ruim' },
  pausado: { rotulo: 'Pausado', classe: '' },
};
export type ItemEsteira = {
  id: string;
  codigo: string;
  titulo: string | null;
  projeto_id?: string | null;
  resultado?: any | null;
  angulo: string | null;
  formato: string | null;
  gancho: string | null;
  link: string | null;
  produto: string | null;
  observacao: string | null;
  etapa: EtapaEsteira;
  veredito: Veredito | null;
  feedback: string | null;
  teste_onde: string | null;
  anuncio_id: string | null;
  criado_por: string | null;
  criado_por_nome: string | null;
  criado_em: string;
  em_teste_em: string | null;
  em_teste_por_nome: string | null;
  em_teste_origem: 'manual' | 'auto' | null;
  concluido_em: string | null;
  concluido_por_nome: string | null;
  atualizado_em: string;
};
export type EventoEsteira = {
  id: string;
  esteira_id: string;
  tipo: 'criacao' | 'etapa' | 'veredito' | 'comentario' | 'edicao';
  texto: string | null;
  autor_id: string | null;
  autor_nome: string | null;
  criado_em: string;
};

export type Projeto = { id: string; nome: string; ordem: number; palavras: string[]; contas: string[]; produtos: string[]; ativo: boolean };
export type Pessoa = { id: string; email: string | null; nome: string | null };
export type Notificacao = { id: string; para: string; de_id: string | null; de_nome: string | null; tipo: string; texto: string; link: string | null; lida: boolean; criado_em: string };

export type StatusTarefa = 'a_fazer' | 'fazendo' | 'revisao' | 'feito';
export const STATUS_TAREFA: { k: StatusTarefa; rotulo: string }[] = [
  { k: 'a_fazer', rotulo: 'A fazer' },
  { k: 'fazendo', rotulo: 'Fazendo' },
  { k: 'revisao', rotulo: 'Em revisão' },
  { k: 'feito', rotulo: 'Feito' },
];
export type Prioridade = 'baixa' | 'media' | 'alta' | 'urgente';
export const PRIORIDADES: Record<Prioridade, { rotulo: string; ordem: number }> = {
  urgente: { rotulo: 'Urgente', ordem: 0 },
  alta: { rotulo: 'Alta', ordem: 1 },
  media: { rotulo: 'Média', ordem: 2 },
  baixa: { rotulo: 'Baixa', ordem: 3 },
};
export const AREAS = ['Tráfego', 'Criativo', 'Página / funil', 'Financeiro', 'Suporte', 'Produto', 'Operação'];
export type ItemChecklist = { t: string; ok: boolean };
export type Tarefa = {
  id: string; titulo: string; descricao: string | null; status: StatusTarefa; prioridade: Prioridade; area: string;
  projeto_id: string | null; responsavel_id: string | null; participantes: string[]; prazo: string | null; ordem: number;
  checklist: ItemChecklist[]; links: { titulo: string; url: string }[]; etiquetas: string[]; vinculo: any | null;
  modelo_id: string | null; criado_por: string | null; criado_por_nome: string | null; criado_em: string; atualizado_em: string; concluido_em: string | null;
};
export type ComentarioTarefa = { id: string; tarefa_id: string; tipo: 'comentario' | 'sistema'; texto: string; avisados: string[]; autor_id: string | null; autor_nome: string | null; criado_em: string };
export type ModeloTarefa = {
  id: string; nome: string; titulo: string; descricao: string | null; area: string; prioridade: Prioridade; projeto_id: string | null;
  responsavel_id: string | null; prazo_dias: number; checklist: { t: string }[]; recorrencia: 'nenhuma' | 'diaria' | 'dias_uteis' | 'semanal' | 'mensal';
  dia_semana: number | null; dia_mes: number | null; ativo: boolean; ultima_geracao: string | null; criado_por_nome: string | null;
};
export type GastoFixo = { id: string; descricao: string; categoria: string; valor: number; dia_venc: number | null; projeto_id: string | null; inicio: string; fim: string | null; ativo: boolean; observacao: string | null; criado_por_nome: string | null };
export type GastoVariavel = { id: string; data: string; descricao: string; categoria: string; valor: number; projeto_id: string | null; pago: boolean; link: string | null; criado_por_nome: string | null };
export type FixoPago = { gasto_id: string; mes: string; valor: number | null; pago_em: string; pago_por_nome: string | null };
export type Socio = { id: string; nome: string; pct: number; ordem: number };
