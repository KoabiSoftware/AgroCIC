"use client";
import "./workspace-layout.css";
import Link from "next/link";
import { Brand } from "./brand";
import { useCallback, useEffect, useState, useRef, ReactNode } from "react";
import { X, AlertCircle, Leaf, RefreshCw, Sprout, BriefcaseBusiness } from "lucide-react";
import { useAuth } from "./auth-provider";
import { label } from "@/lib/types";
import { cachedResource, loadResource, resourceKey } from "@/lib/resource-cache";

export function useTransientNotice() {
  const [message, setMessage] = useState("");
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  const show = useCallback((value: string) => {
    window.clearTimeout(timeout.current);
    setMessage(value);
    if (value) timeout.current = window.setTimeout(() => setMessage(""), 3000);
  }, []);
  return [message, show] as const;
}

export function useResourceWarmup() {
  const {scope,client,profile}=useAuth();
  const role=profile?.role;
  return useCallback((paths:readonly string[])=>{
    if(!role||!scope.userId||!scope.isCurrent())return;
    return Promise.all(paths.map(path=>loadResource(scope,client,resourceKey(role,path),path).catch(()=>undefined)));
  },[client,role,scope]);
}

export function useResource<T>(path: string | null, revision = 0, keepData = true) {
  const { scope, client, profile } = useAuth();
  const cacheKey=path?resourceKey(profile?.role,path):"";
  const identity = JSON.stringify([scope.epoch, scope.userId, cacheKey]);
  const [reconnection,setReconnection]=useState(0);
  const version=`${revision}:${reconnection}`;
  const key = JSON.stringify([identity, version]);
  const [state, setState] = useState<{key:string;identity:string;data:T|null;error:string}>({key:"",identity:"",data:null,error:""});
  const enabled = !!path && !!scope.userId;
  const lastRequest=useRef<{identity:string;version:string}>(undefined);
  useEffect(()=>{
    if(!enabled)return;
    const refresh=()=>setReconnection(value=>value+1);
    window.addEventListener("online",refresh);
    return ()=>window.removeEventListener("online",refresh);
  },[enabled]);
  useEffect(() => {
    if (!path || !scope.userId){setState({key,identity,data:null,error:""});return;}
    let active = true;
    const previous=lastRequest.current;
    const force=previous?.identity===identity&&previous.version!==version;
    lastRequest.current={identity,version};
    loadResource<T>(scope,client,cacheKey,path,force)
      .then((data) => {
        if (active && scope.isCurrent()) setState({key,identity,data,error:""});
      })
      .catch((error) => {
        if (active && scope.isCurrent()) setState({key,identity,data:keepData?cachedResource<T>(scope,cacheKey,previous?.identity===identity)??null:null,
          error:error instanceof Error?error.message:"No se pudo completar la consulta."});
      });
    return () => {active=false;};
  }, [path, scope, client, key, identity, keepData, cacheKey, version]);
  const current = enabled&&state.key === key && scope.isCurrent();
  const data=current?state.data:enabled&&keepData?cachedResource<T>(scope,cacheKey,state.identity===identity)??null:null;
  return {
    data,
    loading: enabled&&!current&&data===null,
    refreshing: enabled&&!current&&data!==null,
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
export function Loading({page=false}:{page?:boolean}={}) {
  return page ? (
    <div className="loading-inline agro-loading" role="status">
      <Brand linked={false} />
      <span>Cargando…</span>
    </div>
  ) : (
    <div className="module-skeleton" role="status" aria-label="Cargando información">
      <div /><div /><div />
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
          ? "badge-green"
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
  suspended = false,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  suspended?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(()=>{closeRef.current=onClose;},[onClose]);
  useEffect(() => {
    if (suspended) return;
    const previous = document.activeElement as HTMLElement;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
      if (event.key === "Tab" && ref.current) {
        const items = Array.from(
          ref.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
          ),
        ).filter(item=>item.getClientRects().length>0);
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
  }, [suspended]);
  return (
    <div
      className="modal-backdrop"
      style={suspended ? { display: "none" } : undefined}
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
        pattern={type === "tel" ? "\\s*(?:\\+51[\\s\\-]*)?[0-9](?:[\\s\\-]*[0-9]){8}\\s*" : undefined}
        title={type === "tel" ? "Ingresa 9 dígitos, con o sin el prefijo +51." : undefined}
        placeholder={placeholder ?? (type === "tel" ? "+51 999 999 999" : undefined)}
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
  secondary,
}: {
  busy: boolean;
  onClose: () => void;
  label?: string;
  secondary?: ReactNode;
}) {
  return (
    <div className="modal-actions">
      {secondary}
      <button
        type="button"
        className="button button-outline"
        onClick={onClose}
        disabled={busy}
      >
        Cancelar
      </button>
      <button type="submit" className="button button-green" disabled={busy}>
        {busy ? "Guardando…" : label}
      </button>
    </div>
  );
}

export type WorkspaceModule = "field" | "manage";

export function WorkspaceModules({
  active,
  dashboard,
  field,
  onOpenField,
  manage,
  compact=false,
  onExpand,
}: {
  active: WorkspaceModule | "dashboard";
  dashboard?: ReactNode;
  field?: ReactNode;
  onOpenField:()=>void;
  manage?: ReactNode;
  compact?: boolean;
  onExpand:()=>void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [fieldOpen,setFieldOpen]=useState(active==="field");
  useEffect(()=>{if(active==="field")setFieldOpen(true);},[active]);
  return (
    <nav className="sidebar-modules" aria-label="Módulos del espacio de trabajo">
      {dashboard}
      <div className="sidebar-module sidebar-field">
        <button type="button" className={`sidebar-module-title ${active==="field"?"active":""}`}
          aria-label="Mi campo" title="Mi campo" aria-expanded={!compact&&fieldOpen} onClick={()=>{
            if(compact){setFieldOpen(true);onExpand();return;}
            if(!field){onOpenField();return;}
            setFieldOpen(value=>!value);
          }}>
          <Sprout aria-hidden/><span className="sidebar-label">Mi campo</span>
          <span className="sidebar-module-chevron" aria-hidden="true"/>
        </button>
        {field && fieldOpen && !compact && <div className="sidebar-module-sections sidebar-field-sections">{field}</div>}
      </div>
      {manage && (
        <div className="sidebar-module">
          <button
            type="button"
            className={`sidebar-module-title ${active === "manage" ? "active" : ""}`}
            title="Gestionar"
            aria-label="Gestionar"
            aria-expanded={!compact&&expanded}
            onClick={() => {
              if(compact){
                setExpanded(true);
                onExpand();
              }else setExpanded(current=>!current);
            }}
          >
            <BriefcaseBusiness aria-hidden /><span className="sidebar-label">Gestionar</span>
            <span className="sidebar-module-chevron" aria-hidden="true" />
          </button>
          {!compact&&expanded && <div className="sidebar-module-sections">{manage}</div>}
        </div>
      )}
    </nav>
  );
}
