"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Leaf, Pause, Play } from "lucide-react";

type Crop = { name: string; image: string; detail: string };

function scrollToCard(track: HTMLDivElement, index: number, behavior: ScrollBehavior) {
  const first = track.children[0];
  const card = track.children[index];
  if (first && card) {
    const left = card.getBoundingClientRect().left - first.getBoundingClientRect().left;
    track.scrollTo({ left, behavior });
  }
}

export function CropCarousel({ crops }: { crops: readonly Crop[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const leadingCard = useRef(0);
  const settleTimer = useRef<number | undefined>(undefined);
  const userNavigation = useRef(0);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const step = useRef(0);
  const [visibleCards, setVisibleCards] = useState(1);
  const count = crops.length;
  const canSlide = count > 1;
  const cards = canSlide ? [...crops, ...crops, ...crops] : crops;

  const align = useCallback((track: HTMLDivElement, index: number) => {
    leadingCard.current = index;
    setPosition(index);
    scrollToCard(track, index, "instant");
  }, []);

  useLayoutEffect(() => {
    const track = viewport.current;
    if (!track || !canSlide) return;

    const measure = () => {
      window.clearTimeout(settleTimer.current);
      setVisibleCards(Number(getComputedStyle(track).getPropertyValue("--visible-crops")) || 1);
      step.current = (track.children[count].getBoundingClientRect().left - track.children[0].getBoundingClientRect().left) / count;
      align(track, count + leadingCard.current % count);
    };

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(track);
    return () => {
      resize.disconnect();
      window.clearTimeout(settleTimer.current);
    };
  }, [align, canSlide, count]);

  const slide = useCallback((offset: number, behavior: ScrollBehavior) => {
    const track = viewport.current;
    if (!track || !canSlide) return;
    let next = leadingCard.current + offset;
    if (next < 0 || next > cards.length - visibleCards) {
      const middle = count + leadingCard.current % count;
      align(track, middle);
      next = middle + offset;
    }
    scrollToCard(track, next, behavior);
  }, [align, canSlide, cards.length, count, visibleCards]);

  useEffect(() => {
    const track = viewport.current;
    if (!track || !canSlide) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPaused(reduced.matches);
    sync();
    reduced.addEventListener("change", sync);
    return () => reduced.removeEventListener("change", sync);
  }, [canSlide]);

  useEffect(() => {
    const track = viewport.current;
    if (!track || !canSlide || paused) return;
    let frame = 0, last = 0, remainder = 0;
    const advance = (time: number) => {
      const elapsed = Math.min(64, time - last);
      last = time;
      frame = requestAnimationFrame(advance);
      if (!step.current || time < userNavigation.current || track.matches(":active") ||
        (track.contains(document.activeElement) && document.activeElement?.matches(":focus-visible"))) return;
      // Keep subpixel progress even when the browser rounds scrollLeft.
      const loop = step.current * count;
      let target = track.scrollLeft + remainder + elapsed * step.current / 3100;
      if (target >= 2 * loop - step.current * 0.5) target -= loop;
      track.scrollLeft = target;
      remainder = target - track.scrollLeft;
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = performance.now();
      if (entry.isIntersecting) frame = requestAnimationFrame(advance);
    });
    observer.observe(track);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [canSlide, count, paused]);

  function postponeAutoplay() {
    userNavigation.current = performance.now() + 2500;
  }

  function togglePlayback() {
    if (!paused && viewport.current) {
      align(viewport.current, count + leadingCard.current % count);
    }
    userNavigation.current = 0;
    setPaused(!paused);
  }

  function navigate(offset: number) {
    postponeAutoplay();
    slide(offset, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
  }

  function selectCrop(index: number) {
    const forward = (index - leadingCard.current % count + count) % count;
    navigate(forward > count / 2 ? forward - count : forward);
  }

  function onScroll() {
    const track = viewport.current;
    if (!track || !canSlide) return;
    if (!step.current) return;
    const next = Math.round(track.scrollLeft / step.current);
    if (next !== leadingCard.current) {
      leadingCard.current = next;
      setPosition(next);
    }

    // Recenter only after the slide settles, at the matching cards in the middle copy.
    window.clearTimeout(settleTimer.current);
    if (next >= count && next < count * 2) return;
    settleTimer.current = window.setTimeout(() => {
      if (next < count || next >= count * 2) align(track, count + next % count);
    }, 150);
  }

  return (
    <section className="section crop-section" id="cultivos" aria-roledescription="carrusel" aria-labelledby="cultivos-title">
      <div className="section-heading">
        <div>
          <div className="kicker"><span />CULTIVOS</div>
          <h2 id="cultivos-title">Empezamos por el café</h2>
          <p>Cacao, maíz y otros cultivos son posibles expansiones.</p>
        </div>
        {canSlide && <div className="carousel-buttons">
          <button type="button" aria-label={paused ? "Reproducir carrusel" : "Pausar carrusel"} aria-controls="crop-track" onClick={togglePlayback}>
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <button type="button" aria-label="Cultivos anteriores" aria-controls="crop-track" onClick={() => navigate(-1)}><ArrowLeft size={17} /></button>
          <button type="button" aria-label="Siguientes cultivos" aria-controls="crop-track" onClick={() => navigate(1)}><ArrowRight size={17} /></button>
        </div>}
      </div>
      <div className="crop-carousel" id="crop-track" ref={viewport} onScroll={onScroll}
        onPointerDown={postponeAutoplay} onPointerUp={postponeAutoplay} onPointerCancel={postponeAutoplay}
        onWheel={postponeAutoplay} tabIndex={canSlide ? 0 : undefined} aria-label="Cultivos">
        {cards.map((crop, index) => {
          const visible = index >= position && index < position + visibleCards;
          return (
            <article className="crop-card" key={index} aria-hidden={visible ? undefined : true}>
              <img src={crop.image} alt="" loading="lazy" draggable={false} />
              <div>
                <span className="crop-icon"><Leaf size={23} aria-hidden="true" /></span>
                <h3>{crop.name}</h3>
                <p>{crop.detail}</p>
                {crop.name === "Café" && <Link href="/auth/registro" tabIndex={visible ? undefined : -1}>Registrar parcela <ArrowUpRight size={16} aria-hidden="true" /></Link>}
              </div>
            </article>
          );
        })}
      </div>
      {canSlide && <div className="carousel-controls">
        <div className="carousel-dots" aria-label="Elegir cultivo">
          {crops.map((crop, index) => (
            <button type="button" key={crop.name} className={position % count === index ? "active" : ""} aria-label={`Ver ${crop.name}`} aria-pressed={position % count === index} aria-controls="crop-track" onClick={() => selectCrop(index)} />
          ))}
        </div>
      </div>}
    </section>
  );
}
