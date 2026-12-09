import { BadRequestException, Body, CanActivate, ConflictException, Controller, ExecutionContext, Get, Inject, Injectable, Param, ParseUUIDPipe, Patch, Post, Res, ServiceUnavailableException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AuthRequest, Context, Public, Roles, SupabaseFactory } from './security';
import { unwrap } from './domain';
import { androidPushConfigured, announceAndroidRelease, verifiedAndroidPackage } from './android-release';
import { storePublicImage } from './public-image';

const slots=['logo','hero','map','coffee','cacao','corn','reports','farmer','cta','auth','empty_parcel','empty_apply'] as const;
const publicReleaseFields='id,version_code,version_name,byte_size,uploaded_at,pushed_at';
type RegisteredRelease={id:string;version_code:number;version_name:string;byte_size:number;uploaded_at:string;pushed_at:string|null};
type Release=RegisteredRelease&{object_path:string;signer_sha256:string};
type WindowsDownloadFormat='zip'|'installer';
type Settings={maintenance:boolean;maintenance_message:string;download_enabled:boolean;release_id:string|null;landing_url:string|null;android_version_code:number|null;android_version_name:string|null;windows_version_code:number|null;windows_version_name:string|null;windows_download_format:WindowsDownloadFormat};
const apkMime='application/vnd.android.package-archive';
const apkLimit=50000000;
const apkUploadInput=z.object({
  filename:z.string().min(5).max(255).regex(/\.apk$/i),size:z.number().int().min(1).max(apkLimit),
  sha256:z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();
const uploads={files:1,fieldSize:4096};
const maintenanceDefault='AgroCIC está en mantenimiento. Por favor, vuelve más tarde.';
const landingUrl=z.url({protocol:/^https$/}).max(512).refine(value=>{const url=new URL(value);return !url.username&&!url.password;});
const settingsInput=z.object({
  maintenance:z.boolean().optional(),maintenance_message:z.string().trim().max(300).optional(),
  download_enabled:z.boolean().optional(),release_id:z.uuid().optional(),landing_url:landingUrl.nullable().optional(),
}).strict();
const imageInput=z.object({resource_id:z.uuid().optional(),reset:z.literal(true).optional()}).strict();
const windowsReleaseInput=z.object({
  version_code:z.number().int().min(1).max(65535),
  version_name:z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/),
  download_format:z.enum(['zip','installer']).default('installer'),
}).strict();
const windowsDownload=(version:string,format:WindowsDownloadFormat)=>{
  const filename=format==='installer'?'AgroCIC-Setup-x64.exe':'AgroCIC-Windows-x64.zip';
  return `https://github.com/KoabiSoftware/AgroCIC/releases/download/v${version}/${filename}`;
};

@Injectable()
export class MaintenanceGuard implements CanActivate {
  async canActivate(context:ExecutionContext) {
    const request=context.switchToHttp().getRequest<AuthRequest>();
    if(!request.role||request.role==='admin'||(request.method==='GET'&&request.path==='/v1/me'))return true;
    const {data}=await request.db.from('landing_settings').select('maintenance,maintenance_message').eq('id',true).maybeSingle();
    if(data?.maintenance)throw new ServiceUnavailableException({code:'PLATFORM_MAINTENANCE',message:data.maintenance_message});
    return true;
  }
}

@Controller('platform')
export class PublicPlatformController {
  constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}

  @Public() @Get('android/download')
  async download(@Res() response:Response) {
    response.set('Cache-Control','no-store');
    const config=unwrap<Settings>(await this.factory.client().from('landing_settings').select('*').eq('id',true).single());
    if(!config.download_enabled||!config.release_id)return response.status(404).json({message:'La descarga de Android no está habilitada.'});
    const db=this.factory.admin();
    const release=unwrap<Release>(await db.from('android_releases').select('*').eq('id',config.release_id).single());
    const {data,error}=await db.storage.from('agrocic-apk').createSignedUrl(release.object_path,180,{download:`AgroCIC-Android-${release.version_code}.apk`});
    if(error||!data)throw new ServiceUnavailableException('La descarga no está disponible en este momento.');
    return response.redirect(302,data.signedUrl);
  }

  @Public() @Get('windows/download')
  async downloadWindows(@Res() response:Response) {
    response.set('Cache-Control','no-store');
    const {windows_version_name:version,windows_download_format:format}=unwrap<Settings>(await this.factory.client().from('landing_settings').select('*').eq('id',true).single());
    if(!version)return response.status(404).json({message:'La descarga para Windows todavía no está disponible.'});
    return response.redirect(302,windowsDownload(version,format));
  }
}

