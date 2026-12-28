import { useEffect, useRef, type ReactNode } from 'react';

/** Nutzt das eingebaute Dialogelement: Zurück-Taste und Escape schließen es. */
export function Dialog({ titel, klasse = '', onZu, children }: { titel: string; klasse?: string; onZu: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    window.dispatchEvent(new Event('dialogoffen'));
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={klasse}
      aria-label={titel}
      onCancel={(ev) => {
        // React reicht das Ereignis auch aus einem inneren Dialog weiter.
        if (ev.target !== ref.current) return;
        ev.preventDefault();
        onZu();
      }}
      onClick={(ev) => ev.target === ref.current && onZu()}
    >
      <div className="dialoginhalt">{children}</div>
    </dialog>
  );
}
