"use client";
import { useEffect, useState, useRef, ReactNode } from "react";
import { X, AlertCircle, Leaf, RefreshCw } from "lucide-react";
import { useAuth } from "./auth-provider";
import { label } from "@/lib/types";

export function useResource<T>(path: string | null, revision = 0) {
  const { scope, client } = useAuth();
  const key = JSON.stringify([scope.epoch, scope.userId, path, revision]);
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ key: "", data: null, loading: !!path, error: "" });
  const enabled = !!path && !!scope.userId;
  useEffect(() => {
    if (!path || !scope.userId) {
      setState({ key, data: null, loading: false, error: "" });
      return;
    }
    let active = true;
    const controller = new AbortController();
    setState({ key, data: null, loading: true, error: "" });
    client
      .api<T>(path, { signal: controller.signal })
      .then((data) => {
        if (active && scope.isCurrent())
          setState({ key, data, loading: false, error: "" });
      })
      .catch((error) => {
        if (active && scope.isCurrent())
          setState({ key, data: null, loading: false, error: error.message });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, revision, scope, client, key]);
  const current = state.key === key && scope.isCurrent();
  // Hide another identity's data during render, before useEffect cleanup runs.
  return {
    data: current ? state.data : null,
    loading: enabled && (!current || state.loading),
    error: current ? state.error : "",
  };
}
export function ErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="alert alert-error" role="alert">
      <AlertCircle size={18} />
      <span style={{ flex: 1 }}>{message}</span>
      {onRetry && (
        <button aria-label="Volver a intentar" onClick={onRetry}>
          <RefreshCw size={17} />
        </button>
      )}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading-inline">
      <div className="spinner" />
      Cargando tu información…
    </div>
  );
}
export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Leaf size={35} />
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Badge({ value }: { value: string }) {
  return (
    <span
      className={
        "badge " +
        (["completed", "approved", "reviewed"].includes(value)
          ? "badge-lime"
          : [
                "review_requested",
                "partial",
                "in_review",
                "changes_requested",
              ].includes(value)
            ? "badge-orange"
            : "")
      }
    >
      {label(value)}
    </span>
  );
}
export function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && ref.current) {
        const items = Array.from(
          ref.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
          ),
        );
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = original;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" aria-label="Cerrar" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Input({
  label: caption,
  name,
  type = "text",
  value,
  required = false,
  hint,
  min,
  max,
  step,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number | null;
  required?: boolean;
  hint?: string;
  min?: number;
  max?: number | string;
  step?: string;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {caption}
      <input
        type={type}
        name={name}
        defaultValue={value ?? ""}
        required={required}
        min={min}
        max={max}
        step={step}
        maxLength={type === "text" ? 250 : undefined}
        placeholder={placeholder}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Select({
  label: caption,
  name,
  options,
  value,
  required = true,
}: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  value?: string;
  required?: boolean;
}) {
  return (
    <label className="field">
      {caption}
      <select
        name={name}
        defaultValue={value || options[0]?.value}
        required={required}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Textarea({
  label: caption,
  name,
  value,
  required = false,
  hint,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
  hint?: string;
}) {
  return (
    <label className="field">
      {caption}
      <textarea
        name={name}
        defaultValue={value ?? ""}
        required={required}
        maxLength={10000}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
export const options = (values: string[]) =>
  values.map((value) => ({ value, label: label(value) }));
export const localToday = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
export function FormActions({
  busy,
  onClose,
  label = "Guardar",
}: {
  busy: boolean;
  onClose: () => void;
  label?: string;
}) {
  return (
    <div className="modal-actions">
      <button
        type="button"
        className="button button-outline"
        onClick={onClose}
        disabled={busy}
      >
        Cancelar
      </button>
      <button type="submit" className="button button-lime" disabled={busy}>
        {busy ? "Guardando…" : label}
      </button>
    </div>
  );
}

export type WorkspaceModule = "field" | "manage";

export function WorkspaceModules({
  active,
  field,
  manage,
}: {
  active: WorkspaceModule;
  field: ReactNode;
  manage: ReactNode;
}) {
  const [expanded, setExpanded] = useState({ field: active === "field", manage: active === "manage" });
  return (
    <nav className="sidebar-modules" aria-label="Módulos del espacio de trabajo">
      {([
        ["field", "Mi campo", field],
        ["manage", "Gestionar", manage],
      ] as const).map(([module, title, sections]) => (
        <div className="sidebar-module" key={module}>
          <button
            type="button"
            className={active === module ? "active" : ""}
            aria-expanded={expanded[module]}
            onClick={() => setExpanded((current) => ({ ...current, [module]: !current[module] }))}
          >
            {title}
            <span className="sidebar-module-chevron" aria-hidden="true" />
          </button>
          {expanded[module] && <div className="sidebar-module-sections">{sections}</div>}
        </div>
      ))}
    </nav>
  );
}
