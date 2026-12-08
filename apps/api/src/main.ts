import 'reflect-metadata';
import 'dotenv/config';
import { Module, ValidationPipe, type INestApplication } from '@nestjs/common';
import { NestFactory, APP_GUARD } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { AuthGuard, SupabaseFactory } from './security';
import { DomainService } from './domain';
import { CoffeeAdminController, CoffeeController } from './coffee-controller';
import { FieldAssistantController } from './field-assistant';
import { FieldAgendaController } from './field-agenda';
import { RewardAdminController } from './reward-admin';
import { SoilWorkspaceController } from './soil-workspace';
import { SoilParcelService } from './soil-parcel';
import { AdminController, AgronomyController, FarmerController, SystemController } from './controllers';
import { MaintenanceGuard, PlatformAdminController, PublicPlatformController } from './landing-operations';
@Module({imports:[ThrottlerModule.forRoot([{ttl:60000,limit:120}])],controllers:[SystemController,FarmerController,AgronomyController,AdminController,CoffeeController,CoffeeAdminController,FieldAssistantController,FieldAgendaController,RewardAdminController,SoilWorkspaceController,PlatformAdminController,PublicPlatformController],providers:[SupabaseFactory,DomainService,SoilParcelService,{provide:APP_GUARD,useClass:ThrottlerGuard},{provide:APP_GUARD,useClass:AuthGuard},{provide:APP_GUARD,useClass:MaintenanceGuard}]})
export class AppModule {}

export function configureApiRoutes(app: INestApplication) {
  const prefix = 'v1';
  app.setGlobalPrefix(prefix);
  app.use((request: Request, _response: Response, next: NextFunction) => {
    // Vercel forwards the browser's path to the container unchanged.
    request.url = request.url.replace(/^\/agrocic-api(?=\/|\?|$)/, `/${prefix}`);
    next();
  });
}

export async function createApp() {
 const app=await NestFactory.create(AppModule,{logger:process.env.NODE_ENV==='test'?false:['error','warn','log']});
 configureApiRoutes(app);
 if(process.env.TRUST_PROXY==='true') app.getHttpAdapter().getInstance().set('trust proxy',1);
 app.use(helmet());
 const origins=(process.env.CORS_ORIGINS??'http://localhost:3000').split(',').map(v=>v.trim()).filter(Boolean);
 if(origins.includes('*')) throw new Error('CORS_ORIGINS must contain explicit origins, never *.');
 app.enableCors({origin:origins,methods:['GET','POST','PATCH','DELETE','OPTIONS'],allowedHeaders:['Content-Type','Authorization'],exposedHeaders:['Content-Disposition'],maxAge:600});
 app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true,transformOptions:{enableImplicitConversion:false},validationError:{target:false,value:false}}));
 if(process.env.SWAGGER_ENABLED==='true' || (process.env.NODE_ENV!=='production' && process.env.SWAGGER_ENABLED!=='false')) {const config=new DocumentBuilder().setTitle('AgroCIC API').setDescription('API v1. Bearer Supabase Auth; permisos por usuario y cultivo.').setVersion('1.0.0').addBearerAuth().build();SwaggerModule.setup('docs',app,SwaggerModule.createDocument(app,config));}
 app.enableShutdownHooks();return app;
}
async function bootstrap(){const app=await createApp();await app.listen(Number(process.env.PORT??4000),'0.0.0.0');}
if(require.main===module) bootstrap().catch(error=>{console.error(error instanceof Error?error.message:'API startup failed');process.exitCode=1;});
