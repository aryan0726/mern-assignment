import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

const uri = process.env.TEST_MONGODB_URI;
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: 'unused',
  JWT_SECRET: randomUUID(),
  CLIENT_ORIGIN: 'http://localhost:5173',
});
const { app } = await import('../src/app.js');

function session() {
  const agent = request.agent(app);
  return (method, path, body) =>
    agent[method]('/api/v1' + path).set('X-Requested-With', 'DeployTrack').send(body);
}

async function register() {
  const send = session();
  const credentials = { email: randomUUID() + '@example.com', password: randomUUID() };
  const res = await send('post', '/auth/register', { name: 'Tester', ...credentials }).expect(201);
  return { send, credentials, userId: res.body.data.id };
}

async function service(send, name = 'Payments') {
  const res = await send('post', '/services', { name }).expect(201);
  return res.body.data._id;
}

async function incident(send, serviceId, severity) {
  const res = await send('post', '/incidents', {
    serviceId, severity, title: 'Health check failed',
  }).expect(201);
  return res.body.data._id;
}

async function overview(send) {
  const res = await send('get', '/analytics/overview?days=30').expect(200);
  return res.body.data;
}

function states({ health }) {
  return Object.fromEntries(health.map(({ id, state }) => [id, state]));
}

describe.skipIf(!uri)('service health analytics', () => {
  const dbName = 'deploytrack_test_' + randomUUID();
  let connected = false;

  beforeAll(async () => {
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 4000 });
    expect(mongoose.connection.name).toBe(dbName);
    connected = true;
    await mongoose.syncIndexes();
  }, 15000);

  afterAll(async () => {
    try {
      const db = mongoose.connection;
      if (connected && db.readyState === 1 && db.name === dbName && db.db.databaseName === dbName) {
        await db.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  it('reports a service without incidents as healthy', async () => {
    const { send } = await register();
    const id = await service(send);
    expect((await overview(send)).health).toEqual([{ id, name: 'Payments', state: 'healthy' }]);
  });

  it('reports a critical incident as down', async () => {
    const { send } = await register();
    const id = await service(send);
    await incident(send, id, 'critical');
    expect(states(await overview(send))).toEqual({ [id]: 'down' });
  });

  it('reports non-critical incidents as degraded', async () => {
    const { send } = await register();
    const id = await service(send);
    for (const level of ['low', 'medium', 'high']) await incident(send, id, level);
    expect(states(await overview(send))).toEqual({ [id]: 'degraded' });
  });

  it('separates services and excludes another user’s records', async () => {
    const { send } = await register();
    const other = await register();
    const a = await service(send, 'Orders');
    const b = await service(send, 'Billing');
    const c = await service(send, 'Search');
    await incident(send, a, 'low');
    await incident(send, a, 'critical');
    await incident(send, b, 'medium');
    await incident(other.send, await service(other.send, 'Search'), 'critical');
    const data = await overview(send);
    expect(data.openIncidents).toBe(3);
    expect(states(data)).toEqual({ [a]: 'down', [b]: 'degraded', [c]: 'healthy' });
  });

  it('excludes archived services and their incidents', async () => {
    const { send } = await register();
    const active = await service(send);
    const archived = await service(send, 'Old service');
    await incident(send, archived, 'critical');
    await send('patch', '/services/' + archived + '/archive').expect(200);
    const data = await overview(send);
    expect(data.openIncidents).toBe(0);
    expect(states(data)).toEqual({ [active]: 'healthy' });
  });

  it('ignores resolved critical incidents when a low severity incident remains', async () => {
    const { send } = await register();
    const id = await service(send);
    const critical = await incident(send, id, 'critical');
    await incident(send, id, 'low');
    await send('patch', '/incidents/' + critical + '/status', {
      status: 'resolved', resolutionSummary: 'Recovered after rollback',
    }).expect(200);
    const data = await overview(send);
    expect(data.openIncidents).toBe(1);
    expect(states(data)).toEqual({ [id]: 'degraded' });
  });

  it('keeps a service down after a later low severity incident', async () => {
    const { send } = await register();
    const id = await service(send);
    await incident(send, id, 'critical');
    await incident(send, id, 'low');
    expect(states(await overview(send))).toEqual({ [id]: 'down' });
  });
});
