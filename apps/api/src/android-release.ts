import { execFile } from 'node:child_process';
import { createHash, createSign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';

const run=promisify(execFile);
const limit={timeout:30000,maxBuffer:1024*1024,windowsHide:true};

export async function verifiedAndroidPackage(bytes:Buffer) {
  const sdk=process.env.ANDROID_SDK_ROOT||process.env.ANDROID_HOME||
    (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA,'Android','Sdk') : '');
  const tools=join(sdk,'build-tools');
  const versions=await readdir(tools).catch(()=>[]);
  const version=versions.filter(entry=>/^\d+\.\d+\.\d+$/.test(entry)).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))[0];
  const aapt=process.env.ANDROID_AAPT_PATH||(version?join(tools,version,process.platform==='win32'?'aapt.exe':'aapt'):'');
  const signer=process.env.ANDROID_APKSIGNER_JAR||(version?join(tools,version,'lib','apksigner.jar'):'');
  if(!existsSync(aapt)||!existsSync(signer)) throw new ServiceUnavailableException('Configura Android Build Tools en el servidor para verificar el APK.');
  const dir=await mkdtemp(join(tmpdir(),'agrocic-apk-'));
  const path=join(dir,'candidate.apk');
  try {
    await writeFile(path,bytes);
    const java=process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin',process.platform==='win32'?'java.exe':'java'):'java';
    const [manifest,signature]=await Promise.all([
      run(aapt,['dump','badging',path],limit),
      run(java,['-jar',signer,'verify','--print-certs',path],limit),
    ]);
    const metadata=/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m.exec(manifest.stdout);
    const fingerprints=[...signature.stdout.matchAll(/Signer #\d+ certificate SHA-256 digest:\s*([0-9a-f]{64})/gi)];
    if(!metadata||metadata[1]!== (process.env.ANDROID_APP_ID||'io.agrocic.app')||fingerprints.length!==1)
      throw new BadRequestException('El APK debe ser de AgroCIC y tener una única firma válida.');
    const versionCode=Number(metadata[2]);
    if(!Number.isSafeInteger(versionCode)||versionCode<1||metadata[3].length>80) throw new BadRequestException('La versión del APK no es válida.');
    return {version_code:versionCode,version_name:metadata[3],signer_sha256:fingerprints[0][1].toLowerCase(),
      sha256:createHash('sha256').update(bytes).digest('hex'),byte_size:bytes.length};
  } catch(error) {
    if(error instanceof BadRequestException) throw error;
    if((error as NodeJS.ErrnoException).code==='ENOENT') throw new ServiceUnavailableException('Instala Java y Android Build Tools en el servidor de AgroCIC.');
    throw new BadRequestException('No se pudo verificar la firma o el manifiesto del APK.');
  } finally {await rm(dir,{recursive:true,force:true});}
}

export const androidPushConfigured=()=>!!process.env.AGROCIC_FCM_SERVICE_ACCOUNT_FILE;
export function updateLandingUrl(base:string,version:number) {
  const url=new URL(base);
  url.searchParams.set('actualizacion',String(version));
  url.hash='contenido';
  return url.toString();
}

export async function announceAndroidRelease(url:string,version:number,name:string) {
  const path=process.env.AGROCIC_FCM_SERVICE_ACCOUNT_FILE;
  if(!path)return false;
  const account=JSON.parse(await readFile(path,'utf8')) as {client_email:string;private_key:string;project_id:string};
  const base64=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const now=Math.floor(Date.now()/1000);
  const oauthUrl='https://oauth2.googleapis.com/token';
  const claims=base64({iss:account.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:oauthUrl,iat:now,exp:now+3600});
  const unsigned=`${base64({alg:'RS256',typ:'JWT'})}.${claims}`;
  const signature=createSign('RSA-SHA256').update(unsigned).sign(account.private_key).toString('base64url');
  const tokenResponse=await fetch(oauthUrl,{method:'POST',signal:AbortSignal.timeout(12000),body:new URLSearchParams({
    grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${unsigned}.${signature}`,
  })});
  if(!tokenResponse.ok)throw Error('No se pudo autorizar Firebase Cloud Messaging.');
  const {access_token}=await tokenResponse.json() as {access_token?:string};
  if(!access_token)throw Error('Firebase no devolvió un token de acceso.');
  const pushed=await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,{
    method:'POST',signal:AbortSignal.timeout(12000),headers:{Authorization:`Bearer ${access_token}`,'Content-Type':'application/json'},
    body:JSON.stringify({message:{topic:'agrocic_android_releases',notification:{
      title:'Nueva actualización de AgroCIC',body:`Ya está disponible la versión ${name}. Toca para verla.`,
    },android:{notification:{tag:`agrocic-release-${version}`}},data:{type:'agrocic_android_release',version:String(version),landing_url:updateLandingUrl(url,version)}}}),
  });
  if(!pushed.ok)throw Error('Firebase no aceptó el aviso.');
  return true;
}
