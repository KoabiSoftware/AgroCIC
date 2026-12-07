import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AuthRequest, Context, Roles } from './security';
import { unwrap } from './domain';

class RewardRuleDto {
  @IsInt() @Min(0) @Max(100000) points:number;
  @IsBoolean() repeatable:boolean;
}
class RewardLevelDto {
  @IsString() @MinLength(1) @MaxLength(80) label:string;
  @IsInt() @Min(0) @Max(2147483647) minimum_points:number;
}

@Roles('admin') @Controller('admin/rewards')
export class RewardAdminController {
  @Get('rules') async rules(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('reward_rules').select('*').neq('action','lesson').order('action'));
  }
  @Patch('rules/:action') async rule(@Context() ctx:AuthRequest,@Param('action') action:string,@Body() body:RewardRuleDto) {
    return unwrap(await ctx.db.from('reward_rules').update(body).eq('action',action).select('*').single());
  }
  @Get('levels') async levels(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('reward_levels').select('*').order('minimum_points'));
  }
  @Post('levels') async create(@Context() ctx:AuthRequest,@Body() body:RewardLevelDto) {
    return unwrap(await ctx.db.from('reward_levels').insert(body).select('*').single());
  }
  @Patch('levels/:id') async level(@Context() ctx:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:RewardLevelDto) {
    return unwrap(await ctx.db.from('reward_levels').update(body).eq('id',id).select('*').single());
  }
}
