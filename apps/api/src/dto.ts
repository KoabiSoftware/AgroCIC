import { IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ArrayMaxSize, Matches } from 'class-validator';
import { PartialType, OmitType, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { normalizeYoutubeUrl, youtubeWatchUrl } from './youtube';
import { courseVideoPath } from './course-media';
const phonePattern = /^(?:[0-9]{9})?$/;
const phoneError = {message:'Ingresa 9 dígitos, con o sin el prefijo +51.'};
const NormalizePhone = () => Transform(({value}) => {
 if(typeof value !== 'string') return value;
 const phone = value.trim();
 return /^(?:\+51[\s-]*)?[0-9](?:[\s-]*[0-9]){8}$/.test(phone)
   ? phone.replace(/^\+51/, '').replace(/[\s-]/g, '') : phone;
}, {toClassOnly:true});
export class ProfileDto {
 @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(120) full_name?: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @NormalizePhone() @Matches(phonePattern,phoneError) phone?: string;
 @ApiPropertyOptional() @IsOptional() @IsObject() notification_preferences?: Record<string,boolean>;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) avatar_path?: string;
}
export class CreateCropDto {
 @ApiProperty() @IsUUID() crop_type_id: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) name: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(180) location_label?: string;
 @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0.0001) @Max(10000000) area_ha?: number;
 @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
 @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
 @ApiPropertyOptional() @IsOptional() @IsIn(['unknown','nursery','growing','productive','harvest']) stage?: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) variety?: string;
 @ApiPropertyOptional() @IsOptional() @IsDateString() planted_at?: string;
}
export class UpdateCropDto extends PartialType(OmitType(CreateCropDto,['crop_type_id'] as const)) {}
export class ReportDto {
 @ApiPropertyOptional() @IsOptional() @IsUUID() id?: string;
 @ApiProperty() @IsIn(['plot','crop','incident','visit']) kind: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) notes?: string;
 @ApiPropertyOptional() @IsOptional() @IsDateString() observed_at?: string;
 @ApiPropertyOptional() @IsOptional() @IsIn(['unknown','low','medium','high']) severity?: string;
 @ApiPropertyOptional() @IsOptional() @IsObject() details?: Record<string,unknown>;
 @ApiPropertyOptional() @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({each:true}) @MaxLength(300,{each:true}) photo_paths?: string[];
}
export class UpdateReportDto {
 @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(160) title?: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) notes?: string;
 @ApiPropertyOptional() @IsOptional() @IsIn(['unknown','low','medium','high']) severity?: string;
 @ApiPropertyOptional() @IsOptional() @IsObject() details?: Record<string,unknown>;
 @ApiPropertyOptional() @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({each:true}) @MaxLength(300,{each:true}) photo_paths?: string[];
}
export class TaskDto {
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title: string;
 @ApiPropertyOptional() @IsOptional() @IsIn(['observation','fertilization','maintenance','harvest','other']) category?: string;
 @ApiPropertyOptional() @IsOptional() @IsDateString() due_at?: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) notes?: string;
}
export class UpdateTaskDto extends PartialType(TaskDto) {}
export class ActivityDto {
 @ApiPropertyOptional() @IsOptional() @IsUUID() id?: string;
 @ApiPropertyOptional() @IsOptional() @IsUUID() task_id?: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title: string;
 @ApiPropertyOptional() @IsOptional() @IsIn(['observation','fertilization','maintenance','harvest','other']) category?: string;
 @ApiProperty() @IsDateString() performed_at: string;
 @ApiProperty() @IsIn(['partial','completed','skipped']) status: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) notes?: string;
 @ApiPropertyOptional() @IsOptional() @IsObject() details?: Record<string,unknown>;
}
export class PlanDto {
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) notes?: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) soil_analysis_path?: string;
 @ApiPropertyOptional() @IsOptional() @IsObject() details?: Record<string,unknown>;
}
export class ReviewDto {
 @ApiProperty() @IsString() @MinLength(5) @MaxLength(10000) summary: string;
 @ApiProperty() @IsArray() @ArrayMaxSize(20) @IsString({each:true}) @MaxLength(2000,{each:true}) recommendations: string[];
}
export class PlanReviewDto {
 @ApiProperty() @IsIn(['approved','changes_requested']) status: string;
 @ApiProperty() @IsString() @MinLength(5) @MaxLength(10000) notes: string;
 @ApiPropertyOptional() @IsOptional() @IsObject() details?: Record<string,unknown>;
}
export class RoleDto { @IsIn(['farmer','agronomist','admin']) role: string; }
export class EditAccountDto extends RoleDto {
 @IsString() @MaxLength(120) @Matches(/\S/) full_name: string;
 @IsOptional() @IsString() @NormalizePhone() @Matches(phonePattern,phoneError) phone?: string;
}
export class CreateAccountDto extends EditAccountDto {
 @IsEmail() @MaxLength(254) email: string;
 @IsString() @MinLength(10) @MaxLength(72) password: string;
}
export class AccountStatusDto { @IsIn(['active','paused']) status: 'active'|'paused'; }
export class AssignmentDto { @IsUUID() crop_id: string; @IsUUID() agronomist_id: string; }
export class CropTypeDto {
 @ApiProperty() @IsString() @Matches(/^[a-z0-9-]{2,60}$/) slug: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[a-z0-9-]+\.webp$/) image?: string;
 @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}
