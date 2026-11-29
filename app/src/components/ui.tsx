import { cloneElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {sub && <div className="mt-1 text-sm text-mu">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.querySelector<HTMLElement>('input,select,textarea')?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={`card max-h-[92vh] w-full overflow-auto rounded-b-none p-5 sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="btn btn-s" onClick={onClose} aria-label="Schließen"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Beschriftetes Feld: verknüpft die Beschriftung per ID mit dem Eingabeelement */
export function Field({ label, children, className = '' }: { label: string; children: ReactElement; className?: string }) {
  const auto = useId();
  const id = (children.props as any).id || auto;
  return <div className={className}><label htmlFor={id} className="lbl">{label}</label>{cloneElement(children, { id } as any)}</div>;
}

export function Stat({ label, value, hint, tone, onClick }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'ok' | 'wa' | 'ac'; onClick?: () => void }) {
  const c = tone === 'ok' ? 'text-ok' : tone === 'wa' ? 'text-wa' : tone === 'ac' ? 'text-ac' : 'text-tx';
  const Tag: any = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`card flex min-w-0 flex-col gap-1 p-4 text-left ${onClick ? 'cursor-pointer transition hover:shadow-lift' : ''}`}>
      <span className="text-xs font-semibold text-tx/80">{label}</span>
      <span className={`num text-2xl font-bold ${c}`}>{value}</span>
      {hint && <span className="text-xs text-mu">{hint}</span>}
    </Tag>
  );
}

const PILL: Record<string, string> = {
  ok: 'bg-ok/10 text-ok', wa: 'bg-wa/10 text-wa', ac: 'bg-ac/10 text-ac', mu: 'bg-bd/60 text-mu',
};
export const Pill = ({ tone = 'mu', children }: { tone?: keyof typeof PILL; children: ReactNode }) => <span className={`pill ${PILL[tone]}`}>{children}</span>;

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="font-semibold">{title}</div>
      {text && <p className="max-w-md text-sm text-mu">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Zweistufiges Löschen ohne Browser-Dialog */
export function ConfirmButton({ onConfirm, children = 'Löschen', className = 'btn btn-d' }: { onConfirm: () => void; children?: ReactNode; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = window.setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <button type="button" className={className} onClick={() => (armed ? onConfirm() : setArmed(true))}>{armed ? 'Wirklich löschen?' : children}</button>;
}

export const Table = ({ children }: { children: ReactNode }) => <div className="card overflow-x-auto"><table className="tbl">{children}</table></div>;
