const n2 = (v: number, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const brl = (v: number | null | undefined, d = 2) => (ok(v) ? 'R$ ' + n2(v, d) : '—');
export const brl0 = (v: number | null | undefined) => (ok(v) ? 'R$ ' + Math.round(v).toLocaleString('pt-BR') : '—');
export const int = (v: number | null | undefined) => (ok(v) ? Math.round(v).toLocaleString('pt-BR') : '—');
export const pct = (v: number | null | undefined, d = 1) => (ok(v) ? n2(v * 100, d) + '%' : '—');
export const x2 = (v: number | null | undefined) => (ok(v) ? n2(v, 2) : '—');
export const var_ = (v: number | null | undefined) => (ok(v) ? (v >= 0 ? '+' : '') + n2(v * 100, 0) + '%' : '—');
export const compacto = (v: number | null | undefined) =>
  ok(v) ? (Math.abs(v) >= 1000 ? n2(v / 1000, 1) + ' mil' : Math.round(v).toString()) : '—';

/** 2026-11-24 → 24/11/2026 */
export const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
/** 2026-11-24 → 24/11 */
export const fdc = (d: string | null | undefined) => (d ? fd(d).slice(0, 5) : '');
const DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const diaSemana = (d: string) => DS[new Date(d + 'T12:00:00').getDay()];

export const fdh = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
};
export const hora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '';

export const relativo = (iso: string | null | undefined) => {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 172800) return 'ontem';
  return fdc(new Date(t).toISOString());
};

/** Data de hoje em São Paulo (AAAA-MM-DD). */
export const hojeSP = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
export const somaDias = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const diasEntre = (de: string, ate: string) => {
  const out: string[] = [];
  for (let d = de; d <= ate; d = somaDias(d, 1)) out.push(d);
  return out;
};

export const normaliza = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
