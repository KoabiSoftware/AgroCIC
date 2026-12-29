"use client";
import "./farmer-workspace.css";
import {ProfileOverview} from "./profile-overview";
import {FieldGuidance} from "./field-guidance";
import {FertilizationChat} from "./fertilization-chat";
import {ApplyConversation,ApplyAction} from "./apply-conversation";
import {FarmerAgronomistSupport} from "./agronomist-support";
import {farmerPlanStatus} from "@/lib/farmer-plan-status";
import {automaticRecommendationMessage,relatedOfficialGuides,generalOfficialGuides} from "@/lib/automatic-guidance";
import {MessageCircle} from "lucide-react";
import { landingImage, useLandingStatus } from "./platform-status";
import { useState, useEffect, useCallback, useId, useRef, FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
  ChevronDown,
  Download,
  Pencil,
  Bell,
  Settings2,
  ShieldCheck,
  FileText,
  Archive,
  RefreshCw,
  BookOpen,
  CheckCircle2,
  Coins,
  Scan,
  Sprout,
  History,
  Trash2,
  House,
  UserRound,
  Headset,
} from "lucide-react";
import { Brand } from "./brand";
import { AppearanceButton } from "./appearance";
import {ProgramSummary} from "./coffee-program";
import { CalculationAmounts, FarmerLibrary, ParcelServices } from "./parcel-services";
import { useSoilRevision } from "./soil-live";
import { useAuth, useApi } from "./auth-provider";
import { SetupNotice } from "./auth-form";
import { ExpandableDescription, LearningCover, useLearningRevision } from "./learning-media";
import { TrainingVideo } from "./training-video";
import { UploadedTrainingVideo } from "./uploaded-training-video";
import { AccountAvatar, AccountMenu, SidebarBrand, SidebarHeader, useSidebar } from "./account-menu";
import { AccountPlans, ParcelLimitNotice, type ParcelLimitCode } from "./account-plans";
import { ParcelLocation } from "./parcel-location";
import { ParcelWeather } from "./parcel-weather";
import { CourseRewardAction, LearningProgress } from "./learning-progress";
import { ApiRequestError } from "@/lib/scoped-request";
import { cachedResource, invalidateResource, resourceKey } from "@/lib/resource-cache";
import { createUuid } from "@/lib/uuid";
import { observationTitle, observationTitles } from "@/lib/observation-title";
import { listPendingRecords, prepareOfflineShell, removeOfflineParcel, removePendingRecord, saveOfflineDownload, savePendingRecord, sendFieldRecord, type PendingFieldRecord } from "@/lib/farmer-offline";
import { supabase } from "@/lib/supabase";
import { Crop, CropType, Row, cropImage, date, label } from "@/lib/types";
import {
  useResource,
  useResourceWarmup,
  useTransientNotice,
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

const fieldSections = [
  { id: "home", title: "Inicio", icon: LayoutDashboard },
  { id: "tasks", title: "Aplicar", icon: CalendarDays },
  { id: "reports", title: "Reportes", icon: ClipboardList },
  { id: "progress", title: "Progreso", icon: ChartNoAxesCombined },
  { id: "learning", title: "Aprender", icon: GraduationCap },
];
export const farmerDestinations = [
  { id: "home", title: "Inicio", icon: House, views: ["home", "reports", "notifications"] },
  { id: "tasks", title: "Aplicar", icon: CalendarDays, views: ["tasks"] },
  { id: "progress", title: "Progreso", icon: ChartNoAxesCombined, views: ["progress"] },
  { id: "profile", title: "Perfil", icon: UserRound, views: ["profile", "learning"] },
];
export function resolveFieldSection(section?:string) {
  if (section === "history") return "tasks";
  return section && farmerDestinations.some(item=>item.views.includes(section)) ? section : "home";
}
type TaskResult = "completed" | "partial" | "skipped";
type ParcelCapacity = { code:"free"|"premium"; parcel_limit:number|null; active_parcels:number };
type ParcelLimit = { code:ParcelLimitCode; plan:"free"|"premium"; checkedLimit?:number|null };
type ModalState = { type: string; row?: Row; kind?: string; recordId?: string; photoIds?: string[]; cameraPhoto?: File; inlineApply?: boolean; inlineCropId?: string };
type WorkspaceProps = {
  initialSection?:string;
  accountPage?:boolean;
  embedded?:boolean;
  activeSection?:string;
  onSectionChange?:(section:string)=>void;
};

export default function Workspace(props: WorkspaceProps) {
  const { scope } = useAuth();
  return <WorkspaceSession key={scope.epoch} {...props} />;
}
function WorkspaceSession({ embedded,accountPage,initialSection,activeSection,onSectionChange }: WorkspaceProps) {
  const client = useApi();
  const { api, post, patch, upload } = client;
  const auth = useAuth(),
    router = useRouter();
  const activeParcelKey=`agrocic.active_crop.${auth.scope.userId}`;
  const sidebar=useSidebar();
  const cameraInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useTransientNotice();
  const [localView, setLocalView] = useState(()=>resolveFieldSection(initialSection)),
    [revision, setRevision] = useState(0),
    [selectedId, setSelectedId] = useState(()=>{
      if (!auth.scope.userId) return "";
      try { return sessionStorage.getItem(activeParcelKey) ?? ""; } catch { return ""; }
    }),
    [modal, setModal] = useState<ModalState | null>(null),
    [failure, setFailure] = useState(""),
    [parcelLimit, setParcelLimit] = useState<ParcelLimit | null>(null),
    [busy, setBusy] = useState(false),
    [reportFilter, setReportFilter] = useState("all");
  const view = accountPage ? "profile" : activeSection ?? localView;
  const setView = onSectionChange ?? setLocalView;
  const crops = useResource<Crop[]>(auth.session && auth.profile ? "/crops?scope=own" : null, revision),
    types = useResource<CropType[]>(
      auth.session && auth.profile ? "/catalog/crop-types" : null,
    );
  const selected = crops.data?.find((c) => c.id === selectedId)??crops.data?.[0];
  const warm=useResourceWarmup();
  const activeCropId=selected?.id;
  const inlineApply=!!modal?.inlineApply;
  useEffect(()=>{
    if(modal?.inlineApply&&(view!=="tasks"||modal.inlineCropId!==activeCropId))setModal(null);
  },[view,activeCropId,modal?.inlineApply,modal?.inlineCropId]);
  const navAttempt=useRef(0);
  const [preparing,setPreparing]=useState("");
  const [profilePane,setProfilePane]=useState("parcel");
  useEffect(()=>{navAttempt.current++;setPreparing("");},[view]);
  const [pendingRecords,setPendingRecords]=useState<PendingFieldRecord[]>([]);
  const [savedPlanUpdate,setSavedPlanUpdate]=useState<{cropId:string;plan:Row}|null>(null);
  const [soilUpload,setSoilUpload]=useState<{cropId:string;row:Row}|null>(null);
  const [syncing,setSyncing]=useState(false);
  const [syncError,setSyncError]=useState("");
  const syncLock=useRef(false);
  const checkingParcelCapacity=useRef(false);
  const taskResultSaving=useRef(false);
  const taskResultAttempt=useRef<{taskId:string;status:TaskResult;record:PendingFieldRecord} | null>(null);
  const scope=auth.scope;
  const fieldAccount=!!auth.profile;
  const persistFieldRecord=useCallback(async(record:PendingFieldRecord)=>{
    await sendFieldRecord(client,record);
    const parcel=`/crops/${record.cropId}`;
    for(const section of ["summary","agenda",record.collection]) {
      invalidateResource(scope,resourceKey(auth.profile?.role,`${parcel}/${section}`));
    }
  },[auth.profile?.role,client,scope]);
  const refreshPending=useCallback(async()=>{
    if(!fieldAccount||!scope.userId||!scope.isCurrent())return [];
    const records=(await listPendingRecords(scope.userId)).sort((a,b)=>a.createdAt-b.createdAt);
    if(scope.isCurrent())setPendingRecords(records);
    return records;
  },[fieldAccount,scope]);
  const syncField=useCallback(async()=>{
    if(!fieldAccount||!scope.isCurrent()||syncLock.current)return;
    syncLock.current=true;
    setSyncing(true);
    setSyncError("");
    try {
      const records=await refreshPending();
      if(!navigator.onLine)return;
      let sent=0;
      let legacyActivity=false;
      for(const record of records){
        if(!scope.isCurrent())return;
        try {
          await persistFieldRecord(record);
        } catch (error) {
          if(error instanceof ApiRequestError && error.code==="TASK_RESULT_REQUIRED"){
            legacyActivity=true;
            continue;
          }
          throw error;
        }
        await removePendingRecord(record);
        sent++;
      }
      if(legacyActivity&&scope.isCurrent())setSyncError("Hay registros anteriores sin una tarea vinculada guardados en este dispositivo.");
      if(sent&&scope.isCurrent())setRevision(value=>value+1);
    } catch(error) {
      if(scope.isCurrent())setSyncError(error instanceof Error?error.message:"No se pudieron sincronizar los registros.");
    } finally {
      await refreshPending().catch(()=>{});
      syncLock.current=false;
      if(scope.isCurrent())setSyncing(false);
    }
  },[fieldAccount,persistFieldRecord,refreshPending,scope]);
  useEffect(()=>{
    if(!fieldAccount)return;
    const update=()=>{void syncField();};
    update();
    window.addEventListener("online",update);
    return ()=>window.removeEventListener("online",update);
  },[fieldAccount,syncField]);
  const [olderReports,setOlderReports]=useState<{cropId:string;rows:Row[];exhausted:boolean}>();
  const [loadingOlder,setLoadingOlder]=useState(false);
  useEffect(()=>{
    if(!fieldAccount||accountPage)return;
    const task=setTimeout(()=>warm(["/learning/courses","/library?q="]),200);
    return ()=>clearTimeout(task);
  },[fieldAccount,accountPage,warm]);
  useEffect(()=>{
    if(!activeCropId||accountPage)return;
    const base="/crops/"+activeCropId;
    void warm([base+"/reports",base+"/plans"]);
  },[accountPage,activeCropId,warm]);
  const management = useResource<Row[]>(accountPage && modal?.type==="professional-access" && auth.profile && auth.profile.role !== "farmer"
    ? auth.profile.role === "admin" ? "/admin/assignments" : "/crops" : null, revision);
  const technicalPermissions = useResource<string[]>(accountPage && modal?.type==="professional-access" && auth.profile?.role === "agronomist"
    ? "/me/mvp-permissions" : null, revision);
  const summary = useResource<Row>(
    selected ? `/crops/${selected.id}/summary` : null,
    revision,
  );
  // useResource already refreshes on reconnect; avoid requesting the agenda twice.
  const soilRevision = useSoilRevision(view === "tasks" && !!selected,"soil_workspace_revision",false);
  const fullTasks = useResource<Row>(
      selected && view === "tasks" ? `/crops/${selected.id}/agenda` : null,
      revision + soilRevision, true,
    ),
    fullReports = useResource<Row[]>(
      selected && view === "reports" ? `/crops/${selected.id}/reports` : null,
      revision,
    );
  const soilAnalyses=useResource<Row[]>(selected&&view==="tasks"?`/crops/${selected.id}/soil-analyses`:null,revision+soilRevision);
  const actualSoil=soilAnalyses.data?.[0];
  const latestSoil=selected&&soilUpload?.cropId===selected.id&&(!actualSoil||(soilUpload.row.id!==actualSoil.id&&String(soilUpload.row.created_at??"")>String(actualSoil.created_at??"")))?soilUpload.row:actualSoil;
  const soilStatus=latestSoil?(latestSoil.review_status==="validated"?"Análisis validado":latestSoil.review_status==="draft"?"Borrador":"En revisión"):undefined;
  const plans = useResource<Row[]>(
    selected && view === "tasks" ? `/crops/${selected.id}/plans` : null,
    revision,
  );
  const progress = useResource<Row>(
    auth.session && fieldAccount ? "/progress" : null,
    revision,
  );
  const learningRevision = useLearningRevision(!!auth.session && !!auth.profile && (view === "learning" || view === "progress") && modal?.type !== "course");
  const courses = useResource<Row[]>(
    auth.session && auth.profile && (view === "learning" || view === "progress") ? "/learning/courses" : null,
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
    const inlineApply=view==="tasks"&&["plan","plan-detail","parcel-service","task-guide","apply-agenda","apply-recommendation","apply-followup","agronomist-support"].includes(type);
    setModal({ type, row, kind, cameraPhoto, inlineApply, inlineCropId:inlineApply?activeCropId:undefined, recordId: inlineApply||['task-guide','report','plan'].includes(type) ? createUuid() : undefined,
      photoIds: type === 'report' ? Array.from({length:3}, createUuid) : undefined });
  };
  async function addParcel() {
    if (checkingParcelCapacity.current || !scope.isCurrent()) return;
    checkingParcelCapacity.current=true;
    setFailure("");
    try {
      const capacity=await api<ParcelCapacity>("/me/modality",{signal:AbortSignal.timeout(12_000)});
      if(!scope.isCurrent())return;
      const code=capacity.parcel_limit===null ? "PARCEL_LIMIT_PENDING"
        : capacity.active_parcels>=capacity.parcel_limit ? "PARCEL_LIMIT_REACHED" : null;
      if(code){
        setParcelLimit({code,plan:capacity.code,checkedLimit:capacity.parcel_limit});
      }else if(Number.isInteger(capacity.active_parcels)&&Number.isInteger(capacity.parcel_limit)){
        open("crop");
      }else{
        setFailure("No pudimos comprobar el cupo de tu plan. Vuelve a intentarlo.");
      }
    }catch{
      if(scope.isCurrent())setFailure("No pudimos comprobar el cupo de tu plan. Vuelve a intentarlo.");
    }finally{
      checkingParcelCapacity.current=false;
    }
  }
  useEffect(() => {
    if (!auth.loading && auth.configured && !auth.session)
      router.replace("/auth/ingresar");
  }, [auth.loading, auth.configured, auth.session, router]);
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
        setParcelLimit({code:e.code,plan:auth.profile?.modality ?? "free"});
      } else {
        setFailure((e as Error).message);
      }
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function deleteParcel(cropId:string) {
    const owner = scope.userId;
    if (busy || !owner || !crops.data?.some(crop=>crop.id===cropId)) return;
    let cleaned = true;
    await action(async()=>{
      await api(`/crops/${cropId}/permanent`, { method:"DELETE" });
      if (!scope.isCurrent()) return;
      invalidateResource(scope,resourceKey(auth.profile?.role,"/crops?scope=own"),true);
      if (sessionStorage.getItem(`agrocic.active_crop.${owner}`)===cropId) sessionStorage.removeItem(`agrocic.active_crop.${owner}`);
      setSelectedId(previous=>previous===cropId ? "" : previous);
      setPendingRecords(previous=>previous.filter(record=>record.cropId!==cropId));
      try { await removeOfflineParcel(owner,cropId); }
      catch { cleaned = false; }
    },()=>cleaned ? "Parcela eliminada." : "Parcela eliminada. No se pudo limpiar la copia sin conexión.");
  }
  async function logout() {
    try {
      await auth.signOut();
      router.replace("/");
    } catch (e) {
      setFailure((e as Error).message);
    }
  }
  function selectCrop(crop: Crop, destination="home") {
    rememberCrop(crop.id);
    setView(destination);
    setNotice("");
  }
  function rememberCrop(id:string) {
    navAttempt.current++;setPreparing("");
    try { sessionStorage.setItem(activeParcelKey,id); } catch {}
    setSelectedId(id);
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
    ) as Row[];
  const pending = tasks.filter(t=>!["completed","skipped"].includes(t.status) &&
    !pendingRecords.some(record=>record.collection==="activities" && record.body.task_id===t.id));
  const persistedPlan = plans.data
    ? plans.data.slice().sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)) || String(b.id).localeCompare(String(a.id)))[0]
    : selected?.latest_plan;
  const recentPlan=savedPlanUpdate?.cropId===activeCropId?savedPlanUpdate?.plan:undefined;
  const latestPlan=recentPlan&&(!persistedPlan||String(recentPlan.updated_at??"")>=String(persistedPlan.updated_at??""))?recentPlan:persistedPlan;
  const planReady = !!recentPlan || selected?.latest_plan !== undefined || plans.data !== null;
  const agendaChecking=fullTasks.refreshing||!!fullTasks.error;
  const currentTask=modal?.type==="task-guide"&&modal.row ? tasks.find(task=>task.id===modal.row?.id) : undefined;
  const taskResults = tasks.filter(task=>task.status === "completed" || task.status === "skipped");
  const editablePlan = latestPlan && ["draft","changes_requested"].includes(latestPlan.status) ? latestPlan : undefined;
  const lastReport = summary.data?.reports?.[0];
  const lastRecord = lastReport?.observed_at;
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
  const information = selected?.information ?? summary.data?.information;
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
        rememberCrop(result.id);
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
        title: observationTitle(kind, modal.row?.title),
        notes: d.get("notes") || "",
        severity: d.get("severity"),
        observed_at: observedAt.toISOString(),
        details,
        photo_paths: [],
      },photos:files.map((file,index)=>({file,id:modal.photoIds![index]}))};
    await saveField(record,"Observación guardada en el historial del cultivo.");
  }
  async function recordTaskResult(task:Row,status:TaskResult,steps:number[]) {
    if (!selected || !scope.userId || task.crop_id!==selected.id || typeof task.id!=="string" ||
        !task.field_rule_id || task.blocked_reason ||
        !["pending","partial"].includes(task.status) || taskResultSaving.current) return;
    taskResultSaving.current=true;
    try {
      const prior=taskResultAttempt.current;
      const existing=prior?.taskId===task.id ? prior : null;
      if (existing && existing.status!==status) {
        setFailure("Vuelve a intentar el mismo resultado para confirmar si se guardó.");
        return;
      }
      const id=modal?.recordId??createUuid();
      const record:PendingFieldRecord=existing?.record ?? {
        id,userId:scope.userId,cropId:selected.id,collection:"activities",createdAt:Date.now(),
        body:{
          id,task_id:task.id,title:task.title,category:task.category,status,
          performed_at:new Date().toISOString(),
          details:{
            ...(status!=="skipped"&&steps.length ? {completed_steps:steps} : {}),
            ...(task.category==="fertilization"&&status!=="skipped" ? {stage:selected.stage||"unknown",capture_incomplete:true} : {}),
          },
        },
      };
      taskResultAttempt.current={taskId:task.id,status,record};
      if (await saveField(record,"Resultado guardado en el historial de la parcela.")) taskResultAttempt.current=null;
    } finally {taskResultSaving.current=false;}
  }

  async function saveField(record:PendingFieldRecord, message:string) {
    let savedOffline=false;
    return action(async()=>{
      if(fieldAccount&&!navigator.onLine){
        await savePendingRecord(record);
        await refreshPending();
        savedOffline=true;
      } else await persistFieldRecord(record);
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
    if (!selected || !modal?.recordId) return false;
    const d = new FormData(e.currentTarget);
    let message = "Tus datos se guardaron correctamente.";
    const saved=await action(async () => {
      const body = {
        notes: String(d.get("notes") || ""),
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
          application_count:d.get("application_count")?Number(d.get("application_count")):null,
          fertilizer_sources:JSON.parse(String(d.get("fertilizer_sources")||"[]")),
          applied_fertilizers:JSON.parse(String(d.get("applied_fertilizers")||"[]")),
          completed_applications:d.get("completed_applications")?Number(d.get("completed_applications")):null,
          stage_questionnaire_id: d.get("stage_questionnaire_id") || null,
        },
      };
      const outcome = await patch<Row>(`/crops/${selected.id}/fertilization-setup`,{
        plan_id:modal.row?.id || String(d.get("plan_record_id") || modal.recordId),plan:body,
        parcel:{stage:d.get("stage"),area_ha:d.get("area_ha") ? Number(d.get("area_ha")) : null,variety:String(d.get("variety") || "").trim()},
      });
      if(outcome.plan?.id&&outcome.plan.crop_id===selected.id)setSavedPlanUpdate({cropId:selected.id,plan:outcome.plan});
      if (outcome.calculation_status === "calculated") message = "Tu plan de fertilización está listo.";
    }, ()=>message);
    if(saved&&inlineApply&&scope.isCurrent())open("apply-recommendation");
    return saved;
  }
  const sharedApplyContent=modal&&selected?<>
          {modal.type === "plan" && selected && (
            <FertilizationChat key={modal.recordId} crop={selected} previous={modal.row ?? latestPlan ?? undefined} userId={scope.userId || auth.profile.id} recordId={modal.recordId!} busy={busy} inline={inlineApply} phGuidance={fullTasks.data?.calculation?.ph_guidance} onClose={closeModal} onSubmit={submitPlan} />
          )}
          {modal.type === "task-guide" && modal.row && (agendaChecking||!currentTask?<p role="status">{fullTasks.error?"No se pudo comprobar si esta labor sigue vigente.":agendaChecking||fullTasks.loading?"Comprobando la labor…":"Esta labor ya no está disponible."}</p>:<TaskGuide key={currentTask.id} task={currentTask} busy={busy} onRecord={(status,steps)=>recordTaskResult(currentTask,status,steps)} />)}
          {modal.type === "plan-detail" && modal.row && (
            <>
              <div className="detail-meta">
                <span className="badge">{farmerPlanStatus(modal.row.status).title}</span>
                <span className="badge">{date(modal.row.created_at)}</span>
              </div>
              <h3>
                {modal.row.details?.goal ||
                  modal.row.details?.objective ||
                  "Plan de fertilización"}
              </h3>
              {modal.row.details && <details className="apply-plan-details"><summary>Datos registrados</summary>
                <p>Etapa: {label(modal.row.details.stage || selected?.stage || "unknown")}</p>
                <p>Superficie: {modal.row.details.area_ha ?? selected?.area_ha ?? "Por completar"} ha</p>
                {modal.row.details.plants_per_ha&&<p>Densidad: {modal.row.details.plants_per_ha} plantas/ha</p>}
                {modal.row.details.last_application&&<p>Última aplicación: {date(String(modal.row.details.last_application).slice(0,10)+"T12:00:00")}</p>}
                {modal.row.notes&&<p>{modal.row.notes}</p>}
              </details>}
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
              <div className="modal-actions"><button type="button" className="button button-outline" disabled={busy} onClick={()=>open("plan",["draft","changes_requested"].includes(modal.row!.status)?modal.row:undefined)}>Actualizar datos</button><button type="button" className="button button-green" disabled={busy} onClick={()=>open("apply-recommendation")}>Ver recomendación</button></div>

            </>
          )}
          {modal.type === 'parcel-service' && selected && (
            <ParcelServices cropId={selected.id} professional={false} initialTab={modal.kind as "calculations"|"soil"|"messages"} onOpenPlan={()=>open("plan",editablePlan)} onSoilSubmitted={row=>{if(!scope.isCurrent())return;setSoilUpload({cropId:selected.id,row});setModal(current=>current===modal?null:current);reload();setNotice("Análisis enviado correctamente. Estado: En revisión.");}} />
          )}
</>:null;
  const useFarmerBar = !embedded;
  const fieldExperience = !accountPage || useFarmerBar;
  const firstName = auth.profile.full_name?.trim().split(/\s+/)[0];
  const sectionTitle = accountPage ? "Mi cuenta" : view === "home" && firstName ? `Hola, ${firstName}` :
    ({profile:"Perfil", reports:"Historial de reportes"} as Record<string,string>)[view] ??
    fieldSections.find((item) => item.id === view)?.title ?? "Notificaciones";
  function pathsFor(section:string,cropId=activeCropId){
    if(section==="learning"||section==="progress")return ["/learning/courses","/progress"];
    if(section==="notifications")return ["/notifications"];
    if(!cropId)return [];
    const base="/crops/"+cropId;
    if(section==="reports")return [base+"/reports"];
    if(section==="tasks")return [base+"/plans"];
    if(section==="profile"||section==="home")return [base+"/summary","/progress"];
    return [];
  }
  async function goToFarmerView(section: string) {
    const attempt=++navAttempt.current;
    setPreparing("");
    if(accountPage && section !== "profile") { router.push(`/app?section=${section}`); return; }
    let cropId=activeCropId;
    if(crops.loading&&["profile","home","tasks","reports"].includes(section)){
      setPreparing(section);
      await warm(["/crops?scope=own"]);
      if(!scope.isCurrent()||attempt!==navAttempt.current)return;
      const rows=cachedResource<Crop[]>(scope,resourceKey(auth.profile?.role,"/crops?scope=own"));
      cropId=(rows?.find(c=>c.id===selectedId)??rows?.[0])?.id;
      setPreparing("");
    }
    const paths=pathsFor(section,cropId);
    // The agenda evaluates field rules, so only request it on explicit navigation.
    if(section==="tasks"&&cropId)paths.push("/crops/"+cropId+"/agenda");
    if(paths.some(path=>cachedResource(scope,resourceKey(auth.profile?.role,path))===undefined)){
      setPreparing(section);
      await warm(paths);
      if(!scope.isCurrent()||attempt!==navAttempt.current)return;
      setPreparing("");
    }
    setView(section);
    setNotice("");
    setFailure("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function warmField(section:string) {void warm(pathsFor(section));}
  const content = (
    <>
      {useFarmerBar && <nav className="farmer-navigation" aria-label="Módulos del agricultor">
        <SidebarHeader open={sidebar.open} toggle={sidebar.toggle} />
        {farmerDestinations.map(item=><button type="button" key={item.id} aria-current={item.views.includes(view)?"page":undefined} aria-label={item.title} title={item.title}
          onFocus={()=>warmField(item.id)} onPointerEnter={()=>warmField(item.id)} onClick={()=>goToFarmerView(item.id)}>
          <span><item.icon size={21} aria-hidden="true"/></span><strong>{item.title}</strong>
        </button>)}
        <SidebarBrand />
      </nav>}
      <main className="workspace-main">
        <header className="workspace-topbar">
          <h1 className="workspace-module-title">{sectionTitle}</h1>
          <div>
            {fieldExperience && <button type="button" className="farmer-points" onClick={()=>goToFarmerView("progress")}
              aria-label={progress.data ? `Ver progreso, ${progress.data.available_coins ?? progress.data.points ?? 0} monedas` : "Ver progreso"}>
              <Coins size={17} aria-hidden="true"/><span>{progress.data ? progress.data.available_coins ?? progress.data.points ?? 0 : "—"}</span>
            </button>}
            <AppearanceButton />
            {fieldExperience &&
            <button
              className="icon-button"
              data-workspace-notifications
              aria-label="Ver notificaciones"
              onClick={() => goToFarmerView("notifications")}
            >
              <Bell size={18} />
              {notifications.data?.some((n) => !n.read_at) && (
                <span className="notification-dot" />
              )}
            </button>}
            <AccountMenu logout={logout} from={embedded?"manage":"field"} onProfile={fieldExperience ? ()=>goToFarmerView("profile") : undefined}/>
          </div>
        </header>
        {preparing&&<div className="section-progress" role="status" aria-label="Abriendo sección"/>}
        <div className="workspace-body">
          {auth.error && (
            <ErrorNotice message={auth.error} onRetry={() => { void auth.refreshProfile(); reload(); }} />
          )}
          {notice && !(view==="tasks"&&selected) && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span style={{ flex: 1 }}>{notice}</span>
              <button aria-label="Cerrar mensaje" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          {failure && !modal && !(view==="tasks"&&selected) && (
            <ErrorNotice message={failure} onRetry={reload} />
          )}
          {crops.error && crops.error !== auth.error && (
            <ErrorNotice message={crops.error} onRetry={reload} />
          )}
          {fieldExperience && pendingRecords.length>0 && <div className="alert alert-info" role="status">
            <span>{pendingRecords.length===1?"Un registro pendiente de sincronizar":`${pendingRecords.length} registros pendientes de sincronizar`}</span>
            <button type="button" className="button button-outline" disabled={syncing} onClick={()=>void syncField()}>{syncing?"Sincronizando…":"Sincronizar"}</button>
          </div>}
          {fullReports.error && <ErrorNotice message={fullReports.error} onRetry={reload} />}
          {view === "home" && (
            <>
              {crops.loading ? (
                <Loading />
              ) : crops.error&&!crops.data ? null : !selected ? (
                <EmptyParcel onAdd={addParcel} />
              ) : (
                <>
                  <ParcelHero crop={selected} crops={crops.data??[]} mode="home"
                    onSelect={crop=>selectCrop(crop)} onAdd={addParcel}>
                    {information?.total>0 && <div className="parcel-hero-progress">
                      <div>
                        <p><strong>Ficha de la parcela</strong> · {information.completed} de {information.total} datos</p>
                        <progress max={information.total} value={information.completed} aria-label="Datos de la parcela completados"/>
                      </div>
                      {incomplete.length>0 && <button type="button" className="button parcel-hero-button" onClick={()=>open("crop",selected)}>Completar ficha</button>}
                      {incomplete.length===0 && <button type="button" className="button parcel-hero-button field-mobile-only" onClick={()=>open("crop",selected)}>Editar ficha</button>}
                    </div>}
                  </ParcelHero>
                  <button className="button button-outline" type="button" onClick={()=>open("parcel-service",undefined,"soil")}><FileText size={17}/> Subir análisis</button>
                  {summary.error && (
                    <ErrorNotice message={summary.error} onRetry={reload} />
                  )}
                  <div className="field-home-grid">
                    <div className="field-home-column">
                      <section className="card field-daily" aria-labelledby="field-daily-title">
                        <h2 className="farmer-section-title" id="field-daily-title">¿Qué observaste hoy?</h2>
                        <div className="field-daily-grid">
                          {[
                            {kind:"plot",title:"Estado de la parcela",photo:"/images/field-aerial.webp",icon:MapPin},
                            {kind:"crop",title:"Estado del cultivo",photo:cropImage(selected),icon:Sprout},
                            {kind:"incident",title:"Reportar incidencia",photo:"/images/leaf-report.webp",icon:Camera},
                            {kind:"visit",title:"Sin novedades",icon:CheckCircle2},
                          ].map(item=><button type="button" className="field-daily-action" data-kind={item.kind} key={item.kind} onClick={()=>open("report",undefined,item.kind)}>
                            <span className="field-daily-visual">
                              {item.photo ? <img src={item.photo} alt="" /> : <item.icon size={44} aria-hidden="true"/>}
                            </span>
                            <span className="field-daily-label">{item.kind==="incident" && <Camera size={16} aria-hidden="true"/>}{item.title}</span>
                          </button>)}
                        </div>
                      </section>
                      <FarmerLibrary key={`guides:${selected.id}`} crop={selected}
                        onReport={entry => open("report",{title:String(entry.title).slice(0,160),library_entry_id:entry.id},entry.category === "deficiency" ? "crop" : "incident")} />
                    </div>
                    <div className="field-home-column">
                      <ParcelWeather key={`${selected.id}:${selected.latitude}:${selected.longitude}`} crop={selected} revision={revision} onEditLocation={()=>open("crop",selected)} />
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
                      </section>
                      <button className="card field-history-link" onClick={()=>{void goToFarmerView("reports");}}>
                        <span className="list-icon"><History size={21}/></span>
                        <span><strong>Historial de reportes</strong><small>{summary.loading ? "Cargando reportes…" : lastReport ? `Última observación · ${date(lastReport.observed_at)}` : "Aún no hay reportes guardados"}</small></span>
                        <ChevronRight size={18}/>
                      </button>
                      {pending.length>0 && <button type="button" className="card field-history-link field-tasks-link field-mobile-only" onClick={()=>goToFarmerView("tasks")}>
                        <span className="list-icon"><CalendarDays size={19} aria-hidden="true"/></span>
                        <span><strong>Próximas tareas</strong><small>Ver tareas pendientes</small></span>
                        <ChevronRight size={18} aria-hidden="true"/>
                      </button>}
                      {pending.length>0 && <section className="card field-home-tasks">
                        <div className="card-header">
                          <h2>Próximas tareas</h2>
                          <button onClick={() => goToFarmerView("tasks")}>
                            Ver agenda <ChevronRight size={14} />
                          </button>
                        </div>
                        <div className="list-stack">
                            {pending.slice(0, 4).map((t) => (
                              <button
                                className="list-row"
                                key={t.id}
                                onClick={() => goToFarmerView("tasks")}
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
                      </section>}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
          {view === "reports" && (
            <>
              {crops.loading ? <Loading /> : crops.data && !selected && <EmptyParcel onAdd={addParcel} />}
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
              {crops.loading ? <Loading /> : crops.data && !selected && <EmptyParcel apply onAdd={addParcel} />}
              {selected && <ApplyConversation key={selected.id} crop={selected} crops={crops.data??[]} onSelect={crop=>{closeModal();selectCrop(crop,"tasks");}} busy={busy}
                notice={notice} error={failure}
                active={inlineApply&&modal?{key:modal.recordId||modal.type+":"+(modal.row?.id??modal.kind??""),label:({
                  plan:latestPlan?"Actualizar mi plan":"Preparar mi plan",
                  "plan-detail":"Ver mi plan",
                  "parcel-service":modal.kind==="soil"?(latestSoil?"Consultar análisis de suelo":"Subir análisis de suelo"):"Consultar servicios de mi parcela",
                  "task-guide":modal.row?.title||"Ver labor",
                  "apply-agenda":"Consultar mis labores",
                  "apply-recommendation":"Ver recomendación",
                  "apply-followup":"Consultar seguimiento", "agronomist-support":"Solicitar a un agrónomo"
                } as Row)[modal.type]||"Continuar",summary:({
                  "plan-detail":modal.row?("Plan: "+(modal.row.details?.goal||"Mi plan")+". "+farmerPlanStatus(modal.row.status).title+"."):"",
                  "parcel-service":modal.kind==="soil"?"Consulta o adjunta tu análisis de suelo.":"",
                  "apply-agenda":fullTasks.data?("Labores pendientes: "+pending.length+"."):"Consulta tus labores.",
                  "apply-recommendation":fullTasks.data?.calculation?automaticRecommendationMessage(fullTasks.data.calculation):"Consulta el estado de tu recomendación.",
                  "apply-followup":fullTasks.data?.guidance?.note||"Consulta el seguimiento de tu parcela.",
                  "task-guide":modal.row?.blocked_reason||"Consulta las indicaciones de la labor."
                } as Row)[modal.type]}:undefined}
                menu={<>
                  {latestPlan&&<div className="plan-chat-bubble bot apply-chat-rich"><strong>Tu plan está guardado</strong>
                    {fullTasks.error?<ErrorNotice message="No se pudo consultar la recomendación." onRetry={reload}/>:fullTasks.loading?<p role="status">Consultando tu recomendación…</p>:fullTasks.data?.calculation?<><RegionalRecommendation key={selected.id} calculation={fullTasks.data.calculation} checking={agendaChecking||busy} onLocate={()=>open("crop",selected)} onEditPlan={()=>open("plan",editablePlan)} onSoil={()=>open("parcel-service",undefined,"soil")} onAltitude={(value)=>action(()=>post("/soil-workspace/parcels/"+selected.id+"/altitude",{altitude_m:value}),"Altitud guardada.",false)}/><OfficialObservationGuidance crop={selected} guidance={fullTasks.data.guidance}/></>:<p>La recomendación se actualizará cuando estén disponibles los datos oficiales.</p>}</div>}
                  {latestSoil&&<div className="plan-chat-bubble bot"><strong>Análisis de suelo: {soilStatus}</strong></div>}
                  {plans.error&&!planReady&&<div className="plan-chat-bubble bot"><ErrorNotice message="No se pudo cargar tu plan. Intenta de nuevo." onRetry={reload}/></div>}
                </>}
                actions={<>
                    <div className="apply-chat-actions apply-menu-grid">
                      <ApplyAction primary title={latestPlan?"Actualizar mi plan":"Comenzar mi plan"} icon={<MessageCircle size={18}/>} disabled={!planReady||busy} onClick={()=>open("plan",editablePlan)}/>
                      {latestPlan&&<ApplyAction title="Ver mi plan" icon={<FileText size={18}/>} disabled={busy} onClick={()=>open("plan-detail",latestPlan)}/>}
                      <ApplyAction title={latestSoil?"Análisis de suelo":"Subir análisis de suelo"} description={soilStatus} icon={<FileText size={18}/>} disabled={busy} onClick={()=>open("parcel-service",undefined,"soil")}/>
                      <ApplyAction title="Recomendación" icon={<Leaf size={18}/>} disabled={busy} onClick={()=>open("apply-recommendation")}/>
                      <ApplyAction title={"Mis labores"+(pending.length?" ("+pending.length+")":"")} icon={<CalendarDays size={18}/>} disabled={busy} onClick={()=>open("apply-agenda")}/>
                      <ApplyAction title="Seguimiento" icon={<History size={18}/>} disabled={busy} onClick={()=>open("apply-followup")}/>
                      <ApplyAction title="Solicitar a un agrónomo" description={auth.profile.modality!=="premium"?"Premium":undefined} icon={<Headset size={18}/>} disabled={busy} onClick={()=>open("agronomist-support")}/>
                    </div>
                    {(plans.data?.length??0)>1&&<details><summary>Planes anteriores</summary><div className="apply-chat-actions">
                      {(plans.data??[]).filter(plan=>plan.id!==latestPlan?.id).map(plan=><ApplyAction key={plan.id} title={plan.details?.goal||"Plan anterior"} description={date(plan.created_at)} icon={<History size={18}/>} disabled={busy} onClick={()=>open("plan-detail",plan)}/>)}
                    </div></details>}
                </>}>
                {inlineApply&&modal?.type==="plan"?sharedApplyContent:inlineApply&&modal&&["plan-detail","parcel-service","task-guide"].includes(modal.type)?<div className="plan-chat-bubble bot apply-chat-rich">{sharedApplyContent}</div>:null}
                {inlineApply&&modal?.type==="agronomist-support"&&<div className="plan-chat-bubble bot apply-chat-rich"><FarmerAgronomistSupport key={selected.id} cropId={selected.id} premium={auth.profile.modality==="premium"}/></div>}
                {inlineApply&&modal?.type==="apply-recommendation"&&<div className="plan-chat-bubble bot apply-chat-rich">
                  {fullTasks.error?<ErrorNotice message="No se pudo consultar la recomendación." onRetry={reload}/>:fullTasks.loading&&!fullTasks.data?<p role="status">Consultando tu recomendación…</p>:fullTasks.data?.calculation?<><RegionalRecommendation key={selected.id} calculation={fullTasks.data.calculation} checking={agendaChecking||busy} onLocate={()=>open("crop",selected)} onEditPlan={()=>open("plan",editablePlan)} onSoil={()=>open("parcel-service",undefined,"soil")} onAltitude={(value)=>action(()=>post("/soil-workspace/parcels/"+selected.id+"/altitude",{altitude_m:value}),"Altitud guardada.",false)}/><OfficialObservationGuidance crop={selected} guidance={fullTasks.data.guidance}/></>:<p>Completa los datos de tu cultivo para consultar el estado de tu plan.</p>}
                  {fullTasks.data&&!fullTasks.loading&&pending.filter(t=>!t.blocked_reason&&t.rule).length>0&&<section><h3>Labores recomendadas</h3>{pending.filter(t=>!t.blocked_reason&&t.rule).slice(0,3).map(t=><div key={t.id} className="apply-chat-task"><strong>{t.title}</strong><button type="button" className="button button-outline" disabled={agendaChecking} onClick={()=>open("task-guide",t)}>Ver indicaciones</button></div>)}</section>}
                </div>}
                {inlineApply&&modal?.type==="apply-agenda"&&<div className="plan-chat-bubble bot apply-chat-rich">
                  <strong>Estas son tus labores</strong>
                  {fullTasks.loading&&!fullTasks.data?<Loading/>:fullTasks.error&&!fullTasks.data?<ErrorNotice message="No se pudo consultar la agenda." onRetry={reload}/>:<>
                    {!pending.length&&<p>No tienes labores pendientes.</p>}
                    {pending.map(task=><div key={task.id} className="apply-chat-task"><strong>{task.title}</strong><small>{date(task.due_at)} · {label(task.category)}</small>{task.blocked_reason&&<p>{task.blocked_reason}</p>}<Badge value={task.status}/><button type="button" disabled={busy||agendaChecking} className="button button-outline" onClick={()=>open("task-guide",task)}>{task.blocked_reason?"Ver detalle":"Comenzar"}</button></div>)}
                    {taskResults.length>0&&<details><summary>Resultados de tareas</summary>{taskResults.map(task=><p key={task.id}>{task.title} · {label(task.status)}</p>)}</details>}
                    {fullTasks.data?.missing?.map((message:string)=><p key={message}>{message}</p>)}
                    {(fullTasks.data?.review_count??0)>0&&<p>Hay tareas que requieren revisión del agrónomo.</p>}
                  </>}
                </div>}
                {inlineApply&&modal?.type==="apply-followup"&&<div className="plan-chat-bubble bot apply-chat-rich">
                  <strong>Seguimiento de tu parcela</strong>
                  {fullTasks.error?<ErrorNotice message="No se pudo consultar el seguimiento." onRetry={reload}/>:fullTasks.loading&&!fullTasks.data?<Loading/>:!fullTasks.data?.guidance&&!taskResults.some(t=>t.status==="completed"&&!t.followup)&&!pendingRecords.some(r=>r.collection==="reports"&&r.cropId===selected.id)?<p>Todavía no hay novedades de seguimiento.</p>:<FieldGuidance key={selected.id} selected={selected.id} data={fullTasks.data??undefined} queue={pendingRecords} results={taskResults} checking={agendaChecking} refresh={reload} open={task=>open("task-guide",task)}/>}
                </div>}
              </ApplyConversation>}
            </>
          )}
          {view === "progress" && <>
            {progress.error && <ErrorNotice message={progress.error} onRetry={reload}/>}
            {courses.error && <ErrorNotice message={courses.error} onRetry={reload}/>}
            {(progress.loading||courses.loading) && <Loading/>}
            {progress.data && !courses.loading && <LearningProgress data={progress.data} courses={courses.data??[]}
              onRedeem={course=>open("redeem-course",course)} onOpen={course=>open("course",course)}
              onCatalog={()=>goToFarmerView("learning")}/>}
          </>}
          {view === "learning" && (
            <>
              {progress.data && <p>{progress.data.available_coins ?? progress.data.points} monedas disponibles · {progress.data.level?.label ?? "Productor inicial"}</p>}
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
                      <CourseRewardAction course={c} onRedeem={course=>open("redeem-course",course)} onOpen={course=>open("course",course)}/>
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
              {embedded && accountPage && <div className="workspace-module-actions"><button type="button" className="button button-outline" onClick={()=>open("professional-access")}><ShieldCheck size={17}/> Acceso profesional</button></div>}
              {!embedded && auth.profile.role==="admin" && <div className="workspace-module-actions"><Link href="/panel" className="button button-outline"><ShieldCheck size={17}/> Volver a Gestionar</Link></div>}
              <ProfileOverview name={userName} email={auth.session.user.email} phone={auth.profile.phone} role={label(auth.profile.role)} plan={auth.profile.modality==="premium"?"Premium":"Gratuito"} avatar={<AccountAvatar/>} onEdit={()=>{setProfilePane("personal");requestAnimationFrame(()=>document.getElementById("profile-sections")?.scrollIntoView({block:"start",behavior:"smooth"}));}}
                accounts={<AccountMenu presentation="profile" logout={logout} from={embedded?"manage":"field"}/>}
                progress={fieldExperience?{title:progress.data?.level?.label??"Progreso",description:progress.data?`${progress.data.points} puntos · ${progress.data.available_coins??progress.data.points} monedas`:"Ver mi progreso",onClick:()=>void goToFarmerView("progress")}:undefined}
                onLearning={fieldExperience?()=>void goToFarmerView("learning"):undefined}/>
              <nav id="profile-sections" className="profile-panes" aria-label="Secciones del perfil">
                {[[ "parcel","Mi campo"],["personal","Mis datos"],["settings","Preferencias"],["plan","Mi plan"],["security","Seguridad"]].map(([id,name])=>
                  <button key={id} aria-pressed={profilePane===id} onClick={()=>setProfilePane(id)}>{name}</button>)}
              </nav>
              <div className="account-form-grid field-profile-grid" data-pane={profilePane}>
                <section className="card account-personal">
                  <h2>Datos personales</h2>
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
                {!selected&&<section className="card field-profile-parcel">{crops.loading?<Loading/>:<><h2>Mi campo</h2><p>Aún no tienes una parcela activa.</p><button className="button button-green" onClick={addParcel}>Registrar parcela</button></>}</section>}
                {selected && <section className="card field-profile-parcel">
                  <div className="field-card-title"><Sprout size={21} aria-hidden="true"/><h2>Mi parcela</h2></div>
                  {(crops.data?.length??0)>1?<label>Parcela activa<select value={selected.id} onChange={e=>rememberCrop(e.target.value)}>{crops.data?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>:<h3>{selected.name}</h3>}
                  <dl>
                    <div><dt>Cultivo</dt><dd>{selected.crop_type?.name || "Por confirmar"}</dd></div>
                    <div><dt>Etapa</dt><dd>{label(selected.stage)}</dd></div>
                    <div><dt>Último reporte</dt><dd>{daysSinceRecord === null ? "Sin reportes" : daysSinceRecord === 0 ? "Hoy" : daysSinceRecord === 1 ? "Hace 1 día" : `Hace ${daysSinceRecord} días`}</dd></div>
                  </dl>
                  {fieldExperience && <div className="form-actions field-profile-actions">
                    <button type="button" className="button button-outline" onClick={()=>{goToFarmerView("home");requestAnimationFrame(()=>document.getElementById("biblioteca")?.scrollIntoView());}}>Biblioteca</button>
                    <button className="button button-outline" type="button" onClick={()=>goToFarmerView("reports")}>Historial de reportes</button>
                    <button className="button button-green" type="button" onClick={()=>goToFarmerView("tasks")}>Ver tareas</button>
                  </div>}
                </section>}
                {fieldExperience && <section className="card farmer-offline-settings">
                  <div className="field-card-title"><Download size={21} aria-hidden="true"/><h2>Sin conexión</h2></div>
                  <p>Guarda los datos de tu parcela en este dispositivo. Los reportes y las respuestas a tus tareas se envían cuando recuperas la conexión.</p>
                  <div className="form-actions field-profile-actions">
                    <button type="button" className="button button-outline" disabled={busy||!selected} onClick={()=>void downloadFieldData()}><Download size={17}/> Guardar datos de la parcela</button>
                    {pendingRecords.length>0&&<button type="button" className="button button-outline" disabled={syncing} onClick={()=>void syncField()}><RefreshCw size={17}/> Sincronizar pendientes</button>}
                  </div>
                  {syncError&&<ErrorNotice message={syncError}/>}
                  {pendingRecords.length>0&&<ul className="list-stack">{pendingRecords.map(record=><li key={record.id} className="list-row"><span className="list-copy">{record.body.title}</span><strong>Pendiente</strong></li>)}</ul>}
                </section>}
                <section className="card account-options">
                  <div className="field-card-title"><Settings2 size={21} aria-hidden="true"/><h2>Preferencias</h2></div>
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
                <section className="card account-plan-section" id="planes">
                  <div className="field-card-title"><Leaf size={21} aria-hidden="true"/><h2>Modalidad de cuenta</h2></div>
                  {crops.data&&<p>{crops.data.length === 1 ? "1 cultivo activo" : `${crops.data.length} cultivos activos`}.</p>}
                  <AccountPlans current={auth.profile.modality === "premium" ? "premium" : "free"} onSelectFree={()=>open("free-plan")} />
                </section>
                <section className="card field-profile-security">
                  <div className="field-card-title"><ShieldCheck size={21} aria-hidden="true"/><h2>Acceso y seguridad</h2></div>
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
                  <div className="field-profile-security-actions">
                    <a className="button button-outline" href="/privacidad">Privacidad</a>
                    <button type="button" className="button button-outline" onClick={()=>action(async()=>{
                      const {error}=await supabase().auth.resetPasswordForEmail(auth.session!.user.email!,{
                        redirectTo:window.location.origin+"/auth/restablecer",
                      });
                      if(error) throw error;
                    },"Revisa tu correo para cambiar tu contraseña.",false)}>Cambiar contraseña</button>
                    <button type="button" className="button button-outline" onClick={logout}><LogOut size={16}/> {auth.otherAccounts.length ? "Cerrar todas las sesiones" : "Cerrar sesión"}</button>
                    {fieldExperience&&selected&&<button type="button" className="button button-danger" onClick={()=>open("delete-parcel",selected)}>Eliminar parcela · {selected.name}</button>}
                    <button type="button" className="button button-danger" onClick={()=>open("delete-account")}><Trash2 size={17}/> Eliminar mi cuenta</button>
                  </div>
                </section>
              </div>
            </div>
          )}
          {view === "notifications" && (
            <>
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
      {fieldExperience && view!=="tasks" && <>
        <button type="button" className="button field-camera" aria-label="Reportar con foto" title="Reportar con foto"
          onClick={()=>selected ? cameraInput.current?.click() : void addParcel()}><Camera size={24} aria-hidden="true"/></button>
        <input hidden ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={event=>{
          const photo=event.currentTarget.files?.[0];
          event.currentTarget.value="";
          if(photo && selected)open("report",undefined,"incident",photo);
        }}/>
      </>}
      {modal && !inlineApply && (
        <Modal
          title={modalTitle(modal)}
          subtitle={
            ["crop", "delete-account", "delete-parcel", "course", "redeem-course"].includes(modal.type)
              ? undefined
              : cropLabel
          }
          onClose={closeModal}
          suspended={parcelLimit !== null}
        >
          {failure && <ErrorNotice message={failure} />}
          {sharedApplyContent}
          {modal.type === "crop" && (
            <form className="form-stack crop-form" onSubmit={submitCrop}>
              {!modal.row && types.error && <ErrorNotice message={types.error} />}
              {modal.row ? (
                <div className="crop-form-species">
                  <CropCover crop={modal.row as Crop}/>
                  <div><small>Tipo de cultivo</small><strong>{modal.row.crop_type?.name ||
                    types.data?.find((type) => type.id === modal.row?.crop_type_id)?.name || "Cultivo"}</strong></div>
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
              <ParcelLocation key={modal.row?.id??"new"} crop={modal.row} showMap={modal.kind==="location"} />
              <details className="crop-form-extra">
                <summary>Datos opcionales</summary>
                <div className="field-inline">
                  <Input label="Variedad" name="variety" value={modal.row?.variety} />
                  <Input label="Fecha de establecimiento" name="planted_at" type="date" value={modal.row?.planted_at?.slice(0, 10)} />
                </div>
              </details>
              <FormActions
                busy={busy || (!modal.row && types.loading)}
                onClose={closeModal}
                label={modal.row ? "Guardar cambios" : "Crear parcela"}
                secondary={modal.row && <button type="button" className="crop-archive" disabled={busy} onClick={() => open("archive", modal.row)}>
                  <Archive size={16} aria-hidden="true"/> Archivar parcela
                </button>}
              />
            </form>
          )}
          {modal.type === "report" && (
            <FarmerReportForm key={modal.recordId} kind={modal.kind} entryTitle={modal.row?.title} fromGuide={!!modal.row?.library_entry_id} cameraPhoto={modal.cameraPhoto} followup={!!modal.row?.parent_report_id} busy={busy} onClose={closeModal} onSubmit={submitReport} />
          )}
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
          {modal.type === "redeem-course" && modal.row && (()=>{
            const course=modal.row;
            return <form className="form-stack" onSubmit={event=>{
              event.preventDefault();
              if (!busy) void action(()=>post(`/learning/courses/${course.id}/redeem`,{expected_cost:course.coin_cost}),"Capacitación canjeada.");
            }}>
              <p>Usarás <strong>{course.coin_cost} monedas</strong> para abrir <strong>{course.title}</strong>. Tus puntos para subir de nivel se conservan.</p>
              <FormActions busy={busy} label="Confirmar canje" onClose={closeModal}/>
            </form>;
          })()}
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
          {modal.type === "delete-parcel" && modal.row && (
            <>
              <p>Eliminarás <strong>{modal.row.name}</strong> junto con sus reportes, tareas, resultados y planes. Esta acción es definitiva.</p>
              <div className="modal-actions">
                <button type="button" className="button button-outline" disabled={busy} onClick={closeModal}>Cancelar</button>
                <button type="button" className="button button-danger" disabled={busy} onClick={()=>void deleteParcel(modal.row!.id)}>
                  {busy ? "Eliminando…" : "Eliminar parcela"}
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
          {modal.type === "course" && modal.row && (
            <CourseDetail courseId={modal.row.id} onComplete={() => reload()} />
          )}
        </Modal>
      )}
      {parcelLimit && <ParcelLimitNotice {...parcelLimit} onClose={closeParcelLimit} />}
    </>
  );
  return (
    <div className={(embedded ? `workspace-main farmer-workspace${fieldExperience ? " field-in-panel" : ""}` : `workspace farmer-workspace farmer-app-layout ${sidebar.className}`)+(view==="tasks"&&selected?" apply-workspace":"")}>
      {content}
    </div>
  );
}
function EmptyParcel({apply=false,onAdd}:{apply?:boolean;onAdd:()=>void}) {
  const {settings}=useLandingStatus();
  return (
    <section className="empty-parcel" aria-labelledby="empty-parcel-title">
      <img src={landingImage(apply ? "empty_apply" : "empty_parcel",settings)} alt="" decoding="async" />
      <h2 id="empty-parcel-title">{apply ? "Cuida tu cultivo paso a paso" : "El primer paso empieza en tu parcela"}</h2>
      <p>{apply ? "Registra tu parcela para consultar su plan de fertilización y las tareas recomendadas." : "Registra un cultivo y comienza a construir su historia, una observación a la vez."}</p>
      <button type="button" className="button button-green" onClick={onAdd}>
        <Plus size={19} aria-hidden="true"/> Registrar mi primer cultivo
      </button>
    </section>
  );
}
function modalTitle(m: ModalState) {
  return (
    (
      {
        crop: m.row ? "Editar parcela" : "Agregar parcela",
        "parcel-service": ({calculations:"Plan de abonamiento",soil:"Análisis de suelo",messages:"Soporte de la parcela"} as Row)[m.kind??""] || "Servicios de la parcela",
        report: "Registra lo que observas",
        "task-guide": m.row?.title || "Detalle de la labor",
        plan: "Asistente de fertilización",
        "report-detail": "Detalle del reporte",
        "plan-detail": "Tu plan de fertilización",
        archive: "Archivar cultivo",
        "delete-parcel": "Eliminar parcela",
        "delete-account": "Eliminar cuenta",
        "professional-access": "Acceso profesional",
        "free-plan": "Cambiar al plan Gratuito",
        course: "Tu capacitación",
        "redeem-course": "Canjear capacitación",
      } as Record<string, string>
    )[m.type] || "AgroCIC"
  );
}

const incidentLabels = {
  waterlogging:"Suelo encharcado", standing_water:"Acumulación de agua", physical_damage:"Daños físicos",
  frost:"Helada", strong_wind:"Viento fuerte", other:"Otro problema",
};

function FarmerReportForm({kind: initialKind, entryTitle, fromGuide, cameraPhoto, followup, busy, onClose, onSubmit}: {
  kind?:string; entryTitle?:string; fromGuide?:boolean; cameraPhoto?:File; followup:boolean; busy:boolean; onClose:()=>void; onSubmit:(event:FormEvent<HTMLFormElement>)=>void;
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
      <input type="hidden" name="severity" value="unknown"/>
      <p>Guarda que hoy visitaste la parcela y no observaste cambios importantes.</p>
    </> : <div className="field">
      <span>Título de la observación</span>
      <strong>{observationTitle(kind, entryTitle)}</strong>
    </div>}
    {fromGuide && <p>Registra las señales que observaste. El reporte quedará en el historial como observación de campo.</p>}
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
    {kind === "incident" && !fromGuide && <>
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
const limaDateTime = () => {
  const now = new Date();
  return `${limaCalendar.format(now)}T${limaClock.format(now)}`;
};

function OfficialObservationGuidance({crop,guidance}:{crop:Crop;guidance?:Row|null}) {
  const history:Row[]=guidance?.history??[];
  const catalog=useResource<Row[]>("/library?q=");
  const related=relatedOfficialGuides(catalog.data??[],crop,history);
  const entries=related.length?related:generalOfficialGuides(catalog.data??[],crop);
  return history.length||entries.length?<div className="automatic-observation-guidance">
    <h3>{history.length?"Según tus observaciones":"Cuidado de tu cultivo"}</h3>{history.length&&guidance?.note&&<p>{guidance.note}</p>}
    {entries.length>0&&<><strong>{related.length?"Fichas oficiales para contrastar síntomas":"Guías oficiales para tu etapa de cultivo"}</strong><p>{related.length?"No es un diagnóstico ni una indicación de aplicar productos.":"Información general para reconocer señales y cuidar el cultivo."}</p>{entries.map(entry=><details key={entry.id}><summary>{entry.title}</summary><p>{entry.symptoms}</p>{(entry.sections??[]).filter((part:Row)=>String(part.title).includes("condiciones favorables")).slice(0,2).map((part:Row,index:number)=><div key={index}><strong>{part.title}</strong><p>{part.content}</p></div>)}<small>Fuente: material oficial de AgroCIC.</small></details>)}</>}
  </div>:null;
}

const fmtRegional=(n:number)=>n.toLocaleString("es-PE",{maximumFractionDigits:2});
function FertilizerPhGuidance({guidance}:{guidance:Row}) {
  const labels:Record<string,string>={yes:"Compatible",caution:"Con cuidado",no:"No recomendado",review:"Por verificar"};
  const groups=[...new Set<string>((guidance.products??[]).map((p:Row)=>p.group))];
  return <details className="regional-orientation"><summary>Fertilizantes según el pH</summary>
    <p>{guidance.basis==="own"?"Según tu análisis de suelo validado.":guidance.basis==="reference"?"Según la muestra regional de referencia, no una medición de tu parcela.":"Guía general del equipo agronómico. No conocemos el pH de tu parcela."}</p>
    {guidance.ph!=null&&<p>pH: {fmtRegional(guidance.ph)}{guidance.band==="acid"?" · Ácido":guidance.band==="alkaline"?" · Alcalino":""}</p>}
    <small>{guidance.note} No indica cantidades ni certifica que un producto sea orgánico.</small>
    {groups.map(group=><details key={group}><summary>{group}</summary>{guidance.products.filter((p:Row)=>p.group===group).map((p:Row)=><p key={p.name}><strong>{p.name}</strong><br/>{p.fit?labels[p.fit]:("Ácido: "+labels[p.acid]+" · Alcalino: "+labels[p.alkaline])}<br/><small>{p.note}</small></p>)}</details>)}
  </details>;
}

function RegionalRecommendation({calculation,onLocate,onEditPlan,onSoil,onAltitude,checking=false}:{calculation:Row;onLocate:()=>void;onEditPlan:()=>void;onSoil:()=>void;onAltitude:(value:number)=>Promise<unknown>;checking?:boolean}) {
  const [altitude,setAltitude]=useState("");
  const source=calculation.source;
  const issues=calculation.diagnostics??[];
  const setup=issues.find((issue:Row)=>issue.code==="official_191_setup");
  const soil=issues.find((issue:Row)=>["own_soil_pending","own_soil_draft","own_soil_required","own_soil_optional"].includes(issue.code));
  const basis=calculation.guidance_basis;
  const altPending=issues.some((issue:Row)=>issue.code==="reference_altitude_pending");
  const history:Row[]=(calculation.runs??[]).filter((run:Row)=>run.status==="calculated" && run.id!==calculation.saved_plan?.id);
  return <div className="fertilization-status">
    <h3>Recomendación para tu parcela</h3>
    <p role="status">{checking&&(calculation.workbook||calculation.saved_plan&&calculation.result)?"Comprobando si tu recomendación sigue vigente…":automaticRecommendationMessage(calculation)}</p>
    {!calculation.workbook&&(setup||issues.some((i:Row)=>['official_191_required','reference_calculation_blocked'].includes(i.code)))&&<button className="button button-green" type="button" disabled={checking} onClick={onEditPlan}>Completar mi plan</button>}
    {basis&&!calculation.workbook&&<div className="regional-orientation"><strong>{basis.label}</strong>{setup&&<p>{basis.message}</p>}
      {basis.own_analysis_status==="pending"&&<p>Tu análisis propio sigue en revisión. La orientación continúa con las fuentes oficiales.</p>}
      {source&&basis.kind==="regional"&&<p>Referencia regional oficial, no es una medición de tu parcela.{source.distance_km!=null&&" · "+source.distance_km.toFixed(1)+" km"}</p>}
      {calculation.regional_summary&&<details><summary>{calculation.regional_summary.sampleCount} muestras oficiales en un radio de {calculation.regional_summary.radiusKm} km</summary><p>Rangos observados, no resultados medidos en tu terreno.{calculation.regional_summary.altitudeIncomplete?" Falta verificar la altitud para comprobar compatibilidad.":""}</p>{calculation.regional_summary.ranges.map((r:Row)=><p key={r.label}>{r.label}: {fmtRegional(r.min)}{r.min!==r.max?" – "+fmtRegional(r.max):""} {r.unit} · {r.count} muestras</p>)}</details>}
    </div>}
    {!calculation.workbook&&soil&&<button className="button button-outline" type="button" disabled={checking} onClick={onSoil}>{soil.code==="own_soil_pending"?"Ver análisis en revisión":"Subir análisis de suelo (opcional)"}</button>}
    {basis&&altPending&&<details className="regional-altitude"><summary>Completar altitud para calcular</summary><form onSubmit={e=>{e.preventDefault();if(altitude.trim()&&Number.isFinite(Number(altitude)))void onAltitude(Number(altitude));}}><label>Altitud en metros sobre el nivel del mar<input aria-label="Altitud de la parcela" type="number" min="-500" max="9000" step="any" value={altitude} onChange={e=>setAltitude(e.target.value)} required placeholder="Ej. 900"/></label><button type="submit" className="button button-outline" disabled={checking||!altitude.trim()}>Guardar altitud</button></form></details>}
    {calculation.diagnostics?.some((issue:Row)=>issue.code==="reference_location_pending") &&
      <button className="button button-outline" type="button" disabled={checking} onClick={onLocate}>Ubicar mi parcela</button>}
    {!checking&&calculation.workbook&&<ProgramSummary program={calculation.workbook}/>}
    {!calculation.workbook&&issues.some((i:Row)=>i.code==="reference_calculation_blocked")&&<p>{issues.find((i:Row)=>i.code==="reference_calculation_blocked").message}</p>}
    {calculation.ph_guidance&&<FertilizerPhGuidance guidance={calculation.ph_guidance}/>}
    {source&&!calculation.saved_plan&&!basis&&<p>{source.type==="own"?"Análisis propio":source.message} · {source.sampled_on}{source.distance_km!=null&&" · "+source.distance_km.toFixed(2)+" km"}</p>}
    {!checking && calculation.saved_plan && source && <>
      <p>Referencia de suelo de {source.locality}{source.sampled_on ? ` · Muestreo del ${date(source.sampled_on)}` : ""}</p>
      {source.type==="weak_reference" && <p>{source.message}</p>}
      <CalculationAmounts result={calculation.result}/>
    </>}
    {history.length>0 && <details><summary>Recomendaciones anteriores (historial)</summary>
      {history.map(run=><details key={run.id}><summary>{date(run.created_at)}</summary>
        {run.result && <CalculationAmounts result={run.result}/>}
      </details>)}
    </details>}
  </div>;
}

function TaskGuide({task,busy,onRecord}:{task:Row;busy:boolean;onRecord:(status:TaskResult,steps:number[])=>void}) {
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
      {["pending","partial"].includes(task.status) && <div className="form-stack">
        <h3>¿Cómo quedó esta tarea?</h3>
        <div className="field-apply-actions">
          {([["completed","La hice"],["partial","La hice en parte"],["skipped","No la hice"]] as const).map(([status,caption])=>
            <button key={status} type="button" className={status==="completed" ? "button button-green" : "button button-outline"}
              disabled={busy} onClick={()=>onRecord(status,[...progress].sort((a,b)=>a-b))}>{caption}</button>
          )}
        </div>
      </div>}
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
        <h3>{["gemini","openai"].includes(proposal.source)?'Sugerencia de IA':'Orientación del historial'}</h3>
        {proposal.provider_status!=='available' && <p>La consulta de IA está indisponible. Tu reporte sigue guardado.</p>}
        {proposal.image_quality==='unclear' && <p>Puedes adjuntar una imagen más clara como seguimiento.</p>}
        {proposal.signal && <p>{proposal.signal}</p>}
        <p>{proposal.question}</p>
        {!!proposal.related_guides?.length&&<section><strong>Fichas de consulta relacionadas (no constituyen diagnóstico)</strong><ul>{proposal.related_guides.map((guide:Row)=><li key={guide.id}>{guide.title}</li>)}</ul></section>}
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
function ParcelHero({crop,crops,mode,onSelect,onAdd,children}:{
  crop:Crop;crops:Crop[];mode:"home"|"apply";onSelect:(crop:Crop)=>void;onAdd?:()=>void;children:ReactNode;
}) {
  const pickerId=useId();
  const [expanded,setExpanded]=useState(false);
  const type=crop.crop_type?.name||"Cultivo";
  const area=crop.area_ha ? `${crop.area_ha} ha` : null;
  const details=[type,label(crop.stage),...(mode==="home"&&area ? [area] : [])].filter(Boolean).join(" · ");
  return <section className={`parcel-hero parcel-hero-${mode}`} aria-label={mode==="home" ? "Ficha de la parcela" : "Datos y fechas de mi parcela"}>
    <CropCover crop={crop} className="parcel-hero-photo" priority/>
    <div className="parcel-hero-content">
      <div className="parcel-hero-identity">
        {mode==="apply" && <p className="parcel-hero-meta">{details}</p>}
        <h2><button type="button" className="parcel-hero-title" aria-expanded={expanded} aria-controls={pickerId}
          aria-label={`Cambiar parcela. Parcela activa: ${crop.name}`} onClick={()=>setExpanded(value=>!value)}>
          <span>{crop.name}</span><ChevronDown size={21} aria-hidden="true"/>
        </button></h2>
        {mode==="home" && <p className="parcel-hero-meta">{details}</p>}
        <p className="parcel-hero-location"><MapPin size={17} aria-hidden="true"/>{crop.location_label || "Ubicación por completar"}</p>
        {mode==="apply" && <p className="parcel-hero-area"><Scan size={17} aria-hidden="true"/><strong>{area || "Superficie por completar"}</strong></p>}
        {onAdd && <button type="button" className="button parcel-hero-button" onClick={onAdd}><Plus size={18} aria-hidden="true"/> Agregar parcela</button>}
      </div>
      <div id={pickerId} className="parcel-hero-picker" hidden={!expanded}>
        {crops.map(item=><button className="parcel-hero-option" key={item.id} type="button"
          aria-pressed={item.id===crop.id} onClick={()=>{setExpanded(false);onSelect(item);}}>
          <CropCover crop={item}/><span>{item.name}</span>{item.id===crop.id && <Check size={16} aria-label="Activa"/>}
        </button>)}
      </div>
      {children}
    </div>
  </section>;
}

function CropCover({crop,className="field-parcel-image",priority=false}: {crop:Crop;className?:string;priority?:boolean}) {
  const image=cropImage(crop);
  const [failed,setFailed]=useState("");
  return <img className={className} src={image===failed ? "/images/hero-farm.webp" : image} alt="" fetchPriority={priority ? "high" : undefined}
    onError={()=>setFailed(image)}/>;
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
function CourseDetail({courseId,onComplete}:{courseId:string;onComplete:()=>void}) {
  const revision=useLearningRevision(true);
  const course=useResource<Row>(`/learning/courses/${courseId}`,revision,true);
  if(course.loading&&!course.data)return <Loading />;
  if(course.error)return <ErrorNotice message={course.error} />;
  const row=course.data;
  if(!row)return null;
  return <div className="course-detail">
    {row.video_path ? <UploadedTrainingVideo key={row.video_path} id={courseId} path={row.video_path} title={row.title} image={row.image}
      initialFinished={!!row.watch?.finished_at} initialMarked={!!row.watch?.marked_at} onSeen={onComplete}/>
      : row.youtube_url ? <TrainingVideo key={row.youtube_url} id={courseId} url={row.youtube_url} title={row.title} image={row.image}
      initialFinished={!!row.watch?.finished_at} initialMarked={!!row.watch?.marked_at} onSeen={onComplete} />
      : <LearningCover image={row.image} title={row.title} />}
    <ExpandableDescription text={row.description} />
    {row.lessons?.map((lesson:Row)=><section className="card" key={lesson.position}><h3>{lesson.title}</h3><p>{lesson.body}</p></section>)}
  </div>;
}
