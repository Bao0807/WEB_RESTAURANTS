import { ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@restaurant/shared';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class DemoLoginDto {
  @ApiPropertyOptional({
    example: 'cashier',
    description: 'Optional demo username. If omitted, role is used.',
  })
  @IsOptional()
  @IsString()
  username?: string;

  @ApiPropertyOptional({
    enum: UserRole,
    example: UserRole.CASHIER,
  })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}
