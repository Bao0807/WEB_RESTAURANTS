import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class SetEmployeeStatusDto extends AdminActorDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isActive!: boolean;

  @ApiProperty({ example: 'Nhân viên nghỉ việc.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  reason!: string;

  @ApiPropertyOptional({ example: 'HR-2026-07' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceCode?: string;
}
