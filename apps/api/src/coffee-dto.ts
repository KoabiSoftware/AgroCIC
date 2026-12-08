import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { PlanDto } from './dto';

class PlanParcel {
  @IsOptional() @IsNumber({maxDecimalPlaces:4}) @Min(.0001) @Max(10000000) area_ha?:number;
  @IsOptional() @IsIn(['unknown','nursery','growing','productive','harvest']) stage?:string;
  @IsOptional() @IsString() @MaxLength(120) variety?:string;
}

export class FertilizationSetup {
  @IsUUID() plan_id:string;
  @IsObject() @ValidateNested() @Type(()=>PlanDto) plan:PlanDto;
  @IsObject() @ValidateNested() @Type(()=>PlanParcel) parcel:PlanParcel;
}

export class StageAnswers {
  @IsUUID() version_id:string;
  @IsObject() answers:Record<string,unknown>;
}

export class CalculationRequest {
  @IsOptional() @IsUUID() analysis_id?: string;
  @IsOptional() @IsUUID() parent_id?: string;
}
export class SoilMetadata {
  @IsOptional() @IsString() @MaxLength(300) source?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() sampled_on?: string;
}
export class CaseMessage {
  @IsString() @MinLength(1) @MaxLength(10000) body: string;
}
export class ReadMessages {
  @IsArray() @ArrayMaxSize(100) @IsUUID(undefined,{each:true}) ids: string[];
}
export class CaseProposal {
  @IsOptional() @IsUUID() analysis_id?: string;
  @IsIn(['observation','correction']) kind: string;
  @IsString() @MinLength(1) @MaxLength(10000) justification: string;
  @IsOptional() @IsObject() proposed_values?: Record<string,unknown>;
}
export class ProductionRecord {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() harvested_on: string;
  @IsNumber() @Min(0.000001) @Max(1000000000) quantity: number;
  @IsIn(['kg','quintal']) unit: string;
  @IsOptional() @IsString() @MaxLength(10000) notes?: string;
}
export class ExpenseRecord {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() incurred_on: string;
  @IsString() @MinLength(1) @MaxLength(200) description: string;
  @IsNumber() @Min(0) @Max(1000000000) amount: number;
  @Matches(/^[A-Z]{3}$/) currency: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) campaign?: string;
}
export class LabDraft {
  @IsOptional() @IsUUID() analysis_id?: string;
}
export class LibraryEntry {
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsIn(['pest','disease','deficiency','work']) category: string;
  @IsOptional() @IsUUID() crop_type_id?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @Matches(/^[a-z_]{2,40}$/, {each:true}) stages?: string[];
  @IsOptional() @IsString() @MaxLength(160) classification?: string;
  @IsOptional() @IsString() @MaxLength(10000) symptoms?: string;
  @IsString() @MaxLength(50000) body: string;
  @IsString() @MinLength(1) @MaxLength(500) source: string;
  @IsOptional() @Matches(/^[a-z0-9-]+\.webp$/) image?: string;
  @IsOptional() @IsBoolean() published?: boolean;
}
export class LibraryEngagement {
  @IsOptional() @IsBoolean() favorite?: boolean;
  @IsOptional() @IsBoolean() helpful?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) feedback?: string;
}
export class SoilParameter {
  @IsString() @MinLength(1) @MaxLength(200) label: string;
  @IsNumber() value: number;
  @IsString() @MinLength(1) @MaxLength(100) unit: string;
  @IsString() @MinLength(1) @MaxLength(200) table: string;
}
export class SoilReference extends SoilMetadata {
  @IsString() @MinLength(1) @MaxLength(300) declare source: string;
  @IsNumber() @Min(-90) @Max(90) latitude: number;
  @IsNumber() @Min(-180) @Max(180) longitude: number;
  @IsString() @MinLength(1) @MaxLength(160) external_id: string;
  @Matches(/^[a-f0-9]{64}$/) document_sha256: string;
  @IsIn(['San Martín']) region: string;
  @IsNumber() @Min(-500) @Max(9000) altitude_m: number;
  @IsArray() @ArrayMaxSize(100) @ValidateNested({each:true}) @Type(() => SoilParameter)
  parameters: SoilParameter[];
}
export class SoilReferenceImport {
  @IsArray() @ArrayMaxSize(500) @ValidateNested({each:true}) @Type(() => SoilReference)
  records: SoilReference[];
}
export class ModalityConfiguration {
  @IsOptional() @IsString() @MaxLength(5000) benefits?: string;
  @ValidateIf((_, value) => value !== undefined) @IsInt() @Min(1) @Max(2147483647) parcel_limit?: number;
}
export class FormulaDraft {
  @IsString() @MinLength(1) @MaxLength(100) version: string;
  @IsObject() input_schema: Record<string,unknown>;
  @IsObject() parameters: Record<string,unknown>;
}
export class QuestionnaireDraft {
  @IsString() @MinLength(1) @MaxLength(100) version: string;
  @IsObject() definition: Record<string,unknown>;
}
export class SupplierDraft {
  @IsString() @MinLength(1) @MaxLength(200) name: string;
}
export class ProductDraft extends SupplierDraft {
  @IsUUID() supplier_id: string;
  @IsOptional() @IsString() @MaxLength(10000) technical_notes?: string;
  @IsString() @MinLength(1) @MaxLength(10000) composition: string;
  @IsOptional() @Matches(/^https:\/\/[^\s]+$/) technical_sheet_url?: string;
  @IsOptional() @Matches(/^https:\/\/[^\s]+$/) photo_url?: string;
  @IsOptional() @Matches(/^https:\/\/[^\s]+$/) contact_url?: string;
  @IsOptional() @IsNumber() @Min(0) price?: number;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
}

export class SoilValidation {
  @IsUUID() crop_id: string;
  @IsArray() @ArrayMaxSize(200) @ValidateNested({each:true}) @Type(() => SoilParameter)
  fields: SoilParameter[];
}
export class SoilConsent { @IsBoolean() consent: boolean; }
export class SampleRegistration { @IsUUID() id: string; }
export class SampleAssignment { @IsUUID() technician_id: string; }
export class ApprovalBasis { @IsString() @MinLength(1) @MaxLength(10000) basis: string; }
export class CorrectionProposal {
  @IsOptional() @IsUUID() activity_id?: string;
  @IsOptional() @IsInt() @Min(1) plan_version_id?: number;
  @IsObject() proposed_values: Record<string,unknown>;
  @IsString() @MinLength(1) @MaxLength(10000) justification: string;
  @IsString() @MinLength(1) @MaxLength(10000) technical_basis: string;
}
export class SaleRecord {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() sold_on: string;
  @IsNumber() @Min(.000001) @Max(1000000000) quantity: number;
  @IsIn(['kg','quintal']) unit: string;
  @IsNumber() @Min(0) @Max(1000000000) unit_price: number;
  @Matches(/^[A-Z]{3}$/) currency: string;
}
export class AgreementDraft {
  @IsUUID() product_id: string;
  @IsOptional() @IsBoolean() sponsored?: boolean;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() starts_on?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() ends_on?: string;
}
