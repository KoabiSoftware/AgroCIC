import { useEffect, useId, useState } from "react";
import { Play } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { courseImagePath } from "@/lib/course-image";
import "./learning-media.css";

export function videoId(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password) return null;
    const [, route, pathId, extra] = url.pathname.split("/");
    let id: string | null = null;
    if (url.hostname === "youtu.be" && !pathId) id = route;
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      if (route === "watch" && !pathId) id = url.searchParams.get("v");
      if (["shorts", "live", "embed"].includes(route) && !extra) id = pathId;
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function useTableRevision(enabled: boolean, table: "learning_revision" | "admin_accounts_revision") {
  const channelId = useId();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const refresh = () => { if (active) setRevision((value) => value + 1); };
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const client = supabase();
    const channel = client.channel(`${table}-${channelId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table }, refresh)
      .subscribe((status) => { if (status === "SUBSCRIBED") refresh(); });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      void client.removeChannel(channel);
    };
  }, [enabled, channelId, table]);
  return revision;
}
export function useLearningRevision(enabled: boolean) {
  return useTableRevision(enabled, "learning_revision");
}

export function ExpandableDescription({text}:{text?:string}) {
  const [open,setOpen]=useState(false);
  if(!text)return null;
  if(text.length<=165)return <p>{text}</p>;
  return <div className="course-description"><p>{open?text:`${text.slice(0,165).trimEnd()}…`}</p>
    <button className="reading-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?"Leer menos":"Leer más"}</button></div>;
}

export function LearningCover({ url, title, image, playable = false,onPlay }: {
  url?: string | null;
  title: string;
  image?: string;
  playable?: boolean;
  onPlay?:()=>void;
}) {
  const id = url ? videoId(url) : null;
  const [playing, setPlaying] = useState<string | null>(null);
  const poster = courseImagePath(image);
  if (!id) return image ? <img className="course-image" src={poster} alt="" /> : null;
  if (playable && playing === id) return (
    <div className="learning-video">
      <iframe className="learning-poster" title={`Reproductor: ${title}`}
        src={`https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&fs=1&hl=es`}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin" />
      <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Abrir en YouTube</a>
    </div>
  );
  const thumbnail = (
    <>
      <img key={id} src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" loading="lazy"
        onError={(event) => {
          const element = event.currentTarget;
          if (element.getAttribute("src") !== poster) element.src = poster;
        }} />
      <span className="learning-play" aria-hidden="true"><Play size={23} fill="currentColor" /></span>
    </>
  );
  return playable || onPlay ? (
    <button type="button" className="learning-poster learning-video-button" onClick={onPlay??(()=>setPlaying(id))}
      aria-label={`Reproducir video: ${title}`}>{thumbnail}</button>
  ) : <div className="learning-poster">{thumbnail}</div>;
}

export function YoutubeField({ initial, title, required }: { initial?: string; title: string; required?: boolean }) {
  const [url, setUrl] = useState(initial || "");
  const [preview,setPreview]=useState(false);
  const id = useId();
  const valid = !!videoId(url);
  return (
    <div className="form-stack">
      <label className="field">
        <span>Enlace de YouTube</span>
        <input type="url" name="youtube_url" maxLength={2048} value={url}
          placeholder="https://www.youtube.com/watch?v=…"
          required={required} aria-invalid={!!url.trim() && !valid} aria-describedby={id}
          onChange={(event) => {
            const value = event.target.value;
            event.target.setCustomValidity(value.trim() && !videoId(value) ? "Ingresa un enlace válido de un video de YouTube." : "");
            setUrl(value);
          }} />
        <small id={id}>Puedes pegar un enlace de un video, Short o transmisión.</small>
      </label>
      {valid && <><button type="button" className="button button-outline" aria-expanded={preview} onClick={()=>setPreview(value=>!value)}>
        {preview?"Ocultar vista previa":"Ver vista previa de la URL"}</button>
        {preview && <LearningCover key={url} url={url} title={title} playable />}
      </>}
    </div>
  );
}
