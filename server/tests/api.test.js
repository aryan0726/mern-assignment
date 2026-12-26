import { describe, it, expect } from 'vitest';
import request from 'supertest';

Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: 'unused', JWT_SECRET: 'x'.repeat(32), CLIENT_ORIGIN: 'http://localhost:5173' });
const { app } = await import('../src/app.js');
const { canTransition } = await import('../src/services/deployment.js');

describe('request guards (no database)', () => {
  it('reports health', async () => expect((await request(app).get('/api/v1/health')).status).toBe(200));
  it('rejects unauthenticated access', async () =>
    expect((await request(app).get('/api/v1/services')).status).toBe(401));
  it('rejects mutations without the CSRF header', async () =>
    expect((await request(app).post('/api/v1/auth/login').send({})).status).toBe(403));
  it('validates input', async () => {
    const res = await request(app).post('/api/v1/auth/register').set('X-Requested-With', 'DeployTrack').send({});
    expect(res.status).toBe(400);
  });
});

describe('deployment transitions', () => {
  it.each([['pending', 'in_progress'], ['pending', 'cancelled'], ['in_progress', 'success'], ['in_progress', 'failed']])(
    'allows %s -> %s', (a, b) => expect(canTransition(a, b)).toBe(true));
  it.each([['pending', 'success'], ['success', 'failed'], ['cancelled', 'in_progress']])(
    'blocks %s -> %s', (a, b) => expect(canTransition(a, b)).toBe(false));
});
