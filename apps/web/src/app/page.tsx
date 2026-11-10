"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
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
  X,
  LayoutDashboard,
  ChartNoAxesCombined,
  ClipboardList,
  UserRound,
  Settings2,
  ShieldCheck,
  Play,
  BookOpen,
} from "lucide-react";
import { Brand } from "@/components/brand";

const crops = [
  {
    name: "Cacao",
    image: "cacao.webp",
    detail: "Cada fruto, una historia.",
    place: "La Esperanza",
  },
  {
    name: "Maíz",
    image: "maiz.webp",
    detail: "Acompaña cada etapa.",
    place: "Parcela Norte",
  },
  {
    name: "Café",
    image: "cafe.webp",
    detail: "Del cuidado a la cosecha.",
    place: "El Mirador",
  },
];
const faqs = [
  [
    "¿Puedo gestionar varios cultivos con la misma cuenta?",
    "Sí. Puedes registrar diferentes cultivos y varias parcelas de una misma especie. Cada espacio conserva sus propias tareas, observaciones, planes e historial.",
  ],
  [
    "¿Puedo agregar otros tipos de cultivo?",
    "Puedes registrar un cultivo con la opción “Otro” y describirlo. El catálogo puede ampliarse desde el panel administrativo; las recomendaciones disponibles dependen del contexto y de la revisión agronómica.",
  ],
  [
    "¿Cómo se generan las recomendaciones?",
    "AgroCIC organiza tus observaciones y aplica reglas de orientación. Los problemas que requieren diagnóstico o cambios en un plan pueden enviarse a revisión de un agrónomo. Siempre verás el estado de esa revisión.",
  ],
  [
    "¿Qué pasa si estoy en el campo y no tengo conexión?",
    "La app móvil conserva los registros pendientes en el dispositivo y permite sincronizarlos al recuperar la conexión. Muestra cuáles están guardados localmente y cuáles ya llegaron a tu cuenta.",
  ],
];

