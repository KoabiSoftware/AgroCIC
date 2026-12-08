"use client";
import "./farmer-workspace.css";
import { useState, useEffect, useCallback, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Leaf,
  ClipboardList,
  ChartNoAxesCombined,
  GraduationCap,
  LogOut,
  Plus,
  ArrowUpRight,
  MapPin,
  Camera,
  CalendarDays,
  Check,
  ChevronRight,
  Download,
  Pencil,
  Bell,
  Settings2,
  CloudSun,
  ShieldCheck,
  FileText,
  Archive,
  RefreshCw,
  BookOpen,
  CheckCircle2,
  Sprout,
  Trash2,
} from "lucide-react";
import { Brand } from "./brand";
import { FarmerLibrary, ParcelServices } from "./parcel-services";
import { useAuth, useApi } from "./auth-provider";
import { SetupNotice } from "./auth-form";
import { ExpandableDescription, LearningCover, useLearningRevision } from "./learning-media";
import { TrainingVideo } from "./training-video";
import { AccountAvatar, AccountMenu, SidebarHeader, useSidebar } from "./account-menu";
import { AccountPlans, ParcelLimitNotice, type ParcelLimitCode } from "./account-plans";
import { ParcelLocation } from "./parcel-location";
import { ApiRequestError } from "@/lib/scoped-request";
import { createUuid } from "@/lib/uuid";
import { supabase } from "@/lib/supabase";
import { Crop, CropType, Row, cropImage, date, label } from "@/lib/types";
import {
  useResource,
  useResourceWarmup,
  ErrorNotice,
  Loading,
  Empty,
  Badge,
  Modal,
  Input,
  Select,
  Textarea,
  options,
  localToday,
  FormActions,
  WorkspaceModules,
} from "./workspace-ui";

export const fieldSections = [
  { id: "home", title: "Inicio", icon: LayoutDashboard },
  { id: "crops", title: "Mis cultivos", icon: Leaf },
  { id: "tasks", title: "Aplicar", icon: CalendarDays },
  { id: "reports", title: "Reportes", icon: ClipboardList },
  { id: "history", title: "Historial", icon: FileText },
  { id: "progress", title: "Progreso", icon: ChartNoAxesCombined },
  { id: "learning", title: "Aprender", icon: GraduationCap },
];
type ModalState = { type: string; row?: Row; kind?: string; recordId?: string };
type WorkspaceProps = { initialSection?:string;accountPage?:boolean; embedded?: { view:string; onViewChange:(view:string)=>void; module:"field"|"manage" } };

