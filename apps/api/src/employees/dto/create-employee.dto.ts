import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class CreateEmployeeDto extends AdminActorDto {
  @ApiProperty({ example: 'supervisor' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  username!: string;

  @ApiProperty({ example: 'Ca trưởng' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  displayName!: string;

  @ApiPropertyOptional({ example: '0909000111' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiProperty({ enum: UserRole, example: UserRole.WAITER })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(120)
  password!: string;

  @ApiPropertyOptional({ example: 'Tạo tài khoản nhân viên ca tối.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