@Roles('admin') @Controller('admin/platform')
export class PlatformAdminController {
  constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}

  @Get() async read(@Context() ctx:AuthRequest) {
    const [settings,releases]=await Promise.all([
      ctx.db.from('landing_settings').select('*').eq('id',true).single(),
      ctx.db.from('android_releases').select(publicReleaseFields).order('version_code',{ascending:false}),
    ]);
    return {settings:unwrap(settings),releases:unwrap(releases),push_configured:androidPushConfigured()};
  }

  @Patch() async edit(@Body() body:unknown) {
    const parsed=settingsInput.safeParse(body);
    if(!parsed.success)throw new BadRequestException('Revisa los ajustes y usa una dirección HTTPS para la portada.');
    const patch=parsed.data;
    if(!Object.keys(patch).length)throw new BadRequestException('Selecciona un ajuste para guardar.');
    if(patch.maintenance_message==='')patch.maintenance_message=maintenanceDefault;
    const db=this.factory.admin();
    const old=unwrap<Settings>(await db.from('landing_settings').select('*').eq('id',true).single());
    const next={...old,...patch};
    if(next.download_enabled&&(!next.landing_url||!next.release_id))
      throw new BadRequestException('Selecciona un APK verificado e indica la URL pública de la portada antes de habilitar la descarga.');
    const saved=await db.from('landing_settings').update(patch).eq('id',true).select('*').single();
    if(saved.error?.code==='23514'||saved.error?.code==='P0002'||saved.error?.code==='23503')
      throw new ConflictException('El APK seleccionado debe existir y su código de versión no puede ser inferior al publicado.');
    const settings=unwrap<Settings>(saved);
    const nowPublic=settings.download_enabled&&(!old.download_enabled||settings.release_id!==old.release_id);
    return {settings,push:nowPublic?await this.pushCurrent(settings):'unchanged'};
  }

  @Post('android/push') async push() {
    const db=this.factory.admin();
    const settings=unwrap<Settings>(await db.from('landing_settings').select('*').eq('id',true).single());
    return {push:await this.pushCurrent(settings)};
  }

  @Post('windows/release')
  async publishWindows(@Body() body:unknown) {
    const {data}=windowsReleaseInput.safeParse(body);
    if(!data)throw new BadRequestException('Indica el número de versión y el código de compilación de Windows.');
    const artifact=await fetch(windowsDownload(data.version_name,data.download_format),{
      method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(6000),
    }).catch(()=>null);
    if(artifact?.status!==302||!artifact.headers.get('location'))
      throw new ServiceUnavailableException('El archivo de Windows todavía no está disponible en la versión de GitHub.');
    const saved=await this.factory.admin().from('landing_settings').update({
      windows_version_code:data.version_code,windows_version_name:data.version_name,windows_download_format:data.download_format,
    }).eq('id',true).select('*').single();
    if(saved.error?.code==='23514')throw new ConflictException('Usa un código de compilación mayor al de Windows publicado.');
    return unwrap<Settings>(saved);
  }

  private async pushCurrent(settings:Settings) {
    if(!settings.download_enabled||!settings.release_id||!settings.landing_url)return 'disabled';
    if(!androidPushConfigured())return 'not_configured';
    const db=this.factory.admin();
    const release=unwrap<Release>(await db.from('android_releases').select('*').eq('id',settings.release_id).single());
    if(release.pushed_at)return 'already_sent';
    const claim=new Date().toISOString();
    const expired=new Date(Date.now()-120000).toISOString();
    const claimed=unwrap(await db.from('android_releases').update({push_claimed_at:claim}).eq('id',release.id).is('pushed_at',null)
      .or(`push_claimed_at.is.null,push_claimed_at.lt.${expired}`).select('id').maybeSingle());
    if(!claimed)return 'sending';
    try {
      if(!await announceAndroidRelease(settings.landing_url,release.version_code,release.version_name))throw Error('Firebase sin configurar.');
      unwrap(await db.from('android_releases').update({pushed_at:new Date().toISOString(),push_claimed_at:null}).eq('id',release.id).eq('push_claimed_at',claim));
      return 'sent';
    } catch {
      await db.from('android_releases').update({push_claimed_at:null}).eq('id',release.id).eq('push_claimed_at',claim);
      return 'failed';
    }
  }

  @Patch('images/:slot') async image(@Context() ctx:AuthRequest,@Param('slot') slot:typeof slots[number],@Body() body:unknown) {
    if(!slots.includes(slot))throw new BadRequestException('Esta imagen no pertenece a la portada.');
    const parsed=imageInput.safeParse(body);
    if(!parsed.success||!!parsed.data.reset===!!parsed.data.resource_id)throw new BadRequestException('Selecciona un recurso o restaura la imagen original.');
    const resource=parsed.data.resource_id
      ? unwrap<{url:string}>(await ctx.db.from('course_resources').select('url').eq('id',parsed.data.resource_id).single()) : null;
    return unwrap(await this.factory.admin().rpc('set_landing_image',{p_slot:slot,p_url:resource?.url??null}));
  }

  @Post('images/:slot')
  @UseInterceptors(FileInterceptor('file',{limits:{...uploads,fileSize:8*1024*1024}}))
  async uploadImage(@Param('slot') slot:typeof slots[number],@UploadedFile() file?:Express.Multer.File) {
    if(!slots.includes(slot)||!file?.buffer.length)throw new BadRequestException('Selecciona una imagen de la portada.');
    const db=this.factory.admin();
    const image=await storePublicImage(db,slot,file);
    const result=await db.rpc('set_landing_image',{p_slot:slot,p_url:image.url});
    if(result.error)await image.remove();
    return unwrap(result);
  }

  @Post('android')
  @UseInterceptors(FileInterceptor('file',{limits:{...uploads,fileSize:apkLimit}}))
  async uploadApk(@UploadedFile() file?:Express.Multer.File) {
    if(!file?.buffer.length||!/\.apk$/i.test(file.originalname))throw new BadRequestException('Selecciona un archivo APK compilado.');
    return this.registerApk(file.buffer);
  }

  @Post('android/uploads')
  async prepareApkUpload(@Context() ctx:AuthRequest,@Body() body:unknown) {
    const parsed=apkUploadInput.safeParse(body);
    if(!parsed.success)throw new BadRequestException('Selecciona un APK de hasta 50 MB.');
    const db=this.factory.admin();
    if(parsed.data.sha256){
      const release=unwrap<RegisteredRelease|null>(await db.from('android_releases').select(publicReleaseFields).eq('sha256',parsed.data.sha256).maybeSingle());
      if(release?.byte_size===parsed.data.size)return {release};
    }
    const bucket=db.storage.from('agrocic-apk');
    const folder=`pending/${ctx.user.id}`;
    // Signed upload URLs expire after two hours. Discard abandoned files for this admin.
    const old=await bucket.list(folder,{limit:100,sortBy:{column:'created_at',order:'asc'}});
    const cutoff=Date.now()-24*60*60*1000;
    const abandoned=old.data?.filter(item=>item.id&&item.created_at&&Date.parse(item.created_at)<cutoff).map(item=>`${folder}/${item.name}`) ?? [];
    if(abandoned.length)await bucket.remove(abandoned);
    const id=randomUUID();
    const path=`${folder}/${id}.apk`;
    const {data,error}=await bucket.createSignedUploadUrl(path,{upsert:false});
    if(error||!data)throw new ServiceUnavailableException('No se pudo preparar la carga privada del APK.');
    return {id,path,token:data.token,signedUrl:data.signedUrl};
  }

  @Post('android/uploads/:id/verify')
  async verifyApkUpload(@Context() ctx:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string) {
    const db=this.factory.admin();
    const destination=`verified/${ctx.user.id}/${id}.apk`;
    const existing=unwrap<RegisteredRelease|null>(await db.from('android_releases').select(publicReleaseFields).eq('object_path',destination).maybeSingle());
    if(existing)return existing;
    const path=`pending/${ctx.user.id}/${id}.apk`;
    const bucket=db.storage.from('agrocic-apk');
    const {data,error}=await bucket.download(path);
    if(error||!data?.size)throw new BadRequestException('Todavía no se recibió el APK completo. Vuelve a subirlo.');
    try {
      if(data.size>apkLimit)throw new BadRequestException('El APK supera los 50 MB.');
      return await this.registerApk(Buffer.from(await data.arrayBuffer()),{source:path,destination});
    } finally {
      await bucket.remove([path]);
    }
  }

  private async registerApk(bytes:Buffer,staged?:{source:string;destination:string}) {
    const release=await verifiedAndroidPackage(bytes);
    const db=this.factory.admin();
    const current=unwrap<Release|null>(await db.from('android_releases').select('*').order('version_code',{ascending:false}).limit(1).maybeSingle());
    const expected=process.env.ANDROID_SIGNER_SHA256?.replaceAll(':','').trim().toLowerCase()||current?.signer_sha256;
    if(!expected)throw new ServiceUnavailableException('Configura ANDROID_SIGNER_SHA256 con el certificado de la app ya instalada antes de subir el primer APK.');
    if(expected!==release.signer_sha256|| (current && current.signer_sha256!==release.signer_sha256))
      throw new BadRequestException('La firma difiere de la versión de AgroCIC que deben actualizar los usuarios.');
    if(current&&current.version_code>=release.version_code){
      const duplicate=unwrap<RegisteredRelease|null>(await db.from('android_releases').select(publicReleaseFields).eq('sha256',release.sha256).maybeSingle());
      if(duplicate)return duplicate;
      throw new ConflictException(`Este APK es distinto y su código de versión debe ser mayor que ${current.version_code}.`);
    }
    const path=staged?.destination??`${release.version_code}/${release.sha256}.apk`;
    const bucket=db.storage.from('agrocic-apk');
    const saved=staged?await bucket.move(staged.source,path):await bucket.upload(path,bytes,{contentType:apkMime,upsert:false});
    if(saved.error)
      throw new ServiceUnavailableException('No se guardó el APK. Consulta la lista de versiones antes de reintentarlo.');
    const result=await db.from('android_releases').insert({...release,object_path:path}).select(publicReleaseFields).single();
    if(result.error){
      await bucket.remove([path]);
      if(result.error.code==='23505'){
        const duplicate=unwrap<RegisteredRelease|null>(await db.from('android_releases').select(publicReleaseFields).eq('sha256',release.sha256).maybeSingle());
        if(duplicate)return duplicate;
        throw new ConflictException('El código de versión ya está registrado.');
      }
    }
    return unwrap<RegisteredRelease>(result);
  }
}
