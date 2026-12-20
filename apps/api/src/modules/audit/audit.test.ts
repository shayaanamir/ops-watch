import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';

useTestDatabase();
const app = createApp();

describe('GET /audit-logs', () => {
  it('lists changes newest first, with actors, for admins only', async () => {
    const admin = await createTestUser({ globalRole: 'admin', name: 'Ada Admin' });
    const member = await createTestUser();

    const team = await request(app)
      .post('/api/v1/teams')
      .set(bearer(admin.token))
      .send({ name: 'Platform', slug: 'platform' });
    expect(team.status).toBe(201);
    await request(app)
      .patch(`/api/v1/teams/${team.body.data.id}`)
      .set(bearer(admin.token))
      .send({ name: 'Platform Ops' });
    await request(app).post('/api/v1/teams').set(bearer(member.token)).send({ name: 'Payments', slug: 'payments' });

    const all = await request(app).get('/api/v1/audit-logs').set(bearer(admin.token));
    expect(all.status).toBe(200);
    expect(all.body.meta.total).toBe(3);
    expect(all.body.data[0].entity).toBe('Team');

    const updates = await request(app)
      .get(`/api/v1/audit-logs?entity=Team&entityId=${team.body.data.id}&actor=${admin.id}`)
      .set(bearer(admin.token));
    expect(updates.body.data.map((l: { action: string }) => l.action)).toEqual([
      'team.updated',
      'team.created',
    ]);
    expect(updates.body.data[0]).toMatchObject({
      actor: { id: admin.id, name: 'Ada Admin' },
      diff: { name: { from: 'Platform', to: 'Platform Ops' } },
    });

    expect((await request(app).get('/api/v1/audit-logs').set(bearer(member.token))).status).toBe(403);
    expect((await request(app).get('/api/v1/audit-logs')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/audit-logs?entity=Nope').set(bearer(admin.token))).status,
    ).toBe(400);
  });
});
