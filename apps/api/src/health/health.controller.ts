import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOkResponse({
    schema: {
      example: {
        status: 'ok',
        service: 'restaurant-api',
        stage: 'stage-5',
        timestamp: '2026-07-04T00:00:00.000Z',
      },
    },
  })
  getHealth() {
    return {
      status: 'ok',
      service: 'restaurant-api',
      stage: 'stage-5',
      timestamp: new Date().toISOString(),
    };
  }
}
