"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, X } from "lucide-react";

export function WorkspaceDialog({ title, busy, onDismiss, children, wide = false, description, tone = "default" }: {
  title: string; busy: boolean; onDismiss: () => void; children: ReactNode; wide?: boolean;
  description?: string; tone?: "default" | "danger";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function dismiss() {
    if (busy) return;
    ref.current?.close();
    onDismiss();
  }

  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      className={`gig-dialog ${wide ? "gig-dialog-wide" : ""}`} data-tone={tone}>
      <header className="gig-dialog-header">
        <div className="min-w-0">
          <h2 id={titleId}>{tone === "danger" && <AlertTriangle aria-hidden="true" className="size-5 shrink-0" />}{title}</h2>
          {description && <p id={descriptionId}>{description}</p>}
        </div>
        <button type="button" aria-label="Close Dialog" className="workspace-icon-button" disabled={busy} onClick={dismiss}>
          <X aria-hidden="true" className="size-5" />
        </button>
      </header>
      <div className="gig-dialog-content">{children}</div>
    </dialog>
  );
}

type ConfirmOptions = { title: string; description?: string; action: string; danger?: boolean };

export function useWorkspaceConfirm() {
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const active = useRef<((answer: boolean) => void) | null>(null);

  useEffect(() => () => { active.current?.(false); active.current = null; }, []);

  const ask = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    if (active.current) { resolve(false); return; }
    active.current = resolve;
    setPending(options);
  }), []);
  function finish(answer: boolean) {
    const resolve = active.current;
    active.current = null;
    setPending(null);
    resolve?.(answer);
  }

  const confirmation = pending ? (
    <WorkspaceDialog title={pending.title} description={pending.description} tone={pending.danger ? "danger" : "default"} busy={false} onDismiss={() => finish(false)}>
      <div className="dialog-actions">
        <button type="button" className="workspace-secondary" onClick={() => finish(false)}>Cancel</button>
        <button type="button" className={pending.danger ? "workspace-danger" : "workspace-primary"} onClick={() => finish(true)}>{pending.action}</button>
      </div>
    </WorkspaceDialog>
  ) : null;
  return { ask, confirmation };
}