function DashboardPreview() {
  const [active, setActive] = useState(2);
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
          <h3>Mis cultivos</h3>
          <span className="example-badge">Vista de ejemplo</span>
        </div>
        <div className="preview-switcher">
          <span>Cultivo activo</span>
          {[2, 0, 1].map((i) => (
            <button
              type="button"
              className={active === i ? "active" : ""}
              key={i}
              onClick={() => setActive(i)}
            >
              <Leaf size={14} />
              {crops[i].name}
              {active === i && <ChevronDown size={13} />}
            </button>
          ))}
          <Link className="add-preview" href="/auth/registro">
            <Plus size={14} />
            <span>Agregar cultivo</span>
          </Link>
        </div>
        <div className="preview-columns">
          <div className="parcel-map">
            <img
              src="/images/field-aerial.webp"
              alt="Vista aérea ilustrativa de una parcela"
            />
            <svg viewBox="0 0 500 250" aria-hidden="true">
              <path
                d="M82 175L132 66 260 37 424 102 383 203 204 222Z"
                fill="#b7f34b18"
                stroke="#f07926"
                strokeWidth="4"
                strokeLinejoin="round"
              />
            </svg>
            <span>
              <MapPin size={13} />
              {crops[active].name} · {crops[active].place}
            </span>
          </div>
          <div className="preview-tasks">
            <h4>Próximas tareas</h4>
            {[
              "Revisar fertilización",
              "Registrar observación",
              "Consultar reportes",
            ].map((t, i) => (
              <div key={t}>
                {i === 1 ? <Camera size={17} /> : <CalendarDays size={17} />}
                <span>{t}</span>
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
          <h3>Mis cultivos</h3>
        </div>
        <div className="phone-selector">
          <img src="/images/cacao.webp" alt="" />
          <span>
            Cacao<strong>La Esperanza</strong>
          </span>
          <ChevronDown size={14} />
        </div>
        <div className="phone-map">
          <img
            src="/images/field-aerial.webp"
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
  const [mobileMenu, setMobileMenu] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const carousel = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [cropOffset, setCropOffset] = useState(0);
  const visibleCrops = [
    ...crops.slice(cropOffset),
    ...crops.slice(0, cropOffset),
  ];
  function scroll(dir: number) {
    if (carousel.current) {
      const el = carousel.current;
      if (el.scrollWidth <= el.clientWidth + 2) {
        setCropOffset((v) => (v + dir + crops.length) % crops.length);
        setPage((v) => (v + dir + 3) % 3);
      } else {
        const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 3;
        const atStart = el.scrollLeft <= 3;
        el.scrollTo({
          left:
            dir > 0 && atEnd
              ? 0
              : dir < 0 && atStart
                ? el.scrollWidth
                : el.scrollLeft + dir * el.clientWidth * 0.75,
          behavior: "smooth",
        });
        setPage((v) => (v + dir + 3) % 3);
      }
    }
  }
  return (
    <main className="landing">
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <header className="floating-header">
        <Brand />
        <nav aria-label="Navegación principal">
          <a href="#plataforma">Plataforma</a>
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#cultivos">Cultivos</a>
        </nav>
        <div className="header-actions">
          <Link className="login-link" href="/auth/ingresar">
            Iniciar sesión
          </Link>
          <Link
            className="button button-orange button-small"
            href="/auth/registro"
          >
            Comenzar <ArrowUpRight size={16} />
          </Link>
        </div>
        <button
          className="mobile-menu-button"
          aria-label={mobileMenu ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={mobileMenu}
          onClick={() => setMobileMenu(!mobileMenu)}
        >
          {mobileMenu ? <X /> : <Menu />}
        </button>
        {mobileMenu && (
          <div className="mobile-nav">
            <a href="#plataforma" onClick={() => setMobileMenu(false)}>
              Plataforma
            </a>
            <a href="#como-funciona" onClick={() => setMobileMenu(false)}>
              Cómo funciona
            </a>
            <a href="#cultivos" onClick={() => setMobileMenu(false)}>
              Cultivos
            </a>
            <Link href="/auth/ingresar">Iniciar sesión</Link>
            <Link href="/auth/registro">
              Comenzar <ArrowUpRight size={16} />
            </Link>
          </div>
        )}
      </header>
      <section className="hero" id="contenido">
        <div className="hero-copy">
          <div className="eyebrow">CENTRO DE INTELIGENCIA DEL CULTIVO</div>
          <h1>
            Tu campo,
            <br />
            <em>en perspectiva.</em>
          </h1>
          <p>
            Gestiona varios cultivos desde una cuenta,
            <br className="mobile-break" /> con un espacio propio para cada uno.
          </p>
          <div className="hero-actions">
            <Link className="button button-orange" href="/auth/registro">
              Conoce AgroCIC <ArrowUpRight size={18} />
            </Link>
            <a className="text-link" href="#plataforma">
              Ver funciones <ArrowDownIcon />
            </a>
          </div>
        </div>
        <div className="hero-landscape">
          <img
            src="/images/hero-farm.webp"
            alt="Cultivos y montañas de la selva alta, entre nubes de la mañana"
            fetchPriority="high"
          />
          <span className="landscape-label">
            <span />
            Café · Cacao · Maíz · Y todo lo que cultivas
          </span>
        </div>
        <div className="hero-product">
          <DashboardPreview />
        </div>
      </section>
      <section className="section crop-section" id="cultivos">
        <div className="section-heading">
          <div>
            <div className="kicker">
              <span />
              UN ESPACIO PARA CADA HISTORIA
            </div>
            <h2>
              Una cuenta.
              <br className="mobile-break" /> Todos tus cultivos.
            </h2>
            <p>
              Añade distintos cultivos y gestiona cada uno con sus propias
              parcelas, tareas y reportes.
            </p>
          </div>
          <div className="carousel-buttons">
            <button aria-label="Cultivos anteriores" onClick={() => scroll(-1)}>
              <ArrowLeft size={19} />
            </button>
            <button aria-label="Siguientes cultivos" onClick={() => scroll(1)}>
              <ArrowRight size={19} />
            </button>
          </div>
        </div>
        <div className="crop-carousel" ref={carousel}>
          {visibleCrops.map((c) => (
            <Link className="crop-card" href="/auth/registro" key={c.name}>
              <img
                src={"/images/" + c.image}
                alt={
                  c.name === "Cacao"
                    ? "Mazorca de cacao en el árbol"
                    : c.name === "Maíz"
                      ? "Mazorcas de maíz entre hojas verdes"
                      : "Cerezas maduras de café"
                }
                loading="lazy"
              />
              <div>
                <span className="crop-icon">
                  <Leaf size={25} />
                </span>
                <h3>{c.name}</h3>
                <p>{c.detail}</p>
                <ArrowUpRight className="crop-arrow" size={23} />
              </div>
            </Link>
          ))}
          <Link href="/auth/registro" className="crop-card add-crop">
            <div className="add-circle">
              <Plus size={28} />
            </div>
            <h3>
              Lo que venga
              <br />
              después.
            </h3>
            <p>
              Tu próximo cultivo también
              <br />
              tiene un lugar aquí.
            </p>
            <span>
              Agregar cultivo <ArrowUpRight size={17} />
            </span>
          </Link>
        </div>
        <div className="carousel-dots" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={page === i ? "active" : ""} />
          ))}
        </div>
      </section>
      <section className="section features-section" id="plataforma">
        <div className="kicker">
          <span />
          DEL DATO A LA ACCIÓN
        </div>
        <h2>
          Todo tu cultivo,
          <br className="mobile-break" /> en un solo lugar.
        </h2>
        <div className="feature-grid">
          <article className="feature-card">
            <div className="feature-visual parcel-feature">
              <img
                src="/images/field-aerial.webp"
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
                <p>Planifica las aplicaciones y registra lo realizado.</p>
              </div>
            </div>
          </article>
          <article className="feature-card">
            <div className="feature-visual camera-feature">
              <img
                src="/images/leaf-report.webp"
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
                <p>Documenta lo que observas y consulta orientación.</p>
              </div>
            </div>
          </article>
        </div>
      </section>
      <section className="section intelligence">
        <div className="intelligence-photo">
          <img
            src="/images/cacao.webp"
            alt="Cacao en distintas etapas de maduración"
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
            cuidar tu cultivo.
          </h2>
          <p>
            El conocimiento del campo y tus observaciones, conectados para
            orientar tus próximos pasos.
          </p>
          <ul>
            {[
              "Seguimiento de riesgos",
              "Orientación con contexto",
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
            de cada cultivo.
          </h2>
          <p>
            Cambia de cultivo y encuentra su información. Lo que pasó, lo que
            sigue y lo que puedes mejorar.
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
        <h2>Del campo a tu próxima decisión.</h2>
        <div className="steps">
          {[
            [
              "Registra tu cultivo",
              "Añade el tipo de cultivo y los datos de tu parcela.",
            ],
            [
              "Cuéntanos qué ocurre",
              "Registra labores, fotos y observaciones.",
            ],
            [
              "Consulta tus próximos pasos",
              "Revisa tareas, historial y orientación agronómica.",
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
            <h2>Herramientas para cada rol.</h2>
          </div>
        </div>
        <div className="roles-grid">
          <Link className="role-card" href="/auth/registro">
            <img
              src="/images/farmer.webp"
              alt="Agricultor observando su cultivo"
              loading="lazy"
            />
            <div>
              <Leaf size={26} />
              <h3>Para agricultores</h3>
              <p>
                Parcelas, labores, reportes y orientación en un mismo lugar.
              </p>
              <span>
                Conocer mi campo <ArrowUpRight size={18} />
              </span>
            </div>
          </Link>
          <Link className="role-card" href="/auth/ingresar?next=/panel">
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
                    src="/images/field-aerial.webp"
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
              <span>
                Ir al panel <ArrowUpRight size={18} />
              </span>
            </div>
          </Link>
        </div>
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
            frecuentes.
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
              <div id={"faq-" + i} hidden={faq !== i}>
                <p>{a}</p>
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
            mejor tus cultivos.
          </h2>
          <p>Un espacio propio para cada cultivo.</p>
          <Link className="button button-forest" href="/auth/registro">
            Explorar AgroCIC <ArrowUpRight size={18} />
          </Link>
        </div>
        <img
          src="/images/farmer.webp"
          alt="Agricultor cuidando su campo"
          loading="lazy"
        />
      </section>
      <footer className="section footer">
        <div>
          <Brand />
          <span className="footer-divider" />
          <p>Centro de Inteligencia del Cultivo</p>
        </div>
        <nav aria-label="Enlaces del pie">
          <a href="#plataforma">Plataforma</a>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/contacto">Contacto</Link>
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
