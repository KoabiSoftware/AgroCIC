"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Leaf, Pause, Play, Plus } from "lucide-react";

type Crop = { name: string; image: string; detail: string };

export function CropCarousel({ crops }: { crops: readonly Crop[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const metrics = useRef({ period: 0, step: 0 });
  const interaction = useRef({ hover: false, focus: false, pointer: false, until: 0 });
  const current = useRef(0);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = crops.length + 1;

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previous = 0;
    let remainder = 0;
    let visible = false;

    function measure() {
      if (!element) return;
      const groups = element.querySelectorAll<HTMLElement>(".crop-carousel-group");
      const first = groups[0]?.firstElementChild as HTMLElement | null;
      const second = groups[1]?.firstElementChild as HTMLElement | null;
      const next = first?.nextElementSibling as HTMLElement | null;
      if (!first || !second || !next) return;
      const old = metrics.current.period;
      const progress = old ? (element.scrollLeft % old) / old : 0;
      const period = second.offsetLeft - first.offsetLeft;
      metrics.current = { period, step: next.offsetLeft - first.offsetLeft };
      element.scrollLeft = period + progress * period;
    }

    function tick(time: number) {
      if (!element) return;
      const elapsed = previous ? Math.min(time - previous, 48) : 0;
      previous = time;
      const state = interaction.current;
      if (!state.hover && !state.focus && !state.pointer && time > state.until) {
        remainder += elapsed * 0.026;
        const pixels = Math.floor(remainder);
        if (pixels) {
          element.scrollLeft += pixels;
          remainder -= pixels;
        }
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      previous = 0;
      remainder = 0;
      if (visible && !document.hidden && !reduced.matches && !paused) {
        frame = requestAnimationFrame(tick);
      }
    }

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [paused]);

  function onScroll() {
    const element = viewport.current;
    const { period, step } = metrics.current;
    if (!element || !period || !step) return;
    // Three identical groups let the track wrap without a visible jump.
    if (!interaction.current.pointer) {
      if (element.scrollLeft >= period * 2) element.scrollLeft -= period;
      else if (element.scrollLeft < period * 0.25) element.scrollLeft += period;
    }
    const next = Math.min(count - 1, Math.floor(((element.scrollLeft % period) + period) % period / step));
    if (current.current !== next) {
      current.current = next;
      setPage(next);
    }
  }

  function navigate(direction: number, index?: number) {
    const element = viewport.current;
    const { period, step } = metrics.current;
    if (!element || !period) return;
    interaction.current.until = performance.now() + 1600;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const left = index === undefined
      ? element.scrollLeft + direction * step
      : period + index * step;
    element.scrollTo({ left, behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <section className="section crop-section" id="cultivos" aria-roledescription="carrusel" aria-labelledby="cultivos-title">
      <div className="section-heading">
        <div>
          <div className="kicker"><span />UN ESPACIO PARA CADA HISTORIA</div>
          <h2 id="cultivos-title">Una cuenta. Todos tus cultivos.</h2>
          <p>Añade distintos cultivos y gestiona cada uno con sus propias parcelas, tareas y reportes.</p>
        </div>
        <div className="carousel-buttons">
          <button type="button" aria-label="Cultivos anteriores" aria-controls="crop-track" onClick={() => navigate(-1)}><ArrowLeft size={17} /></button>
          <button type="button" aria-label="Siguientes cultivos" aria-controls="crop-track" onClick={() => navigate(1)}><ArrowRight size={17} /></button>
        </div>
      </div>
      <div
        className="crop-carousel"
        id="crop-track"
        ref={viewport}
        onScroll={onScroll}
        onMouseEnter={() => { interaction.current.hover = true; }}
        onMouseLeave={() => { interaction.current.hover = false; }}
        onFocusCapture={() => { interaction.current.focus = true; }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) interaction.current.focus = false;
        }}
        onPointerDown={() => { interaction.current.pointer = true; }}
        onPointerUp={() => { interaction.current.pointer = false; interaction.current.until = performance.now() + 1400; }}
        onPointerCancel={() => { interaction.current.pointer = false; }}
      >
        {[0, 1, 2].map((copy) => (
          <div className="crop-carousel-group" key={copy} aria-hidden={copy !== 1 ? true : undefined}>
            {crops.map((crop) => (
              <Link className="crop-card" href="/auth/registro" key={crop.name} tabIndex={copy !== 1 ? -1 : undefined} draggable={false}>
                <img src={"/images/" + crop.image} alt={copy === 1 ? `Cultivo de ${crop.name.toLowerCase()}` : ""} loading="lazy" draggable={false} />
                <div>
                  <span className="crop-icon"><Leaf size={23} /></span>
                  <h3>{crop.name}</h3>
                  <p>{crop.detail}</p>
                  <ArrowUpRight className="crop-arrow" size={21} />
                </div>
              </Link>
            ))}
            <Link href="/auth/registro" className="crop-card add-crop" tabIndex={copy !== 1 ? -1 : undefined} draggable={false}>
              <div className="add-circle"><Plus size={26} /></div>
              <h3>Lo que venga<br />después.</h3>
              <p>Tu próximo cultivo también<br />tiene un lugar aquí.</p>
              <span>Agregar cultivo <ArrowUpRight size={16} /></span>
            </Link>
          </div>
        ))}
      </div>
      <div className="carousel-controls">
        <div className="carousel-dots" aria-label="Elegir cultivo">
          {Array.from({ length: count }, (_, index) => (
            <button type="button" key={index} className={page === index ? "active" : ""} aria-label={index < crops.length ? `Ver ${crops[index].name}` : "Ver otros cultivos"} aria-pressed={page === index} aria-controls="crop-track" onClick={() => navigate(0, index)} />
          ))}
        </div>
        <button type="button" className="carousel-pause" onClick={() => setPaused(!paused)} aria-label={paused ? "Reanudar movimiento de cultivos" : "Pausar movimiento de cultivos"} aria-pressed={paused}>
          {paused ? <Play size={12} /> : <Pause size={12} />}<span>{paused ? "Reanudar" : "Pausar"}</span>
        </button>
      </div>
    </section>
  );
}
