import { ApiPropertyOptional } from '@nestjs/swagger';
import { PrintJobStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class ListPrintJobsDto extends AdminActorDto {
  @ApiPropertyOptional({ enum: PrintJobStatus })
  @IsOptional()
  @IsEnum(PrintJobStatus)
  status?: PrintJobStatus;
}
