"use client";
import "./farmer-workspace.css";
import { useState, useEffect, useCallback, useRef, FormEvent } from "react";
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
  History,
  Trash2,
  House,
  UserRound,
} from "lucide-react";
import { Brand } from "./brand";
import { AppearanceButton } from "./appearance";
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
import { listPendingRecords, prepareOfflineShell, removePendingRecord, saveOfflineDownload, savePendingRecord, sendFieldRecord, type PendingFieldRecord } from "@/lib/farmer-offline";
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
  { id: "tasks", title: "Aplicar", icon: CalendarDays },
  { id: "crops", title: "Mis cultivos", icon: Leaf },
  { id: "reports", title: "Reportes", icon: ClipboardList },
  { id: "history", title: "Historial", icon: FileText },
  { id: "progress", title: "Progreso", icon: ChartNoAxesCombined },
  { id: "learning", title: "Aprender", icon: GraduationCap },
];
const farmerDestinations = [
  { id: "home", title: "Inicio", icon: House, views: ["home", "reports", "notifications"] },
  { id: "tasks", title: "Aplicar", icon: CalendarDays, views: ["tasks"] },
  { id: "progress", title: "Progreso", icon: ChartNoAxesCombined, views: ["progress", "history"] },
  { id: "profile", title: "Perfil", icon: UserRound, views: ["profile", "crops", "learning"] },
];
type ModalState = { type: string; row?: Row; kind?: string; recordId?: string; photoIds?: string[]; cameraPhoto?: File };
type WorkspaceProps = { initialSection?:string;accountPage?:boolean; embedded?: { view:string; onViewChange:(view:string)=>void; module:"field"|"manage" } };

