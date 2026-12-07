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
