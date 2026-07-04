import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type HttpResponse = {
  status: (statusCode: number) => {
    json: (body: Record<string, unknown>) => void;
  };
};

@Catch(Prisma.PrismaClientInitializationError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(exception: Prisma.PrismaClientInitializationError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<HttpResponse>();

    response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      error: 'Service Unavailable',
      message:
        'Database is not available. Start MySQL with Docker Compose, then run migrations and seed data.',
      detail: exception.errorCode ?? 'PRISMA_CLIENT_INITIALIZATION_ERROR'
    });
  }
}
