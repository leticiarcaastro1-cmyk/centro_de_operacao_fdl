'use client';
import { useRef, useState } from 'react';
import { fdc, diaSemana } from '@/lib/format';

/* Paleta validada (categórica, ordem fixa): azul, laranja. Texto sempre na cor de texto. */
export const COR = ['var(--serie1)', 'var(--serie2)', 'var(--serie3)'];

export type Serie = { nome: string; valores: (number | null)[]; cor?: string; tracejada?: boolean };
export type MarcoGraf = { data: string; texto: string };

/**
 * Linha do tempo diária com um único eixo (todas as séries na mesma unidade) e
 * linhas verticais nos dias com marcos de alteração. Passe o mouse para ver os valores do dia.
 */
export function LinhaTempo({
  dias, series, marcos = [], fmt, altura = 220, zero = true, rotulo = fdc, titulo, unidade = 'dia',
}: {
  dias: string[];
  /** Texto do eixo para cada ponto (padrão: data dd/mm). */
  rotulo?: (k: string) => string;
  /** Título da dica ao passar o mouse (padrão: dia da semana + data). */
  titulo?: (k: string) => string;
  unidade?: string;
  series: Serie[];
  marcos?: MarcoGraf[];
  fmt: (v: number | null) => string;
  altura?: number;
  zero?: boolean;
}) {
  const [foco, setFoco] = useState<number | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const L = 760, E = 66, D = 12, T = 12, B = 26;
  const W = L - E - D, H = altura - T - B;
  const todos = series.flatMap((s) => s.valores).filter((v): v is number => v != null && Number.isFinite(v));
  if (!dias.length || !todos.length) return <p className="vazio">Sem dados neste período ainda.</p>;
  let min = zero ? Math.min(0, ...todos) : Math.min(...todos);
  let max = Math.max(...todos);
  if (max === min) max = min + 1;
  const pad = (max - min) * 0.08;
  max += pad;
  if (!zero) min -= pad;
  const x = (i: number) => E + (dias.length === 1 ? W / 2 : (i * W) / (dias.length - 1));
  const y = (v: number) => T + H - ((v - min) / (max - min)) * H;
  const ticks = Array.from({ length: 4 }, (_, i) => min + ((max - min) * i) / 3);
  const passo = Math.max(1, Math.ceil(dias.length / 10));
  const marcosPorDia = new Map<string, string[]>();
  for (const m of marcos) if (dias.includes(m.data)) marcosPorDia.set(m.data, [...(marcosPorDia.get(m.data) ?? []), m.texto]);

  const caminho = (vals: (number | null)[]) => {
    let d = '', on = false;
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) { on = false; return; }
      d += `${on ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      on = true;
    });
    return d;
  };

  const mover = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * L;
    const i = Math.round(((px - E) / W) * (dias.length - 1));
    setFoco(Math.max(0, Math.min(dias.length - 1, i)));
  };

  const fi = foco;
  const pct = fi != null ? x(fi) / L : 0;

  return (
    <div className="graf-box" ref={caixa}>
      {series.length > 1 || marcosPorDia.size ? (
        <div className="legenda">
          {series.map((s, i) => (
            <span key={s.nome}>
              <i style={{ background: s.cor ?? COR[i] }} />
              {s.nome}
            </span>
          ))}
          {marcosPorDia.size > 0 && (
            <span>
              <i className="tr" />
              {unidade} com marco de alteração
            </span>
          )}
        </div>
      ) : null}
      <svg className="graf" viewBox={`0 0 ${L} ${altura}`} onMouseMove={mover} onMouseLeave={() => setFoco(null)} role="img"
        aria-label={series.map((s) => s.nome).join(', ') + ' por ' + unidade}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line className="grade-l" x1={E} x2={L - D} y1={y(t)} y2={y(t)} />
            <text className="eixo" x={E - 6} y={y(t) + 4} textAnchor="end">{fmt(t)}</text>
          </g>
        ))}
        {min < 0 && <line x1={E} x2={L - D} y1={y(0)} y2={y(0)} stroke="var(--borda2)" />}
        {dias.map((d, i) =>
          i % passo === 0 || i === dias.length - 1 ? (
            <text key={d} className="eixo" x={x(i)} y={altura - 8} textAnchor="middle">{rotulo(d)}</text>
          ) : null,
        )}
        {[...marcosPorDia.keys()].map((d) => {
          const i = dias.indexOf(d);
          return (
            <g key={d}>
              <line className="marco-l" x1={x(i)} x2={x(i)} y1={T} y2={T + H} />
              <rect className="marco-p" x={x(i) - 4} y={T - 4} width={8} height={8} transform={`rotate(45 ${x(i)} ${T})`} />
            </g>
          );
        })}
        {series.map((s, i) => (
          <path key={s.nome} d={caminho(s.valores)} fill="none" stroke={s.cor ?? COR[i]} strokeWidth={2}
            strokeDasharray={s.tracejada ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {series.map((s, i) =>
          s.valores.map((v, j) =>
            v != null && (dias.length <= 31 || j === fi) ? (
              <circle key={s.nome + j} cx={x(j)} cy={y(v)} r={j === fi ? 4.5 : 2.5} fill={s.cor ?? COR[i]} stroke="var(--sup)" strokeWidth={j === fi ? 2 : 1} />
            ) : null,
          ),
        )}
        {fi != null && <line x1={x(fi)} x2={x(fi)} y1={T} y2={T + H} stroke="var(--cinza2)" />}
      </svg>
      {fi != null && (
        <div className="dica-graf" style={{ left: `calc(${(pct * 100).toFixed(1)}% + ${pct > 0.6 ? -12 : 12}px)`, top: 30, transform: pct > 0.6 ? 'translateX(-100%)' : undefined }}>
          <b>{titulo ? titulo(dias[fi]) : `${diaSemana(dias[fi])}, ${fdc(dias[fi])}`}</b>
          {series.map((s, i) => (
            <div key={s.nome}>
              <span style={{ color: s.cor ?? COR[i] }}>■</span> {s.nome}: {fmt(s.valores[fi])}
            </div>
          ))}
          {(marcosPorDia.get(dias[fi]) ?? []).slice(0, 4).map((t, k) => (
            <div key={k} style={{ opacity: 0.85 }}>◆ {t}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Barras horizontais simples com rótulo e valor. */
export function BarrasH({ itens, fmt }: { itens: { rotulo: string; valor: number; extra?: string }[]; fmt: (v: number) => string }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div className="barras-h">
      {itens.map((i) => (
        <div key={i.rotulo} className="bh" title={`${i.rotulo}: ${fmt(i.valor)}${i.extra ? ' · ' + i.extra : ''}`}>
          <span className="nome" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.rotulo}</span>
          <span className="trilho"><div style={{ width: `${(i.valor / max) * 100}%` }} /></span>
          <span className="num">{fmt(i.valor)}</span>
        </div>
      ))}
    </div>
  );
}

/** Colunas (ex.: vendas por hora). `destaque` marca as colunas fora do foco em tom claro. */
export function Colunas({ valores, rotulos, fmt, destaque }: { valores: number[]; rotulos: string[]; fmt: (v: number) => string; destaque?: (i: number) => boolean }) {
  const max = Math.max(1, ...valores);
  return (
    <div>
      <div className="colunas">
        {valores.map((v, i) => (
          <div key={i} className={destaque && !destaque(i) ? 'fora' : ''} style={{ height: `${(v / max) * 100}%` }} title={`${rotulos[i]}: ${fmt(v)}`} />
        ))}
      </div>
      <div className="colunas-rot">
        {rotulos.map((r, i) => <span key={i}>{i % 3 === 0 ? r : ''}</span>)}
      </div>
    </div>
  );
}
