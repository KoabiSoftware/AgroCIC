export function uploadSignedFile(url:string,file:File,mime:string,signal:AbortSignal,onProgress:(percent:number)=>void) {
  return new Promise<void>((resolve,reject)=>{
    const interrupted="La sesión cambió. Inicia sesión para continuar.";
    if(signal.aborted){reject(new Error(interrupted));return;}
    const request=new XMLHttpRequest();
    const abort=()=>request.abort();
    request.open("PUT",url);
    request.setRequestHeader("Content-Type",mime);
    request.upload.onprogress=event=>{
      if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));
    };
    request.onload=()=>{
      if(request.status>=200&&request.status<300)resolve();
      else reject(new Error(`No se pudo subir el archivo (HTTP ${request.status}).`));
    };
    request.onerror=()=>reject(new Error("Se interrumpió la carga. Comprueba tu conexión y vuelve a guardar."));
    request.onabort=()=>reject(new Error(interrupted));
    request.onloadend=()=>signal.removeEventListener("abort",abort);
    signal.addEventListener("abort",abort,{once:true});
    request.send(file);
  });
}
