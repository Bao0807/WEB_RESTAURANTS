import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class SendOrderDto {
  @ApiPropertyOptional({
    example: false,
    description: 'Stage 1 defaults items to QUEUED. Stage 2 will support HOLD/fire in detail.'
  })
  @IsOptional()
  @IsBoolean()
  holdItems?: boolean;
}

