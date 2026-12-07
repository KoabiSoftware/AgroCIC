import { CanActivate, ExecutionContext, ForbiddenException, Injectable, ServiceUnavailableException, SetMetadata, UnauthorizedException, createParamDecorator, Inject } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import type { Request } from 'express';
export type Role = 'farmer' | 'agronomist' | 'admin';
export interface AuthRequest extends Request { user: User; db: SupabaseClient; role: Role; token: string; }
export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export const Context = createParamDecorator((_data: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>());
@Injectable()
export class SupabaseFactory {
 get configured(): boolean {
  const url=process.env.SUPABASE_URL??'';
  const key=process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
  if(key.length<24 || /^(your|replace|changeme|example|<)/i.test(key)) return false;
  try {
   const parsed=new URL(url);
   return ['http:','https:'].includes(parsed.protocol) && !/(your[-_]?project|example|placeholder|<)/i.test(parsed.hostname);
  }catch{return false;}
 }
 client(token?: string): SupabaseClient {
  if (!this.configured) throw new ServiceUnavailableException('Configura SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY en la API.');
  return createClient(process.env.SUPABASE_URL!, (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY)!, {
   auth: {persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
   global: {headers: token ? {Authorization:`Bearer ${token}`} : {}, fetch: (url,init) => fetch(url,{...init,signal:init?.signal ?? AbortSignal.timeout(15000)})}
  });
 }
 admin(): SupabaseClient {
  if (!this.configured || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new ServiceUnavailableException('Esta operación requiere configurar la clave de servicio sólo en la API.');
  return createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 }
}
@Injectable()
export class AuthGuard implements CanActivate {
 constructor(@Inject(Reflector) private readonly reflector: Reflector,@Inject(SupabaseFactory) private readonly factory: SupabaseFactory) {}
 async canActivate(context: ExecutionContext): Promise<boolean> {
  if (this.reflector.getAllAndOverride<boolean>('public',[context.getHandler(),context.getClass()])) return true;
  const req=context.switchToHttp().getRequest<AuthRequest>();
  const match=/^Bearer\s+([^\s]+)$/i.exec(req.headers.authorization ?? '');
  if (!match) throw new UnauthorizedException('Inicia sesión para continuar.');
  req.token=match[1]; req.db=this.factory.client(req.token);
  const {data,error}=await req.db.auth.getUser(req.token);
   if (error && ((error.status && error.status>=500) || error.name==='AuthRetryableFetchError' || /fetch failed|failed to fetch|timed? ?out/i.test(error.message))) throw new ServiceUnavailableException('Supabase no pudo verificar la sesión en este momento. Reintenta; esto no significa necesariamente que no tengas internet.');
   if (error || !data.user) throw new UnauthorizedException('Tu sesión ha vencido. Vuelve a iniciar sesión.');
  req.user=data.user;
   let profile=await req.db.from('profiles').select('role').eq('id',data.user.id).single();
   if (profile.error?.code==='PGRST116' || (!profile.error && !profile.data)) {
    const repaired=await req.db.rpc('ensure_my_profile').single<{role:Role}>();
     if(!repaired.error && repaired.data) profile=repaired;
   }
   if (profile.error?.details==='ACCOUNT_INACTIVE') throw new ForbiddenException({code:'ACCOUNT_INACTIVE',message:'Tu cuenta no tiene acceso a AgroCIC. Contacta a administración.'});
   if (profile.error || !profile.data) throw new ServiceUnavailableException({code:'PROFILE_NOT_READY',message:'Tu sesión es válida, pero el perfil de AgroCIC no está disponible. El administrador debe instalar o completar las migraciones de Supabase; no es un problema de tu conexión a internet.'});
  req.role=profile.data.role as Role;
  const roles=this.reflector.getAllAndOverride<Role[]>('roles',[context.getHandler(),context.getClass()]);
  if (roles && !roles.includes(req.role)) throw new ForbiddenException('No tienes permiso para esta acción.');
  return true;
 }
}