export default function Workspace(props: WorkspaceProps) {
  const { scope } = useAuth();
  return <WorkspaceSession key={scope.epoch} {...props} />;
}
function WorkspaceSession({ embedded,accountPage,initialSection }: WorkspaceProps) {
  const client = useApi();
  const { api, post, patch, upload, exportCsv } = client;
  const auth = useAuth(),
    router = useRouter();
  const sidebar=useSidebar();
  const cameraInput = useRef<HTMLInputElement>(null);
  const [localView, setLocalView] = useState(initialSection === "profile" || fieldSections.some(item=>item.id===initialSection)?initialSection!:"home"),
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
  const [pendingRecords,setPendingRecords]=useState<PendingFieldRecord[]>([]);
  const [syncing,setSyncing]=useState(false);
  const [syncError,setSyncError]=useState("");
  const syncLock=useRef(false);
  const scope=auth.scope;
  const farmerAccount=auth.profile?.role==="farmer";
  const refreshPending=useCallback(async()=>{
    if(!farmerAccount||!scope.userId||!scope.isCurrent())return [];
    const records=(await listPendingRecords(scope.userId)).sort((a,b)=>a.createdAt-b.createdAt);
    if(scope.isCurrent())setPendingRecords(records);
    return records;
  },[farmerAccount,scope]);
  const syncField=useCallback(async()=>{
    if(!farmerAccount||!scope.isCurrent()||syncLock.current)return;
    syncLock.current=true;
    setSyncing(true);
    setSyncError("");
    try {
      const records=await refreshPending();
      if(!navigator.onLine)return;
      let sent=0;
      for(const record of records){
        if(!scope.isCurrent())return;
        await sendFieldRecord(client,record);
        await removePendingRecord(record);
        sent++;
      }
      if(sent&&scope.isCurrent())setRevision(value=>value+1);
    } catch(error) {
      if(scope.isCurrent())setSyncError(error instanceof Error?error.message:"No se pudieron sincronizar los registros.");
    } finally {
      await refreshPending().catch(()=>{});
      syncLock.current=false;
      if(scope.isCurrent())setSyncing(false);
    }
  },[client,farmerAccount,refreshPending,scope]);
  useEffect(()=>{
    if(!farmerAccount)return;
    const update=()=>{void syncField();};
    update();
    window.addEventListener("online",update);
    return ()=>window.removeEventListener("online",update);
  },[farmerAccount,syncField]);
  const [olderReports,setOlderReports]=useState<{cropId:string;rows:Row[];exhausted:boolean}>();
  const [loadingOlder,setLoadingOlder]=useState(false);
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
    auth.session && auth.profile && (auth.profile.role === "farmer" || ["progress","learning"].includes(view)) ? "/progress" : null,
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
  const open = (type: string, row?: Row, kind?: string, cameraPhoto?: File) => {
    setFailure("");
    setModal({ type, row, kind, cameraPhoto, recordId: ['activity','report','plan'].includes(type) ? createUuid() : undefined,
      photoIds: type === 'report' ? Array.from({length:3}, createUuid) : undefined });
  };
  useEffect(() => {
    if (!auth.loading && auth.configured && !auth.session)
      router.replace("/auth/ingresar");
  }, [auth.loading, auth.configured, auth.session, router]);
  useEffect(() => {
    if (crops.data?.length && !crops.data.some((c) => c.id === selectedId))
      setSelectedId(crops.data.find(crop=>crop.id===sessionStorage.getItem(`agrocic.active_crop.${auth.session?.user.id}`))?.id ?? crops.data[0].id);
    if (crops.data?.length === 0) setSelectedId("");
  }, [auth.session?.user.id,crops.data, selectedId]);
  async function action(
    fn: () => Promise<unknown>,
    message: string | (()=>string),
    close = true,
  ) {
    setBusy(true);
    setFailure("");
    try {
      await fn();
      reload();
      if (close) closeModal();
      setNotice(typeof message === "function" ? message() : message);
      return true;
    } catch (e) {
      if (modal?.type!=="free-plan"&&e instanceof ApiRequestError && e.status === 409 &&
          (e.code === "PARCEL_LIMIT_REACHED" || e.code === "PARCEL_LIMIT_PENDING")) {
        setParcelLimit(e.code);
      } else {
        setFailure((e as Error).message);
      }
      return false;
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
    sessionStorage.setItem(`agrocic.active_crop.${auth.session?.user.id}`,crop.id);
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
      view === "reports" ? [...new Map([...(olderReports?.cropId === activeCropId ? olderReports?.rows ?? [] : []),...(fullReports.data || [])].map(row=>[row.id,row])).values()].sort((a,b)=>String(b.observed_at).localeCompare(String(a.observed_at)) || String(b.id).localeCompare(String(a.id))) : summary.data?.reports || []
    ) as Row[],
    activities = (
      view === "history"
        ? fullActivities.data || []
        : summary.data?.activities || []
    ) as Row[];
  const pending = tasks.filter(
    (t) => !["completed", "skipped"].includes(t.status),
  );
  const latestPlan = plans.data?.slice().sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)))[0];
  const editablePlan = latestPlan && ["draft","changes_requested"].includes(latestPlan.status) ? latestPlan : undefined;
  const lastActivity = summary.data?.activities?.[0];
  const lastReport = summary.data?.reports?.[0];
  const lastRecord = [lastActivity?.performed_at,lastReport?.observed_at].filter(Boolean).sort().at(-1);
  const daysSinceRecord = lastRecord ? Math.max(0,Math.floor((Date.now()-new Date(lastRecord).getTime())/86400000)) : null;
  async function loadOlderReports() {
    const before=reports.at(-1)?.id;
    if(!selected || !before || loadingOlder) return;
    const cropId=selected.id;
    setLoadingOlder(true);
    try {
      const rows=await api<Row[]>(`/crops/${cropId}/reports?before=${encodeURIComponent(before)}`);
      setOlderReports(previous=>({cropId,rows:[...(previous?.cropId === cropId ? previous.rows : []),...rows],exhausted:rows.length<500}));
    } catch {setNotice("No se pudieron cargar las observaciones anteriores.");}
    finally {setLoadingOlder(false);}
  }
  const information = summary.data?.information;
  const incomplete = information?.missing || [];
  const cropLabel = selected
    ? `${selected.crop_type?.name || "Cultivo"} · ${selected.name}`
    : "Selecciona un cultivo";
  const userName =
    auth.profile?.full_name ||
    auth.session.user.user_metadata.full_name ||
    "Mi cuenta";
  async function saveCropPhoto(crop: Crop, file?: File) {
    if (!file || busy) return;
    await action(async () => {
      const photo = await upload(file, crop.id);
      await patch(`/crops/${crop.id}`, {photo_path: photo.path});
    }, "Foto de la parcela actualizada.", false);
  }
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
    if (!selected || !modal?.recordId || !scope.userId) return;
    const d = new FormData(e.currentTarget);
    const observedAt=new Date(`${d.get("observed_at")}-05:00`);
    if (!Number.isFinite(observedAt.getTime()) || observedAt.getTime()>Date.now()+300000) {
      setFailure("Indica la fecha y hora en que observaste la parcela.");
      return;
    }
    const files = [modal.cameraPhoto, ...d.getAll("photo") as File[]].filter((file): file is File => !!file?.size);
    if (files.length > 3 || files.some(file => file.size > 10 * 1024 * 1024)) {
      setFailure("Puedes adjuntar hasta tres fotos de 10 MB cada una.");
      return;
    }
    const kind = String(d.get("kind"));
    const details: Row = {};
    for (const field of ["soil_condition","rain","vigor","leaf_color","apparent_health","incident_type","incident_description","symptom"]) {
      if (d.get(field)) details[field] = d.get(field);
    }
    if (d.get("rain") === "yes") {
      const duration = d.get("rain_duration");
      if (duration === "more") details.rain_duration_over_minutes = 120;
      else details.rain_duration_minutes = Number(duration === "custom" ? d.get("rain_minutes") : duration);
    }
    if (kind === "visit") details.no_new_changes_observed = true;
    if (modal.row?.library_entry_id) details.library_entry_id = modal.row.library_entry_id;
    if (modal.row?.parent_report_id) {
      details.parent_report_id = modal.row.parent_report_id;
      details.location_match = d.get("location_match") || "unknown";
    }
    const record:PendingFieldRecord={id:modal.recordId,userId:scope.userId,cropId:selected.id,collection:"reports",createdAt:Date.now(),body:{
        id: modal.recordId,
        kind,
        title: String(d.get("title")).trim(),
        notes: d.get("notes") || "",
        severity: d.get("severity"),
        observed_at: observedAt.toISOString(),
        details,
        photo_paths: [],
      },photos:files.map((file,index)=>({file,id:modal.photoIds![index]}))};
    await saveField(record,"Observación guardada en el historial del cultivo.");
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
    if (!selected || !modal?.recordId || !scope.userId) return;
    const d = new FormData(e.currentTarget);
    const record:PendingFieldRecord={id:modal.recordId,userId:scope.userId,cropId:selected.id,collection:"activities",createdAt:Date.now(),body:{
          id: modal.recordId,
          ...(modal?.row?.id ? { task_id: modal.row.id } : {}),
          title: String(d.get("title")),
          category: modal?.row?.category ?? d.get("category"),
          status: d.get("status"),
          performed_at: new Date(`${d.get("performed_at")}T00:00:00`).toISOString(),
          notes: d.get("notes") || "",
          details: {
            ...(d.get("status") !== "skipped" && modal?.row?.completed_steps?.length ? {completed_steps:modal.row.completed_steps} : {}),
            ...(modal?.row?.library_entry_id ? {library_entry_id:modal.row.library_entry_id} : {}),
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
        }};
    await saveField(record,"Labor registrada. La agenda refleja lo que realizaste.");
  }

  async function saveField(record:PendingFieldRecord, message:string) {
    let savedOffline=false;
    await action(async()=>{
      if(farmerAccount&&!navigator.onLine){
        await savePendingRecord(record);
        await refreshPending();
        savedOffline=true;
      } else await sendFieldRecord(client,record);
    },()=>savedOffline ? "Guardado en este dispositivo. Se enviará al recuperar la conexión." : message);
  }

  async function downloadFieldData() {
    if(!selected||!scope.userId||!auth.profile)return;
    const userId=scope.userId;
    const cropPath=`/crops/${selected.id}`;
    const paths=["/crops?scope=own","/catalog/crop-types","/progress","/library?q=",...[
      "summary","agenda","plans","plan-versions","reports","activities",
    ].map(section=>`${cropPath}/${section}`)];
    let canReopen=false;
    await action(async()=>{
      if(!navigator.onLine)throw new Error("Conéctate para descargar los datos de tu parcela.");
      const data=await Promise.all(paths.map(path=>api(path)));
      if(!scope.isCurrent())return;
      await Promise.all([saveOfflineDownload(userId,"/me",auth.profile),...paths.map((path,index)=>saveOfflineDownload(userId,path,data[index]))]);
      canReopen=await prepareOfflineShell().catch(()=>false);
    },()=>canReopen?"Datos guardados para consultar sin conexión.":"Datos guardados. Mantén esta pestaña abierta para consultarlos sin conexión.",false);
  }
  async function submitPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || !modal?.recordId) return;
    const d = new FormData(e.currentTarget);
    const registerPrevious = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "previous";
    let message = "Configuración guardada. Consulta el estado en Plan de abonamiento.";
    const saved = await action(async () => {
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
          age_months: d.get("age") === "" ? null : Number(d.get("age")) * (d.get("age_unit") === "years" ? 12 : 1),
          terrain: d.get("terrain"),
          transplanted_on: d.get("transplanted_on") || null,
          last_preflowering_on: d.get("last_preflowering_on") || null,
          application_history: d.get("application_history") || null,
          stage_questionnaire_id: d.get("stage_questionnaire_id") || null,
        },
      };
      const outcome = await patch<Row>(`/crops/${selected.id}/fertilization-setup`,{
        plan_id:modal.row?.id || modal.recordId,plan:body,
        parcel:{stage:d.get("stage"),area_ha:d.get("area_ha") ? Number(d.get("area_ha")) : null,variety:String(d.get("variety") || "").trim()},
      });
      if (outcome.calculation_status === "calculated") message = "Tu plan de fertilización está listo.";
    }, ()=>message);
    if (saved && registerPrevious) open("activity",{category:"fertilization"});
  }
  const sections =
    fieldSections.map((item) => (
      <button
        className={view === item.id ? "active" : ""}
        aria-current={view === item.id ? "page" : undefined}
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
  const farmerNavigation = auth.profile.role === "farmer";
  const useFarmerBar = !embedded && farmerNavigation;
  const sectionTitle = view === "profile" ? "Perfil" : fieldSections.find((item) => item.id === view)?.title || "Notificaciones";
  function goToFarmerView(section: string) {
    if(accountPage && section !== "profile") { router.push(`/app?section=${section}`); return; }
    setView(section);
    setNotice("");
    setFailure("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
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
      {useFarmerBar && <nav className="farmer-navigation" aria-label="Módulos del agricultor">
        <div className="farmer-navigation-brand"><Brand dark linked={false} /></div>
        {farmerDestinations.map(item=><button type="button" key={item.id} aria-current={item.views.includes(view)?"page":undefined}
          onFocus={()=>warmField(item.id)} onPointerEnter={()=>warmField(item.id)} onClick={()=>goToFarmerView(item.id)}>
          <span><item.icon size={21} aria-hidden="true"/></span><strong>{item.title}</strong>
        </button>)}
      </nav>}
      {!embedded && !useFarmerBar && <aside className="workspace-sidebar">
        <SidebarHeader open={sidebar.open} toggle={sidebar.toggle} />
        <WorkspaceModules active="field" field={sections} compact={!sidebar.open} onExpand={sidebar.expand}/>
      </aside>}
      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            {useFarmerBar ? <>
              <div className="farmer-compact-brand"><Brand dark linked={false} /></div>
              <span className="breadcrumb farmer-desktop-section">{sectionTitle}</span>
            </> : <span className="breadcrumb">
              {accountPage ? "Mi cuenta" : farmerNavigation ? sectionTitle : `Mi campo / ${sectionTitle}`}
            </span>}
          </div>
          <div>
            {useFarmerBar && progress.data && <button type="button" className="farmer-points" onClick={()=>goToFarmerView("progress")} aria-label={`Ver progreso, ${progress.data.points ?? 0} puntos`}><Leaf size={17} /> {progress.data.points ?? 0} pts</button>}
            {!accountPage && !useFarmerBar &&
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
            </select>}
            <AppearanceButton />
            {(!accountPage || useFarmerBar) &&
            <button
              className="icon-button"
              data-workspace-notifications
              aria-label="Ver notificaciones"
              onClick={() => useFarmerBar ? goToFarmerView("notifications") : setView("notifications")}
            >
              <Bell size={18} />
              {notifications.data?.some((n) => !n.read_at) && (
                <span className="notification-dot" />
              )}
            </button>}
            {!useFarmerBar && <AccountMenu logout={logout} from={embedded?.module??"field"}/>}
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
          {useFarmerBar && pendingRecords.length>0 && <div className="alert alert-info" role="status">
            <span>{pendingRecords.length===1?"Un registro pendiente de sincronizar":`${pendingRecords.length} registros pendientes de sincronizar`}</span>
            <button type="button" className="button button-outline" disabled={syncing} onClick={()=>void syncField()}>{syncing?"Sincronizando…":"Sincronizar"}</button>
          </div>}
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
              <div className="page-heading field-home-heading">
                <div>
                  <h1>{auth.profile.full_name?.trim() ? `Hola, ${auth.profile.full_name.trim()}.` : "Tu campo"}</h1>
                </div>
                {selected && !useFarmerBar && <button
                  className="button button-green"
                  onClick={() => open("crop")}
                >
                  <Plus size={16} />
                  Agregar cultivo
                </button>}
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
                  {useFarmerBar && <section className="farmer-parcels" aria-label="Mis parcelas">
                    {crops.data?.map(crop=><button key={crop.id} type="button" aria-pressed={crop.id===selected.id} onClick={()=>setSelectedId(crop.id)}>
                      <CropCover crop={crop}/><span>{crop.name}</span>
                    </button>)}
                    <button type="button" onClick={()=>open("crop")}><span className="farmer-add-parcel"><Plus size={23} /></span><span>Agregar</span></button>
                  </section>}
                  {summary.error && (
                    <ErrorNotice message={summary.error} onRetry={reload} />
                  )}
                  <article className="card field-parcel-banner">
                    <CropCover crop={selected}/>
                    <div>
                      <span className="badge">{selected.crop_type?.name || "Mi cultivo"}</span>
                      <h2>{selected.name}</h2>
                      <p><MapPin size={16} aria-hidden="true"/> {selected.location_label || "Ubicación por completar"}</p>
                    </div>
                    <label className="button button-outline field-photo-upload">
                      <Camera size={17} aria-hidden="true"/>{selected.photo_path ? "Cambiar foto" : "Añadir foto"}
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" disabled={busy} onChange={event=>{
                        void saveCropPhoto(selected,event.currentTarget.files?.[0]);
                        event.currentTarget.value="";
                      }}/>
                    </label>
                  </article>
                  {information?.total > 0 && <section className="card field-ficha-progress" aria-label="Datos de la parcela">
                    <div><strong>Datos de tu parcela</strong><span>{information.completed} de {information.total} completos</span></div>
                    <progress max={information.total} value={information.completed} aria-label="Datos de la parcela completados"/>
                    {incomplete.length > 0 && <button className="button button-outline" onClick={()=>open("crop",selected)}>Completar ficha</button>}
                  </section>}
                  <div className="field-home-grid">
                    <div className="field-home-column">
                      <section className="card field-daily" aria-labelledby="field-daily-title">
                        <h2 className="farmer-section-title" id="field-daily-title">¿Cómo está tu parcela hoy?</h2>
                        <div className="field-daily-grid">
                          {[
                            {kind:"plot",title:"Estado de mi parcela",photo:"/images/field-aerial.webp",icon:MapPin},
                            {kind:"crop",title:"Estado de mi cultivo",photo:cropImage(selected),icon:Sprout},
                            {kind:"incident",title:"Reportar incidencias",photo:"/images/leaf-report.webp",icon:Camera},
                            {kind:"visit",title:"Nada relevante",icon:CheckCircle2},
                          ].map(item=><button type="button" className="field-daily-action" data-kind={item.kind} key={item.kind} onClick={()=>open("report",undefined,item.kind)}>
                            <span className="field-daily-visual">
                              {item.photo ? <img src={item.photo} alt="" /> : <item.icon size={44} aria-hidden="true"/>}
                            </span>
                            <span className="field-daily-label">{item.title}</span>
                          </button>)}
                        </div>
                      </section>
                      <FarmerLibrary key={`guides:${selected.id}`} crop={selected}
                        onReport={entry => open("report",{title:String(entry.title).slice(0,160),library_entry_id:entry.id},entry.category === "deficiency" ? "crop" : "incident")}
                        onActivity={entry => open("activity",{title:String(entry.title).slice(0,160),library_entry_id:entry.id,category:"maintenance"})} />
                    </div>
                    <div className="field-home-column">
                      <section className="card field-ficha">
                        <div className="card-header">
                          <h2 className="farmer-section-title">Ficha del cultivo</h2>
                          <button onClick={() => open("crop", selected)}>Editar <Pencil size={14} /></button>
                        </div>
                        <dl>
                          <div><dt><Leaf size={16}/> Cultivo</dt><dd>{selected.crop_type?.name || "Por completar"}</dd></div>
                          <div><dt><Sprout size={16}/> Parcela</dt><dd>{selected.name}</dd></div>
                          <div><dt><MapPin size={16}/> Ubicación</dt><dd>{selected.location_label || "Por completar"}</dd></div>
                          <div><dt><CalendarDays size={16}/> Inicio</dt><dd>{selected.planted_at ? date(`${selected.planted_at.slice(0,10)}T12:00:00`) : "Por completar"}</dd></div>
                          <div><dt>Etapa</dt><dd>{label(selected.stage)}</dd></div>
                          <div><dt>Superficie</dt><dd>{selected.area_ha ? `${selected.area_ha} ha` : "Por completar"}</dd></div>
                        </dl>
                        <button className="button button-outline field-ficha-plan" onClick={()=>{
                          setView("tasks");
                          window.scrollTo(0,0);
                          if (plans.data && !plans.data.length) open("plan");
                        }}>
                          {latestPlan ? <CalendarDays size={18}/> : <Plus size={18}/>} {latestPlan ? "Ver mi plan de fertilización" : "Crear mi plan de fertilización"}
                        </button>
                      </section>
                      <button className="card field-history-link" onClick={()=>{setView("reports");window.scrollTo(0,0);}}>
                        <span className="list-icon"><History size={21}/></span>
                        <span><strong>Historial de reportes</strong><small>{summary.loading ? "Cargando reportes…" : lastReport ? `Última observación · ${date(lastReport.observed_at)}` : "Aún no hay reportes guardados"}</small></span>
                        <ChevronRight size={18}/>
                      </button>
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
                      <button
                        className="button button-outline"
                        onClick={() => open("weather")}
                      >
                        <CloudSun size={17} />
                        Clima de la parcela
                      </button>
                    </div>
                  </div>
                  {useFarmerBar ? <details className="card field-plan-summary">
                    <summary>Servicios de la parcela</summary>
                    <div className="farmer-profile-links">
                      <button type="button" className="card" onClick={()=>open("parcel-service",undefined,"calculations")}><Leaf size={20}/> Plan de abonamiento</button>
                      <button type="button" className="card" onClick={()=>open("parcel-service",undefined,"soil")}><Sprout size={20}/> Análisis de suelo</button>
                      <button type="button" className="card" onClick={()=>open("parcel-service",undefined,"messages")}><FileText size={20}/> Soporte de la parcela</button>
                      <button type="button" className="card" onClick={()=>open("activity")}><Plus size={20}/> Registrar labor</button>
                    </div>
                  </details> : <ParcelServices key={`services:${selected.id}`} cropId={selected.id} professional={embedded != null} onOpenPlan={() => setView("tasks")} />}
                  <button type="button" className="button field-camera" aria-label="Reportar con foto" title="Reportar con foto" onClick={()=>cameraInput.current?.click()}><Camera size={24} aria-hidden="true"/></button>
                  <input hidden ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={event=>{
                    const photo=event.currentTarget.files?.[0];
                    event.currentTarget.value="";
                    if(photo)open("report",undefined,"incident",photo);
                  }}/>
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
                      {fullReports.data.length>=500 && !(olderReports?.cropId === activeCropId && olderReports?.exhausted) &&
                        <button type="button" className="button button-outline" disabled={loadingOlder} onClick={loadOlderReports}>{loadingOlder ? "Cargando…" : "Cargar observaciones anteriores"}</button>}
                    </section>
                  )}
                </>
              )}
            </>
          )}
          {view === "tasks" && (
            <>
              <Heading
                title="Aplicar"
                subtitle={useFarmerBar ? "Consulta tu plan y las labores previstas para tu parcela." : cropLabel}
                action={selected && plans.data &&
                  <button
                    className="button button-green"
                    onClick={() => open("plan",editablePlan)}
                  >
                    <Sprout size={16} />
                    {latestPlan ? "Personalizar mi plan de fertilización" : "Crear mi plan de fertilización"}
                  </button>
                }
              />
              {crops.loading?<Loading />:crops.data&&<NoCrop selected={selected} />}
              {selected && (
                <>
                  <details className="card field-plan-summary">
                    <summary>Mi parcela — {selected.name}</summary>
                    <img src={cropImage(selected)} alt={selected.crop_type?.name || "Cultivo"}/>
                    <dl>
                      <div><dt>Etapa</dt><dd>{label(selected.stage)}</dd></div>
                      <div><dt>Superficie</dt><dd>{selected.area_ha ? `${selected.area_ha} ha` : "Por completar"}</dd></div>
                      <div><dt>Trasplante</dt><dd>{date(latestPlan?.details?.transplanted_on) || "Por completar"}</dd></div>
                      <div><dt>Densidad</dt><dd>{latestPlan?.details?.plants_per_ha ? `${latestPlan.details.plants_per_ha} plantas/ha` : "Por completar"}</dd></div>
                      <div><dt>Modalidad</dt><dd>{({chemical:"Química",organic:"Orgánica"} as Row)[latestPlan?.details?.fertilization_mode] || "Por completar"}</dd></div>
                      <div><dt>Última prefloración</dt><dd>{date(latestPlan?.details?.last_preflowering_on) || "Por completar"}</dd></div>
                    </dl>
                    <button className="button button-outline" onClick={()=>open("plan",editablePlan)}>Editar datos y fechas</button>
                  </details>
                  <details className="card field-plan-summary" open={pending.length === 0}>
                    <summary>Plan de abonamiento</summary>
                    <ParcelServices key={`${selected.id}:${revision}`} cropId={selected.id} professional={false} onOpenPlan={()=>open("plan",editablePlan)} />
                  </details>
                  <div className="two-column">
                    <section className="card">
                      <div className="card-header">
                        <h2>Agenda de la parcela</h2>
                        <button onClick={() => open("activity")}>
                          Registrar labor <Plus size={14} />
                        </button>
                      </div>
                      {useFarmerBar && <div className="farmer-agenda-links"><strong>Agenda</strong><button type="button" className="button button-outline" onClick={()=>goToFarmerView("history")}>Realizado</button></div>}
                      <button className="button button-outline" type="button" onClick={() => open('field-assistant')}>Consultar mi agenda</button>
                      {!fullTasks.loading && fullTasks.data && !pending.some(task=>task.due_at && limaDay(task.due_at)===limaDay() && !task.blocked_reason) && <p>Hoy no tienes labores disponibles.</p>}
                      {fullTasks.data?.missing?.map((message:string)=><p key={message}>{message}</p>)}
                      {!!fullTasks.data?.review_count && <p>Hay labores que requieren revisión individual del agrónomo.</p>}
                      {fullTasks.loading ? (
                        <Loading />
                      ) : pending.length ? (
                        <div className="list-stack">
                          {pending.map((t) => (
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
                                {t.rule?.explanation && <p>{t.rule.explanation}</p>}
                                <span
                                  style={{ display: "block", marginTop: 7 }}
                                >
                                  <Badge value={t.status} />
                                </span>
                              </div>
                              <button className="button button-outline" onClick={()=>open("task-guide",t)}>{t.blocked_reason ? "Ver detalle" : "Comenzar"}</button>
                            </div>
                          ))}
                        </div>
                      ) : fullTasks.data&&(
                        <Empty
                          title="No tienes próximas labores programadas."
                          description="Aquí aparecerán las labores que correspondan a tu parcela."
                        />
                      )}
                      <button type="button" className="button button-outline" onClick={()=>open("task")}>Añadir tarea propia</button>
                    </section>
                    <section className="card">
                      <div className="card-header">
                        <h2>Planes de fertilización</h2>
                        {latestPlan && <button onClick={() => open("activity",{category:"fertilization"})}>Registrar aplicación</button>}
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
                          description="Empieza con los datos de tu cultivo para ver si se puede generar un plan."
                        >
                          <button
                            className="button button-outline"
                            onClick={() => open("plan")}
                          >
                            Crear mi plan de fertilización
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
                title="Tu progreso"
                subtitle="Reconocimientos por conocer y registrar tu campo."
              />
              {useFarmerBar && selected && <section className="card farmer-progression">
                <h2>Actividad reciente</h2>
                <div className="farmer-profile-links">
                  <button type="button" className="card" onClick={()=>goToFarmerView("reports")}><ClipboardList size={20}/> Reportes recientes <strong>{summary.data?.reports?.length ?? "—"}</strong></button>
                  <button type="button" className="card" onClick={()=>goToFarmerView("history")}><History size={20}/> Labores recientes <strong>{summary.data?.activities?.length ?? "—"}</strong></button>
                  <button type="button" className="card" onClick={()=>open("parcel-service",undefined,"production")}><ChartNoAxesCombined size={20}/> Producción y gastos</button>
                </div>
              </section>}
              {progress.error && <ErrorNotice message={progress.error} />}
              {progress.loading ? (
                <Loading />
              ) : (
                progress.data && (
                  <>
                    {progress.data.level && <p className="farmer-level"><strong>{progress.data.level.label}</strong>{progress.data.next_level && ` · ${Math.max(0,progress.data.next_level.minimum_points-progress.data.points)} puntos para ${progress.data.next_level.label}`}</p>}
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
                    <div className="card">
                      <h2>Logros obtenidos</h2>
                      {progress.data.badges?.length ? <ul className="list-stack">{progress.data.badges.map((badge:Row)=><li className="list-row" key={badge.id}><CheckCircle2 size={20}/><strong>{badge.title}</strong></li>)}</ul> : <p>Tus reconocimientos aparecerán cuando completes tus desafíos.</p>}
                      <button type="button" className="button button-outline" onClick={()=>useFarmerBar?goToFarmerView("learning"):setView("learning")}><GraduationCap size={17}/> Ver capacitaciones</button>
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
                title={useFarmerBar ? "Tu perfil" : "Mi cuenta"}
                subtitle="Tus datos, tus preferencias y tu espacio."
                eyebrow="AGROCIC"
                action={<div className="profile-actions">
                  {auth.profile.role!=="farmer"&&<button type="button" className="button button-outline" onClick={()=>open("professional-access")}><ShieldCheck size={17}/> Acceso profesional</button>}
                  <button type="button" className="button button-danger" onClick={()=>open("delete-account")}><Trash2 size={17}/> Eliminar mi cuenta</button>
                </div>}
              />
              {useFarmerBar && <div className="farmer-profile-links" aria-label="Accesos de perfil">
                {[
                  {id:"crops",label:"Mis parcelas",icon:Sprout},
                  {id:"learning",label:"Capacitaciones",icon:GraduationCap},
                  {id:"history",label:"Historial de labores",icon:History},
                  {id:"reports",label:"Historial de reportes",icon:ClipboardList},
                ].map(item=><button type="button" className="card" key={item.id} onClick={()=>goToFarmerView(item.id)}><item.icon size={20}/>{item.label}<ChevronRight size={17}/></button>)}
              </div>}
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
                  {selected && <section className="card field-plan-summary">
                    <h2>Seguimiento de mi parcela</h2>
                    <label className="field">Parcela activa<select value={selected.id} onChange={event=>{
                      sessionStorage.setItem(`agrocic.active_crop.${auth.session?.user.id}`,event.target.value);
                      setSelectedId(event.target.value);
                    }}>
                      {crops.data?.map(crop=><option key={crop.id} value={crop.id}>{crop.name}</option>)}
                    </select></label>
                    <dl>
                      <div><dt>Cultivo</dt><dd>{selected.crop_type?.name || "Por confirmar"}</dd></div>
                      <div><dt>Etapa</dt><dd>{label(selected.stage)}</dd></div>
                      <div><dt>Última labor</dt><dd>{lastActivity ? date(lastActivity.performed_at) : "Sin labores registradas"}</dd></div>
                      <div><dt>Último registro</dt><dd>{daysSinceRecord === null ? "Sin registros" : daysSinceRecord === 0 ? "Hoy" : daysSinceRecord === 1 ? "Hace 1 día" : `Hace ${daysSinceRecord} días`}</dd></div>
                    </dl>
                    {useFarmerBar?<div className="form-actions"><button type="button" className="button button-outline" onClick={()=>open("parcel-service",undefined,"messages")}>Soporte de la parcela</button><button type="button" className="button button-outline" onClick={()=>{goToFarmerView("home");requestAnimationFrame(()=>document.getElementById("biblioteca")?.scrollIntoView());}}>Biblioteca</button></div>:<div className="form-actions"><a href="/app?section=tasks">Aplicar</a><a href="/app?section=learning">Capacitaciones</a></div>}
                  </section>}
                  {useFarmerBar && <section className="card farmer-offline-settings">
                    <h2>Sin conexión</h2>
                    <p>Guarda los datos de tu parcela en este dispositivo. Las observaciones y labores se envían cuando recuperas la conexión.</p>
                    <div className="form-actions">
                      <button type="button" className="button button-outline" disabled={busy||!selected} onClick={()=>void downloadFieldData()}><Download size={17}/> Guardar datos de la parcela</button>
                      {pendingRecords.length>0&&<button type="button" className="button button-outline" disabled={syncing} onClick={()=>void syncField()}><RefreshCw size={17}/> Sincronizar pendientes</button>}
                    </div>
                    {syncError&&<ErrorNotice message={syncError}/>}
                    {pendingRecords.length>0&&<ul className="list-stack">{pendingRecords.map(record=><li key={record.id} className="list-row"><span className="list-copy">{record.body.title}</span><strong>Pendiente</strong></li>)}</ul>}
                  </section>}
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
                    <details>
                      <summary>Cambiar correo de acceso</summary>
                      <form className="form-stack" onSubmit={event=>{
                        event.preventDefault();
                        const email=String(new FormData(event.currentTarget).get("email")||"").trim();
                        void action(async()=>{
                          const {error}=await supabase().auth.updateUser({email},{emailRedirectTo:window.location.origin+"/auth/callback"});
                          if(error) throw error;
                        },"Revisa los mensajes de confirmación para cambiar tu correo.",false);
                      }}>
                        <Input label="Nuevo correo" name="email" type="email" required/>
                        <button className="button button-outline" disabled={busy}>Solicitar cambio</button>
                      </form>
                    </details>
                    <p><a href="/privacidad">Privacidad</a></p>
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
                  {crops.data&&<p>{crops.data.length === 1 ? "1 cultivo activo" : `${crops.data.length} cultivos activos`}.</p>}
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
            <FarmerReportForm key={modal.recordId} kind={modal.kind} entryTitle={modal.row?.title} cameraPhoto={modal.cameraPhoto} followup={!!modal.row?.parent_report_id} busy={busy} onClose={closeModal} onSubmit={submitReport} />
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
          {modal.type === "plan" && selected && (
            <FertilizationForm key={modal.recordId} crop={selected} previous={modal.row ?? latestPlan} busy={busy} onClose={closeModal} onSubmit={submitPlan} />
          )}
          {modal.type === "task-guide" && modal.row && <TaskGuide key={modal.row.id} task={modal.row} onRecord={steps=>open("activity",{...modal.row,completed_steps:steps})} />}
          {modal.type === "report-detail" && modal.row && (
            <ReportDetail
              key={modal.row.id}
              report={modal.row}
              onFollowup={report=>open("report",{parent_report_id:report.id,title:`Seguimiento · ${report.title}`.slice(0,160)}, report.kind === "visit" ? "crop" : report.kind)}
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
          {modal.type === 'parcel-service' && selected && (
            <ParcelServices cropId={selected.id} professional={false} initialTab={modal.kind as "calculations"|"soil"|"messages"|"production"} onOpenPlan={()=>open("plan",editablePlan)} />
          )}
        </Modal>
      )}
      {parcelLimit && <ParcelLimitNotice code={parcelLimit} plan={auth.profile.modality === "premium" ? "premium" : "free"} onClose={closeParcelLimit} />}
    </>
  );
  return (
    <div className={embedded ? "workspace-main farmer-workspace" : `workspace farmer-workspace ${useFarmerBar ? "farmer-app-layout" : sidebar.className}`}>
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
        "parcel-service": ({calculations:"Plan de abonamiento",soil:"Análisis de suelo",messages:"Soporte de la parcela",production:"Producción y gastos"} as Row)[m.kind??""] || "Servicios de la parcela",
        report: "Registra lo que observas",
        task: "Planifica una tarea",
        "task-guide": m.row?.title || "Detalle de la labor",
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
const observationTitles: Record<string,string> = {
  plot:"Estado de mi parcela", crop:"Estado de mi cultivo", incident:"Incidencia en mi parcela", visit:"Visita sin novedades",
};
const incidentLabels = {
  waterlogging:"Suelo encharcado", standing_water:"Acumulación de agua", physical_damage:"Daños físicos",
  frost:"Helada", strong_wind:"Viento fuerte", other:"Otro problema",
};

function FarmerReportForm({kind: initialKind, entryTitle, cameraPhoto, followup, busy, onClose, onSubmit}: {
  kind?:string; entryTitle?:string; cameraPhoto?:File; followup:boolean; busy:boolean; onClose:()=>void; onSubmit:(event:FormEvent<HTMLFormElement>)=>void;
}) {
  const [kind,setKind] = useState(initialKind || "crop");
  const [rain,setRain] = useState("");
  const [duration,setDuration] = useState("60");
  const [incident,setIncident] = useState("");
  const choices = (items:Record<string,string>) => Object.entries({"":"Sin registrar",...items}).map(([value,label])=>({value,label}));
  return <form className="form-stack" onSubmit={onSubmit}>
    {initialKind ? <input type="hidden" name="kind" value={kind}/> : <label className="field">¿Qué quieres registrar?
      <select name="kind" value={kind} onChange={event=>setKind(event.target.value)}>
        {Object.entries(observationTitles).map(([value,title])=><option key={value} value={value}>{title}</option>)}
      </select>
    </label>}
    {kind === "visit" ? <>
      <input type="hidden" name="title" value={observationTitles.visit}/>
      <input type="hidden" name="severity" value="unknown"/>
      <p>Guarda que hoy visitaste la parcela y no observaste cambios importantes.</p>
    </> : <Input key={kind} label="Título de la observación" name="title" value={entryTitle || observationTitles[kind]} required/>}
    <label className="field">Fecha y hora de observación (Perú)<input type="datetime-local" name="observed_at" defaultValue={limaDateTime()} step="1" required/></label>
    {followup && <Select name="location_match" label="¿Dónde lo observaste?" options={choices({same_plant:"En la misma planta",same_sector:"En el mismo sector",different:"En otro lugar"})} required={false}/>}
    {kind === "plot" && <>
      <Select name="soil_condition" label="¿Cómo está el suelo?" options={choices({dry:"Seco",moist:"Húmedo",waterlogged:"Encharcado"})} required={false}/>
      <label className="field">¿Llovió en tu parcela?<select name="rain" value={rain} onChange={e=>setRain(e.target.value)}>
        <option value="">Sin registrar</option><option value="yes">Sí</option><option value="no">No</option>
      </select></label>
      {rain === "yes" && <label className="field">¿Cuánto duró la lluvia?<select name="rain_duration" value={duration} onChange={e=>setDuration(e.target.value)}>
        <option value="60">Una hora</option><option value="120">Dos horas</option><option value="more">Más de dos horas</option><option value="custom">Indicar la duración</option>
      </select></label>}
      {rain === "yes" && duration === "custom" && <label className="field">Duración en minutos<input name="rain_minutes" type="number" min="1" max="1440" required/></label>}
    </>}
    {kind === "crop" && <>
      <Select name="vigor" label="Vigor de las plantas" options={choices({low:"Bajo",medium:"Medio",high:"Alto"})} required={false}/>
      <Select name="leaf_color" label="Color de las hojas" options={choices({yellowish:"Amarillentas",light_green:"Verdes claras",dark_green:"Verdes oscuras"})} required={false}/>
      <Select name="apparent_health" label="Sanidad aparente" options={choices({poor:"Mala",fair:"Regular",good:"Buena"})} required={false}/>
    </>}
    {kind === "incident" && <>
      <label className="field">¿Qué ocurrió?<select name="incident_type" value={incident} onChange={e=>setIncident(e.target.value)}>
        {choices(incidentLabels).map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      </select></label>
      {incident === "other" && <label className="field">Describe la incidencia<input name="incident_description" maxLength={300} required/></label>}
    </>}
    {kind !== "visit" && <>
      {(kind === "crop" || kind === "incident") && <Select name="symptom" label="Señal visible" options={choices({spots:"Manchas",yellowing:"Amarillamiento",insects:"Insectos o daños visibles",low_vigor:"Menor vigor o marchitez",other:"Otro cambio"})} required={false}/>}
      <Select name="severity" label="Nivel de atención que observas" options={options(["unknown","low","medium","high"])}/>
      <Textarea name="notes" label="Cuéntanos qué viste" hint="Se guardará como una observación de campo."/>
      {cameraPhoto && <p className="report-camera-file"><Camera size={18} /> {cameraPhoto.name}</p>}
      <label className="field">{cameraPhoto ? "Añadir más fotos" : "Fotos (opcional)"}<input className="file-input" type="file" name="photo" multiple accept="image/jpeg,image/png,image/webp,image/heic"/>
        <small>Hasta tres fotos de 10 MB cada una.</small>
      </label>
    </>}
    <FormActions busy={busy} onClose={onClose} label={kind === "visit" ? "Guardar visita" : "Guardar observación"}/>
  </form>;
}

const limaCalendar = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"});
const limaClock = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Lima",hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const limaDay = (value?: string) => limaCalendar.format(value ? new Date(value) : new Date());
const limaDateTime = () => {
  const now = new Date();
  return `${limaCalendar.format(now)}T${limaClock.format(now)}`;
};

function FertilizationForm({crop,previous,busy,onClose,onSubmit}:{
  crop:Crop;previous?:Row;busy:boolean;onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;
}) {
  const {post}=useApi();
  const initial=previous?.details || {};
  const [step,setStep]=useState(0);
  const [stage,setStage]=useState(crop.stage || "unknown");
  const [experience,setExperience]=useState(initial.application_history || "");
  const [answers,setAnswers]=useState<Record<string,string>>({});
  const [assessment,setAssessment]=useState("");
  const [questionnaireId,setQuestionnaireId]=useState(initial.stage_questionnaire_id || "");
  const [assessing,setAssessing]=useState(false);
  const questionnaire=useResource<Row>(`/crops/${crop.id}/stage-questionnaire`);
  const questions:Row[]=questionnaire.data?.questions ?? [];
  const steps=["Datos del cafetal","Fertilización y fechas","Confirmar configuración"];
  async function suggestStage() {
    if (assessing || !questionnaire.data) return;
    setAssessing(true);
    setAssessment("");
    try {
      const result=await post<Row>(`/crops/${crop.id}/stage-questionnaire`,{version_id:questionnaire.data.id,answers});
      if(result.stage){setStage(result.stage);setQuestionnaireId(result.version_id);}
      else setQuestionnaireId("");
      setAssessment(result.stage ? `Etapa sugerida por el cuestionario aprobado. ${label(result.stage)}. Confirma que coincide con lo que ves.` : "Las respuestas requieren confirmación del equipo técnico.");
    } catch {setAssessment("No se pudo evaluar la etapa. Comprueba las respuestas e inténtalo de nuevo.");}
    finally {setAssessing(false);}
  }
  return <form className="form-stack farmer-wizard" onSubmit={event=>{
    if(step<2){event.preventDefault();return;}
    onSubmit(event);
  }}>
    <p className="muted">Paso {step+1} de {steps.length}</p>
    <h3>{steps[step]}</h3>
    <div className="form-stack" hidden={step!==0}>
      <label className="field">Extensión de la parcela (ha)<input name="area_ha" type="number" min="0.0001" max="10000000" step="0.0001" defaultValue={crop.area_ha}/></label>
      <Input name="variety" label="Variedad de café" value={crop.variety || initial.variety}/>
      <div className="form-grid">
        <label className="field">Edad del cafetal<input name="age" type="number" min="0" step="1" defaultValue={initial.age_months ?? ""}/></label>
        <Select name="age_unit" label="Unidad de edad" options={[{value:"months",label:"Meses"},{value:"years",label:"Años"}]}/>
      </div>
      <Input name="terrain" label="Topografía o pendiente" value={initial.terrain}/>
      <label className="field">Etapa actual<select name="stage" value={stage} onChange={event=>{setStage(event.target.value);setQuestionnaireId("");}}>
        {options(["unknown","nursery","growing","productive","harvest"]).map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      </select></label>
      <input type="hidden" name="stage_questionnaire_id" value={questionnaireId}/>
      {questions.length > 0 && <details>
        <summary>Ayúdame a reconocer la etapa</summary>
        {questions.map(question=><label key={question.id} className="field">{question.prompt}
          <select value={answers[question.id] || ""} onChange={event=>setAnswers({...answers,[question.id]:event.target.value})}>
            <option value="">Elige una respuesta</option>{question.options.map((option:Row)=><option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>)}
        <button type="button" className="button button-outline" disabled={assessing || !questions.every(question=>answers[question.id])} onClick={suggestStage}>Consultar etapa</button>
        {assessment && <p role="status">{assessment}</p>}
      </details>}
    </div>
    <div className="form-stack" hidden={step!==1}>
      <Select name="fertilization_mode" label="¿Cómo vas a fertilizar?" value={initial.fertilization_mode} required={false}
        options={[{value:"",label:"Por definir"},{value:"chemical",label:"Química"},{value:"organic",label:"Orgánica"}]}/>
      <label className="field">Densidad (plantas/ha)<input name="plants_per_ha" type="number" min="1" step="1" defaultValue={initial.plants_per_ha}/></label>
      <label className="field">Meta por campaña (qq/ha)<input name="target_yield_qq_ha" type="number" min="0.01" step="any" defaultValue={initial.target_yield_qq_ha}/><small>Un quintal equivale a 46 kg de café pergamino seco.</small></label>
      {[["transplanted_on","Fecha de trasplante"],["last_application","Fecha de la última fertilización"],["last_preflowering_on","Fecha de la última prefloración (si corresponde)"]].map(([name,title])=>
        <label key={name} className="field">{title}<input name={name} type="date" max={limaDay()} defaultValue={initial[name]?.slice(0,10)}/></label>)}
      <label className="field">¿Ya fertilizaste en esta campaña?<select name="application_history" value={experience} onChange={event=>setExperience(event.target.value)}>
        <option value="">Por confirmar</option><option value="none">Todavía no</option><option value="previous">Quiero continuar lo que inicié</option>
      </select></label>
      {experience === "previous" && <p>Registra cada aplicación con la fecha, el producto y la cantidad usada para que el equipo pueda revisar cómo continuar.</p>}
    </div>
    <div className="form-stack" hidden={step!==2}>
      <Input name="goal" label="Nombre del plan" value={initial.goal || initial.objective || "Plan de fertilización"}/>
      <Textarea name="notes" label="Observaciones" value={previous?.notes} hint="Agrega detalles que ayuden a entender tu parcela."/>
      <label className="field">Adjunto para revisar el borrador (opcional)<input type="file" name="analysis" accept="application/pdf,image/jpeg,image/png,image/webp"/><small>Para incorporar resultados al cálculo, usa la pestaña Suelo de los servicios de tu parcela.</small></label>
    </div>
    <div className="modal-actions">
      <button type="button" className="button button-outline" onClick={step===0?onClose:()=>setStep(step-1)}>{step===0 ? "Cancelar" : "Atrás"}</button>
      {step<2 ? <button type="button" className="button button-green" onClick={event=>{
        const fields=event.currentTarget.form?.querySelectorAll<HTMLInputElement>(".farmer-wizard > div:not([hidden]) input");
        if(!fields || Array.from(fields).every(field=>field.reportValidity())) setStep(step+1);
      }}>Continuar</button> : <>
        {experience === "previous" && <button type="submit" value="previous" className="button button-outline" disabled={busy}>Guardar y registrar aplicación</button>}
        <button type="submit" className="button button-green" disabled={busy}>{busy ? "Guardando…" : "Guardar configuración"}</button>
      </>}
    </div>
  </form>;
}

function TaskGuide({task,onRecord}:{task:Row;onRecord:(steps:number[])=>void}) {
  const {session}=useAuth();
  const stepsKey=`agrocic.task_steps.${session?.user.id}.${task.id}`;
  const guide=useResource<Row>(task.field_rule_id ? `/field-rules/${task.field_rule_id}/guide` : null);
  const [progress,setProgress]=useState<number[]>(()=>{
    try {return (localStorage.getItem(stepsKey)||"").split(",").filter(Boolean).map(Number).filter(Number.isInteger);}
    catch {return [];}
  });
  const rule=guide.data || task.rule;
  return <div className="form-stack">
    <p>{date(task.due_at)} · {label(task.category)}</p>
    {task.blocked_reason && <p role="status">{task.blocked_reason}</p>}
    {(rule?.explanation || task.notes) && <p>{rule?.explanation || task.notes}</p>}
    {guide.error && <p role="alert">No se pudo cargar la guía completa.</p>}
    {!task.blocked_reason && <>
      {rule?.illustration && <img className="task-guide-image" src={`data:image/webp;base64,${rule.illustration.webp_base64}`} alt={rule.illustration.alt_text}/>}
      {rule?.materials?.length > 0 && <div><h3>Materiales y equipos</h3><ul>{rule.materials.map((item:string,index:number)=><li key={index}>{item}</li>)}</ul></div>}
      {Object.keys(task.recommended_amounts || {}).length > 0 && <div><h3>Cantidades para tu parcela</h3><ul>{Object.entries(task.recommended_amounts).map(([name,amount])=>{
        const item=amount as {value:number;unit:string};
        return <li key={name}>{name.replaceAll("_"," ")} · {new Intl.NumberFormat("es-PE",{maximumFractionDigits:3}).format(item.value)} {item.unit}</li>;
      })}</ul></div>}
      {rule?.steps?.length > 0 && <div><h3>Pasos aprobados</h3>
        {rule.steps.map((instruction:string,index:number)=><details key={index}>
          <summary>Paso {index+1}{progress.includes(index) ? " · Completado" : ""}</summary><p>{instruction}</p>
          <label className="check-label"><input type="checkbox" checked={progress.includes(index)} onChange={event=>{
            const next=event.target.checked ? [...progress,index] : progress.filter(item=>item!==index);
            setProgress(next);
            try {localStorage.setItem(stepsKey,next.join(","));} catch {}
          }}/> Marcar paso completado</label>
        </details>)}
      </div>}
      {rule?.warnings?.length > 0 && <div><h3>Advertencias</h3><ul>{rule.warnings.map((warning:string,index:number)=><li key={index}>{warning}</li>)}</ul></div>}
      {rule?.tip && <p>{rule.tip}</p>}
      <button type="button" className="button button-green" onClick={()=>onRecord([...progress].sort((a,b)=>a-b))}>Registrar resultado</button>
    </>}
  </div>;
}

function ReportDetail({
  report: preview,
  onRequest,
  onFollowup,
  busy,
}: {
  report: Row;
  onRequest: () => void;
  onFollowup: (report:Row) => void;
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
      {answers.rain && <p>Lluvia · {answers.rain === "yes" ? "Sí" : "No"}{answers.rain_duration_minutes ? ` · ${answers.rain_duration_minutes} min` : answers.rain_duration_over_minutes ? ` · Más de ${answers.rain_duration_over_minutes} min` : ""}</p>}
      {answers.vigor && <p>Vigor · {({low:"Bajo",medium:"Medio",high:"Alto"} as Row)[answers.vigor]}</p>}
      {answers.leaf_color && <p>Hojas · {({yellowish:"Amarillentas",light_green:"Verdes claras",dark_green:"Verdes oscuras"} as Row)[answers.leaf_color]}</p>}
      {answers.apparent_health && <p>Sanidad aparente · {({poor:"Mala",fair:"Regular",good:"Buena"} as Row)[answers.apparent_health]}</p>}
      {answers.incident_type && <p>{incidentLabels[answers.incident_type as keyof typeof incidentLabels]} {answers.incident_description ? `· ${answers.incident_description}` : ""}</p>}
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
        {proposal.review_requested && <p>La observación quedó en la lista de revisión agronómica.</p>}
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
      {report.kind !== "visit" && (
        <div className="modal-actions">
          <button className="button button-outline" onClick={()=>onFollowup(report)}>Registrar seguimiento</button>
          {report.status === "saved" && !proposal?.review_requested &&
          <button
            className="button button-green"
            disabled={busy}
            onClick={onRequest}
          >
            Solicitar revisión agronómica
          </button>}
        </div>
      )}
    </>
  );
}
function CropCover({crop}: {crop:Crop}) {
  const reference=crop.photo_path;
  const signed=useResource<Row>(reference ? `/uploads/url?path=${encodeURIComponent(reference)}` : null,0,false);
  const [failed,setFailed]=useState<string>();
  const address=signed.data?.signed_url;
  return <img className="field-parcel-image" src={address && address!==failed ? address : cropImage(crop)} alt=""
    onError={()=>{if(address) setFailed(address);}}/>;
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
