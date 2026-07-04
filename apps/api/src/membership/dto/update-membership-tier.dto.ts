import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MembershipTier } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class UpdateMembershipTierDto extends AdminActorDto {
  @ApiProperty({ enum: MembershipTier })
  @IsEnum(MembershipTier)
  tier!: MembershipTier;

  @ApiPropertyOptional({ example: 180 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  loyaltyPoints?: number;

  @ApiPropertyOptional({ example: 'Customer reached quarterly spend target.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
