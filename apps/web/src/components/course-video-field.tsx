"use client";
import { useState } from "react";
import { YoutubeField } from "./learning-media";

export function CourseVideoField({isNew,uploaded,youtube,title,progress,onFileChange}:{
  isNew:boolean;uploaded:boolean;youtube?:string;title:string;progress:number|null;onFileChange:()=>void;
}) {
  const [source,setSource]=useState(uploaded||isNew ? "device" : youtube ? "youtube" : "none");
  return <fieldset className="form-stack course-video-field" disabled={progress!==null}>
    <legend>Video de la capacitación</legend>
    <label className="field">Origen del video
      <select name="video_source" value={source} onChange={event=>{setSource(event.target.value);onFileChange();}}>
        <option value="device">Subir desde mi dispositivo</option>
        <option value="youtube">Enlace de YouTube</option>
        <option value="none">Sin video</option>
      </select>
    </label>
    {source==="device" && <label className="field">
      {uploaded?"Reemplazar archivo MP4":"Seleccionar archivo MP4"}
      <input name="course_video" type="file" accept=".mp4,video/mp4" required={!uploaded} onChange={event=>{
        const file=event.target.files?.[0];
        event.target.setCustomValidity(file&&(!/\.mp4$/i.test(file.name)||file.size>50_000_000)
          ?"Selecciona un video MP4 de hasta 50 MB.":"");
        onFileChange();
      }}/>
      <small>{uploaded?"El video actual se conserva si no eliges un archivo nuevo. ":""}MP4 de hasta 50 MB. Los agricultores podrán descargarlo para verlo sin conexión.</small>
    </label>}
    {source==="youtube" && <YoutubeField initial={youtube} title={title} required />}
    {progress!==null && <div role="status"><progress max={100} value={progress} aria-label="Carga del video"/> {progress}%</div>}
  </fieldset>;
}
