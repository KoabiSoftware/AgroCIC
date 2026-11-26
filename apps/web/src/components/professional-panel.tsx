"use client";
import { useState, useEffect, useCallback, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  Leaf,
  Users,
  UserRoundCheck,
  BookOpen,
  SlidersHorizontal,
  LogOut,
  Plus,
  CheckCircle2,
  ChevronRight,
  ArrowUpRight,
  ShieldCheck,
  Pencil,
  Trash2,
  Camera,
  FileText,
  Check,
} from "lucide-react";
import { Brand } from "./brand";
import { useAuth, useApi } from "./auth-provider";
import Workspace, { fieldSections } from "./workspace";
import { SetupNotice } from "./auth-form";
import { Row, Crop, CropType, date, label } from "@/lib/types";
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
  FormActions,
  WorkspaceModules,
  type WorkspaceModule,
} from "./workspace-ui";

const entries = [
  { id: "reports", title: "Revisar reportes", icon: ClipboardList },
  { id: "plans", title: "Planes de manejo", icon: Leaf },
  {
    id: "assignments",
    title: "Asignaciones",
    icon: UserRoundCheck,
    admin: true,
  },
  { id: "users", title: "Usuarios y roles", icon: Users, admin: true },
  { id: "catalog", title: "Tipos de cultivo", icon: Leaf, admin: true },
  { id: "courses", title: "Capacitaciones", icon: BookOpen, admin: true },
  {
    id: "rules",
    title: "Guías agronómicas",
    icon: SlidersHorizontal,
    admin: true,
  },
];
type Edit = { kind: string; row?: Row };
export default function ProfessionalPanel({ initialModule = "manage" }: { initialModule?: WorkspaceModule }) {
  const { scope, profile } = useAuth();
  if (initialModule === "field" && (!profile || profile.role === "farmer")) return <Workspace />;
  return <ProfessionalPanelSession key={scope.epoch} initialModule={initialModule} />;
}
function ProfessionalPanelSession({ initialModule }: { initialModule: WorkspaceModule }) {
  const [module, setModule] = useState(initialModule);
  const [fieldView, setFieldView] = useState("home");
  const { api, post, patch } = useApi();
  const auth = useAuth(),
    router = useRouter();
  const [view, setView] = useState("reports"),
    [revision, setRevision] = useState(0),
    [edit, setEdit] = useState<Edit | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const authorized =
      !!auth.session && !!auth.profile && auth.profile.role !== "farmer",
    admin = auth.profile?.role === "admin";
  const managing = authorized && module === "manage";
  const reports = useResource<Row[]>(
      managing ? "/agronomy/reports" : null,
      revision,
    ),
    plans = useResource<Row[]>(managing ? "/agronomy/plans" : null, revision),
    users = useResource<Row[]>(
      managing && admin ? "/admin/users" : null,
      revision,
    ),
    crops = useResource<Crop[]>(
      managing && admin ? "/crops" : null,
      revision,
    ),
    types = useResource<CropType[]>(
      managing ? (admin ? "/admin/crop-types" : "/catalog/crop-types") : null,
      revision,
    ),
    assignments = useResource<Row[]>(
      managing && admin ? "/admin/assignments" : null,
      revision,
    ),
    courses = useResource<Row[]>(
      managing && admin ? "/admin/courses" : null,
      revision,
    ),
    rules = useResource<Row[]>(
      managing && admin ? "/admin/rules" : null,
      revision,
    );
  const close = useCallback(() => setEdit(null), []);
  const reload = () => setRevision((v) => v + 1);
  const open = (kind: string, row?: Row) => {
    setError("");
    setEdit({ kind, row });
  };
  useEffect(() => {
    if (!auth.loading && auth.configured && !auth.session)
      router.replace("/auth/ingresar?next=/panel");
  }, [auth.loading, auth.configured, auth.session, router]);
  if (!auth.configured) return <SetupNotice />;
  if (auth.loading || !auth.session)
    return (
      <div className="loading-page">
        <Loading />
      </div>
    );
  if (!auth.profile)
    return (
      <div className="setup-page">
        <div className="setup-card">
          <Brand dark />
          {auth.error ? (
            <>
              <h1>No pudimos cargar tu perfil.</h1>
              <ErrorNotice message={auth.error} onRetry={auth.refreshProfile} />
              <Link href="/app" className="button button-outline">
                Ir a mi espacio
              </Link>
            </>
          ) : (
            <Loading />
          )}
        </div>
      </div>
    );
  if (!authorized)
    return (
      <div className="setup-page">
        <div className="setup-card">
          <Brand dark />
          <h1>Tu espacio está en el campo.</h1>
          <p>
            El panel profesional está disponible para agrónomos y
            administradores autorizados. Tu cuenta de agricultor conserva todas
            sus herramientas en Mi campo.
          </p>
          <Link href="/app" className="button button-lime">
            Ir a mis cultivos <ArrowUpRight size={17} />
          </Link>
        </div>
      </div>
    );
  async function action(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      close();
      reload();
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await auth.signOut();
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const resource = (
    {
      reports,
      plans,
      users,
      catalog: types,
      assignments,
      courses,
      rules,
    } as Record<string, typeof reports>
  )[view];
  const cropTitle = (id: string) => {
    const crop = crops.data?.find((c) => c.id === id);
    return crop ? `${crop.crop_type?.name || "Cultivo"} · ${crop.name}` : id;
  };
  const userTitle = (id: string) =>
    users.data?.find((u) => u.id === id)?.full_name || id;
  const currentMenu = entries.find((e) => e.id === view)!;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit) return;
    const d = new FormData(e.currentTarget);
    if (edit.kind === "report")
      return action(
        () =>
          post(`/agronomy/reports/${edit.row!.id}/reviews`, {
            summary: d.get("summary"),
            recommendations: String(d.get("recommendations") || "")
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean),
          }),
        "Revisión guardada. El agricultor puede consultar tu respuesta.",
      );
    if (edit.kind === "plan")
      return action(
        () =>
          post(`/agronomy/plans/${edit.row!.id}/review`, {
            status: d.get("status"),
            notes: d.get("notes"),
          }),
        "Revisión del plan guardada.",
      );
    if (edit.kind === "assignment")
      return action(
        () =>
          post("/admin/assignments", {
            crop_id: d.get("crop_id"),
            agronomist_id: d.get("agronomist_id"),
          }),
        "Cultivo asignado al agrónomo.",
      );
    if (edit.kind === "role")
      return action(
        () =>
          patch(`/admin/users/${edit.row!.id}/role`, { role: d.get("role") }),
        "Rol actualizado.",
      );
    if (edit.kind === "catalog") {
      const body = {
        name: d.get("name"),
        slug: d.get("slug"),
        image: d.get("image"),
        active: d.has("active"),
      };
      return action(
        () =>
          edit.row
            ? patch(`/admin/crop-types/${edit.row.id}`, body)
            : post("/admin/crop-types", body),
        "Catálogo actualizado.",
      );
    }
    if (edit.kind === "course") {
      const body = {
        title: d.get("title"),
        slug: d.get("slug"),
        description: d.get("description"),
        image: d.get("image"),
        published: d.has("published"),
      };
      return action(
        () =>
          edit.row
            ? patch(`/admin/courses/${edit.row.id}`, body)
            : post("/admin/courses", body),
        "Capacitación guardada.",
      );
    }
    if (edit.kind === "lesson") {
      const body = {
        course_id: edit.row!.course_id,
        title: d.get("title"),
        body: d.get("body"),
        position: Number(d.get("position")),
      };
      return action(
        () =>
          edit.row?.id
            ? patch(`/admin/lessons/${edit.row.id}`, body)
            : post("/admin/lessons", body),
        "Lección guardada.",
      );
    }
    if (edit.kind === "rule") {
      const body = {
        slug: d.get("slug"),
        title: d.get("title"),
        body: d.get("body"),
        crop_type_id: d.get("crop_type_id") || null,
        active: d.has("active"),
      };
      return action(
        () =>
          edit.row
            ? patch(`/admin/rules/${edit.row.id}`, body)
            : post("/admin/rules", body),
        "Guía agronómica guardada.",
      );
    }
  }
  const sections =
    entries
      .filter((m) => !m.admin || admin)
      .map((m) => (
        <button
          className={module === "manage" && view === m.id ? "active" : ""}
          aria-current={module === "manage" && view === m.id ? "true" : undefined}
          key={m.id}
          onClick={() => {
            setView(m.id);
            setModule("manage");
          }}
        >
          <m.icon />
          {m.title}
        </button>
      ));
  const fieldNavigation = fieldSections.map((section) => (
    <button
      key={section.id}
      type="button"
      className={module === "field" && fieldView === section.id ? "active" : ""}
      aria-current={module === "field" && fieldView === section.id ? "true" : undefined}
      onClick={() => {
        setFieldView(section.id);
        setModule("field");
      }}
    >
      <section.icon />
      {section.title}
    </button>
  ));
  return (
    <div className="workspace panel-layout">
      <aside className="workspace-sidebar">
        <Brand dark />
        <WorkspaceModules active={module} field={fieldNavigation} manage={sections} />
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar">
              {auth.profile.full_name
                ?.split(" ")
                .map((s) => s[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{auth.profile.full_name}</strong>
              <small>{label(auth.profile.role)}</small>
            </div>
          </div>
          <button onClick={logout}>
            <LogOut size={16} />
            Cerrar sesión
          </button>
        </div>
      </aside>
      <details className="mobile-module-menu">
        <summary>Módulos</summary>
        <WorkspaceModules active={module} field={fieldNavigation} manage={sections} />
      </details>
      {module === "field" ? (
        <Workspace embedded={{ view: fieldView, onViewChange: setFieldView }} />
      ) : (
      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <span className="breadcrumb">
              Gestionar / {currentMenu.title}
            </span>
          </div>
          <div>
            <span className="badge badge-lime">
              <ShieldCheck size={12} />
              {label(auth.profile.role)}
            </span>
          </div>
        </header>
        <div className="workspace-body">
          <div className="page-heading">
            <div>
              <div className="kicker">
                <span />
                CONOCIMIENTO Y ACOMPAÑAMIENTO
              </div>
              <h1>{currentMenu.title}</h1>
              <p>
                {view === "reports"
                  ? "Cada observación merece contexto y una respuesta clara."
                  : view === "plans"
                    ? "Revisa los datos disponibles antes de aprobar un plan."
                    : view === "assignments"
                      ? "Define quién acompaña cada cultivo."
                      : view === "users"
                        ? "Los permisos se asignan de forma explícita y se validan en el servidor."
                        : view === "catalog"
                          ? "Amplía las especies disponibles en la plataforma."
                          : view === "courses"
                            ? "Publica contenidos útiles para el trabajo en el campo."
                            : "Mantén orientaciones documentadas y aplicables al contexto del cultivo."}
              </p>
            </div>
            {admin &&
              ["assignments", "catalog", "courses", "rules"].includes(view) && (
                <button
                  className="button button-lime"
                  onClick={() =>
                    open(
                      (
                        {
                          assignments: "assignment",
                          catalog: "catalog",
                          courses: "course",
                          rules: "rule",
                        } as Record<string, string>
                      )[view],
                    )
                  }
                >
                  <Plus size={16} />
                  {view === "assignments" ? "Asignar cultivo" : "Agregar"}
                </button>
              )}
          </div>
          {notice && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span style={{ flex: 1 }}>{notice}</span>
              <button aria-label="Cerrar mensaje" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          {error && !edit && <ErrorNotice message={error} />}
          {resource?.error && (
            <ErrorNotice message={resource.error} onRetry={reload} />
          )}
          {resource?.loading ? (
            <Loading />
          ) : (
            <>
              {view === "reports" && (
                <section className="card">
                  <div className="card-header">
                    <h2>Reportes disponibles para revisión</h2>
                    <span className="badge">
                      {reports.data?.length || 0} reportes
                    </span>
                  </div>
                  {reports.data?.length ? (
                    <div className="list-stack">
                      {reports.data.map((r) => (
                        <button
                          className="list-row"
                          key={r.id}
                          onClick={() => open("report", r)}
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
                              {r.crop?.name ||
                                r.crops?.name ||
                                cropTitle(r.crop_id)}{" "}
                              · {date(r.observed_at)}
                            </small>
                          </span>
                          <Badge value={r.status} />
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      title="No hay reportes pendientes."
                      description="Las solicitudes de los cultivos asignados aparecerán aquí. El administrador puede gestionar esas asignaciones."
                    />
                  )}
                </section>
              )}
              {view === "plans" && (
                <section className="card">
                  <div className="card-header">
                    <h2>Planes para acompañar</h2>
                    <span className="badge">
                      {plans.data?.length || 0} planes
                    </span>
                  </div>
                  {plans.data?.length ? (
                    <div className="list-stack">
                      {plans.data.map((p) => (
                        <button
                          className="list-row"
                          key={p.id}
                          onClick={() => open("plan", p)}
                        >
                          <span className="list-icon">
                            <Leaf size={20} />
                          </span>
                          <span className="list-copy">
                            <strong>
                              {p.details?.goal ||
                                p.details?.objective ||
                                "Plan de fertilización"}
                            </strong>
                            <small>
                              {p.crop?.name ||
                                p.crops?.name ||
                                cropTitle(p.crop_id)}{" "}
                              · {date(p.created_at)}
                            </small>
                          </span>
                          <Badge value={p.status} />
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      title="No hay planes por revisar."
                      description="Las solicitudes de revisión de tus cultivos asignados aparecerán en este espacio."
                    />
                  )}
                </section>
              )}
              {view === "users" && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>PERSONA</th>
                        <th>ROL</th>
                        <th>CUENTA</th>
                        <th>ACCIÓN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.data?.map((u) => (
                        <tr key={u.id}>
                          <td>
                            {u.full_name || "Sin nombre"}
                            <small>{u.phone || "Sin teléfono"}</small>
                          </td>
                          <td>
                            <span className="badge">{label(u.role)}</span>
                          </td>
                          <td>
                            {date(u.created_at)}
                            <small>{u.id}</small>
                          </td>
                          <td>
                            <button
                              className="button button-outline"
                              onClick={() => open("role", u)}
                            >
                              Cambiar rol
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!users.data?.length && (
                    <Empty
                      title="Sin usuarios disponibles."
                      description="Las cuentas registradas aparecerán aquí."
                    />
                  )}
                </div>
              )}
              {view === "assignments" && (
                <section className="card">
                  <div className="card-header">
                    <h2>Acompañamientos activos</h2>
                    <span className="badge">
                      {assignments.data?.length || 0}
                    </span>
                  </div>
                  {assignments.data?.length ? (
                    <div className="list-stack">
                      {assignments.data.map((a) => (
                        <div className="list-row" key={a.id}>
                          <span className="list-icon">
                            <UserRoundCheck size={20} />
                          </span>
                          <div className="list-copy">
                            <strong>
                              {a.crop?.name ||
                                a.crops?.name ||
                                cropTitle(a.crop_id)}
                            </strong>
                            <small>
                              {a.agronomist?.full_name ||
                                a.profiles?.full_name ||
                                userTitle(a.agronomist_id)}
                            </small>
                          </div>
                          <button
                            className="icon-button"
                            aria-label="Revocar asignación"
                            onClick={() => open("revoke", a)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      title="Todavía no hay asignaciones."
                      description="Asigna un agrónomo a un cultivo para que pueda revisar sus reportes y planes."
                    />
                  )}
                </section>
              )}
              {view === "catalog" && (
                <div className="data-grid">
                  {types.data?.map((t) => (
                    <article className="card course-card" key={t.id}>
                      <img
                        className="course-image"
                        src={"/images/" + (t.image || "hero-farm.webp")}
                        alt={t.name}
                      />
                      <div className="row-between">
                        <h3>{t.name}</h3>
                        <span
                          className={"badge " + (t.active ? "badge-lime" : "")}
                        >
                          {t.active ? "Activo" : "Inactivo"}
                        </span>
                      </div>
                      <p>Identificador: {t.slug}</p>
                      <button
                        className="button button-outline"
                        onClick={() => open("catalog", t)}
                      >
                        <Pencil size={14} />
                        Editar tipo de cultivo
                      </button>
                    </article>
                  ))}
                </div>
              )}
              {view === "courses" && (
                <div className="data-grid">
                  {courses.data?.map((c) => (
                    <article className="card course-card" key={c.id}>
                      <img
                        className="course-image"
                        src={"/images/" + (c.image || "farmer.webp")}
                        alt={c.title}
                      />
                      <span
                        className={"badge " + (c.published ? "badge-lime" : "")}
                        style={{ alignSelf: "flex-start", marginBottom: 13 }}
                      >
                        {c.published ? "Publicado" : "Borrador"}
                      </span>
                      <h3>{c.title}</h3>
                      <p>{c.description}</p>
                      <div style={{ display: "flex", gap: 9 }}>
                        <button
                          className="button button-outline"
                          onClick={() => open("course", c)}
                        >
                          <Pencil size={14} />
                          Editar
                        </button>
                        <button
                          className="button button-lime"
                          onClick={() => open("lessons", c)}
                        >
                          Lecciones <ChevronRight size={14} />
                        </button>
                      </div>
                    </article>
                  ))}
                  {!courses.data?.length && (
                    <div className="card all-width">
                      <Empty
                        title="El aprendizaje comienza con una buena guía."
                        description="Crea una capacitación y añade sus lecciones antes de publicarla."
                      />
                    </div>
                  )}
                </div>
              )}
              {view === "rules" && (
                <section className="card">
                  <div className="card-header">
                    <h2>Guías de orientación</h2>
                    <span className="badge">Contenido profesional</span>
                  </div>
                  {rules.data?.length ? (
                    <div className="list-stack">
                      {rules.data.map((r) => (
                        <button
                          className="list-row"
                          key={r.id}
                          onClick={() => open("rule", r)}
                        >
                          <span className="list-icon">
                            <BookOpen size={19} />
                          </span>
                          <span className="list-copy">
                            <strong>{r.title}</strong>
                            <small>
                              {r.crop_type_id
                                ? types.data?.find(
                                    (t) => t.id === r.crop_type_id,
                                  )?.name || "Cultivo específico"
                                : "Todos los cultivos"}{" "}
                              · Versión {r.version || 1}
                            </small>
                          </span>
                          <span
                            className={
                              "badge " + (r.active ? "badge-lime" : "")
                            }
                          >
                            {r.active ? "Activa" : "Inactiva"}
                          </span>
                          <Pencil size={15} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      title="Las guías se gestionan aquí."
                      description="Publica orientaciones sobre observación, registro y seguimiento basadas en el contexto del cultivo."
                    />
                  )}
                  <p className="notice-small">
                    Estas guías son contenido de orientación. No activan
                    cálculos de dosis ni diagnósticos automáticos.
                  </p>
                </section>
              )}
            </>
          )}
        </div>
      </main>
      )}
      {module === "manage" && edit && (
        <Modal
          title={
            (
              {
                report: "Revisión agronómica",
                plan: "Revisar plan de manejo",
                assignment: "Asignar acompañamiento",
                role: "Permisos de la cuenta",
                catalog: edit.row
                  ? "Editar tipo de cultivo"
                  : "Nuevo tipo de cultivo",
                course: edit.row ? "Editar capacitación" : "Nueva capacitación",
                lessons: "Lecciones de la capacitación",
                lesson: edit.row?.id ? "Editar lección" : "Agregar lección",
                rule: edit.row
                  ? "Editar guía agronómica"
                  : "Nueva guía agronómica",
                revoke: "Revocar asignación",
              } as Record<string, string>
            )[edit.kind]
          }
          subtitle={edit.kind === "role" ? edit.row?.full_name : undefined}
          onClose={close}
        >
          {error && <ErrorNotice message={error} />}
          {edit.kind === "report" && edit.row && (
            <>
              <div className="detail-meta">
                <Badge value={edit.row.status} />
                <span className="badge">{date(edit.row.observed_at)}</span>
                <span className="badge">
                  Atención: {label(edit.row.severity)}
                </span>
              </div>
              <h3>{edit.row.title}</h3>
              <p className="detail-notes">
                {edit.row.notes || "Sin notas adicionales."}
              </p>
              {edit.row.details?.condition && (
                <p className="detail-notes">
                  Condición registrada: {edit.row.details.condition}
                </p>
              )}
              {edit.row.photo_paths?.map((p: string) => (
                <ReviewPhoto path={p} key={p} />
              ))}
              <ReviewHistory reportId={edit.row.id} />
              <div className="modal-divider" />
              {["review_requested", "in_review"].includes(edit.row.status) ? (
                <form className="form-stack" onSubmit={save}>
                  <Textarea
                    label="Resumen de tu revisión"
                    name="summary"
                    required
                    hint="Explica qué se puede concluir con la información disponible y qué sigue pendiente."
                  />
                  <Textarea
                    label="Próximos pasos"
                    name="recommendations"
                    required
                    hint="Escribe una recomendación por línea. Incluye el contexto y los límites de la revisión."
                  />
                  <FormActions
                    busy={busy}
                    onClose={close}
                    label="Guardar revisión"
                  />
                </form>
              ) : (
                <p className="notice-small">
                  Este reporte no está pendiente de revisión. Su estado actual
                  es {label(edit.row.status).toLowerCase()}.
                </p>
              )}
            </>
          )}
          {edit.kind === "plan" && edit.row && (
            <>
              <div className="detail-meta">
                <Badge value={edit.row.status} />
                <span className="badge">{date(edit.row.created_at)}</span>
              </div>
              <h3>
                {edit.row.details?.goal ||
                  edit.row.details?.objective ||
                  "Plan de fertilización"}
              </h3>
              <p className="detail-notes">
                {edit.row.notes || "Sin notas adicionales."}
              </p>
              <div className="guidance-box">
                <h3>Contexto declarado</h3>
                <p>Etapa: {label(edit.row.details?.stage || "unknown")}</p>
                <p>
                  Superficie: {edit.row.details?.area_ha || "Por confirmar"} ha
                </p>
                <p>
                  Última aplicación: {date(edit.row.details?.last_application)}
                </p>
              </div>
              {edit.row.soil_analysis_path && (
                <ReviewDocument path={edit.row.soil_analysis_path} />
              )}
              {edit.row.review_notes && (
                <div className="review-card">
                  <h4>Revisión anterior</h4>
                  <p>{edit.row.review_notes}</p>
                </div>
              )}
              <div className="modal-divider" />
              {edit.row.status === "review_requested" ? (
                <form className="form-stack" onSubmit={save}>
                  <Select
                    label="Resultado de la revisión"
                    name="status"
                    options={options(["changes_requested", "approved"])}
                  />
                  <Textarea
                    label="Observaciones y condiciones del plan"
                    name="notes"
                    required
                    hint="Solicita los datos necesarios o documenta claramente las condiciones de la aprobación."
                  />
                  <FormActions
                    busy={busy}
                    onClose={close}
                    label="Guardar revisión"
                  />
                </form>
              ) : (
                <p className="notice-small">
                  Sólo los planes con revisión solicitada pueden pasar a
                  aprobación o a cambios solicitados.
                </p>
              )}
            </>
          )}
          {edit.kind === "assignment" && (
            <form className="form-stack" onSubmit={save}>
              {crops.error && <ErrorNotice message={crops.error} />}
              {users.error && <ErrorNotice message={users.error} />}
              <Select
                label="Cultivo"
                name="crop_id"
                options={(crops.data || []).map((c) => ({
                  value: c.id,
                  label: `${c.crop_type?.name || "Cultivo"} · ${c.name}`,
                }))}
              />
              <Select
                label="Agrónomo"
                name="agronomist_id"
                options={(users.data || [])
                  .filter((u) => u.role === "agronomist")
                  .map((u) => ({ value: u.id, label: u.full_name || u.id }))}
              />
              <p className="notice-small">
                El agrónomo tendrá acceso al contexto y los reportes de este
                cultivo. Puedes revocar la asignación después.
              </p>
              {!users.data?.some((u) => u.role === "agronomist") && (
                <p className="alert alert-info">
                  Primero asigna el rol Agrónomo a una cuenta desde Usuarios y
                  roles.
                </p>
              )}
              <FormActions
                busy={
                  busy ||
                  !crops.data?.length ||
                  !users.data?.some((u) => u.role === "agronomist")
                }
                onClose={close}
                label="Asignar cultivo"
              />
            </form>
          )}
          {edit.kind === "revoke" && edit.row && (
            <>
              <p className="detail-notes">
                El agrónomo dejará de tener acceso al cultivo mediante esta
                asignación. Las revisiones ya registradas se conservarán.
              </p>
              <div className="modal-actions">
                <button className="button button-outline" onClick={close}>
                  Cancelar
                </button>
                <button
                  className="button button-danger"
                  disabled={busy}
                  onClick={() =>
                    action(
                      () =>
                        api(`/admin/assignments/${edit.row!.id}`, {
                          method: "DELETE",
                        }),
                      "Asignación revocada.",
                    )
                  }
                >
                  Revocar acceso
                </button>
              </div>
            </>
          )}
          {edit.kind === "role" && edit.row && (
            <form className="form-stack" onSubmit={save}>
              <Select
                label="Rol de la persona"
                name="role"
                options={options(["farmer", "agronomist", "admin"])}
                value={edit.row.role}
              />
              <p className="notice-small">
                Un administrador puede gestionar personas, contenidos y
                asignaciones. Un agrónomo sólo revisa los cultivos que tiene
                asignados. Revisa el permiso antes de confirmarlo.
              </p>
              <FormActions
                busy={busy}
                onClose={close}
                label="Confirmar cambio"
              />
            </form>
          )}
          {edit.kind === "catalog" && (
            <form className="form-stack" onSubmit={save}>
              <Input
                label="Nombre del cultivo"
                name="name"
                value={edit.row?.name}
                required
              />
              <Input
                label="Identificador sin espacios"
                name="slug"
                value={edit.row?.slug}
                required
                hint="Ej. arroz. Usa letras minúsculas, números y guiones."
              />
              <Select
                label="Imagen del catálogo"
                name="image"
                value={edit.row?.image || "hero-farm.webp"}
                options={imageOptions}
              />
              <label className="check-label">
                <input
                  name="active"
                  type="checkbox"
                  defaultChecked={edit.row?.active !== false}
                />
                Disponible para registrar nuevos cultivos
              </label>
              <FormActions busy={busy} onClose={close} />
            </form>
          )}
          {edit.kind === "course" && (
            <form className="form-stack" onSubmit={save}>
              <Input
                label="Título"
                name="title"
                value={edit.row?.title}
                required
              />
              <Input
                label="Identificador"
                name="slug"
                value={edit.row?.slug}
                required
                hint="Ej. observar-las-hojas"
              />
              <Textarea
                label="Descripción"
                name="description"
                value={edit.row?.description}
                required
              />
              <Select
                label="Fotografía de portada"
                name="image"
                value={edit.row?.image || "farmer.webp"}
                options={imageOptions}
              />
              <label className="check-label">
                <input
                  type="checkbox"
                  name="published"
                  defaultChecked={edit.row?.published || false}
                />
                Publicar para los agricultores
              </label>
              <p className="notice-small">
                Después de guardar, abre Lecciones para crear el contenido de la
                capacitación.
              </p>
              <FormActions busy={busy} onClose={close} />
            </form>
          )}
          {edit.kind === "lessons" && edit.row && (
            <>
              <h3>{edit.row.title}</h3>
              <div className="list-stack" style={{ marginTop: 20 }}>
                {(edit.row.lessons || [])
                  .sort((a: Row, b: Row) => a.position - b.position)
                  .map((l: Row) => (
                    <button
                      className="list-row"
                      key={l.id}
                      onClick={() =>
                        open("lesson", { ...l, course_id: edit.row!.id })
                      }
                    >
                      <span className="badge">{l.position}</span>
                      <span className="list-copy">
                        <strong>{l.title}</strong>
                      </span>
                      <Pencil size={15} />
                    </button>
                  ))}
              </div>
              {!edit.row.lessons?.length && (
                <Empty
                  title="Añade la primera lección."
                  description="Divide el contenido en pasos breves y fáciles de consultar."
                />
              )}
              <div className="modal-actions">
                <button
                  className="button button-lime"
                  onClick={() =>
                    open("lesson", {
                      course_id: edit.row!.id,
                      position: (edit.row!.lessons?.length || 0) + 1,
                    })
                  }
                >
                  <Plus size={15} />
                  Agregar lección
                </button>
              </div>
            </>
          )}
          {edit.kind === "lesson" && (
            <form className="form-stack" onSubmit={save}>
              <Input
                label="Título de la lección"
                name="title"
                value={edit.row?.title}
                required
              />
              <Input
                label="Posición en el curso"
                name="position"
                type="number"
                value={edit.row?.position || 1}
                min={1}
                max={200}
                required
              />
              <Textarea
                label="Contenido"
                name="body"
                value={edit.row?.body}
                required
                hint="Usa párrafos claros. El contenido se muestra como texto seguro, sin ejecutar HTML."
              />
              <FormActions busy={busy} onClose={close} />
            </form>
          )}
          {edit.kind === "rule" && (
            <form className="form-stack" onSubmit={save}>
              <Input
                label="Título de la guía"
                name="title"
                value={edit.row?.title}
                required
              />
              <Input
                label="Identificador"
                name="slug"
                value={edit.row?.slug}
                required
              />
              <Select
                label="Cultivo al que aplica"
                name="crop_type_id"
                required={false}
                value={edit.row?.crop_type_id || ""}
                options={[
                  { value: "", label: "Todos los cultivos" },
                  ...(types.data || []).map((t) => ({
                    value: t.id,
                    label: t.name,
                  })),
                ]}
              />
              <Textarea
                label="Orientación agronómica"
                name="body"
                value={edit.row?.body}
                required
                hint="Documenta el contexto de aplicación y los límites de esta orientación."
              />
              <label className="check-label">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={edit.row?.active !== false}
                />
                Guía activa
              </label>
              <FormActions busy={busy} onClose={close} />
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
const imageOptions = [
  { value: "hero-farm.webp", label: "Paisaje agrícola" },
  { value: "cacao.webp", label: "Cacao" },
  { value: "cafe.webp", label: "Café" },
  { value: "maiz.webp", label: "Maíz" },
  { value: "farmer.webp", label: "Agricultor en el campo" },
  { value: "soil.webp", label: "Suelo" },
  { value: "leaf-report.webp", label: "Observación de hojas" },
  { value: "tools.webp", label: "Herramientas" },
];
function ReviewPhoto({ path }: { path: string }) {
  const file = useResource<Row>(
    "/uploads/url?path=" + encodeURIComponent(path),
  );
  return file.error ? (
    <ErrorNotice message={file.error} />
  ) : file.data?.signed_url ? (
    <img
      className="detail-photo"
      src={file.data.signed_url}
      alt="Fotografía proporcionada por el agricultor"
    />
  ) : (
    <Loading />
  );
}
function ReviewDocument({ path }: { path: string }) {
  const file = useResource<Row>(
    "/uploads/url?path=" + encodeURIComponent(path),
  );
  return file.error ? (
    <ErrorNotice message={file.error} />
  ) : file.data?.signed_url ? (
    <a
      href={file.data.signed_url}
      target="_blank"
      rel="noopener noreferrer"
      className="button button-outline"
      style={{ marginTop: 20 }}
    >
      <FileText size={15} />
      Consultar análisis <ArrowUpRight size={14} />
    </a>
  ) : null;
}

function ReviewHistory({ reportId }: { reportId: string }) {
  const result = useResource<Row[]>(`/reports/${reportId}/reviews`);
  if (result.error) return <ErrorNotice message={result.error} />;
  return (
    <>
      {result.data?.map((review) => (
        <article className="review-card" key={review.id}>
          <h4>Revisión registrada · {date(review.created_at)}</h4>
          <p>{review.summary}</p>
          <ul>
            {(review.recommendations || []).map((item: string) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>
      ))}
    </>
  );
}