export default function Workspace(props: WorkspaceProps) {
  const { scope } = useAuth();
  return <WorkspaceSession key={scope.epoch} {...props} />;
}
function WorkspaceSession({ embedded,accountPage,initialSection }: WorkspaceProps) {
  const { api, post, patch, upload, exportCsv } = useApi();
  const auth = useAuth(),
    router = useRouter();
  const sidebar=useSidebar();
  const [localView, setLocalView] = useState(fieldSections.some(item=>item.id===initialSection)?initialSection!:"home"),
    [revision, setRevision] = useState(0),
    [selectedId, setSelectedId] = useState(""),
    [modal, setModal] = useState<ModalState | null>(null),
    [notice, setNotice] = useState(""),
    [failure, setFailure] = useState(""),
    [parcelLimit, setParcelLimit] = useState<ParcelLimitCode | null>(null),
    [busy, setBusy] = useState(false),
    [reportFilter, setReportFilter] = useState("all");
  const view = accountPage ? "profile" : embedded?.view ?? localView;
  const setView = embedded?.onViewChange ?? setLocalView;
  const crops = useResource<Crop[]>(auth.session && auth.profile ? "/crops?scope=own" : null, revision),
    types = useResource<CropType[]>(
      auth.session && auth.profile ? "/catalog/crop-types" : null,
    );
  const selected = crops.data?.find((c) => c.id === selectedId)??crops.data?.[0];
  const warm=useResourceWarmup();
  const activeCropId=selected?.id;
  useEffect(()=>{
    if(!activeCropId||accountPage)return;
    const task=setTimeout(()=>warm([`/crops/${activeCropId}/reports`,`/crops/${activeCropId}/activities`]),600);
    return ()=>clearTimeout(task);
  },[accountPage,activeCropId,warm]);
  const management = useResource<Row[]>(accountPage && modal?.type==="professional-access" && auth.profile && auth.profile.role !== "farmer"
    ? auth.profile.role === "admin" ? "/admin/assignments" : "/crops" : null, revision);
  const technicalPermissions = useResource<string[]>(accountPage && modal?.type==="professional-access" && auth.profile?.role === "agronomist"
    ? "/me/mvp-permissions" : null, revision);
  const summary = useResource<Row>(
    selected ? `/crops/${selected.id}/summary` : null,
    revision,
  );
  const fullTasks = useResource<Row>(
      selected && view === "tasks" ? `/crops/${selected.id}/agenda` : null,
      revision,
    ),
    fullReports = useResource<Row[]>(
      selected && view === "reports" ? `/crops/${selected.id}/reports` : null,
      revision,
    ),
    fullActivities = useResource<Row[]>(
      selected && view === "history"
        ? `/crops/${selected.id}/activities`
        : null,
      revision,
    );
  const plans = useResource<Row[]>(
    selected ? `/crops/${selected.id}/plans` : null,
    revision,
  );
  const activityPlanVersions = useResource<Row[]>(
    selected ? `/crops/${selected.id}/plan-versions` : null, revision,
  );
  const progress = useResource<Row>(
    auth.session && auth.profile && ["progress","learning"].includes(view) ? "/progress" : null,
    revision,
  );
  const learningRevision = useLearningRevision(!!auth.session && !!auth.profile && view === "learning" && modal?.type !== "course");
  const courses = useResource<Row[]>(
    auth.session && auth.profile && view === "learning" ? "/learning/courses" : null,
    revision + learningRevision,
    true,
  );
  const notifications = useResource<Row[]>(
    auth.session && auth.profile ? "/notifications" : null,
    revision,
  );
  const reload = () => setRevision((v) => v + 1);
  const closeModal = useCallback(() => setModal(null), []);
  const closeParcelLimit = useCallback(() => setParcelLimit(null), []);
  const open = (type: string, row?: Row, kind?: string) => {
    setFailure("");
    setModal({ type, row, kind, recordId: type === 'activity' ? createUuid() : undefined });
  };
  useEffect(() => {
    if (!auth.loading && auth.configured && !auth.session)
      router.replace("/auth/ingresar");
  }, [auth.loading, auth.configured, auth.session, router]);
  useEffect(() => {
    if (crops.data?.length && !crops.data.some((c) => c.id === selectedId))
      setSelectedId(crops.data[0].id);
    if (crops.data?.length === 0) setSelectedId("");
  }, [crops.data, selectedId]);
  async function action(
    fn: () => Promise<unknown>,
    message: string,
    close = true,
  ) {
    setBusy(true);
    setFailure("");
    try {
      await fn();
      reload();
      if (close) closeModal();
      setNotice(message);
    } catch (e) {
      if (modal?.type!=="free-plan"&&e instanceof ApiRequestError && e.status === 409 &&
          (e.code === "PARCEL_LIMIT_REACHED" || e.code === "PARCEL_LIMIT_PENDING")) {
        setParcelLimit(e.code);
      } else {
        setFailure((e as Error).message);
      }
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await auth.signOut();
      router.replace("/");
    } catch (e) {
      setFailure((e as Error).message);
    }
  }
  function selectCrop(crop: Crop) {
    setSelectedId(crop.id);
    setView("home");
    setNotice("");
  }
  if (!auth.configured) return <SetupNotice />;
  if (auth.loading || !auth.session)
    return (
      <div className="loading-page">
        <Loading page />
      </div>
    );
  if (!auth.profile && !auth.error) return <div className="loading-page"><Loading page /></div>;
  if (!auth.profile) return (
    <main className="setup-page">
      <div className="setup-card">
        <Brand dark />
        {auth.error ? <>
          <h1>No pudimos abrir tu espacio.</h1>
          <ErrorNotice message={auth.error} />
          {failure && <ErrorNotice message={failure} />}
          <button className="button button-green" disabled={busy} onClick={async () => { setBusy(true); try { await auth.refreshProfile(); } finally { setBusy(false); } }}>{busy ? "Comprobando…" : "Volver a comprobar"}</button>
          <button className="button button-outline setup-sign-out" onClick={() => void logout()}>Cerrar sesión</button>
        </> : <Loading />}
      </div>
    </main>
  );
  const tasks = (
      view === "tasks" ? fullTasks.data?.tasks || [] : summary.data?.tasks || []
    ) as Row[],
    reports = (
      view === "reports" ? fullReports.data || [] : summary.data?.reports || []
    ) as Row[],
    activities = (
      view === "history"
        ? fullActivities.data || []
        : summary.data?.activities || []
    ) as Row[];
  const pending = tasks.filter(
    (t) => !["completed", "skipped"].includes(t.status),
  );
  const information = summary.data?.information;
  const incomplete = information?.missing || [];
  const cropLabel = selected
    ? `${selected.crop_type?.name || "Cultivo"} · ${selected.name}`
    : "Selecciona un cultivo";
  const userName =
    auth.profile?.full_name ||
    auth.session.user.user_metadata.full_name ||
    "Mi cuenta";
  async function submitCrop(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const value: Row = {
      ...(modal?.row ? {} : { crop_type_id: d.get("crop_type_id") }),
      name: String(d.get("name")).trim(),
      location_label: String(d.get("location_label") || "").trim(),
      stage: d.get("stage"),
    };
    if (Boolean(d.get("latitude")) !== Boolean(d.get("longitude"))) {
      setFailure(
        "Completa la latitud y la longitud juntas, o deja ambas vacías.",
      );
      return;
    }
    for (const key of ["area_ha", "latitude", "longitude"]) {
      if (d.get(key) !== "") value[key] = Number(d.get(key));
      else if (modal?.row) value[key] = null;
    }
    for (const key of ["variety", "planted_at"]) {
      if (d.get(key)) value[key] = d.get(key);
      else if (modal?.row) value[key] = null;
    }
    await action(
      async () => {
        const result = modal?.row
          ? await patch(`/crops/${modal.row.id}`, value)
          : await post("/crops", value);
        setSelectedId(result.id);
        setView("home");
      },
      modal?.row
        ? "Datos del cultivo actualizados."
        : "Tu cultivo ya tiene su propio espacio.",
    );
  }
  async function submitReport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    const d = new FormData(e.currentTarget);
    await action(async () => {
      const photos: string[] = [];
      const file = d.get("photo") as File;
      if (file?.size) {
        const item = await upload(file, selected.id);
        photos.push(item.path);
      }
      return post(`/crops/${selected.id}/reports`, {
        id: createUuid(),
        kind: d.get("kind"),
        title: String(d.get("title")).trim(),
        notes: d.get("notes") || "",
        severity: d.get("severity"),
        observed_at: new Date(`${d.get("observed_at")}T12:00:00`).toISOString(),
        details: { condition: d.get("condition") || null },
        photo_paths: photos,
      });
    }, "Observación guardada en el historial del cultivo.");
  }
  async function submitTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    const d = new FormData(e.currentTarget);
    await action(
      () =>
        post(`/crops/${selected.id}/tasks`, {
          title: d.get("title"),
          category: d.get("category"),
          due_at: new Date(`${d.get("due_at")}T12:00:00`).toISOString(),
          notes: d.get("notes") || "",
        }),
      "Tarea añadida a tu agenda.",
    );
  }
  async function submitActivity(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    const d = new FormData(e.currentTarget);
    await action(
      () =>
        post(`/crops/${selected.id}/activities`, {
          id: modal?.recordId,
          ...(modal?.row?.id ? { task_id: modal.row.id } : {}),
          title: d.get("title"),
          category: modal?.row?.category ?? d.get("category"),
          status: d.get("status"),
          performed_at: new Date(`${d.get("performed_at")}T00:00:00`).toISOString(),
          notes: d.get("notes") || "",
          details: {
            ...((modal?.row?.category ?? d.get("category")) === "fertilization" ? {stage:selected.stage || "unknown"} : {}),
            ...(d.get("plan_version_id") ? {plan_version_id:d.get("plan_version_id")} : {}),
            ...(d.get("expense") && String(d.get("campaign") || "").trim() ? {campaign:String(d.get("campaign")).trim()} : {}),
            ...(d.get("status") !== "skipped" && d.get("product") ? { product: String(d.get("product")).trim() } : {}),
            ...(d.get("status") !== "skipped" && d.get("quantity") ? { quantity: Number(d.get("quantity")), unit: d.get("unit") } : {}),
            ...(d.has('capture_incomplete') ? {capture_incomplete:true} : {}),
            ...(d.get('plants_treated') ? {plants_treated:Number(d.get('plants_treated'))} : {}),
            ...(d.get('hectares_treated') ? {hectares_treated:Number(d.get('hectares_treated'))} : {}),
            ...(String(d.get("expense") ?? "").length ? { expense: Number(d.get("expense")), currency: "PEN" } : {}),
          },
        }),
      "Labor registrada. La agenda refleja lo que realizaste.",
    );
  }
  async function submitPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    const d = new FormData(e.currentTarget);
    await action(async () => {
      let path = modal?.row?.soil_analysis_path;
      const file = d.get("analysis") as File;
      if (file?.size) path = (await upload(file, selected.id)).path;
      const body = {
        notes: String(d.get("notes") || ""),
        ...(path ? { soil_analysis_path: path } : {}),
        details: {
          ...(modal?.row?.details || {}),
          goal: d.get("goal"),
          last_application: d.get("last_application") || null,
          fertilization_mode: d.get("fertilization_mode") || null,
          plants_per_ha: d.get("plants_per_ha") ? Number(d.get("plants_per_ha")) : null,
          target_yield_qq_ha: d.get("target_yield_qq_ha") ? Number(d.get("target_yield_qq_ha")) : null,
          stage: selected.stage,
          area_ha: selected.area_ha,
        },
      };
      return modal?.row
        ? patch(`/plans/${modal.row.id}`, body)
        : post(`/crops/${selected.id}/plans`, body);
    }, "Borrador del plan guardado. Puedes solicitar su revisión.");
  }
  const sections =
    fieldSections.map((item) => (
      <button
        className={view === item.id ? "active" : ""}
        aria-label={item.title} title={item.title}
        onPointerEnter={()=>warmField(item.id)}
        onFocus={()=>warmField(item.id)}
        onClick={() => {
          if(accountPage){router.push(`/app?section=${item.id}`);return;}
          setView(item.id);
          setNotice("");
        }}
        key={item.id}
        data-section={item.id}
      >
        <item.icon />
        <span className="sidebar-label">{item.title}</span>
      </button>
    ));
  function warmField(section:string) {
    if(section==="learning")warm(["/learning/courses","/progress"]);
    if(section==="progress")warm(["/progress"]);
    if(!activeCropId)return;
    const path=`/crops/${activeCropId}`;
    if(section==="reports")warm([`${path}/reports`]);
    if(section==="history")warm([`${path}/activities`]);
    if(section==="tasks")warm([`${path}/plans`]);
  }
  const content = (
    <>
      {!embedded && <aside className="workspace-sidebar">
        <SidebarHeader open={sidebar.open} toggle={sidebar.toggle} />
        <WorkspaceModules active="field" field={sections} compact={!sidebar.open} onExpand={sidebar.expand}/>
      </aside>}
      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <span className="breadcrumb">
              {accountPage ? "Mi cuenta" : `Mi campo / ${fieldSections.find((m) => m.id === view)?.title || "Notificaciones"}`}
            </span>
          </div>
          <div>
            {!accountPage && <>
            <select
              aria-label="Cambiar cultivo activo"
              className="crop-select"
              value={selected?.id??""}
              disabled={!crops.data||!crops.data.length}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {crops.data?.length===0&&<option value="">Sin cultivos registrados</option>}
              {!crops.data&&<option value="">Cultivo activo</option>}
              {crops.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.crop_type?.name || "Cultivo"} · {c.name}
                </option>
              ))}
            </select>
            <button
              className="icon-button"
              aria-label="Ver notificaciones"
              onClick={() => setView("notifications")}
            >
              <Bell size={18} />
              {notifications.data?.some((n) => !n.read_at) && (
                <span className="notification-dot" />
              )}
            </button>
            </>}
            <AccountMenu logout={logout} from={embedded?.module??"field"}/>
          </div>
        </header>
        <div className="workspace-body">
          {auth.error && (
            <ErrorNotice message={auth.error} onRetry={() => { void auth.refreshProfile(); reload(); }} />
          )}
          {notice && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span style={{ flex: 1 }}>{notice}</span>
              <button aria-label="Cerrar mensaje" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          {failure && !modal && (
            <ErrorNotice message={failure} onRetry={reload} />
          )}
          {crops.error && crops.error !== auth.error && (
            <ErrorNotice message={crops.error} onRetry={reload} />
          )}
          {(fullTasks.error || fullReports.error || fullActivities.error) && (
            <ErrorNotice
              message={
                fullTasks.error || fullReports.error || fullActivities.error
              }
              onRetry={reload}
            />
          )}
          {view === "home" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="kicker">
                    <span />
                    TU CAMPO, AL DÍA
                  </div>
                  <h1>{auth.profile.full_name?.trim() ? `Hola, ${auth.profile.full_name.trim()}.` : "Tu campo"}</h1>
                  <p>Lo que pasa en tu cultivo y lo que sigue por hacer.</p>
                </div>
                <button
                  className="button button-green"
                  onClick={() => open("crop")}
                >
                  <Plus size={16} />
                  Agregar cultivo
                </button>
              </div>
              {crops.loading ? (
                <Loading />
              ) : crops.error&&!crops.data ? null : !selected ? (
                <div className="card">
                  <Empty
                    title="El primer paso empieza en tu parcela."
                    description="Registra un cultivo y comienza a construir su historia, una observación a la vez."
                  >
                    <button
                      className="button button-green"
                      onClick={() => open("crop")}
                    >
                      Registrar mi primer cultivo <ArrowUpRight size={16} />
                    </button>
                  </Empty>
                </div>
              ) : (
                <>
                  {summary.error && (
                    <ErrorNotice message={summary.error} onRetry={reload} />
                  )}
                  <div className="dashboard-grid">
                    <div>
                      <article className="card crop-hero">
                        <img
                          src={cropImage(selected)}
                          alt={selected.crop_type?.name || "Cultivo"}
                        />
                        <div>
                          <span className="badge badge-white">
                            {selected.crop_type?.name || "Mi cultivo"}
                          </span>
                          <h2>{selected.name}</h2>
                          <p>
                            <MapPin size={14} />
                            {selected.location_label ||
                              "Ubicación por completar"}
                          </p>
                          <div className="crop-hero-meta">
                            <span className="badge">
                              {label(selected.stage)}
                            </span>
                            {selected.area_ha && (
                              <span className="badge">
                                {selected.area_ha} ha
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                      <ParcelServices key={selected.id} cropId={selected.id} professional={embedded != null} onOpenPlan={() => setView("tasks")} />
                      <div className="quick-actions">
                        <button
                          className="quick-action"
                          onClick={() => open("report", undefined, "plot")}
                        >
                          <MapPin />
                          <span>
                            <strong>Estado de mi parcela</strong>
                            <small>Suelo y condiciones</small>
                          </span>
                        </button>
                        <button
                          className="quick-action"
                          onClick={() => open("report", undefined, "crop")}
                        >
                          <Sprout />
                          <span>
                            <strong>Estado de mi cultivo</strong>
                            <small>Lo que ves en tus plantas</small>
                          </span>
                        </button>
                        <button
                          className="quick-action"
                          onClick={() => open("report", undefined, "incident")}
                        >
                          <Camera />
                          <span>
                            <strong>Reportar con foto</strong>
                            <small>Documenta un cambio</small>
                          </span>
                        </button>
                        <button
                          className="quick-action"
                          onClick={() => open("report", undefined, "visit")}
                        >
                          <CheckCircle2 />
                          <span>
                            <strong>Sin novedades</strong>
                            <small>Registra tu visita</small>
                          </span>
                        </button>
                      </div>
                      <div className="card information-card">
                        <div className="card-header">
                          <h2>Información del cultivo</h2>
                          <button onClick={() => open("crop", selected)}>
                            Completar <Pencil size={12} />
                          </button>
                        </div>
                        <p className="muted">
                          {information
                            ? `${information.completed} de ${information.total} datos disponibles`
                            : "Completa la información para dar contexto a tus registros."}
                        </p>
                        <div className="info-progress">
                          <span
                            style={{
                              width: `${information?.total ? (information.completed / information.total) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <p className="muted">
                          {incomplete.length
                            ? `Pendiente: ${incomplete.map((x: string) => (({ location_label: "ubicación", area_ha: "superficie", stage: "etapa", variety: "variedad", planted_at: "fecha de establecimiento", latitude: "coordenadas" }) as Record<string, string>)[x] || x).join(", ")}.`
                            : "Tus datos registrados están disponibles para el seguimiento."}
                        </p>
                        <p className="notice-small">
                          La cantidad de datos no representa la salud del
                          cultivo ni la precisión de un diagnóstico.
                        </p>
                      </div>
                    </div>
                    <div>
                      <section className="card">
                        <div className="card-header">
                          <h2>Próximas tareas</h2>
                          <button onClick={() => setView("tasks")}>
                            Ver agenda <ChevronRight size={14} />
                          </button>
                        </div>
                        {summary.error&&<ErrorNotice message={summary.error} onRetry={reload}/>}
                        {summary.loading ? (
                          <Loading />
                        ) : pending.length ? (
                          <div className="list-stack">
                            {pending.slice(0, 4).map((t) => (
                              <button
                                className="list-row"
                                key={t.id}
                                onClick={() => open("activity", t)}
                              >
                                <span className="list-icon">
                                  <CalendarDays size={19} />
                                </span>
                                <span className="list-copy">
                                  <strong>{t.title}</strong>
                                  <small>{date(t.due_at)}</small>
                                </span>
                                <ChevronRight size={16} />
                              </button>
                            ))}
                          </div>
                        ) : summary.data&&(
                          <Empty
                            title="Tu agenda está despejada."
                            description="Añade una tarea para recordar la próxima visita o labor."
                          >
                            <button
                              className="button button-outline"
                              onClick={() => open("task")}
                            >
                              Crear una tarea
                            </button>
                          </Empty>
                        )}
                      </section>
                      <section className="card" style={{ marginTop: 22 }}>
                        <div className="card-header">
                          <h2>Últimas observaciones</h2>
                          <button onClick={() => setView("reports")}>
                            Ver todas <ChevronRight size={14} />
                          </button>
                        </div>
                        {reports.length ? (
                          <div className="list-stack">
                            {reports.slice(0, 3).map((r) => (
                              <button
                                className="list-row"
                                key={r.id}
                                onClick={() => open("report-detail", r)}
                              >
                                <span className="list-icon">
                                  <ClipboardList size={18} />
                                </span>
                                <span className="list-copy">
                                  <strong>{r.title}</strong>
                                  <small>{date(r.observed_at)}</small>
                                </span>
                                <Badge value={r.status} />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="muted">
                            Aún no hay observaciones. Una visita, una fotografía
                            o una nota pueden ser el comienzo de tu historial.
                          </p>
                        )}
                      </section>
                      <button
                        className="button button-outline"
                        style={{ marginTop: 20, width: "100%" }}
                        onClick={() => open("weather")}
                      >
                        <CloudSun size={17} />
                        Clima de la parcela
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
          {view === "home" && <FarmerLibrary />}
          {view === "crops" && (
            <>
              <Heading
                title="Mis cultivos"
                subtitle="Un espacio propio y un historial independiente para cada parcela."
                action={
                  <button
                    className="button button-green"
                    onClick={() => open("crop")}
                  >
                    <Plus size={16} />
                    Agregar cultivo
                  </button>
                }
              />
              {crops.loading ? (
                <Loading />
              ) : crops.error&&!crops.data ? null : crops.data?.length ? (
                <div className="data-grid">
                  {crops.data.map((c) => (
                    <article className="data-crop-card" key={c.id}>
                      <div className="data-crop-image">
                        <img
                          src={cropImage(c)}
                          alt={c.crop_type?.name || "Cultivo"}
                        />
                        <span className="badge badge-white">
                          {c.crop_type?.name || "Cultivo"}
                        </span>
                      </div>
                      <div className="data-crop-content">
                        <h3>{c.name}</h3>
                        <p>
                          <MapPin size={13} />
                          {c.location_label || "Ubicación por completar"}
                        </p>
                        <p style={{ marginTop: 7 }}>
                          {label(c.stage)}{" "}
                          {c.area_ha ? `· ${c.area_ha} ha` : ""}
                        </p>
                        <div>
                          <button
                            className="button button-green"
                            onClick={() => selectCrop(c)}
                          >
                            Ver cultivo <ArrowUpRight size={15} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`Editar ${c.name}`}
                            onClick={() => open("crop", c)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button type="button" className="icon-button" title="Ubicar parcela" aria-label={`Ubicar ${c.name}`} onClick={()=>open("crop",c,"location")}>
                            <MapPin size={16}/>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="card">
                  <Empty
                    title="Aquí crecerá la historia de tus cultivos."
                    description="Puedes agregar café, cacao, maíz u otra especie, incluso varias parcelas del mismo cultivo."
                  />
                </div>
              )}
            </>
          )}
          {view === "reports" && (
            <>
              <Heading
                title="Observaciones y reportes"
                subtitle={cropLabel}
                action={
                  <button
                    className="button button-green"
                    disabled={!selected}
                    onClick={() => open("report")}
                  >
                    <Camera size={16} />
                    Nuevo reporte
                  </button>
                }
              />
              {crops.loading?<Loading />:crops.data&&<NoCrop selected={selected} />}
              {selected && (
                <>
                  <div className="tabs">
                    {[
                      ["all", "Todos"],
                      ["review_requested", "Por revisar"],
                      ["reviewed", "Revisados"],
                      ["saved", "Registrados"],
                    ].map(([id, name]) => (
                      <button
                        key={id}
                        className={reportFilter === id ? "active" : ""}
                        onClick={() => setReportFilter(id)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  {fullReports.loading ? (
                    <Loading />
                  ) : fullReports.data&&(
                    <section className="card">
                      <div className="list-stack">
                        {reports
                          .filter(
                            (r) =>
                              reportFilter === "all" ||
                              r.status === reportFilter,
                          )
                          .map((r) => (
                            <button
                              className="list-row"
                              key={r.id}
                              onClick={() => open("report-detail", r)}
                            >
                              <span className="list-icon">
                                {r.photo_paths?.length ? (
                                  <Camera size={20} />
                                ) : (
                                  <ClipboardList size={20} />
                                )}
                              </span>
                              <span className="list-copy">
                                <strong>{r.title}</strong>
                                <small>
                                  {date(r.observed_at)} · {label(r.kind)}
                                </small>
                              </span>
                              <Badge value={r.status} />
                              <ChevronRight size={16} />
                            </button>
                          ))}
                      </div>
                      {!reports.filter(
                        (r) =>
                          reportFilter === "all" || r.status === reportFilter,
                      ).length && (
                        <Empty
                          title="No hay reportes en esta vista."
                          description="Registra una observación para conservar lo que ves y darle seguimiento."
                        />
                      )}
                    </section>
                  )}
                </>
              )}
            </>
          )}
          {view === "tasks" && (
            <>
              <Heading
                title="Tus próximas labores"
                subtitle={cropLabel}
                action={
                  <button
                    className="button button-green"
                    disabled={!selected}
                    onClick={() => open("task")}
                  >
                    <Plus size={16} />
                    Crear tarea
                  </button>
                }
              />
              {crops.loading?<Loading />:crops.data&&<NoCrop selected={selected} />}
              {selected && (
                <>
                  <div className="two-column">
                    <section className="card">
                      <div className="card-header">
                        <h2>Agenda de la parcela</h2>
                        <button onClick={() => open("activity")}>
                          Registrar labor <Plus size={14} />
                        </button>
                      </div>
                      <button className="button button-outline" type="button" onClick={() => open('field-assistant')}>Consultar mi agenda</button>
                      {fullTasks.data?.missing?.map((message:string)=><p key={message}>{message}</p>)}
                      {!!fullTasks.data?.review_count && <p>Hay labores que requieren revisión individual del agrónomo.</p>}
                      {fullTasks.loading ? (
                        <Loading />
                      ) : tasks.length ? (
                        <div className="list-stack">
                          {tasks.map((t) => (
                            <div className="list-row" key={t.id}>
                              <span className="list-icon">
                                <CalendarDays size={19} />
                              </span>
                              <div className="list-copy">
                                <strong>{t.title}</strong>
                                <small>
                                  {date(t.due_at)} · {label(t.category)}
                                </small>
                                {t.blocked_reason && <p>{t.blocked_reason}</p>}
                                {t.rule && <details><summary>Por qué corresponde</summary><p>{t.rule.explanation}</p>{!t.blocked_reason && <ol>{t.rule.steps?.map((step:string,index:number)=><li key={index}>{step}</li>)}</ol>}</details>}
                                <span
                                  style={{ display: "block", marginTop: 7 }}
                                >
                                  <Badge value={t.status} />
                                </span>
                              </div>
                              {!t.blocked_reason && !["completed", "skipped"].includes(t.status) && (
                                <button
                                  className="icon-button"
                                  title="Registrar lo realizado"
                                  aria-label={`Registrar ${t.title}`}
                                  onClick={() => open("activity", t)}
                                >
                                  <Pencil size={16} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : fullTasks.data&&(
                        <Empty
                          title="Todavía no hay tareas."
                          description="Organiza una próxima labor o registra una que ya realizaste."
                        />
                      )}
                    </section>
                    <section className="card">
                      <div className="card-header">
                        <h2>Planes de fertilización</h2>
                        <button onClick={() => open("plan")}>
                          Nuevo plan <Plus size={14} />
                        </button>
                      </div>
                      {plans.error && <ErrorNotice message={plans.error} />}
                      {plans.loading ? (
                        <Loading />
                      ) : plans.data?.length ? (
                        <div className="list-stack">
                          {plans.data.map((p) => (
                            <div className="list-row" key={p.id}>
                              <span className="list-icon">
                                <Leaf size={20} />
                              </span>
                              <div className="list-copy">
                                <strong>
                                  {p.details?.goal ||
                                    p.details?.objective ||
                                    "Plan de fertilización"}
                                </strong>
                                <small>{date(p.created_at)}</small>
                                <span
                                  style={{ display: "block", marginTop: 7 }}
                                >
                                  <Badge value={p.status} />
                                </span>
                              </div>
                              <button
                                className="icon-button"
                                aria-label="Ver plan"
                                onClick={() => open("plan-detail", p)}
                              >
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : plans.data&&(
                        <Empty
                          title="Dale contexto a tu plan."
                          description="Guarda los datos de tu cultivo y el análisis de suelo, y solicita la revisión de un agrónomo."
                        >
                          <button
                            className="button button-outline"
                            onClick={() => open("plan")}
                          >
                            Preparar plan
                          </button>
                        </Empty>
                      )}
                      <p className="notice-small">
                        Las aplicaciones y dosis dependen del contexto del
                        cultivo y de un plan revisado. Una tarea pendiente no
                        indica una aplicación realizada.
                      </p>
                    </section>
                  </div>
                </>
              )}
            </>
          )}
          {view === "history" && (
            <>
              <Heading
                title="La historia de tu cultivo"
                subtitle={cropLabel}
                action={
                  <button
                    className="button button-outline"
                    disabled={!selected || busy}
                    onClick={() =>
                      selected &&
                      action(
                        () => exportCsv(selected.id),
                        "Historial exportado.",
                        false,
                      )
                    }
                  >
                    <Download size={15} />
                    Exportar CSV
                  </button>
                }
              />
              {crops.loading?<Loading />:crops.data&&<NoCrop selected={selected} />}
              {selected && (
                <section className="card">
                  <div className="card-header">
                    <h2>Labores registradas</h2>
                    <button onClick={() => open("activity")}>
                      Registrar labor <Plus size={14} />
                    </button>
                  </div>
                  {fullActivities.loading ? (
                    <Loading />
                  ) : activities.length ? (
                    <div className="list-stack">
                      {activities.map((a) => (
                        <div className="list-row" key={a.id}>
                          <span className="list-icon">
                            <Check size={20} />
                          </span>
                          <div className="list-copy">
                            <strong>{a.title}</strong>
                            <small>
                              {date(a.performed_at)} · {label(a.category)}
                            </small>
                            {a.notes && <small>{a.notes}</small>}
                          </div>
                          <Badge value={a.status} />
                        </div>
                      ))}
                    </div>
                  ) : fullActivities.data&&(
                    <Empty
                      title="Tu historial empieza con la primera labor."
                      description="Registra qué se hizo, cuándo y si la actividad quedó completa o parcial."
                    />
                  )}
                </section>
              )}
            </>
          )}
          {view === "progress" && (
            <>
              <Heading
                title="Cada paso cuenta."
                subtitle="Reconocimientos por conocer y registrar tu campo."
              />
              {progress.error && <ErrorNotice message={progress.error} />}
              {progress.loading ? (
                <Loading />
              ) : (
                progress.data && (
                  <>
                    <div className="stats">
                      <div className="stat">
                        <span>Puntos de aprendizaje</span>
                        <strong>{progress.data.points || 0}</strong>
                        <small>Por hitos registrados</small>
                      </div>
                      <div className="stat">
                        <span>Desafíos completados</span>
                        <strong>
                          {progress.data.completed_challenges || 0}/
                          {progress.data.total_challenges || 0}
                        </strong>
                        <small>Tu avance personal</small>
                      </div>
                      <div className="stat">
                        <span>Cultivos registrados</span>
                        <strong>{crops.data?.length || 0}</strong>
                        <small>Historias independientes</small>
                      </div>
                    </div>
                    <div className="card">
                      <div className="card-header">
                        <h2>Tus desafíos</h2>
                        <span className="badge badge-green">A tu ritmo</span>
                      </div>
                      <div className="list-stack">
                        {progress.data.challenges?.map((c: Row) => (
                          <div className="list-row" key={c.id}>
                            <span className="list-icon">
                              {c.completed ? (
                                <CheckCircle2 size={21} />
                              ) : (
                                <Sprout size={21} />
                              )}
                            </span>
                            <div className="list-copy">
                              <strong>{c.title}</strong>
                              <small>{c.description}</small>
                            </div>
                            <span
                              className={
                                "badge " + (c.completed ? "badge-green" : "")
                              }
                            >
                              {c.completed
                                ? "Completado"
                                : `+${c.points} puntos`}
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="notice-small">
                        Los reconocimientos son opcionales. Todas las
                        herramientas de seguimiento y revisión están disponibles
                        sin alcanzar un nivel.
                      </p>
                    </div>
                  </>
                )
              )}
            </>
          )}
          {view === "learning" && (
            <>
              <Heading
                title="Aprende a tu ritmo."
                subtitle="Conocimientos para acompañar el trabajo de cada día."
              />
              {progress.data && <p>{progress.data.points} puntos · {progress.data.level?.label ?? 'Inicio'}{progress.data.next_level && ` · Faltan ${progress.data.next_level.minimum_points-progress.data.points} para ${progress.data.next_level.label}`}</p>}
              {courses.error && <ErrorNotice message={courses.error} />}
              {courses.loading && !courses.data ? (
                <Loading />
              ) : courses.data?.length ? (
                <div className="data-grid">
                  {courses.data.map((c) => (
                    <article className="card course-card" key={c.id}>
                      <LearningCover url={c.locked?null:c.youtube_url} title={c.title} image={c.image || "farmer.webp"}
                        onPlay={c.locked?undefined:()=>open("course",c)} />
                      <h3>{c.title}</h3>
                      <ExpandableDescription text={c.description} />
                      {(c.teacher || c.institution) && <p>{[c.teacher,c.institution].filter(Boolean).join(' · ')}</p>}
                      {c.locked ? <p>Disponible desde {c.required_level} · Faltan {c.points_needed} puntos</p> : (
                      <button
                        className="button button-outline"
                        onClick={() => open("course", c)}
                      >
                        Abrir capacitación <ArrowUpRight size={16} />
                      </button>
                      )}
                    </article>
                  ))}
                </div>
              ) : courses.data&&(
                <div className="card">
                  <Empty
                    title="Las capacitaciones aparecerán aquí."
                    description="El equipo puede publicar contenidos para acompañar el cuidado de los cultivos."
                  />
                </div>
              )}
            </>
          )}
          {view === "profile" && (
            <div className="account-page-content">
              <Heading
                title="Mi cuenta"
                subtitle="Tus datos, tus preferencias y tu espacio."
                eyebrow="AGROCIC"
                action={<div className="profile-actions">
                  {auth.profile.role!=="farmer"&&<button type="button" className="button button-outline" onClick={()=>open("professional-access")}><ShieldCheck size={17}/> Acceso profesional</button>}
                  <button type="button" className="button button-danger" onClick={()=>open("delete-account")}><Trash2 size={17}/> Eliminar mi cuenta</button>
                </div>}
              />
              <div className="account-form-grid">
                <section className="card account-personal">
                  <div className="profile-header">
                    <AccountAvatar />
                    <div>
                      <h2>{userName}</h2>
                      <p>{auth.session.user.email}</p>
                      <span className="badge">{label(auth.profile.role)}</span>
                    </div>
                  </div>
                  <form
                    className="form-stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const d = new FormData(e.currentTarget);
                      void action(
                        async () => {
                          await patch("/me", {
                            full_name: d.get("full_name"),
                            phone: d.get("phone") || null,
                            ...((d.get("avatar") as File)?.size ? {avatar_path:(await upload(d.get("avatar") as File)).path} : {}),
                          });
                          await auth.refreshProfile();
                        },
                        "Tu perfil se actualizó.",
                        false,
                      );
                    }}
                  >
                    <Input
                      label="Nombre completo"
                      name="full_name"
                      value={userName}
                      required
                    />
                    <label className="field">Foto de perfil<input name="avatar" type="file" accept="image/*" /></label>
                    <Input
                      label="Teléfono (opcional)"
                      name="phone"
                      value={auth.profile?.phone}
                      type="tel"
                    />
                    <button className="button button-green" disabled={busy}>
                      Guardar cambios
                    </button>
                  </form>
                </section>
                <div className="account-settings-stack">
                  <section className="card">
                    <div className="card-header">
                      <h2>Preferencias</h2>
                      <Settings2 size={18} />
                    </div>
                    <form
                      className="form-stack"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const d = new FormData(e.currentTarget);
                        void action(
                          async () => {
                            await patch("/me", {
                              notification_preferences: {
                                tasks: d.has("tasks"),
                                reviews: d.has("reviews"),
                                learning: d.has("learning"),
                              },
                            });
                            await auth.refreshProfile();
                          },
                          "Preferencias guardadas.",
                          false,
                        );
                      }}
                    >
                      {[
                        ["tasks", "Recordatorios de tareas"],
                        ["reviews", "Actualizaciones de reportes"],
                        ["learning", "Nuevas capacitaciones"],
                      ].map(([key, title]) => (
                        <label className="check-label" key={key}>
                          <input
                            type="checkbox"
                            name={key}
                            defaultChecked={
                              auth.profile?.notification_preferences?.[key] !==
                              false
                            }
                          />
                          {title}
                        </label>
                      ))}
                      <button className="button button-outline" disabled={busy}>
                        Guardar preferencias
                      </button>
                    </form>
                    <p className="notice-small">
                      Las actualizaciones están disponibles dentro de AgroCIC.
                      La entrega por otros canales depende de los servicios
                      habilitados.
                    </p>
                  </section>
                  <section className="card">
                    <div className="card-header">
                      <h2>Acceso y seguridad</h2>
                      <ShieldCheck size={18} />
                    </div>
                    <button
                      className="button button-outline"
                      style={{ width: "100%" }}
                      onClick={() =>
                        action(
                          async () => {
                            const { error } =
                              await supabase().auth.resetPasswordForEmail(
                                auth.session!.user.email!,
                                {
                                  redirectTo:
                                    window.location.origin +
                                    "/auth/restablecer",
                                },
                              );
                            if (error) throw error;
                          },
                          "Revisa tu correo para cambiar tu contraseña.",
                          false,
                        )
                      }
                    >
                      Cambiar contraseña
                    </button>
                    <button
                      className="button button-outline"
                      style={{ width: "100%", marginTop: 12 }}
                      onClick={logout}
                    >
                      <LogOut size={16} />
                      Cerrar sesión
                    </button>
                  </section>
                </div>
                <section className="card account-plan-section" id="planes">
                  <h2>Modalidad de cuenta</h2>
                  {crops.data&&<p>{crops.data.length} cultivos activos en Mi campo.</p>}
                  <AccountPlans current={auth.profile.modality === "premium" ? "premium" : "free"} onSelectFree={()=>open("free-plan")} />
                </section>
              </div>
            </div>
          )}
          {view === "notifications" && (
            <>
              <Heading
                title="Tus notificaciones"
                subtitle="Cambios y novedades relacionadas con tu cuenta."
              />
              <div className="card">
                {notifications.error && (
                  <ErrorNotice message={notifications.error} />
                )}
                {notifications.loading ? (
                  <Loading />
                ) : notifications.data?.length ? (
                  notifications.data.map((n) => (
                    <article className="notification-item" key={n.id}>
                      <Bell
                        size={19}
                        color={n.read_at ? "#7e8d72" : "#009f08"}
                      />
                      <div>
                        <h3>{n.title}</h3>
                        <p>{n.body || n.message}</p>
                        <small>{date(n.created_at)}</small>
                      </div>
                      {!n.read_at && (
                        <button
                          className="icon-button"
                          aria-label="Marcar como leída"
                          onClick={() =>
                            action(
                              () => patch(`/notifications/${n.id}/read`, {}),
                              "Notificación marcada como leída.",
                              false,
                            )
                          }
                        >
                          <Check size={17} />
                        </button>
                      )}
                    </article>
                  ))
                ) : notifications.data&&(
                  <Empty
                    title="Todo al día."
                    description="Las novedades de tus revisiones aparecerán aquí."
                  />
                )}
              </div>
            </>
          )}
        </div>
      </main>
      {!embedded && !accountPage && <nav className="mobile-workspace-nav" aria-label="Navegación móvil">
        {fieldSections
          .filter((m) =>
            ["home", "crops", "tasks", "reports", "learning"].includes(m.id),
          )
          .map((item) => (
            <button
              className={view === item.id ? "active" : ""}
              onClick={() => setView(item.id)}
              key={item.id}
            >
              <item.icon />
              {item.title}
            </button>
          ))}
      </nav>}
      {modal && (
        <Modal
          title={modalTitle(modal)}
          subtitle={
            ["crop", "delete-account", "course"].includes(modal.type)
              ? undefined
              : cropLabel
          }
          onClose={closeModal}
          suspended={parcelLimit !== null}
        >
          {failure && <ErrorNotice message={failure} />}
          {modal.type === "crop" && (
            <form className="form-stack" onSubmit={submitCrop}>
              {types.error && <ErrorNotice message={types.error} />}
              {modal.row ? (
                <div className="field">
                  Tipo de cultivo
                  <span
                    className="badge badge-green"
                    style={{ alignSelf: "flex-start" }}
                  >
                    {modal.row.crop_type?.name ||
                      types.data?.find((t) => t.id === modal.row?.crop_type_id)
                        ?.name ||
                      "Cultivo"}
                  </span>
                  <small>
                    La especie se conserva para mantener la coherencia del
                    historial.
                  </small>
                </div>
              ) : (
                <Select
                  label="Tipo de cultivo"
                  name="crop_type_id"
                  options={(types.data || []).map((t) => ({
                    value: t.id,
                    label: t.name,
                  }))}
                />
              )}
              <Input
                label="Nombre de la parcela"
                name="name"
                value={modal.row?.name}
                placeholder="Ej. El Mirador"
                required
              />
              <ParcelLocation key={modal.row?.id??"new"} crop={modal.row} showMap={modal.kind==="location"} />
              <div className="field-inline">
                <Input
                  label="Superficie (hectáreas)"
                  name="area_ha"
                  type="number"
                  min={0.0001}
                  step="any"
                  value={modal.row?.area_ha}
                />
                <Select
                  label="Etapa del cultivo"
                  name="stage"
                  options={options([
                    "unknown",
                    "nursery",
                    "growing",
                    "productive",
                    "harvest",
                  ])}
                  value={modal.row?.stage}
                />
              </div>
              <Input
                label="Variedad (opcional)"
                name="variety"
                value={modal.row?.variety}
              />
              <Input
                label="Fecha de establecimiento (opcional)"
                name="planted_at"
                type="date"
                value={modal.row?.planted_at?.slice(0, 10)}
              />
              {modal.row && (
                <button
                  type="button"
                  className="button button-danger"
                  onClick={() => open("archive", modal.row)}
                >
                  <Archive size={15} />
                  Archivar este cultivo
                </button>
              )}
              <FormActions
                busy={busy || types.loading}
                onClose={closeModal}
                label={modal.row ? "Guardar cambios" : "Crear cultivo"}
              />
            </form>
          )}
          {modal.type === "report" && (
            <form className="form-stack" onSubmit={submitReport}>
              <Select
                label="¿Qué quieres registrar?"
                name="kind"
                options={options(["crop", "plot", "incident", "visit"])}
                value={modal.kind || "crop"}
              />
              <Input
                label="Título de la observación"
                name="title"
                value={
                  modal.kind === "visit" ? "Visita sin novedades" : undefined
                }
                placeholder="Ej. Cambios en las hojas"
                required
              />
              <Input
                label="Fecha de observación"
                name="observed_at"
                type="date"
                value={localToday()}
                required
              />
              <Select
                label="Nivel de atención que observas"
                name="severity"
                options={options(["unknown", "low", "medium", "high"])}
              />
              <Input
                label="Condición observada (opcional)"
                name="condition"
                placeholder="Ej. Suelo húmedo o manchas en algunas hojas"
              />
              <Textarea
                label="Cuéntanos qué viste"
                name="notes"
                hint="Describe lo que observas. No necesitas identificar la causa."
              />
              <label className="field">
                Fotografía (opcional)
                <input
                  className="file-input"
                  type="file"
                  name="photo"
                  accept="image/jpeg,image/png,image/webp,image/heic"
                />
                <small>
                  Hasta 10 MB. Se convierte a WebP y se guarda de forma privada.
                </small>
              </label>
              <p className="notice-small">
                Una visita sin novedades no cierra reportes que siguen en
                revisión.
              </p>
              <FormActions
                busy={busy}
                onClose={closeModal}
                label="Guardar observación"
              />
            </form>
          )}
          {modal.type === "task" && (
            <form className="form-stack" onSubmit={submitTask}>
              <Input
                label="Nombre de la tarea"
                name="title"
                placeholder="Ej. Revisar las hojas del sector norte"
                required
              />
              <Select
                label="Tipo de labor"
                name="category"
                options={options([
                  "observation",
                  "fertilization",
                  "maintenance",
                  "harvest",
                  "other",
                ])}
              />
              <Input
                label="Fecha prevista"
                name="due_at"
                type="date"
                value={localToday()}
                required
              />
              <Textarea label="Indicaciones o notas (opcional)" name="notes" />
              <FormActions
                busy={busy}
                onClose={closeModal}
                label="Crear tarea"
              />
            </form>
          )}
          {modal.type === "activity" && (
            <form className="form-stack" onSubmit={submitActivity}>
              <Input
                label="Labor realizada"
                name="title"
                value={modal.row?.title}
                required
              />
              <Select
                label="Tipo de labor"
                name="category"
                options={options([
                  "observation",
                  "fertilization",
                  "maintenance",
                  "harvest",
                  "other",
                ])}
                value={modal.row?.category}
              />
              <Input
                label="Fecha real de la labor"
                name="performed_at"
                type="date"
                value={modal.row?.date ?? localToday()}
                max={localToday()}
                required
              />
              <Select
                label="Resultado de la labor"
                name="status"
                value={modal.row?.draft_status}
                options={options(["completed", "partial", "skipped"])}
              />
              <Textarea
                label="Detalles y pendientes"
                name="notes"
                hint="Si fue parcial, indica qué parte quedó pendiente."
              />
              <Input label="Producto utilizado" name="product" />
              <label className="check-label"><input type="checkbox" name="capture_incomplete" /> Hay datos que aún desconozco</label>
              <Input name="plants_treated" label="Plantas tratadas (opcional)" type="number" min={1} step="1" />
              <Input name="hectares_treated" label="Superficie tratada (ha, opcional)" type="number" min={0.000001} step="any" />
              <label className="field">Cantidad real<input name="quantity" type="number" min="0.000001" step="any" /></label>
              <label className="field">Unidad<select name="unit">{["kg", "g", "L", "mL", "g/planta"].map(unit => <option key={unit}>{unit}</option>)}</select></label>
              <label className="field">Gasto registrado (PEN)<input name="expense" type="number" min="0" step="0.01" /></label>
              <Input label="Campaña del gasto (opcional)" name="campaign" />
              <label className="field">Versión del plan<select name="plan_version_id">
                <option value="">Sin plan vinculado</option>
                {activityPlanVersions.data?.map(row=><option key={row.revision} value={row.revision}>Revisión {row.revision} · {date(row.recorded_at)}</option>)}
              </select></label>
              <p className="notice-small">
                Registra lo que realmente se hizo. Consultar un plan no confirma
                que lo hayas aplicado.
              </p>
              <FormActions
                busy={busy}
                onClose={closeModal}
                label="Guardar registro"
              />
            </form>
          )}
          {modal.type === "plan" && (
            <form className="form-stack" onSubmit={submitPlan}>
              <Input
                label="Objetivo o nombre del plan"
                name="goal"
                value={
                  modal.row?.details?.goal || modal.row?.details?.objective
                }
                placeholder="Ej. Manejo nutricional de la campaña"
                required
              />
              <Input
                label="Última aplicación (si la conoces)"
                type="date"
                name="last_application"
                value={modal.row?.details?.last_application}
              />
              <label className="field">Modalidad de fertilización<select name="fertilization_mode" defaultValue={modal.row?.details?.fertilization_mode??""}>
                <option value="">Por definir</option><option value="chemical">Química</option><option value="organic">Orgánica</option>
              </select></label>
              <label className="field">Densidad (plantas/ha)<input name="plants_per_ha" type="number" min="1" step="1" defaultValue={modal.row?.details?.plants_per_ha??""}/></label>
              <label className="field">Meta por campaña (qq/ha)<input name="target_yield_qq_ha" type="number" min="0.01" step="any" defaultValue={modal.row?.details?.target_yield_qq_ha??""}/>
                <small>Un quintal equivale a 46 kg de café pergamino seco.</small>
              </label>
              <Textarea
                label="Contexto y observaciones"
                name="notes"
                value={modal.row?.notes}
                hint="Incluye información que pueda ayudar al agrónomo a revisar tu caso."
              />
              <label className="field">
                Análisis de suelo (opcional)
                <input
                  className="file-input"
                  name="analysis"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                />
                <small>PDF o imagen, hasta 10 MB.</small>
              </label>
              <p className="notice-small">
                Se guardará como borrador. La revisión agronómica se solicita en
                un paso separado.
              </p>
              <FormActions
                busy={busy}
                onClose={closeModal}
                label="Guardar borrador"
              />
            </form>
          )}
          {modal.type === "report-detail" && modal.row && (
            <ReportDetail
              report={modal.row}
              onRequest={() =>
                action(
                  () => post(`/reports/${modal.row!.id}/request-review`),
                  "Revisión solicitada. Puedes seguir su estado en tus reportes.",
                )
              }
              busy={busy}
            />
          )}
          {modal.type === "plan-detail" && modal.row && (
            <>
              <div className="detail-meta">
                <Badge value={modal.row.status} />
                <span className="badge">{date(modal.row.created_at)}</span>
              </div>
              <h3>
                {modal.row.details?.goal ||
                  modal.row.details?.objective ||
                  "Plan de fertilización"}
              </h3>
              <p className="detail-notes">
                {modal.row.notes || "Sin observaciones adicionales."}
              </p>
              {modal.row.details && (
                <div className="guidance-box">
                  <h3>Datos para la revisión</h3>
                  <p>
                    Etapa:{" "}
                    {label(
                      modal.row.details.stage || selected?.stage || "unknown",
                    )}
                  </p>
                  <p>
                    Superficie:{" "}
                    {modal.row.details.area_ha ||
                      selected?.area_ha ||
                      "Por completar"}{" "}
                    ha
                  </p>
                  {modal.row.details.last_application && (
                    <p>
                      Última aplicación:{" "}
                      {date(modal.row.details.last_application)}
                    </p>
                  )}
                </div>
              )}
              {modal.row.soil_analysis_path && (
                <SignedDocument path={modal.row.soil_analysis_path} />
              )}
              {modal.row.review_notes && (
                <div className="review-card">
                  <h4>Revisión del agrónomo</h4>
                  <p>{modal.row.review_notes}</p>
                </div>
              )}
              {modal.row.reviewed_at && (
                <p className="notice-small">
                  Revisado el {date(modal.row.reviewed_at)}.
                </p>
              )}
              {["draft", "changes_requested"].includes(modal.row.status) && (
                <div className="modal-actions">
                  <button
                    className="button button-outline"
                    onClick={() => open("plan", modal.row)}
                  >
                    Editar borrador
                  </button>
                  <button
                    className="button button-green"
                    disabled={busy}
                    onClick={() =>
                      action(
                        () => post(`/plans/${modal.row!.id}/request-review`),
                        "Plan enviado a revisión.",
                      )
                    }
                  >
                    Solicitar revisión
                  </button>
                </div>
              )}
              <p className="notice-small">
                El estado de revisión acompaña al plan. No se generan dosis a
                partir de una fotografía o del número de registros.
              </p>
            </>
          )}
          {modal.type === "archive" && modal.row && (
            <>
              <p className="detail-notes">
                Se archivará <strong>{modal.row.name}</strong> y dejará de
                aparecer entre tus cultivos activos. Sus registros se
                conservarán.
              </p>
              <div className="modal-actions">
                <button className="button button-outline" onClick={closeModal}>
                  Cancelar
                </button>
                <button
                  className="button button-danger"
                  disabled={busy}
                  onClick={() =>
                    action(
                      () =>
                        api(`/crops/${modal.row!.id}`, { method: "DELETE" }),
                      "Cultivo archivado.",
                    )
                  }
                >
                  Archivar cultivo
                </button>
              </div>
            </>
          )}
          {modal.type==="professional-access"&&<div className="form-stack">
            <p>{label(auth.profile.role)}</p>
            {management.loading&&<Loading />}
            {management.error&&<ErrorNotice message={management.error}/>}
            {management.data&&crops.data&&<p>{auth.profile.role==="admin"
              ? `Asignaciones activas: ${management.data.length}`
              : `Parcelas asignadas: ${management.data.filter(parcel=>!crops.data?.some(owned=>owned.id===parcel.id)).length}`}</p>}
            {technicalPermissions.data?.includes("principal_agronomist")&&<p>Permiso de publicación técnica habilitado</p>}
            <a className="button button-green" href="/panel?section=reports">Ir a Gestionar</a>
          </div>}
          {modal.type==="free-plan"&&<form className="form-stack" onSubmit={event=>{
            event.preventDefault();
            void action(async()=>{
              await post("/me/modality/free");
              await auth.refreshProfile();
            },"Ya tienes el plan Gratuito.");
          }}>
            <p>Tu historial se conserva. Se aplicará el cupo vigente del plan Gratuito y terminará el acceso a los servicios Premium.</p>
            <FormActions busy={busy} label="Cambiar al plan Gratuito" onClose={closeModal} />
          </form>}
          {modal.type === "delete-account" && (
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                if (d.get("confirmation") !== "ELIMINAR") {
                  setFailure("Escribe ELIMINAR para confirmar.");
                  return;
                }
                void action(async () => {
                  await api("/me", {
                    method: "DELETE",
                    body: JSON.stringify({ confirmation: "ELIMINAR" }),
                  });
                  await supabase().auth.signOut({ scope: "local" });
                  router.replace("/");
                }, "Cuenta eliminada.");
              }}
            >
              <p className="detail-notes">
                Se eliminará tu cuenta y la información asociada. Exporta los
                historiales que necesites antes de continuar.
              </p>
              <Input
                label="Escribe ELIMINAR para confirmar"
                name="confirmation"
                required
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={closeModal}
                >
                  Conservar mi cuenta
                </button>
                <button className="button button-danger" disabled={busy}>
                  Eliminar definitivamente
                </button>
              </div>
            </form>
          )}
          {modal.type === "weather" && selected && (
            <Weather
              cropId={selected.id}
              hasLocation={
                selected.latitude != null && selected.longitude != null
              }
            />
          )}
          {modal.type === "course" && modal.row && (
            <CourseDetail courseId={modal.row.id} onComplete={() => reload()} />
          )}
          {modal.type === 'field-assistant' && selected && (
            <FieldAssistant cropId={selected.id} onDraft={(draft) => {
              if (!crops.data?.some(crop => crop.id === draft.crop_id)) return;
              setSelectedId(draft.crop_id);
              open('activity', {...draft, draft_status:draft.status});
            }} />
          )}
        </Modal>
      )}
      {parcelLimit && <ParcelLimitNotice code={parcelLimit} plan={auth.profile.modality === "premium" ? "premium" : "free"} onClose={closeParcelLimit} />}
    </>
  );
  return (
    <div className={embedded ? "workspace-main farmer-workspace" : `workspace farmer-workspace ${sidebar.className}`}>
      {content}
    </div>
  );
}
function Heading({
  title,
  subtitle,
  action,
  eyebrow="AGROCIC · MI CAMPO",
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
  eyebrow?:string;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="kicker">
          <span />
          {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
function NoCrop({ selected }: { selected?: Crop }) {
  return !selected ? (
    <div className="card">
      <Empty
        title="Primero, tu cultivo."
        description="Registra o selecciona un cultivo para ver sus tareas, reportes e historial."
      />
    </div>
  ) : null;
}
function modalTitle(m: ModalState) {
  return (
    (
      {
        crop: m.row ? "Datos del cultivo" : "Agrega un cultivo",
        "field-assistant": "Consulta de campo",
        report: "Registra lo que observas",
        task: "Planifica una tarea",
        activity: "Registra lo realizado",
        plan: "Prepara tu plan",
        "report-detail": "Detalle del reporte",
        "plan-detail": "Tu plan de fertilización",
        archive: "Archivar cultivo",
        "delete-account": "Eliminar cuenta",
        "professional-access": "Acceso profesional",
        "free-plan": "Cambiar al plan Gratuito",
        weather: "Clima de la parcela",
        course: "Tu capacitación",
      } as Record<string, string>
    )[m.type] || "AgroCIC"
  );
}

function FieldAssistant({cropId,onDraft}:{cropId:string;onDraft:(draft:Row)=>void}) {
  const {post}=useApi();
  const [answer,setAnswer]=useState<Row|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function ask(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const message=String(new FormData(event.currentTarget).get('message')??'').trim();
    if(!message)return;
    setBusy(true);setError('');setAnswer(null);
    try {setAnswer(await post('/assistant',{message,crop_id:cropId}));}
    catch(failure){setError((failure as Error).message);} finally{setBusy(false);}
  }
  return <>
    <form className="form-stack" onSubmit={ask}>
      <Textarea name="message" label="¿Qué quieres consultar?" hint="¿Qué me toca hacer hoy?" required />
      <button className="button button-green" disabled={busy}>Consultar</button>
    </form>
    {error && <ErrorNotice message={error} />}
    {answer && <section className="guidance-box">
      <p>{answer.message}</p>
      {answer.tasks?.map((task:Row)=><p key={task.id}>{date(task.due_at)} · {task.title}</p>)}
      {answer.draft && <button className="button button-outline" type="button" onClick={()=>onDraft(answer.draft)}>Revisar la aplicación · {answer.draft.date}</button>}
    </section>}
  </>;
}
function ReportDetail({
  report: preview,
  onRequest,
  busy,
}: {
  report: Row;
  onRequest: () => void;
  busy: boolean;
}) {
  const {post}=useApi();
  const detail=useResource<Row>(`/reports/${preview.id}`);
  const report=detail.data ?? preview;
  const guidance = useResource<Row>(`/reports/${preview.id}/guidance`),
    reviews = useResource<Row[]>(`/reports/${preview.id}/reviews`);
  const [proposal,setProposal]=useState<Row|null>(null);
  const [consulting,setConsulting]=useState(false);
  const [consultError,setConsultError]=useState('');
  const answers=report.details ?? {};
  const options: Record<string,string>={dry:'Seco',moist:'Húmedo',waterlogged:'Encharcado',spots:'Manchas en hojas o frutos',yellowing:'Amarillamiento',insects:'Insectos o daños visibles',low_vigor:'Menor vigor o marchitez',other:'Otro cambio',few:'Unas pocas',some:'Varias plantas',many:'Muchas plantas',same_sector:'Mismo sector',same_plant:'Misma planta',different:'Otro lugar'};
  return (
    <>
      <div className="detail-meta">
        <Badge value={report.status} />
        <span className="badge">{date(report.observed_at)}</span>
        <span className="badge">{label(report.kind)}</span>
        {report.crop?.name && <span className="badge">{report.crop.name}</span>}
        {report.created_at && <span className="badge">Recibido · {date(report.created_at)}</span>}
      </div>
      <h3>{report.title}</h3>
      <p className="detail-notes">{report.notes || "No se añadieron notas."}</p>
      {answers.no_new_changes_observed === true && <p>Visita sin novedades</p>}
      {[answers.soil_condition,answers.symptom,answers.extent,answers.location_match].filter((code)=>options[code]).map((code,index)=><p key={`${code}-${index}`}>{options[code]}</p>)}
      {answers.sector && <p>Sector o planta · {answers.sector}</p>}
      {detail.error && <ErrorNotice message={detail.error} />}
      {report.photo_paths?.map((p: string) => (
        <SignedPhoto path={p} key={p} />
      ))}
      {guidance.error && <ErrorNotice message={guidance.error} />}
      <button type="button" className="button button-outline" disabled={consulting} onClick={async()=>{
        setConsulting(true); setConsultError('');
        try {setProposal(await post(`/reports/${preview.id}/assistant`));} catch(error){setConsultError((error as Error).message);} finally {setConsulting(false);}
      }}>{consulting ? 'Consultando…' : 'Consultar orientación con IA'}</button>
      {consultError && <ErrorNotice message={consultError} />}
      {proposal && <section className="guidance-box">
        <h3>{proposal.source==='openai'?'Sugerencia de IA':'Orientación del historial'}</h3>
        {proposal.provider_status!=='available' && <p>La consulta de IA está indisponible. Tu reporte sigue guardado.</p>}
        {proposal.image_quality==='unclear' && <p>Puedes adjuntar una imagen más clara como seguimiento.</p>}
        {proposal.signal && <p>{proposal.signal}</p>}
        <p>{proposal.question}</p>
      </section>}
      {guidance.data && (
        <div className="guidance-box">
          <h3>Orientación inicial</h3>
          <p>{guidance.data.summary}</p>
          <ul>
            {guidance.data.actions?.map((a: string) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p style={{ marginTop: 10, fontSize: 10 }}>
            Fuente: reglas de orientación · La causa no está confirmada.
          </p>
          {!!guidance.data.antecedents?.length && <details><summary>Antecedentes de esta parcela</summary>{guidance.data.antecedents.map((item:Row)=><p key={item.id}>{date(item.observed_at)} · {item.title}</p>)}</details>}
          {!!guidance.data.followups?.length && <details><summary>Seguimientos</summary>{guidance.data.followups.map((item:Row)=><p key={item.id}>{date(item.observed_at)} · {item.title}</p>)}</details>}
          {guidance.data.context?.length > 0 && (
            <details style={{ marginTop: 16 }}>
              <summary
                style={{
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                  color: "var(--brand-highlight)",
                }}
              >
                Guías relacionadas con tu cultivo
              </summary>
              {guidance.data.context.map((guide: Row) => (
                <div
                  key={guide.id}
                  style={{
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: "1px solid #405431",
                  }}
                >
                  <h4 style={{ fontSize: 12, marginBottom: 6 }}>
                    {guide.title}
                  </h4>
                  <p style={{ whiteSpace: "pre-wrap" }}>{guide.body}</p>
                  <small style={{ fontSize: 10, color: "#8fa77d" }}>
                    Versión {guide.version}
                  </small>
                </div>
              ))}
            </details>
          )}
        </div>
      )}
      {reviews.data?.map((r) => (
        <article className="review-card" key={r.id}>
          <h4>Revisión agronómica</h4>
          <p>{r.summary}</p>
          <ul>
            {(Array.isArray(r.recommendations) ? r.recommendations : []).map(
              (a: string) => (
                <li key={a}>{a}</li>
              ),
            )}
          </ul>
          <small>{date(r.created_at)}</small>
        </article>
      ))}
      {reviews.error && <ErrorNotice message={reviews.error} />}
      {report.status === "saved" && (
        <div className="modal-actions">
          <button
            className="button button-green"
            disabled={busy}
            onClick={onRequest}
          >
            Solicitar revisión agronómica
          </button>
        </div>
      )}
    </>
  );
}
function SignedPhoto({ path }: { path: string }) {
  const result = useResource<Row>(
    "/uploads/url?path=" + encodeURIComponent(path),
  );
  return result.data?.signed_url ? (
    <img
      className="detail-photo"
      src={result.data.signed_url}
      alt="Fotografía del reporte"
    />
  ) : result.error ? (
    <ErrorNotice message={result.error} />
  ) : (
    <p className="notice-small">Cargando fotografía…</p>
  );
}
function SignedDocument({ path }: { path: string }) {
  const result = useResource<Row>(
    "/uploads/url?path=" + encodeURIComponent(path),
  );
  return result.data?.signed_url ? (
    <a
      className="button button-outline"
      href={result.data.signed_url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ marginTop: 20 }}
    >
      <FileText size={16} />
      Abrir análisis de suelo <ArrowUpRight size={14} />
    </a>
  ) : result.error ? (
    <ErrorNotice message={result.error} />
  ) : null;
}
function Weather({
  cropId,
  hasLocation,
}: {
  cropId: string;
  hasLocation: boolean;
}) {
  const weather = useResource<Row>(
    hasLocation ? `/crops/${cropId}/weather` : null,
  );
  if (!hasLocation)
    return (
      <Empty
        title="Añade las coordenadas de tu parcela."
        description="Completa su latitud y longitud en los datos del cultivo para consultar el clima de ese lugar."
      />
    );
  if (weather.error) return <ErrorNotice message={weather.error} />;
  if (weather.loading) return <Loading />;
  const w = weather.data,
    current = w?.current || w?.weather?.current || w;
  return (
    <>
      <div className="weather-box">
        <CloudSun size={39} color="#009f08" />
        <div>
          <strong>
            {current?.temperature_2m ?? current?.temperature ?? "—"} °C
          </strong>
          <p>Temperatura en la ubicación de la parcela</p>
        </div>
      </div>
      <p className="detail-notes">
        Precipitación: {current?.precipitation ?? "—"} mm
        <br />
        Viento: {current?.wind_speed_10m ?? current?.wind_speed ?? "—"} km/h
        <br />
        Humedad: {current?.relative_humidity_2m ?? current?.humidity ?? "—"} %
      </p>
      <p className="notice-small">
        Fuente: Open-Meteo. Información meteorológica de referencia; no modifica
        automáticamente las dosis ni confirma las condiciones exactas de tu
        suelo.
      </p>
    </>
  );
}
function CourseDetail({courseId,onComplete}:{courseId:string;onComplete:()=>void}) {
  const revision=useLearningRevision(true);
  const course=useResource<Row>(`/learning/courses/${courseId}`,revision,true);
  if(course.loading&&!course.data)return <Loading />;
  if(course.error)return <ErrorNotice message={course.error} />;
  const row=course.data;
  if(!row)return null;
  return <div className="course-detail">
    {row.youtube_url ? <TrainingVideo key={row.youtube_url} id={courseId} url={row.youtube_url} title={row.title} image={row.image}
      initialFinished={!!row.watch?.finished_at} initialMarked={!!row.watch?.marked_at} onSeen={onComplete} />
      : <LearningCover image={row.image} title={row.title} />}
    <ExpandableDescription text={row.description} />
  </div>;
}
