import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@restaurant/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module';

describe('AppModule', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('exposes a health endpoint without requiring a database connection', async () => {
    const response = await request(app.getHttpServer()).get('/api/health').expect(200);

    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('restaurant-api');
  });

  it('issues a demo JWT for a selected role', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/demo-login')
      .send({ role: UserRole.WAITER })
      .expect(201);

    expect(response.body.user.role).toBe(UserRole.WAITER);
    expect(response.body.accessToken).toEqual(expect.any(String));
  });
});

