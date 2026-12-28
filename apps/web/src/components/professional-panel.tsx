"use client";
import { useState, useEffect, useCallback, useRef, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  ClipboardList,
  Layers,
  Leaf,
  Users,
  UserRoundCheck,
  BookOpen,
  SlidersHorizontal,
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
  Pause,
  Play,
  Images,
  Globe,
  LayoutDashboard,
  CreditCard,
  ChevronDown,
  Sprout,
} from "lucide-react";
import { LifeBuoy, Search, MapPinned, ListChecks, Inbox, Sliders, MessagesSquare } from "lucide-react";
import "./agronomy.css";
import "./professional-suite.css";
import {cachedResource,resourceKey} from "@/lib/resource-cache";
import {useSoilRevision} from "./soil-live";
import { Brand } from "./brand";
import { CoffeeAdministration, GuideAdministration } from "./coffee-administration";
import { SoilWorkspace } from "./soil-workspace";
import { PlanAdministration } from "./plan-administration";
import { RewardAdministration } from "./reward-admin";
import { CoffeeStaff, FieldReviewQueue } from "./coffee-staff";
import { AssignedParcels, PlanCorrections } from "./parcel-services";
import { useAuth, useApi } from "./auth-provider";
import Workspace, { farmerDestinations, resolveFieldSection } from "./workspace";
import { SetupNotice } from "./auth-form";
import { ExpandableDescription, LearningCover, useLearningRevision, useTableRevision } from "./learning-media";
import { CourseVideoField } from "./course-video-field";
import { uploadSignedFile } from "@/lib/signed-upload";
import { Row, Crop, CropType, date, label } from "@/lib/types";
import { AccountMenu, PersonAvatar, SidebarBrand, SidebarHeader, useSidebar } from "./account-menu";
import { AppearanceButton } from "./appearance";
import { CourseResourcePicker, CourseResources } from "./course-resources";
import { LandingAdmin } from "./landing-admin";
import { AccountUsage } from "./account-usage";
import { ProfessionalDashboard } from "./professional-dashboard";
import { SupportInbox, useSupportRefresh } from "./agronomist-support";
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
  localToday,
  Select,
  Textarea,
  options,
  FormActions,
  WorkspaceModules,
  type WorkspaceModule,
} from "./workspace-ui";

