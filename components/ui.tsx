'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/* ---------------- Avisos rápidos (toast) ---------------- */
type Toast = { id: number; texto: string; tipo: 'ok' | 'erro' };
const ToastCtx = createContext<(texto: string, tipo?: 'ok' | 'erro') => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [lista, setLista] = useState<Toast[]>([]);
  const n = useRef(0);
  const mostrar = useCallback((texto: string, tipo: 'ok' | 'erro' = 'ok') => {
    const id = ++n.current;
    setLista((l) => [...l, { id, texto, tipo }]);
    setTimeout(() => setLista((l) => l.filter((t) => t.id !== id)), tipo === 'erro' ? 6500 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {lista.map((t) => (
          <div key={t.id} className={`toast ${t.tipo}`}>
            {t.texto}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------- Janela (modal) ---------------- */
export function Modal({
  aberto,
  titulo,
  onFechar,
  children,
  largura = 560,
}: {
  aberto: boolean;
  titulo: string;
  onFechar: () => void;
  children: React.ReactNode;
  largura?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      className="modal"
      style={{ width: `min(${largura}px, 95vw)` }}
      onCancel={(e) => {
        e.preventDefault();
        onFechar();
      }}
    >
      {aberto && (
        <div className="modal-in">
          <div className="modal-top">
            <h3>{titulo}</h3>
            <button type="button" className="x" onClick={onFechar} aria-label="Fechar">
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/* ---------------- Avatares de quem está online ---------------- */
export function Presentes({ lista, rotulo }: { lista: { id: string; nome: string }[]; rotulo?: string }) {
  if (!lista.length) return null;
  return (
    <div className="presentes" title={lista.map((p) => p.nome).join(', ')}>
      {rotulo && <span className="mut">{rotulo}</span>}
      {lista.slice(0, 6).map((p) => (
        <span key={p.id} className="av">
          {p.nome
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((x) => x[0]!.toUpperCase())
            .join('')}
        </span>
      ))}
      {lista.length > 6 && <span className="av mais">+{lista.length - 6}</span>}
      <span className="mut nomes">{lista.map((p) => p.nome.split(' ')[0]).join(', ')}</span>
    </div>
  );
}