export class UpdateCropTypeDto extends PartialType(CropTypeDto) {}
class LearningVideoDto {
 @ApiPropertyOptional({type:String,nullable:true}) @Transform(({value})=>normalizeYoutubeUrl(value))
 @IsOptional() @IsString() @Matches(youtubeWatchUrl,{message:'Ingresa un enlace válido de un video de YouTube.'}) youtube_url?: string|null;
}
export class CourseDto extends LearningVideoDto {
 @IsOptional() @IsString() @Matches(courseVideoPath) video_path?: string|null;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) teacher?: string|null;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) institution?: string|null;
 @ApiPropertyOptional() @IsOptional() @IsUUID() required_level_id?: string|null;
 @IsOptional() @IsInt() @Min(0) @Max(100000) coin_cost?: number;
 @ApiProperty() @IsString() @Matches(/^[a-z0-9-]{2,80}$/) slug: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3000) description?: string;
 @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[a-z0-9-]+\.webp$/) image?: string;
 @IsOptional() @IsUUID() cover_resource_id?: string|null;
 @ApiPropertyOptional() @IsOptional() @IsBoolean() published?: boolean;
}
export class UpdateCourseDto extends PartialType(CourseDto) {}
export class RedeemCourseDto {
 @IsInt() @Min(1) @Max(100000) expected_cost: number;
}
export class CourseResourceDto {
 @IsString() @Matches(/\S/) @MaxLength(100) name:string;
 @IsString() @MaxLength(2048) @Matches(/^(?:https:\/\/[^\s]+|[a-z0-9-]+\.webp|http:\/\/(?:localhost|127\.0\.0\.1):[0-9]+\/storage\/v1\/object\/public\/agrocic-landing\/resources\/[0-9a-f-]+\.webp)$/) url:string;
}
export class CourseWatchDto {
 @IsOptional() @IsString() @Matches(youtubeWatchUrl) youtube_url?:string;
 @IsOptional() @IsString() @Matches(courseVideoPath) video_path?:string;
 @IsNumber() @Min(0) @Max(43201) position:number;
 @IsNumber() @Min(0.01) @Max(43200) duration:number;
 @IsBoolean() ended:boolean;
}
export class LessonDto extends LearningVideoDto {
 @ApiProperty() @IsUUID() course_id: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(30000) body: string;
 @ApiProperty() @IsNumber() @Min(1) @Max(1000) position: number;
}
export class UpdateLessonDto extends PartialType(LessonDto) {}
export class RuleDto {
 @ApiProperty() @IsString() @Matches(/^[a-z0-9-]{2,80}$/) slug: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title: string;
 @ApiPropertyOptional() @IsOptional() @IsUUID() crop_type_id?: string;
 @ApiProperty() @IsString() @MinLength(1) @MaxLength(10000) body: string;
 @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
 @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(1000000) version?: number;
}
export class UpdateRuleDto extends PartialType(RuleDto) {}
export class DeleteMeDto { @IsString() @IsIn(['ELIMINAR']) confirmation: string; }
export class AccountPlanDto {
 @IsIn(['free','premium']) plan: 'free'|'premium';
 @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
 @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) until?: string;
}
