"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Plus,
  Minus,
  MapPin,
  CalendarDays,
  Camera,
  Leaf,
  Layers3,
  CloudSun,
  Check,
  ChevronDown,
  ChevronRight,
  Menu,
  Monitor,
  X,
  LayoutDashboard,
  ChartNoAxesCombined,
  ClipboardList,
  UserRound,
  Settings2,
  ShieldCheck,
  Download,
} from "lucide-react";
import { Brand as AgroBrand } from "@/components/brand";
import { CropCarousel } from "@/components/crop-carousel";
import { AccountPlans } from "@/components/account-plans";
import { landingImage, useLandingStatus, defaultMaintenanceMessage } from "@/components/platform-status";
import { API_URL } from "@/lib/api";
import "./landing.css";

const crops = [
  {
    name: "Café",
    imageSlot: "coffee",
    detail: "Disponible para registrar parcelas.",
  },
  {
    name: "Cacao",
    imageSlot: "cacao",
    detail: "Posible expansión futura.",
  },
  {
    name: "Maíz",
    imageSlot: "corn",
    detail: "Posible expansión futura.",
  },
] as const;
const faqs = [
  [
    "¿Puedo gestionar varios cultivos con la misma cuenta?",
    "El número de parcelas activas depende de tu modalidad. Consulta los cupos vigentes en la sección Planes.",
  ],
  [
    "¿Puedo agregar otros tipos de cultivo?",
    "El servicio inicial está disponible para café. Cacao y otros cultivos son posibles ampliaciones futuras.",
  ],
  [
    "¿Cómo se generan las recomendaciones?",
    "Los planes de abonamiento utilizarán análisis de suelo y fórmulas del equipo agronómico. El cálculo está pendiente de configuración.",
  ],
  [
    "¿Qué pasa si estoy en el campo y no tengo conexión?",
    "La app móvil conserva los registros pendientes en el dispositivo y permite sincronizarlos al recuperar la conexión. Muestra cuáles están guardados localmente y cuáles ya llegaron a tu cuenta.",
  ],
];

const Brand = AgroBrand;
const exampleParcels = ["El Mirador", "Los Cedros"];
const exampleTasks = [
  { title: "Revisar fertilización", icon: CalendarDays },
  { title: "Registrar observación", icon: Camera },
  { title: "Consultar reportes", icon: ClipboardList },
];

