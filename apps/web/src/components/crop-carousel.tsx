"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Leaf } from "lucide-react";

type Crop = { name: string; image: string; detail: string };

function scrollToCrop(track: HTMLDivElement, index: number, behavior: ScrollBehavior = "instant") {
  const first = track.children[0] as HTMLElement | undefined;
  const target = track.children[index] as HTMLElement | undefined;
  if (first && target) track.scrollTo({ left: target.offsetLeft - first.offsetLeft, behavior });
}

export function CropCarousel({ crops }: { crops: readonly Crop[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const activePage = useRef(0);
  const userNavigation = useRef(0);
  const [page, setPage] = useState(0);
  const [visibleCards, setVisibleCards] = useState(1);
  const allVisible = visibleCards >= crops.length;
  const lastPage = Math.max(0, crops.length - (allVisible ? 1 : visibleCards));
  const orderedCrops = allVisible ? [...crops.slice(page), ...crops.slice(0, page)] : crops;

  useEffect(() => {
    const track = viewport.current;
    if (!track) return;

    function measure() {
      if (!track) return;
      const count = Number(getComputedStyle(track).getPropertyValue("--visible-crops")) || 1;
      const fits = count >= crops.length;
      const next = Math.min(activePage.current, Math.max(0, crops.length - (fits ? 1 : count)));
      activePage.current = next;
      setPage(next);
      setVisibleCards(count);
      scrollToCrop(track, fits ? 0 : next);
    }

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(track);
    return () => resize.disconnect();
  }, [crops.length]);

  const goToPage = useCallback((index: number, behavior: ScrollBehavior) => {
    const track = viewport.current;
    if (!track) return;
    const next = (index + lastPage + 1) % (lastPage + 1);
    if (allVisible) {
      activePage.current = next;
      setPage(next);
    } else {
      scrollToCrop(track, next, behavior);
    }
  }, [allVisible, lastPage]);

  useEffect(() => {
    const track = viewport.current;
    if (!track || !lastPage) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
    let inView = false;
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: 0.5 });
    observer.observe(track);
    const timer = window.setInterval(() => {
      if (!inView || document.hidden || reduced.matches || performance.now() < userNavigation.current ||
        (hover.matches && track.matches(":hover")) || track.closest("section")?.matches(":focus-within")) return;
      goToPage(activePage.current + 1, "smooth");
    }, 4200);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, [goToPage, lastPage]);

  useEffect(() => {
    const track = viewport.current;
    if (!track || !allVisible || !lastPage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = track.animate([
      { opacity: 0.68, transform: "translateY(6px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 360, easing: "ease-out" });
    return () => animation.cancel();
  }, [allVisible, lastPage, page]);

  function postponeAutoplay() {
    userNavigation.current = performance.now() + 8500;
  }

  function navigate(index: number) {
    postponeAutoplay();
    goToPage(index, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
  }

  function onScroll() {
    const track = viewport.current;
    if (!track || allVisible || !lastPage) return;
    const step = (track.children[1] as HTMLElement).offsetLeft - (track.children[0] as HTMLElement).offsetLeft;
    const next = Math.min(lastPage, Math.max(0, Math.round(track.scrollLeft / step)));
    if (Number.isFinite(next) && next !== activePage.current) {
      activePage.current = next;
      setPage(next);
    }
  }

  return (
    <section className="section crop-section" id="cultivos" aria-roledescription="carrusel" aria-labelledby="cultivos-title">
      <div className="section-heading">
        <div>
          <div className="kicker"><span />CULTIVOS</div>
          <h2 id="cultivos-title">Empezamos por el café</h2>
          <p>Cacao, maíz y otros cultivos son posibles expansiones.</p>
        </div>
        {lastPage > 0 && <div className="carousel-buttons">
          <button type="button" aria-label="Cultivos anteriores" aria-controls="crop-track" onClick={() => navigate(page - 1)}><ArrowLeft size={17} /></button>
          <button type="button" aria-label="Siguientes cultivos" aria-controls="crop-track" onClick={() => navigate(page + 1)}><ArrowRight size={17} /></button>
        </div>}
      </div>
      <div className="crop-carousel" id="crop-track" ref={viewport} onScroll={onScroll}
        onPointerDown={postponeAutoplay} onPointerUp={postponeAutoplay} onPointerCancel={postponeAutoplay}
        onWheel={postponeAutoplay} tabIndex={lastPage > 0 && !allVisible ? 0 : undefined} aria-label="Cultivos" >
        {orderedCrops.map(crop=>(
          <article className="crop-card" key={crop.name}>
            <img src={crop.image} alt="" loading="lazy" draggable={false} />
            <div>
              <span className="crop-icon"><Leaf size={23} aria-hidden="true" /></span>
              <h3>{crop.name}</h3>
              <p>{crop.detail}</p>
              {crop.name === "Café" && <Link href="/auth/registro">Registrar parcela <ArrowUpRight size={16} aria-hidden="true" /></Link>}
            </div>
          </article>
        ))}
      </div>
      {lastPage > 0 && <div className="carousel-controls">
        <div className="carousel-dots" aria-label="Elegir cultivo">
          {crops.slice(0, lastPage + 1).map((crop, index) => (
            <button type="button" key={crop.name} className={page === index ? "active" : ""} aria-label={`Ver ${crop.name}`} aria-pressed={page === index} aria-controls="crop-track" onClick={() => navigate(index)} />
          ))}
        </div>
      </div>}
    </section>
  );
}
