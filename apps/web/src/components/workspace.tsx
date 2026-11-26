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
  UserRound,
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
} from "lucide-react";
import { Brand } from "./brand";
import { useAuth, useApi } from "./auth-provider";
import { SetupNotice } from "./auth-form";
import { supabase } from "@/lib/supabase";
import { Crop, CropType, Row, cropImage, date, label } from "@/lib/types";
import {
  useResource,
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
} from "./workspace-ui";

export const fieldSections = [
  { id: "home", title: "Inicio", icon: LayoutDashboard },
  { id: "crops", title: "Mis cultivos", icon: Leaf },
  { id: "tasks", title: "Aplicar", icon: CalendarDays },
  { id: "reports", title: "Reportes", icon: ClipboardList },
  { id: "history", title: "Historial", icon: FileText },
  { id: "progress", title: "Progreso", icon: ChartNoAxesCombined },
  { id: "learning", title: "Aprender", icon: GraduationCap },
  { id: "profile", title: "Perfil", icon: UserRound },
];
type ModalState = { type: string; row?: Row; kind?: string };
type WorkspaceProps = { embedded?: { view: string; onViewChange: (view: string) => void } };

export default function Workspace(props: WorkspaceProps) {
  const { scope } = useAuth();
  return <WorkspaceSession key={scope.epoch} {...props} />;
}
function WorkspaceSession({ embedded }: WorkspaceProps) {
  const { api, post, patch, upload, exportCsv } = useApi();
  const auth = useAuth(),
    router = useRouter();
  const [localView, setLocalView] = useState("home"),
    [revision, setRevision] = useState(0),
    [selectedId, setSelectedId] = useState(""),
    [modal, setModal] = useState<ModalState | null>(null),
    [notice, setNotice] = useState(""),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false),
    [reportFilter, setReportFilter] = useState("all");
  const view = embedded?.view ?? localView;
  const setView = embedded?.onViewChange ?? setLocalView;
  const crops = useResource<Crop[]>(auth.session && auth.profile ? (embedded ? "/crops?scope=own" : "/crops") : null, revision),
    types = useResource<CropType[]>(
      auth.session && auth.profile ? "/catalog/crop-types" : null,
    );
  const selected = crops.data?.find((c) => c.id === selectedId);
  const summary = useResource<Row>(
    selected ? `/crops/${selected.id}/summary` : null,
    revision,
  );
  const fullTasks = useResource<Row[]>(
      selected && view === "tasks" ? `/crops/${selected.id}/tasks` : null,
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
  const progress = useResource<Row>(
    auth.session && auth.profile && view === "progress" ? "/progress" : null,
    revision,
  );
  const courses = useResource<Row[]>(
    auth.session && auth.profile && view === "learning" ? "/learning/courses" : null,
    revision,
  );
  const notifications = useResource<Row[]>(
    auth.session && auth.profile ? "/notifications" : null,
    revision,
  );
  const reload = () => setRevision((v) => v + 1);
  const closeModal = useCallback(() => setModal(null), []);
  const open = (type: string, row?: Row, kind?: string) => {
    setFailure("");
    setModal({ type, row, kind });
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
      setFailure((e as Error).message);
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
        <Loading />
      </div>
    );
  if (!auth.profile) return (
    <main className="setup-page">
      <div className="setup-card">
        <Brand dark />
        {auth.error ? <>
          <h1>No pudimos abrir tu espacio.</h1>
          <ErrorNotice message={auth.error} />
          {failure && <ErrorNotice message={failure} />}
          <button className="button button-lime" disabled={busy} onClick={async () => { setBusy(true); try { await auth.refreshProfile(); } finally { setBusy(false); } }}>{busy ? "Comprobando…" : "Volver a comprobar"}</button>
          <button className="button button-outline setup-sign-out" onClick={() => void logout()}>Cerrar sesión</button>
        </> : <Loading />}
      </div>
    </main>
  );
  const tasks = (
      view === "tasks" ? fullTasks.data || [] : summary.data?.tasks || []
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
        id: crypto.randomUUID(),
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
          id: crypto.randomUUID(),
          ...(modal?.row?.id ? { task_id: modal.row.id } : {}),
          title: d.get("title"),
          category: d.get("category"),
          status: d.get("status"),
          performed_at:
            String(d.get("performed_at")) === localToday()
              ? new Date().toISOString()
              : new Date(`${d.get("performed_at")}T12:00:00`).toISOString(),
          notes: d.get("notes") || "",
          details: {},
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
        onClick={() => {
          setView(item.id);
          setNotice("");
        }}
        key={item.id}
        data-section={item.id}
      >
        <item.icon />
        {item.title}
      </button>
    ));
  const content = (
    <>
      {!embedded && <aside className="workspace-sidebar">
        <Brand dark />
        <p className="sidebar-title">MI CAMPO</p>
        <nav>{sections}</nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar">
              {userName
                .split(" ")
                .map((s: string) => s[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </span>
            <div>
              <strong>{userName}</strong>
              <small>{label(auth.profile?.role || "farmer")}</small>
            </div>
          </div>
          <button onClick={logout}>
            <LogOut size={17} />
            Cerrar sesión
          </button>
        </div>
      </aside>}
      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <span className="breadcrumb">
              Mi campo <span style={{ opacity: 0.4, padding: "0 9px" }}>/</span>{" "}
              {fieldSections.find((m) => m.id === view)?.title || "Notificaciones"}
            </span>
          </div>
          <div>
            <select
              aria-label="Cambiar cultivo activo"
              className="crop-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {!crops.data?.length && (
                <option value="">Sin cultivos registrados</option>
              )}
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
                  <h1>Hola, {userName.split(" ")[0]}.</h1>
                  <p>Lo que pasa en tu cultivo y lo que sigue por hacer.</p>
                </div>
                <button
                  className="button button-orange"
                  onClick={() => open("crop")}
                >
                  <Plus size={16} />
                  Agregar cultivo
                </button>
              </div>
              {crops.loading ? (
                <Loading />
              ) : !selected ? (
                <div className="card">
                  <Empty
                    title="El primer paso empieza en tu parcela."
                    description="Registra un cultivo y comienza a construir su historia, una observación a la vez."
                  >
                    <button
                      className="button button-orange"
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
                        ) : (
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
          {view === "crops" && (
            <>
              <Heading
                title="Mis cultivos"
                subtitle="Un espacio propio y un historial independiente para cada parcela."
                action={
                  <button
                    className="button button-orange"
                    onClick={() => open("crop")}
                  >
                    <Plus size={16} />
                    Agregar cultivo
                  </button>
                }
              />
              {crops.loading ? (
                <Loading />
              ) : crops.data?.length ? (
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
                            className="button button-lime"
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
                    className="button button-lime"
                    disabled={!selected}
                    onClick={() => open("report")}
                  >
                    <Camera size={16} />
                    Nuevo reporte
                  </button>
                }
              />
              <NoCrop selected={selected} />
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
                  ) : (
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
                    className="button button-lime"
                    disabled={!selected}
                    onClick={() => open("task")}
                  >
                    <Plus size={16} />
                    Crear tarea
                  </button>
                }
              />
              <NoCrop selected={selected} />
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
                                <span
                                  style={{ display: "block", marginTop: 7 }}
                                >
                                  <Badge value={t.status} />
                                </span>
                              </div>
                              {!["completed", "skipped"].includes(t.status) && (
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
                      ) : (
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
                      ) : (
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
              <NoCrop selected={selected} />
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
                  ) : (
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
                        <span className="badge badge-lime">A tu ritmo</span>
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
                                "badge " + (c.completed ? "badge-lime" : "")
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
              {courses.error && <ErrorNotice message={courses.error} />}
              {courses.loading ? (
                <Loading />
              ) : courses.data?.length ? (
                <div className="data-grid">
                  {courses.data.map((c) => (
                    <article className="card course-card" key={c.id}>
                      <img
                        className="course-image"
                        src={"/images/" + (c.image || "farmer.webp")}
                        alt={c.title}
                      />
                      <h3>{c.title}</h3>
                      <p>{c.description}</p>
                      <button
                        className="button button-outline"
                        onClick={() => open("course", c)}
                      >
                        Abrir capacitación <ArrowUpRight size={16} />
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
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
            <>
              <Heading
                title="Mi cuenta"
                subtitle="Tus datos, tus preferencias y tu espacio."
              />
              <div className="two-column">
                <section className="card">
                  <div className="profile-header">
                    <span className="avatar">
                      {userName
                        .split(" ")
                        .map((s: string) => s[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </span>
                    <div>
                      <h2>{userName}</h2>
                      <p>{auth.session.user.email}</p>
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
                    <Input
                      label="Teléfono (opcional)"
                      name="phone"
                      value={auth.profile?.phone}
                      type="tel"
                    />
                    <button className="button button-lime" disabled={busy}>
                      Guardar cambios
                    </button>
                  </form>
                </section>
                <div>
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
                  <section className="card" style={{ marginTop: 22 }}>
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
                  <section className="card danger-zone">
                    <h3>Eliminar mi cuenta</h3>
                    <p className="muted" style={{ margin: "12px 0 17px" }}>
                      Esta acción elimina tu cuenta y sus datos asociados.
                      Exporta antes la información que quieras conservar.
                    </p>
                    <button
                      className="button button-danger"
                      onClick={() => open("delete-account")}
                    >
                      Solicitar eliminación
                    </button>
                  </section>
                </div>
              </div>
            </>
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
                        color={n.read_at ? "#7e8d72" : "#b7f34b"}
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
                ) : (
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
      {!embedded && <nav className="mobile-workspace-nav" aria-label="Navegación móvil">
        {fieldSections
          .filter((m) =>
            ["home", "crops", "tasks", "reports", "profile"].includes(m.id),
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
        >
          {failure && <ErrorNotice message={failure} />}
          {modal.type === "crop" && (
            <form className="form-stack" onSubmit={submitCrop}>
              {types.error && <ErrorNotice message={types.error} />}
              {modal.row ? (
                <div className="field">
                  Tipo de cultivo
                  <span
                    className="badge badge-lime"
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
              <Input
                label="Localidad"
                name="location_label"
                value={modal.row?.location_label}
                placeholder="Distrito, provincia o referencia"
              />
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
              <div className="field-inline">
                <Input
                  label="Latitud (opcional)"
                  name="latitude"
                  type="number"
                  min={-90}
                  max={90}
                  step="any"
                  value={modal.row?.latitude}
                />
                <Input
                  label="Longitud (opcional)"
                  name="longitude"
                  type="number"
                  min={-180}
                  max={180}
                  step="any"
                  value={modal.row?.longitude}
                />
              </div>
              <p className="notice-small">
                Si aún no conoces un dato, puedes completarlo después. Las
                coordenadas permiten consultar el clima de la parcela.
              </p>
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
                value={localToday()}
                max={localToday()}
                required
              />
              <Select
                label="Resultado de la labor"
                name="status"
                options={options(["completed", "partial", "skipped"])}
              />
              <Textarea
                label="Detalles y pendientes"
                name="notes"
                hint="Si fue parcial, indica qué parte quedó pendiente."
              />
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
                    className="button button-lime"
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
        </Modal>
      )}
    </>
  );
  return (
    <div className={embedded ? "workspace-main farmer-workspace" : "workspace farmer-workspace"}>
      {content}
    </div>
  );
}
function Heading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="kicker">
          <span />
          AGROCIC · MI CAMPO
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
        report: "Registra lo que observas",
        task: "Planifica una tarea",
        activity: "Registra lo realizado",
        plan: "Prepara tu plan",
        "report-detail": "Detalle del reporte",
        "plan-detail": "Tu plan de fertilización",
        archive: "Archivar cultivo",
        "delete-account": "Eliminar cuenta",
        weather: "Clima de la parcela",
        course: "Tu capacitación",
      } as Record<string, string>
    )[m.type] || "AgroCIC"
  );
}
function ReportDetail({
  report,
  onRequest,
  busy,
}: {
  report: Row;
  onRequest: () => void;
  busy: boolean;
}) {
  const guidance = useResource<Row>(`/reports/${report.id}/guidance`),
    reviews = useResource<Row[]>(`/reports/${report.id}/reviews`);
  return (
    <>
      <div className="detail-meta">
        <Badge value={report.status} />
        <span className="badge">{date(report.observed_at)}</span>
        <span className="badge">{label(report.kind)}</span>
      </div>
      <h3>{report.title}</h3>
      <p className="detail-notes">{report.notes || "No se añadieron notas."}</p>
      {report.photo_paths?.map((p: string) => (
        <SignedPhoto path={p} key={p} />
      ))}
      {guidance.error && <ErrorNotice message={guidance.error} />}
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
          {guidance.data.context?.length > 0 && (
            <details style={{ marginTop: 16 }}>
              <summary
                style={{
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                  color: "var(--lime)",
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
            className="button button-lime"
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
        <CloudSun size={39} color="#b7f34b" />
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
function CourseDetail({
  courseId,
  onComplete,
}: {
  courseId: string;
  onComplete: () => void;
}) {
  const { post } = useApi();
  const course = useResource<Row>(`/learning/courses/${courseId}`),
    progress = useResource<Row[]>("/learning/progress");
  const [lesson, setLesson] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [completed, setCompleted] = useState<string[]>([]);
  if (course.loading) return <Loading />;
  if (course.error) return <ErrorNotice message={course.error} />;
  const lessons = course.data?.lessons || [],
    current = lessons[lesson];
  return (
    <>
      {course.data?.image && (
        <img
          className="course-image"
          src={"/images/" + course.data.image}
          alt={course.data.title}
        />
      )}
      <h3>{course.data?.title}</h3>
      {!current ? (
        <Empty
          title="Contenido en preparación."
          description="Las lecciones publicadas aparecerán aquí."
        />
      ) : (
        <>
          <div className="tabs" style={{ marginTop: 20 }}>
            {lessons.map((l: Row, i: number) => (
              <button
                className={lesson === i ? "active" : ""}
                key={l.id}
                onClick={() => setLesson(i)}
              >
                Lección {i + 1}
              </button>
            ))}
          </div>
          <h3>{current.title}</h3>
          <div className="lesson-content">
            {typeof current.body === "string"
              ? current.body
              : JSON.stringify(current.body, null, 2)}
          </div>
          {error && <ErrorNotice message={error} />}
          {completed.includes(current.id) ||
          progress.data?.some((p) => p.lesson_id === current.id) ? (
            <div className="alert alert-success">
              <CheckCircle2 size={18} />
              Lección completada.
            </div>
          ) : (
            <button
              className="button button-lime"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await post(`/learning/lessons/${current.id}/complete`);
                  setCompleted((c) => [...c, current.id]);
                  onComplete();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Guardando…" : "Marcar como vista"} <Check size={16} />
            </button>
          )}
          {lesson < lessons.length - 1 && (
            <button
              style={{ marginLeft: 10 }}
              className="button button-outline"
              onClick={() => setLesson((v) => v + 1)}
            >
              Siguiente <ChevronRight size={16} />
            </button>
          )}
          <p className="notice-small">
            Tu avance de aprendizaje es independiente de las labores registradas
            en el campo.
          </p>
        </>
      )}
    </>
  );
}
