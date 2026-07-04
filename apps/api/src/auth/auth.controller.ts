import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthService } from './auth.service';
import { DemoLoginDto } from './dto/demo-login.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Get('demo-users')
  @ApiOkResponse({ description: 'Seed-like users available before the employee module is implemented.' })
  getDemoUsers() {
    return this.authService.getDemoUsers();
  }

  @Post('demo-login')
  @ApiOkResponse({ description: 'Issues a JWT for a demo user/role without requiring a live database.' })
  demoLogin(@Body() body: DemoLoginDto) {
    return this.authService.demoLogin(body);
  }
}