const entries = [
  { id: "dashboard", title: "Dashboard", icon: LayoutDashboard },
  { id: "soil", title: "Suelo y fertilización", icon: Layers },
  { id: "coffee", title: "Configuración de AgroCIC", icon: ShieldCheck, admin: true },
  { id: "guides", title: "Guías de campo", icon: BookOpen },
  { id: "account-plans", title: "Planes de cuenta", icon: Layers, admin: true },
  { id: "reports", title: "Revisar reportes", icon: ClipboardList },
  { id: "plans", title: "Panel de soporte", icon: LifeBuoy },
  { id: "support-requests", title: "Solicitudes de agrónomo", icon: MessagesSquare },
  {
    id: "assignments",
    title: "Asignaciones",
    icon: UserRoundCheck,
    admin: true,
  },
  { id: "users", title: "Usuarios y roles", icon: Users, admin: true },
  { id: "catalog", title: "Tipos de cultivo", icon: Leaf, admin: true },
  { id: "courses", title: "Capacitaciones", icon: BookOpen, admin: true },
  { id: "resources", title: "Recursos", icon: Images, admin: true },
  { id: "landing", title: "Web y mantenimiento", icon: Globe, admin: true },
  {
    id: "rules",
    title: "Guías agronómicas",
    icon: SlidersHorizontal,
    admin: true,
  },
];
const managementGroups=[
  {title:"Agronomía",icon:Sprout,sections:["soil","reports","plans","support-requests","guides"]},
  {title:"Administración",icon:ShieldCheck,sections:["assignments","users","account-plans","catalog","coffee","rules"]},
  {title:"Contenidos y web",icon:Globe,sections:["courses","resources","landing"]},
];
const moduleInfo:Record<string,[string,string,string?]>={
  assignments:["Equipo y parcelas","Vincula cada cultivo con el agrónomo que acompañará al agricultor.","Asignar cultivo"],
  users:["Directorio de personas","Gestiona accesos, roles y planes de cada cuenta.","Agregar persona"],
  "account-plans":["Planes y beneficios","Configura el límite de parcelas y las ofertas disponibles."],
  catalog:["Catálogo de cultivos","Administra las especies que los agricultores pueden registrar.","Nuevo cultivo"],
  coffee:["Configuración y actividad","Consulta el historial administrativo y gestiona los convenios."],
  rules:["Orientaciones de campo","Organiza las guías por cultivo y revisa qué versión está activa.","Nueva guía"],
  courses:["Biblioteca de capacitaciones","Organiza el aprendizaje y configura las recompensas.","Nueva capacitación"],
  resources:["Banco de imágenes","Elige las portadas para tus capacitaciones."],
  landing:["Sitio web y aplicaciones","Gestiona la disponibilidad del servicio, las descargas y las imágenes de portada."]
};
const managementRequests:Record<string,string[]>={
  guides:["/admin/library","/admin/library/feedback","/catalog/crop-types"],
  coffee:["/admin/commercial","/admin/audit","/me/mvp-permissions"],
  dashboard:["/agronomy/dashboard","/soil-workspace/summary"],"support-requests":["/agronomy/support-requests"],soil:["/soil-workspace/summary"],reports:["/agronomy/reports"],plans:["/agronomy/plans","/agronomy/plan-corrections"],
  assignments:["/admin/assignments","/crops","/admin/users"],users:["/admin/users"],catalog:["/admin/crop-types"],courses:["/admin/courses","/admin/rewards/levels","/admin/rewards/rules"],
  resources:["/admin/course-resources"],landing:["/admin/platform"],rules:["/admin/rules","/admin/crop-types"],"account-plans":["/admin/modalities","/admin/plan-offers"],
};
type Edit = { kind: string; row?: Row };
type PanelProps={initialModule?:WorkspaceModule;initialSection?:string;accountPage?:boolean;standaloneFieldRoute?:boolean};
export default function ProfessionalPanel({ initialModule = "manage",initialSection,accountPage,standaloneFieldRoute }:PanelProps) {
  const { scope, profile, loading } = useAuth();
  const router = useRouter();
  const professional = profile?.role === "admin" || profile?.role === "agronomist";
  const redirectToPanel = standaloneFieldRoute && professional;
  useEffect(() => {
    if (redirectToPanel) router.replace(fieldPanelUrl(resolveFieldSection(initialSection)));
  }, [initialSection, redirectToPanel, router]);
  if (redirectToPanel || (standaloneFieldRoute && loading)) return <div className="loading-page"><Loading page /></div>;
  if (standaloneFieldRoute || (accountPage && (!profile || profile.role === "farmer"))) {
    return <Workspace initialSection={initialSection} accountPage={accountPage}/>;
  }
  return <ProfessionalPanelSession key={`${scope.epoch}:${profile?.role??""}:${initialModule}:${initialSection??""}:${accountPage??false}`}
    initialModule={initialModule} initialSection={initialSection} accountPage={accountPage}/>;
}
function fieldPanelUrl(section:string) {
  return `/panel?area=campo${section === "home" ? "" : `&section=${encodeURIComponent(section)}`}`;
}
function ProfessionalPanelSession({ initialModule,initialSection,accountPage }:PanelProps) {
  const sidebar=useSidebar();
  const [revealManagement,setRevealManagement]=useState(false);
  const { api, post, patch } = useApi();
  const auth = useAuth(),
    router = useRouter();
  const [fieldSection,setFieldSection]=useState(initialModule==="field"&&!accountPage ? resolveFieldSection(initialSection) : null);
  const [view, setView] = useState(initialModule!=="field"&&entries.some(row=>row.id===initialSection&&(!row.admin||auth.profile?.role==="admin"))?initialSection!:
      auth.profile?.role==="agronomist" ? "plans" : "dashboard"),
    [revision, setRevision] = useState(0),
    [edit, setEdit] = useState<Edit | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useTransientNotice();
  const [inspecting,setInspecting]=useState<Row|null>(null);
  const [reviewTab,setReviewTab]=useState("inbox");
  const [supportTab,setSupportTab]=useState("plans");
  const [term,setTerm]=useState("");
  const [segment,setSegment]=useState("");
  const [nextView,setNextView]=useState("");
  const navigation=useRef(0);
  useEffect(()=>{setTerm("");},[view]);
  const authorized =
      !!auth.session && !!auth.profile && auth.profile.role !== "farmer",
    admin = auth.profile?.role === "admin";
  const uploadedCourseVideo=useRef<string|undefined>(undefined);
  const [courseVideoProgress,setCourseVideoProgress]=useState<number|null>(null);
  const managing = authorized && !accountPage && fieldSection===null;
  const [supportRevision]=useSupportRefresh();
  const supportQueue=useResource<Row[]>(managing?"/agronomy/support-requests":null,revision+supportRevision);
  const supportCount=(supportQueue.data??[]).filter(r=>r.status!=="resolved").length;
  const warm=useResourceWarmup();
  useEffect(()=>{
    if(!managing)return;
    // Only prime routes available to the current role. The cache belongs to the authenticated session.
    const priority=["soil","reports","plans","guides","dashboard",...(admin?["assignments"]:[])];
    const timers=priority.map((key,i)=>setTimeout(()=>warm(managementRequests[key]),120+i*220));
    return ()=>timers.forEach(clearTimeout);
  },[admin,managing,warm]);
  const learningRevision = useLearningRevision(managing && admin && view === "courses");
  const accountsRevision = useTableRevision(managing && admin && (view==="users"||view==="assignments"), "admin_accounts_revision");
  const deskRevision=useSoilRevision(managing&&["reports","plans"].includes(view),"professional_dashboard_revision");
  const reports = useResource<Row[]>(
      managing && view==="reports" ? "/agronomy/reports" : null,
      revision+deskRevision,
    ),
    plans = useResource<Row[]>(managing&&view==="plans" ? "/agronomy/plans" : null, revision+deskRevision),
    corrections = useResource<Row[]>(managing&&view==="plans" ? "/agronomy/plan-corrections" : null, revision+deskRevision),
    users = useResource<Row[]>(
      managing && admin && (view==="users"||view==="assignments") ? "/admin/users" : null,
      revision + accountsRevision,
      true,
    ),
    crops = useResource<Crop[]>(
      managing && admin && view==="assignments" ? "/crops" : null,
      revision,
    ),
    types = useResource<CropType[]>(
      managing && (view==="catalog"||view==="rules") ? "/admin/crop-types" : null,
      revision,
    ),
    assignments = useResource<Row[]>(
      managing && admin && view==="assignments" ? "/admin/assignments" : null,
      revision,
    ),
    courses = useResource<Row[]>(
      managing && admin && view==="courses" ? "/admin/courses" : null,
      revision + learningRevision,
      true,
    ),
    rules = useResource<Row[]>(
      managing && admin && view==="rules" ? "/admin/rules" : null,
      revision,
    );
  const close = useCallback(() => setEdit(null), []);
  const reload = () => setRevision((v) => v + 1);
  const rewardLevels = useResource<Row[]>(managing && admin && view === 'courses' ? '/admin/rewards/levels' : null, revision);
  const open = (kind: string, row?: Row) => {
    uploadedCourseVideo.current=undefined;
    setError("");
    setEdit({ kind, row });
  };
  useEffect(() => {
    if (!auth.loading && auth.configured && !auth.session) {
      const next=accountPage?"/cuenta":fieldSection?fieldPanelUrl(fieldSection):"/panel";
      router.replace(`/auth/ingresar?next=${encodeURIComponent(next)}`);
    }
  }, [auth.loading, auth.configured, auth.session, router,accountPage,fieldSection]);
  if (!auth.configured) return <SetupNotice />;
  if (auth.loading || !auth.session)
    return (
      <div className="loading-page">
        <Loading page />
      </div>
    );
  if (!auth.profile && !auth.error) return <div className="loading-page"><Loading page /></div>;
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
          <Link href="/app" className="button button-green">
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
  const pageTitle = currentMenu.title;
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
        "Propuesta guardada para revisión.",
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
    if (edit.kind === "account") {
      const payload = { full_name: d.get("full_name"), phone: d.get("phone"), role: d.get("role") };
      return edit.row ? action(async () => {
        const id = edit.row!.id;
        await patch(`/admin/users/${id}`, payload);
        if (id === auth.profile?.id) await auth.refreshProfile();
      }, "Cuenta actualizada.")
        : action(() => post("/admin/users", { ...payload, email: d.get("email"), password: d.get("password") }), "Cuenta creada.");
    }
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
      const source=d.get("video_source");
      const file=d.get("course_video");
      const body = {
        title: d.get("title"),
        slug: d.get("slug"),
        description: d.get("description"),
        cover_resource_id: d.get("cover_resource_id") || null,
        youtube_url: source==="youtube" ? d.get("youtube_url") : null,
        teacher: String(d.get('teacher')||'').trim() || null,
        institution: String(d.get('institution')||'').trim() || null,
        required_level_id: d.get('required_level_id') || null,
        coin_cost: Number(d.get('coin_cost') || 0),
        published: d.has("published"),
      };
      return action(
        async () => {
          let path:string|null|undefined=source==="device"?undefined:null;
          if(source==="device" && !edit.row?.video_path && (!(file instanceof File)||!file.size)){
            throw new Error("Selecciona un video MP4 para guardar la capacitación.");
          }
          if(source==="device" && file instanceof File && file.size>0){
            if(!uploadedCourseVideo.current){
              setCourseVideoProgress(0);
              try{
                const ticket=await post<{path:string;signedUrl:string}>("/admin/course-videos/upload",{size:file.size});
                await uploadSignedFile(ticket.signedUrl,file,"video/mp4",auth.scope.signal,setCourseVideoProgress);
                uploadedCourseVideo.current=ticket.path;
              }finally{setCourseVideoProgress(null);}
            }
            path=uploadedCourseVideo.current;
          }
          const payload={...body,...(path!==undefined?{video_path:path}:{})};
          return edit.row ? patch(`/admin/courses/${edit.row.id}`,payload) : post("/admin/courses",payload);
        },
        "Capacitación guardada.",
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
  async function openManageSection(id:string) {
    const token=++navigation.current;
    setNextView("");
    if(id==="dashboard"&&!sidebar.open)sidebar.expand();
    if(accountPage || fieldSection!==null){router.push(`/panel?section=${id}`);return;}
    const paths=managementRequests[id]??[];
    const missing=paths.some(p=>cachedResource(auth.scope,resourceKey(auth.profile?.role,p))===undefined);
    if(missing){
      setNextView(id);
      await warm(paths);
      if(token!==navigation.current||!auth.scope.isCurrent())return;
      setNextView("");
    }
    setNotice("");setError("");setTerm("");setSegment("");setView(id);
    window.scrollTo({top:0,behavior:"instant"});
  }
  const info=moduleInfo[view];
  const section=entries.find(item=>item.id===view);
  const filterOptions:Record<string,[string,string][]>={
    users:[["farmer","Agricultores"],["agronomist","Agrónomos"],["admin","Administradores"],["paused","Pausadas"]],
    catalog:[["active","Activos"],["off","Inactivos"]],rules:[["active","Activas"],["off","Inactivas"]],
    courses:[["active","Publicadas"],["off","Borradores"]]
  };
  const filterRow=(item:Row)=>{
    const text=[item.name,item.full_name,item.title,item.email,item.phone,item.crop?.name,item.crops?.name,item.agronomist?.full_name,item.profiles?.full_name,
      item.crop_id?cropTitle(item.crop_id):"",item.agronomist_id?userTitle(item.agronomist_id):""].join(" ");
    const simple=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    if(!simple(text).includes(simple(term.trim())))return false;
    if(!segment)return true;
    if(view==="users")return segment==="paused"?item.account_status==="paused":item.role===segment;
    return !!(item.published??item.active)===(segment==="active");
  };
  const visibleRows=info&&resource?.data?resource.data.filter(filterRow):null;
  const inAgronomy=["soil","reports","plans","support-requests","guides"].includes(view);
  const matches=(row:Row)=>[row.title,row.crop?.name,row.crops?.name,row.details?.goal,row.details?.objective,row.justification,row.status]
    .join(" ").toLocaleLowerCase("es").includes(term.trim().toLocaleLowerCase("es"));
  const inbox=view==="reports";
  const deskTab=inbox?reviewTab:supportTab;
  const tabs=inbox?[
    {id:"inbox",name:"Reportes",icon:Inbox,count:reports.data?.length},
    {id:"tasks",name:"Labores",icon:ListChecks},
    {id:"plots",name:"Parcelas",icon:MapPinned},
    ...(auth.profile.role==="agronomist"?[{id:"settings",name:"Reglas de campo",icon:Sliders}]:[])
  ]:[
    {id:"plans",name:"Planes",icon:Leaf,count:plans.data?.length},
    {id:"corrections",name:"Correcciones",icon:MessagesSquare,count:corrections.data?.length}
  ];
  function openFieldSection(id:string) {
    navigation.current++;setNextView("");
    if(fieldSection===null){router.push(fieldPanelUrl(id));return;}
    if(fieldSection!==id){
      window.history.replaceState(null,"",fieldPanelUrl(id));
      setFieldSection(id);
    }
    window.scrollTo({top:0,behavior:"instant"});
  }
  const visibleEntries=entries.filter(entry=>!entry.admin||admin);
  const sectionButton=(m:(typeof entries)[number])=>(
        <button
          type="button"
          className={[m.id==="dashboard"?"sidebar-dashboard":"",managing&&view===m.id?"active":""].join(" ")}
          aria-current={managing && view === m.id ? "page" : undefined}
          title={m.title}
          aria-label={m.title}
          key={m.id}
          onPointerEnter={()=>warm(managementRequests[m.id]??[])}
          onFocus={()=>warm(managementRequests[m.id]??[])}
          onClick={() => openManageSection(m.id)}
        >
          <m.icon />
          <span className="sidebar-label">{m.title}</span>
        </button>
  );
  const sections=managementGroups.map(group=>{
    const links=group.sections.flatMap(id=>visibleEntries.filter(entry=>entry.id===id));
    if(!links.length)return null;
    return <details key={group.title} className="sidebar-section-group" open={revealManagement||group.sections.includes(view)}>
      <summary onClick={()=>links.forEach(link=>warm(managementRequests[link.id]??[]))}><group.icon size={16}/><span>{group.title}</span><ChevronDown size={13} className="sidebar-group-chevron" /></summary>
      <div>{links.map(sectionButton)}</div>
    </details>;
  });
  const fieldNavigation=farmerDestinations.map(item=>(
    <button type="button" key={item.id} title={item.title} aria-label={item.title}
      className={fieldSection&&item.views.includes(fieldSection)?"active":""}
      aria-current={fieldSection&&item.views.includes(fieldSection)?"page":undefined}
      onClick={()=>{
        openFieldSection(item.id);
        if(sidebar.open && window.matchMedia("(max-width: 900px)").matches)sidebar.toggle();
      }}>
      <item.icon aria-hidden="true" /><span className="sidebar-label">{item.title}</span>
    </button>
  ));
  return (
    <div className={`workspace panel-layout ${sidebar.className}`}>
      <aside className="workspace-sidebar">
        <SidebarHeader open={sidebar.open} toggle={sidebar.toggle} />
        <WorkspaceModules active={fieldSection!==null?"field":view==="dashboard"&&!accountPage?"dashboard":"manage"}
          dashboard={sectionButton(entries[0])} onOpenField={()=>openFieldSection("home")} field={fieldNavigation} manage={sections} compact={!sidebar.open}
          onExpand={()=>{setRevealManagement(true);sidebar.expand();}} />
        <SidebarBrand />
      </aside>
      {accountPage ? (
        <Workspace accountPage embedded />
      ) : fieldSection!==null ? (
        <Workspace embedded activeSection={fieldSection} onSectionChange={openFieldSection} />
      ) : (
      <main className="workspace-main">
        <header className="workspace-topbar">
          <h1 className="workspace-module-title">{pageTitle}</h1>
          <div>
            <AppearanceButton />
            <button type="button" className="icon-button" aria-label={`Solicitudes de agrónomo (${supportCount})`} title="Solicitudes de agrónomo" onClick={()=>void openManageSection("support-requests")}><MessagesSquare size={18}/>{supportCount>0&&<span className="notification-dot"/>}</button>
            <AccountMenu logout={logout} from="manage" />
          </div>
        </header>
        {nextView&&<div role="status" aria-label={"Abriendo "+entries.find(e=>e.id===nextView)?.title} className="section-progress"/>}
        <div data-module={view} className={inAgronomy?"workspace-body agronomy-desk":"workspace-body pro-suite"}>
          {inspecting&&admin&&<AccountUsage user={inspecting} close={()=>setInspecting(null)}/>}
          {info&&section&&<section className="suite-head">
            <div><h2>{info[0]}</h2><p>{info[1]}</p></div>
            {info[2]&&<button type="button" className="button button-green" onClick={()=>open(({assignments:"assignment",users:"account",catalog:"catalog",courses:"course",rules:"rule"} as Record<string,string>)[view])}><Plus size={17}/>{info[2]}</button>}
          </section>}
          {info&&resource&&<div className="suite-toolbar">
            <label><Search size={18}/><input type="search" aria-label="Buscar registros" value={term} placeholder={view==="users"?"Buscar por nombre, correo o teléfono":view==="assignments"?"Buscar por parcela o agrónomo":"Buscar por nombre"} onChange={e=>setTerm(e.target.value)}/></label>
            {filterOptions[view]&&<select aria-label="Filtrar registros" value={segment} onChange={e=>setSegment(e.target.value)}><option value="">Todos</option>
              {filterOptions[view].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select>}
            {visibleRows&&<small>{visibleRows.length} de {resource.data?.length}</small>}
          </div>}
          {info&&visibleRows?.length===0&&!!resource?.data?.length&&<div className="suite-empty">Sin coincidencias. <button onClick={()=>{setTerm("");setSegment("");}}>Limpiar filtros</button></div>}
          {(inbox || view==="plans")&&<>
            <nav className="ag-tabs" aria-label={inbox?"Revisión de campo":"Soporte de planes"}>
              {tabs.map(t=><button type="button" key={t.id} aria-pressed={deskTab===t.id}
                onClick={()=>{(inbox?setReviewTab:setSupportTab)(t.id);setTerm("");}}>
                <t.icon size={17}/>{t.name}{t.count!=null&&<span>{t.count}</span>}
              </button>)}
            </nav>
            <div className="ag-intro"><div>
              <h2>{({inbox:"Bandeja de reportes",tasks:"Seguimiento de labores",plots:"Consulta por parcela",settings:"Reglas de campo",plans:"Planes de fertilización",corrections:"Solicitudes de corrección"} as Record<string,string>)[deskTab]}</h2>
              <p>{({inbox:"Revisa lo observado en campo y responde al agricultor.",tasks:"Consulta los antecedentes de labores que requieren atención.",plots:"Elige una parcela para consultar su progreso y brindar asistencia.",settings:"Configura las tareas que recibe el agricultor según sus reportes y la etapa del cultivo.",plans:"Abre un plan para revisar el objetivo, las aplicaciones y el historial.",corrections:"Revisa el motivo de cada solicitud antes de ajustar el plan."} as Record<string,string>)[deskTab]}</p>
            </div>
            {["inbox","plans","corrections"].includes(deskTab)&&<label className="ag-search"><Search size={18}/><input type="search" aria-label="Buscar en la bandeja" placeholder="Buscar por parcela o texto" value={term} onChange={e=>setTerm(e.target.value)}/></label>}</div>
          </>}
          {view === "plans" && !auth.profile.full_name.trim().includes(" ") && <div className="workspace-module-actions"><Link href="/cuenta?desde=manage">Completar nombre y apellido</Link></div>}
          {inbox && reviewTab==="plots" && <section className="card"><AssignedParcels /></section>}
          {inbox && reviewTab==="tasks" && <FieldReviewQueue />}
          {(inbox&&reviewTab==="settings"||view==="coffee") && <CoffeeStaff />}
          {view === "dashboard" && <ProfessionalDashboard navigate={openManageSection} openField={openFieldSection} />}
          {view === "soil" && <SoilWorkspace />}
          {view === "support-requests" && <SupportInbox admin={admin}/>}
          {view === "coffee" && admin && <CoffeeAdministration />}
          {view === "guides" && <GuideAdministration />}
          {view==="rules" && <CoffeeStaff />}
          {view === "account-plans" && admin && <PlanAdministration />}
          {view === "resources" && admin && <CourseResources />}
          {view === "landing" && admin && <LandingAdmin />}
          {view === "courses" && admin && <RewardAdministration onChange={reload} />}
          {notice && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span style={{ flex: 1 }}>{notice}</span>
              <button aria-label="Cerrar mensaje" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          {view === "plans" && supportTab==="corrections" && <section className="card coffee-services">
            <h2>Correcciones pendientes</h2>
            {corrections.error && <ErrorNotice message={corrections.error} onRetry={reload} />}
            {corrections.loading && <Loading />}
            {corrections.data?.length === 0 && <p>Aún no hay correcciones pendientes de las parcelas a tu cargo.</p>}
            {!!corrections.data?.length&&!corrections.data.some(matches)&&<p>No hay coincidencias.</p>}
            {corrections.data?.filter(matches).map(row => {
              const plan = plans.data?.find(item => item.id === row.version?.plan_id);
              return <article key={row.id}><strong>{row.crop?.name ?? "Parcela"} · {date(row.created_at)}</strong>
                <p>{row.justification}</p>
                {plan && <button type="button" onClick={() => open("plan", plan)}>Abrir plan y ver historial</button>}
              </article>;
            })}
          </section>}
          {error && !edit && <ErrorNotice message={error} />}
          {resource?.error && (
            <ErrorNotice message={resource.error} onRetry={reload} />
          )}
          {resource?.loading || (view==="assignments"&&!!assignments.data?.length&&(crops.loading||users.loading)) ? (
            <Loading />
          ) : resource?.error&&!resource.data ? null : (
            <>
              {view === "reports" && reviewTab==="inbox" && (
                <section className="card">
                  <div className="card-header">
                    <h2>Reportes disponibles para revisión</h2>
                    <span className="badge">
                      {reports.data?.length || 0} reportes
                    </span>
                  </div>
                  {reports.data?.length ? (
                    <div className="list-stack">
                      {!reports.data.some(matches)&&<p>No hay coincidencias.</p>}
                      {reports.data.filter(matches).map((r) => (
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
              {view === "plans" && supportTab==="plans" && (
                <section className="card">
                  <div className="card-header">
                    <h2>Planes para acompañar</h2>
                    <span className="badge">
                      {plans.data?.length || 0} planes
                    </span>
                  </div>
                  {plans.data?.length ? (
                    <div className="list-stack">
                      {!plans.data.some(matches)&&<p>No hay coincidencias.</p>}
                      {plans.data.filter(matches).map((p) => (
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
                <div className="table-wrap user-table">
                  <table>
                    <thead>
                      <tr>
                        <th>PERSONA</th>
                        <th>ROL</th>
                        <th>CUENTA</th>
                        <th>PLAN</th>
                        <th>ACCIÓN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.data?.filter(filterRow).map((u) => (
                        <tr key={u.id}>
                          <td>
                            <div className="user-person"><PersonAvatar source={u.avatar_url}/><div>
                              {u.full_name || "Sin nombre"}
                              <small>{u.phone || "Sin teléfono"}</small>
                            </div></div>
                          </td>
                          <td>
                            <span className="badge">{label(u.role)}</span>
                          </td>
                          <td>
                            {u.email || "Sin correo"}
                            <small>{u.account_status === "paused" ? "Pausada" : "Activa"} · {date(u.created_at)}</small>
                          </td>
                          <td><span className="badge">{u.modality==="premium"?"Premium":"Gratuito"}</span>
                            {u.premium_from&&u.premium_until&&<small>{u.premium_from.split("-").reverse().join("/")} – {u.premium_until.split("-").reverse().join("/")}</small>}
                          </td>
                          <td>
                            <div className="account-actions">
                              <button className="icon-button" title="Ver actividad" aria-label={`Ver actividad de ${u.full_name||u.email}`} onClick={()=>setInspecting(u)}><Eye size={17}/></button>
                              <button className="icon-button" aria-label="Editar" title="Editar" onClick={() => open("account", u)}><Pencil size={16} /></button>
                              <button className="icon-button" aria-label={`Asignar plan a ${u.full_name||u.email||"esta cuenta"}`} title="Asignar plan" onClick={()=>open("account-plan",u)}><CreditCard size={16}/></button>
                              {u.id !== auth.profile?.id && <>
                                <button className="icon-button" title={u.account_status === "paused" ? "Reactivar" : "Pausar"}
                                  aria-label={u.account_status === "paused" ? "Reactivar" : "Pausar"} onClick={() => open("account-status", u)}>
                                  {u.account_status === "paused" ? <Play size={16} /> : <Pause size={16} />}
                                </button>
                                <button className="icon-button destructive-icon" aria-label="Eliminar" title="Eliminar" onClick={() => open("account-remove", u)}><Trash2 size={16} /></button>
                              </>}
                            </div>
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
                      {assignments.data.filter(filterRow).map((a) => (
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
                  {types.data?.filter(filterRow).map((t) => (
                    <article className="card course-card" key={t.id}>
                      <img
                        className="course-image"
                        src={"/images/" + (t.image || "hero-farm.webp")}
                        alt={t.name}
                      />
                      <div className="row-between">
                        <h3>{t.name}</h3>
                        <span
                          className={"badge " + (t.active ? "badge-green" : "")}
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
                  {courses.data?.filter(filterRow).map((c) => (
                    <article className="card course-card" key={c.id}>
                      <LearningCover url={c.youtube_url} title={c.title} image={c.image || "farmer.webp"} playable />
                      <span
                        className={"badge " + (c.published ? "badge-green" : "")}
                        style={{ alignSelf: "flex-start", marginBottom: 13 }}
                      >
                        {c.published ? "Publicado" : "Borrador"}
                      </span>
                      <h3>{c.title}</h3>
                      <ExpandableDescription text={c.description} />
                      <div className="account-actions">
                        <button
                          className="icon-button"
                          title="Editar capacitación" aria-label="Editar capacitación"
                          onClick={() => open("course", c)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="icon-button destructive-icon" title="Eliminar capacitación" aria-label="Eliminar capacitación"
                          onClick={() => open("course-remove", c)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </article>
                  ))}
                  {!courses.data?.length && (
                    <div className="card all-width">
                      <Empty
                        title="El aprendizaje comienza con una buena guía."
                        description="Crea una capacitación con su descripción y el video."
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
                      {rules.data.filter(filterRow).map((r) => (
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
                              "badge " + (r.active ? "badge-green" : "")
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
      {edit && (
        <Modal
          title={
            (
              {
                report: "Revisión agronómica",
                plan: "Revisar plan de manejo",
                assignment: "Asignar acompañamiento",
                account: edit.row ? "Editar persona" : "Agregar persona",
                "account-status": edit.row?.account_status === "paused" ? "Reactivar cuenta" : "Pausar cuenta",
                "account-plan": "Asignar plan",
                "account-remove": "Eliminar acceso",
                catalog: edit.row
                  ? "Editar tipo de cultivo"
                  : "Nuevo tipo de cultivo",
                course: edit.row ? "Editar capacitación" : "Nueva capacitación",
                "course-remove": "Eliminar capacitación",
                rule: edit.row
                  ? "Editar guía agronómica"
                  : "Nueva guía agronómica",
                revoke: "Revocar asignación",
              } as Record<string, string>
            )[edit.kind]
          }
          subtitle={edit.kind.startsWith("account") ? edit.row?.full_name : undefined}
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
              <PlanCorrections cropId={edit.row.crop_id} planId={edit.row.id} onChange={reload} />
              {edit.row.status === "review_requested" ? (
                <form className="form-stack" onSubmit={save}>
                  <Select
                    label="Resultado de la revisión"
                    name="status"
                    options={options(["changes_requested"])}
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
                  .filter((u) => u.role === "agronomist" && u.account_status !== "paused")
                  .map((u) => ({ value: u.id, label: u.full_name || u.id }))}
              />
              <p className="notice-small">
                El agrónomo tendrá acceso al contexto y los reportes de este
                cultivo. Puedes revocar la asignación después.
              </p>
              {!users.data?.some((u) => u.role === "agronomist" && u.account_status !== "paused") && (
                <p className="alert alert-info">
                  Primero asigna el rol Agrónomo a una cuenta desde Usuarios y
                  roles.
                </p>
              )}
              <FormActions
                busy={
                  busy ||
                  !crops.data?.length ||
                  !users.data?.some((u) => u.role === "agronomist" && u.account_status !== "paused")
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
          {edit.kind === "account" && (
            <form className="form-stack" onSubmit={save}>
              <label className="field">Nombre completo<input name="full_name" defaultValue={edit.row?.full_name} required maxLength={120} /></label>
              <Input label="Teléfono (opcional)" type="tel" name="phone" value={edit.row?.phone} />
              {edit.row ? <p className="notice-small">{edit.row.email}</p> : <>
                <label className="field">Correo de acceso<input type="email" name="email" required maxLength={254} autoComplete="off" /></label>
                <label className="field">Contraseña inicial<input type="password" name="password" required minLength={10} maxLength={72} autoComplete="new-password" /></label>
              </>}
              <Select
                label="Rol de la persona"
                name="role"
                options={options(["farmer", "agronomist", "admin"])}
                value={edit.row?.role || "farmer"}
              />
              <p className="notice-small">
                Un administrador puede gestionar personas, contenidos y
                asignaciones. Un agrónomo sólo revisa los cultivos que tiene
                asignados. Revisa el permiso antes de confirmarlo.
              </p>
              <FormActions
                busy={busy}
                onClose={close}
                label={edit.row ? "Guardar cambios" : "Crear cuenta"}
              />
            </form>
          )}
          {edit.kind === "account-plan" && edit.row && <AccountPlanEditor row={edit.row} busy={busy} onClose={close}
            onSave={body=>void action(async()=>{
              await patch(`/admin/users/${edit.row!.id}/plan`,body);
              if(edit.row!.id===auth.profile?.id)await auth.refreshProfile();
            },"Plan asignado.")} />}
          {edit.kind === "account-status" && edit.row && (
            <>
              <p>{edit.row.account_status === "paused" ? "La persona podrá volver a iniciar sesión." : "Se cerrarán sus sesiones y el acceso quedará suspendido hasta que lo reactives."}</p>
              <div className="modal-actions">
                <button className="button button-outline" onClick={close}>Cancelar</button>
                <button className="button button-green" disabled={busy} onClick={() => {
                  const paused = edit.row!.account_status === "paused";
                  void action(() => patch(`/admin/users/${edit.row!.id}/status`, {status: paused ? "active" : "paused"}), paused ? "Cuenta reactivada." : "Cuenta pausada.");
                }}>{edit.row.account_status === "paused" ? "Reactivar cuenta" : "Pausar cuenta"}</button>
              </div>
            </>
          )}
          {edit.kind === "account-remove" && edit.row && (
            <>
              <p>La persona perderá el acceso y su cuenta desaparecerá de la lista. Sus expedientes y el historial se conservarán.</p>
              <div className="modal-actions">
                <button className="button button-outline" onClick={close}>Cancelar</button>
                <button className="button button-danger" disabled={busy} onClick={() => void action(
                  () => api(`/admin/users/${edit.row!.id}`, {method: "DELETE"}), "Acceso eliminado.",
                )}>Eliminar acceso</button>
              </div>
            </>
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
              <CourseResourcePicker initial={edit.row?.cover_resource_id} fallback={edit.row?.image} />
              <CourseVideoField key={`course-${edit.row?.id || "new"}`} isNew={!edit.row} uploaded={!!edit.row?.video_path}
                youtube={edit.row?.youtube_url} title={edit.row?.title || "Capacitación"} progress={courseVideoProgress}
                onFileChange={()=>{uploadedCourseVideo.current=undefined;}} />
              <Input label="Docente" name="teacher" value={edit.row?.teacher ?? ''} />
              <Input label="Costo en monedas (0 para acceso libre)" name="coin_cost" type="number" min={0} max={100000} step="1" value={edit.row?.coin_cost ?? 0} required />
              <Input label="Universidad o institución" name="institution" value={edit.row?.institution ?? ''} />
              <label className="field">Nivel mínimo<select name="required_level_id" defaultValue={edit.row?.required_level_id ?? ''}>
                <option value="">Abierta a todos</option>
                {rewardLevels.data?.map(level=><option key={level.id} value={level.id}>{level.label} · {level.minimum_points} puntos</option>)}
              </select></label>
              <label className="check-label">
                <input
                  type="checkbox"
                  name="published"
                  defaultChecked={edit.row?.published || false}
                />
                Publicar para los agricultores
              </label>
              <FormActions busy={busy} onClose={close} />
            </form>
          )}
          {edit.kind === "course-remove" && edit.row && <><p>La capacitación «{edit.row.title}» saldrá del catálogo. Se conservará el historial de quienes la vieron.</p>
            <div className="modal-actions"><button className="button button-outline" onClick={close}>Cancelar</button>
              <button className="button button-danger" disabled={busy} onClick={()=>void action(()=>api(`/admin/courses/${edit.row!.id}`,{method:"DELETE"}),"Capacitación eliminada.")}>Eliminar capacitación</button>
            </div></>}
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

function AccountPlanEditor({row,busy,onSave,onClose}:{row:Row;busy:boolean;onSave:(body:{plan:string;from?:string;until?:string})=>void;onClose:()=>void}) {
  const [plan,setPlan]=useState(row.modality==="premium"||row.premium_until>=localToday()?"premium":"free");
  const [from,setFrom]=useState(row.premium_until>=localToday()?row.premium_from:localToday());
  const [until,setUntil]=useState(row.premium_until>=localToday()?row.premium_until:"");
  return <form className="form-stack" onSubmit={event=>{
    event.preventDefault();
    if(!busy)onSave(plan==="premium"?{plan,from,until}:{plan});
  }}>
    <label className="field">Plan <select value={plan} onChange={event=>setPlan(event.target.value)}>
      <option value="free">Gratuito</option><option value="premium">Premium</option>
    </select></label>
    {plan==="premium"&&<>
      <div className="plan-dates">
        <label className="field">Desde<input type="date" value={from} onChange={event=>setFrom(event.target.value)} required/></label>
        <label className="field">Hasta<input type="date" value={until} min={from>localToday()?from:localToday()} onChange={event=>setUntil(event.target.value)} required/></label>
      </div>
      <p className="notice-small">El último día está incluido. Se aplica la hora de Perú.</p>
    </>}
    {plan==="free"&&<p className="notice-small">El cambio se aplica al guardar. Conserva las parcelas existentes y aplica el cupo Gratuito a nuevas altas.</p>}
    <FormActions busy={busy} onClose={onClose} label="Guardar plan"/>
  </form>;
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