function DashboardPreview() {
  const [active, setActive] = useState(exampleParcels[0]);
  const {settings}=useLandingStatus();
  return (
    <div
      className="product-preview"
      aria-label="Vista de ejemplo de la plataforma"
    >
      <aside className="preview-sidebar">
        <Brand dark linked={false} />
        {[
          [LayoutDashboard, "Resumen"],
          [MapPin, "Parcelas"],
          [Leaf, "Fertilización"],
          [ClipboardList, "Reportes"],
          [ChartNoAxesCombined, "Progreso"],
        ].map(([Icon, title], i) => {
          const I = Icon as typeof Leaf;
          return (
            <div key={String(title)} className={i === 0 ? "current" : ""}>
              <I size={17} />
              <span>{String(title)}</span>
            </div>
          );
        })}
        <span className="preview-sidebar-note">
          Un espacio para cada cultivo.
        </span>
      </aside>
      <div className="preview-main">
        <div className="preview-heading">
          <h3>Mis parcelas</h3>
          <span className="example-badge">Vista de ejemplo</span>
        </div>
        <div className="preview-switcher">
          <label className="preview-parcel-choice">
            <Leaf size={18} aria-hidden="true" />
            <select aria-label="Parcela de ejemplo" value={active} onChange={event=>setActive(event.target.value)}>
              {exampleParcels.map(parcel=><option key={parcel}>{parcel}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
          <Link className="add-preview" href="/auth/registro" aria-label="Agregar parcela">
            <Plus size={14} />
            <span>Agregar parcela</span>
          </Link>
        </div>
        <div className="preview-columns">
          <div className="parcel-map">
            <img
              src={landingImage("map",settings)}
              alt="Vista aérea ilustrativa de una parcela"
            />
            <svg viewBox="0 0 500 250" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M82 175L132 66 260 37 424 102 383 203 204 222Z"
                fill="#009f0818"
                stroke="var(--brand-green)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            </svg>
            <span key={active} className="parcel-selection" aria-live="polite">
              <MapPin size={13} />
              Café · {active}
            </span>
          </div>
          <div className="preview-tasks">
            <h4>Próximas tareas</h4>
            {exampleTasks.map(({title, icon: Icon}) => (
              <div key={title}>
                <Icon size={17} aria-hidden="true" />
                <span>{title}</span>
                <ChevronRight size={14} />
              </div>
            ))}
          </div>
        </div>
        <div className="preview-bottom">
          <span>
            <ShieldCheck size={14} />
            Cada cultivo conserva su propio historial.
          </span>
          <span>
            <Camera size={14} />
            Reporte con foto
          </span>
          <span>
            <CalendarDays size={14} />
            En seguimiento
          </span>
        </div>
      </div>
    </div>
  );
}
function PhonePreview() {
  const {settings}=useLandingStatus();
  return (
    <div className="phone-frame">
      <div className="phone-status">
        <span>9:41</span>
        <span>••• ▰</span>
      </div>
      <div className="phone-island" />
      <div className="phone-content">
        <Brand dark linked={false} />
        <div className="phone-heading">
          <span>Tu campo, al día</span>
          <h3>Mis parcelas</h3>
        </div>
        <div className="phone-selector">
          <img src={landingImage("coffee",settings)} alt="" />
          <span>
            Café<strong>La Esperanza</strong>
          </span>
          <ChevronDown size={14} />
        </div>
        <div className="phone-map">
          <img
            src={landingImage("map",settings)}
            alt="Parcela vista desde arriba"
          />
          <span>
            <MapPin size={11} />
            La Esperanza
          </span>
        </div>
        <div className="phone-info">
          <span className="dot" />
          Información actualizada
        </div>
        <h4>Próximas tareas</h4>
        <div className="phone-task">
          <CalendarDays size={15} />
          Revisar fertilización
          <ChevronRight size={12} />
        </div>
        <div className="phone-task">
          <ClipboardList size={15} />
          Registrar observación
          <ChevronRight size={12} />
        </div>
        <div className="phone-camera">
          <Camera size={16} />
          Reportar con foto
        </div>
        <div className="phone-nav">
          {[
            [LayoutDashboard, "Inicio"],
            [Leaf, "Aplicar"],
            [ChartNoAxesCombined, "Progreso"],
            [UserRound, "Perfil"],
          ].map(([Icon, title], i) => {
            const I = Icon as typeof Leaf;
            return (
              <span key={String(title)} className={i === 0 ? "active" : ""}>
                <I size={17} />
                {String(title)}
              </span>
            );
          })}
        </div>
      </div>
      <div className="phone-home" />
    </div>
  );
}

export default function Landing() {
  const {settings}=useLandingStatus();
  const [updatePlatform,setUpdatePlatform]=useState<"android"|"windows"|null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const landing = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState("");
  useEffect(()=>{
    const query=new URLSearchParams(location.search);
    if(query.has("actualizacion"))setUpdatePlatform(query.get("plataforma")==="windows"?"windows":"android");
  },[]);
  const hasDownload=!!settings?.download_enabled&&!!settings?.android_version_code;
  const hasWindowsDownload=!!settings?.windows_version_code;
  const updateVersion=updatePlatform==="windows"?settings?.windows_version_name:hasDownload&&updatePlatform?settings?.android_version_name:null;

  useEffect(() => {
    const root = landing.current;
    if (!root || !("IntersectionObserver" in window)) return;
    const elements = root.querySelectorAll<HTMLElement>(
      ".section-heading, .features-section > .kicker, .features-section > h2, .feature-card, .intelligence, .companion-device, .companion-copy, .how-section, .roles-grid, .faq-section, .final-cta, .footer",
    );
    const reveal = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          reveal.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -20px 0px" });
    elements.forEach((element) => {
      element.dataset.reveal = "";
      reveal.observe(element);
    });
    root.dataset.motionReady = "true";
    const visibleSections = new Set<string>();
    const navigation = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visibleSections.add(entry.target.id);
        else visibleSections.delete(entry.target.id);
      });
      setActiveSection([...visibleSections].at(-1) || "");
    }, { rootMargin: "-15% 0px -55% 0px", threshold: 0 });
    root.querySelectorAll("#cultivos, #plataforma, #como-funciona, #planes").forEach((section) => navigation.observe(section));
    const sentinel = root.querySelector(".header-sentinel");
    const header = new IntersectionObserver(([entry]) => {
      root.dataset.scrolled = String(!entry.isIntersecting);
    });
    if (sentinel) header.observe(sentinel);
    return () => {
      reveal.disconnect();
      navigation.disconnect();
      header.disconnect();
      delete root.dataset.motionReady;
    };
  }, []);

  useEffect(() => {
    const progress = landing.current?.querySelector<HTMLElement>(".header-progress > span");
    if (!progress) return;
    let frame = 0;
    function update() {
      frame = 0;
      const available = document.documentElement.scrollHeight - window.innerHeight;
      progress!.style.transform = `scaleX(${available > 0 ? Math.min(1, Math.max(0, window.scrollY / available)) : 0})`;
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenu) return;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenu(false);
        landing.current?.querySelector<HTMLButtonElement>(".mobile-menu-button")?.focus();
      }
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [mobileMenu]);

  return (
    <main className="landing" ref={landing}>
      <span className="header-sentinel" aria-hidden="true" />
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <header className="floating-header">
        <span className="header-progress" aria-hidden="true"><span /></span>
        <Brand />
        <nav aria-label="Navegación principal">
          <a href="#plataforma" aria-current={activeSection === "plataforma" ? "location" : undefined}>Plataforma</a>
          <a href="#como-funciona" aria-current={activeSection === "como-funciona" ? "location" : undefined}>Cómo funciona</a>
          <a href="#cultivos" aria-current={activeSection === "cultivos" ? "location" : undefined}>Cultivos</a>
          <a href="#planes" aria-current={activeSection === "planes" ? "location" : undefined}>Planes</a>
        </nav>
        <div className="header-actions">
          <Link
            className="button button-green button-small"
            href="/auth/ingresar"
          >
            Comenzar <ArrowUpRight size={16} />
          </Link>
        </div>
        <button
          className="mobile-menu-button"
          aria-label={mobileMenu ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={mobileMenu}
          aria-controls="mobile-navigation"
          onClick={() => setMobileMenu(!mobileMenu)}
        >
          {mobileMenu ? <X /> : <Menu />}
        </button>
        {mobileMenu && (
          <div className="mobile-nav" id="mobile-navigation">
            <a href="#plataforma" onClick={() => setMobileMenu(false)}>
              Plataforma
            </a>
            <a href="#como-funciona" onClick={() => setMobileMenu(false)}>
              Cómo funciona
            </a>
            <a href="#cultivos" onClick={() => setMobileMenu(false)}>
              Cultivos
            </a>
            <a href="#planes" onClick={() => setMobileMenu(false)}>Planes</a>
          </div>
        )}
      </header>
      <section className="hero" id="contenido">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="hero-emblem" aria-hidden="true"><Leaf size={20} /></span>
            CENTRO DE INTELIGENCIA DEL CULTIVO
          </div>
          <h1>
            Tu campo,
            <br />
            <em>en perspectiva</em>
          </h1>
          <p>
            Organiza tu cafetal, guarda tus análisis de suelo y registra cada abonamiento.
          </p>
          {settings?.maintenance&&<p className="landing-platform-notice" role="status">{settings.maintenance_message||defaultMaintenanceMessage}</p>}
          {updateVersion&&<p className="landing-release-label" role="status">Nueva actualización disponible · {updateVersion}</p>}
          <div className="hero-actions">
            {hasDownload&&<a className={`button button-green hero-download-android ${updatePlatform==="android"?"highlight-download":""}`} href={`${API_URL}/platform/android/download`}>
              <Bot className="download-platform-icon" size={22} aria-hidden="true" />
              <span>Descargar APK para Android</span><Download size={19} aria-hidden="true" />
            </a>}
            {hasWindowsDownload&&<a className={`button button-green hero-download-desktop ${updatePlatform==="windows"?"highlight-download":""}`} href={`${API_URL}/platform/windows/download`}>
              <Monitor className="download-platform-icon" size={22} aria-hidden="true" />
              <span>{settings?.windows_download_format === "installer" ? "Instalar en escritorio" : "Descargar para Windows"}</span>
              <Download size={18} aria-hidden="true" />
            </a>}
            <a className="text-link" href="#plataforma">
              Ver funciones <ArrowDownIcon />
            </a>
          </div>
        </div>
        <div className="hero-landscape">
          <img
            src={landingImage("hero",settings)}
            alt="Cultivos y montañas de la selva alta, entre nubes de la mañana"
            fetchPriority="high"
          />
        </div>
        <div className="hero-product">
          <DashboardPreview />
        </div>
      </section>
      <CropCarousel crops={crops.map(({name, imageSlot, detail})=>({name, detail, image:landingImage(imageSlot,settings)}))} />
      <section className="section features-section" id="plataforma">
        <div className="kicker">
          <span />
          DEL DATO A LA ACCIÓN
        </div>
        <h2>
          Todo tu cultivo,
          <br className="mobile-break" /> en un solo lugar
        </h2>
        <div className="feature-grid">
          <article className="feature-card">
            <div className="feature-visual parcel-feature">
              <img
                src={landingImage("map",settings)}
                alt="Vista aérea de las parcelas"
                loading="lazy"
              />
              <div className="parcel-float">
                <strong>Mis parcelas</strong>
                <span>
                  <MapPin size={12} />
                  El Mirador
                </span>
                <span>
                  <MapPin size={12} />
                  La Esperanza
                </span>
                <span>
                  <MapPin size={12} />
                  Parcela Norte
                </span>
              </div>
              <MapPin className="floating-pin" size={34} />
            </div>
            <div className="feature-text">
              <MapPin />
              <div>
                <h3>Parcelas y tareas</h3>
                <p>Organiza tu campo y las labores de cada día.</p>
              </div>
            </div>
          </article>
          <article className="feature-card">
            <div className="feature-visual calendar-feature">
              <div className="mini-calendar">
                <div>
                  <CalendarDays size={17} />
                  <strong>Fertilización</strong>
                </div>
                <header>
                  <ChevronRight className="flip" size={14} />
                  <span>Marzo</span>
                  <ChevronRight size={14} />
                </header>
                <div className="calendar-days">
                  {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
                    <b key={i}>{d}</b>
                  ))}
                  {Array.from({ length: 21 }, (_, i) => (
                    <span
                      key={i}
                      className={[3, 9, 15].includes(i) ? "marked" : ""}
                    >
                      {[3, 9, 15].includes(i) ? <Check size={15} /> : ""}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="feature-text">
              <CalendarDays />
              <div>
                <h3>Fertilización</h3>
                <p>Registra lo aplicado. Próximamente, planes basados en el análisis de suelo.</p>
              </div>
            </div>
          </article>
          <article className="feature-card">
            <div className="feature-visual camera-feature">
              <img
                src={landingImage("reports",settings)}
                alt="Hoja observada para documentar cambios en el cultivo"
                loading="lazy"
              />
              <div className="camera-focus" />
              <span>
                <Camera size={22} />
              </span>
            </div>
            <div className="feature-text">
              <Camera />
              <div>
                <h3>Reportes con fotos</h3>
                <p>Documenta lo que observas y compártelo en soporte.</p>
              </div>
            </div>
          </article>
        </div>
      </section>
      <section className="section intelligence">
        <div className="intelligence-photo">
          <img
            src={landingImage("coffee",settings)}
            alt="Frutos de café en la planta"
            loading="lazy"
          />
          <div className="observe-stamp">
            <Leaf size={28} />
            <span>
              Observa.
              <br />
              Registra.
              <br />
              Decide.
            </span>
          </div>
        </div>
        <div className="intelligence-copy">
          <div className="kicker">
            <span />
            INTELIGENCIA AGRONÓMICA
          </div>
          <h2>
            Más contexto para
            <br />
            cuidar tu cultivo
          </h2>
          <p>
            Conserva tu análisis de suelo y consulta las observaciones del agrónomo asignado.
          </p>
          <ul>
            {[
              "Análisis de suelo de tu parcela",
              "Conversaciones de soporte",
              "Revisión agronómica e historial",
            ].map((t) => (
              <li key={t}>
                <Check size={17} />
                {t}
              </li>
            ))}
          </ul>
          <Link className="light-text-link" href="/auth/registro">
            Conoce la plataforma <ArrowUpRight size={18} />
          </Link>
        </div>
      </section>
      <section className="section companion">
        <div className="companion-device">
          <div className="orange-orbit" />
          <PhonePreview />
          <span className="companion-caption">
            <span className="dot" />
            El campo te acompaña.
          </span>
        </div>
        <div className="companion-copy">
          <div className="kicker">
            <span />
            ACOMPAÑAMIENTO DIARIO
          </div>
          <h2>
            Sigue la historia
            <br />
            de cada cultivo
          </h2>
          <p>
            Selecciona una parcela para consultar su historial y las labores pendientes.
          </p>
          {[
            [
              CalendarDays,
              "Tareas y recordatorios",
              "Consulta lo pendiente y registra lo realizado.",
            ],
            [
              CloudSun,
              "Clima y ubicación",
              "Revisa el entorno de tus parcelas.",
            ],
            [
              Layers3,
              "Historial y documentos",
              "Conserva tus registros y exporta reportes.",
            ],
          ].map(([Icon, title, description]) => {
            const I = Icon as typeof Leaf;
            return (
              <div className="companion-feature" key={String(title)}>
                <span>
                  <I size={23} />
                </span>
                <div>
                  <h3>{String(title)}</h3>
                  <p>{String(description)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <section className="section how-section" id="como-funciona">
        <div className="kicker">
          <span />
          ASÍ DE SENCILLO
        </div>
        <h2>Del campo a tu próxima decisión</h2>
        <div className="steps">
          {[
            [
              "Registra tu parcela",
              "Añade la ubicación y los datos de tu parcela de café.",
            ],
            [
              "Cuéntanos qué ocurre",
              "Registra labores, fotos y observaciones.",
            ],
            [
              "Consulta tus próximos pasos",
              "Consulta tareas, aplicaciones realizadas y observaciones.",
            ],
          ].map(([title, description], i) => (
            <article key={title}>
              <span className="step-number">0{i + 1}</span>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              {i < 2 && <div className="step-line" />}
            </article>
          ))}
        </div>
      </section>
      <section className="section roles-section">
        <div className="section-heading">
          <div>
            <div className="kicker">
              <span />
              CULTIVAR TAMBIÉN ES COLABORAR
            </div>
            <h2>Herramientas para cada rol</h2>
          </div>
        </div>
        <div className="roles-grid">
          <article className="role-card">
            <img
              src={landingImage("farmer",settings)}
              alt="Agricultor observando su cultivo"
              loading="lazy"
            />
            <div>
              <Leaf size={26} />
              <h3>Para agricultores</h3>
              <p>
                Parcelas, labores, reportes y orientación en un mismo lugar.
              </p>
            </div>
          </article>
          <article className="role-card">
            <div className="role-admin-art">
              <div className="admin-art-top">
                <span />
                <span />
                <span />
              </div>
              <div className="admin-art-body">
                <aside />
                <div>
                  <span />
                  <img
                    src={landingImage("map",settings)}
                    alt="Parcela en el panel agronómico"
                  />
                  <div>
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            </div>
            <div>
              <Settings2 className="orange" size={27} />
              <h3>
                Para agrónomos
                <br />y administradores
              </h3>
              <p>
                Revisa cultivos asignados y gestiona el conocimiento de la
                plataforma.
              </p>
            </div>
          </article>
        </div>
      </section>
      <section className="section plans-section" id="planes" aria-labelledby="plans-title">
        <div className="section-heading">
          <div>
            <h2 id="plans-title">Planes de AgroCIC</h2>
            <p>Compara cuántas parcelas activas puedes gestionar con cada modalidad.</p>
          </div>
        </div>
        <AccountPlans landing />
      </section>
      <section className="section faq-section">
        <div>
          <div className="kicker">
            <span />
            ANTES DE COMENZAR
          </div>
          <h2>
            Preguntas
            <br />
            frecuentes
          </h2>
          <p>
            Un poco más de claridad
            <br />
            para dar el primer paso.
          </p>
          <Link className="text-link" href="/contacto">
            ¿Tienes otra pregunta? <ArrowUpRight size={17} />
          </Link>
        </div>
        <div className="faq-list">
          {faqs.map(([q, a], i) => (
            <article className={faq === i ? "open" : ""} key={q}>
              <button
                aria-expanded={faq === i}
                aria-controls={"faq-" + i}
                onClick={() => setFaq(faq === i ? null : i)}
              >
                <span>{q}</span>
                {faq === i ? <Minus size={21} /> : <Plus size={21} />}
              </button>
              <div id={"faq-" + i} className="faq-answer" inert={faq !== i} aria-hidden={faq !== i}>
                <div><p>{a}</p></div>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="section final-cta">
        <div>
          <span className="kicker">TU PRÓXIMA ETAPA EMPIEZA AQUÍ</span>
          <h2>
            Empieza a conocer
            <br />
            mejor tu parcela
          </h2>
          <p>Registra tu parcela de café.</p>
          <Link className="button button-forest" href="/auth/registro">
            Explorar AgroCIC <ArrowUpRight size={18} />
          </Link>
        </div>
        <img
          src={landingImage("cta",settings)}
          alt="Agricultor cuidando su campo"
          loading="lazy"
        />
      </section>
      <footer className="section footer">
        <div>
          <Brand dark />
          <span className="footer-divider" />
          <p>Centro de Inteligencia del Cultivo</p>
        </div>
        <nav aria-label="Enlaces del pie">
          <a href="#plataforma">Plataforma</a>
          <a href="#planes">Planes</a>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/contacto">Contacto</Link>
          <a href="#contenido">Volver arriba <ArrowUpRight size={13} /></a>
        </nav>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} AgroCIC</span>
          <span>Tecnología al servicio de quienes cultivan.</span>
        </div>
      </footer>
    </main>
  );
}
function ArrowDownIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M12 4v16m-6-6 6 6 6-6" />
    </svg>
  );
}
