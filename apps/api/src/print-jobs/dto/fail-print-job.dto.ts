import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class FailPrintJobDto extends AdminActorDto {
  @ApiProperty({ example: 'Mock printer offline.' })
  @IsString()
  @MaxLength(500)
  error!: string;
}
