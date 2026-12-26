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
const { Deployment } = await import('../src/models/index.js');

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

async function deploy(send, serviceId, environment = 'production', version = 'v1') {
  const res = await send('post', '/deployments', { serviceId, environment, version }).expect(201);
  expect(res.body.data.status).toBe('pending');
  return res.body.data._id;
}

async function succeed(send, id) {
  for (const status of ['in_progress', 'success']) {
    const res = await send('patch', '/deployments/' + id + '/status', { status }).expect(200);
    expect(res.body.data.status).toBe(status);
  }
}

describe.skipIf(!uri)('additional database workflows', () => {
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

  it('rejects a duplicate email', async () => {
    const { credentials } = await register();
    await session()('post', '/auth/register', { name: 'Another', ...credentials }).expect(409);
  });

  it('rejects an incorrect password for a registered email', async () => {
    const { credentials } = await register();
    const guest = session();
    await guest('post', '/auth/login', { ...credentials, password: 'incorrect-password' }).expect(401);
    await guest('get', '/auth/me').expect(401);
  });

  it('clears the session cookie on logout', async () => {
    const { credentials } = await register();
    const send = session();
    await send('post', '/auth/login', credentials).expect(200);
    await send('get', '/services').expect(200);
    const res = await send('post', '/auth/logout').expect(200);
    expect(res.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringMatching(/^token=;/)]));
    await send('get', '/services').expect(401);
  });

  it('rejects pending to success without changing the record', async () => {
    const { send } = await register();
    const id = await deploy(send, await service(send));
    await send('patch', '/deployments/' + id + '/status', { status: 'success' }).expect(409);
    const res = await send('get', '/deployments/' + id).expect(200);
    expect(res.body.data.status).toBe('pending');
  });

  it('hides a deployment from another authenticated user', async () => {
    const { send } = await register();
    const other = await register();
    const id = await deploy(send, await service(send));
    await send('get', '/deployments/' + id).expect(200);
    await other.send('get', '/deployments/' + id).expect(404);
  });

  it('rejects a deployment linked to the wrong service', async () => {
    const { send } = await register();
    const deploymentId = await deploy(send, await service(send));
    const serviceId = await service(send, 'Orders');
    const res = await send('post', '/incidents', {
      serviceId, deploymentId, title: 'Order delay', severity: 'low',
    }).expect(400);
    expect(res.body.message).toMatch(/deployment does not belong/i);
  });

  it('rejects an earlier successful rollback target in a different environment', async () => {
    const { send } = await register();
    const serviceId = await service(send);
    const targetId = await deploy(send, serviceId, 'development');
    await succeed(send, targetId);
    const sourceId = await deploy(send, serviceId, 'production', 'v2');
    await succeed(send, sourceId);
    const target = await Deployment.findById(targetId);
    const source = await Deployment.findById(sourceId);
    expect(target.createdAt.getTime()).toBeLessThan(source.createdAt.getTime());
    await send('post', '/deployments/' + sourceId + '/rollback', { targetId }).expect(409);
    expect(await Deployment.countDocuments({ serviceId })).toBe(2);
  });

  it('distinguishes empty counts from undefined rates and averages', async () => {
    const { send } = await register();
    const res = await send('get', '/analytics/overview').expect(200);
    expect(res.body.data).toMatchObject({
      totalServices: 0, totalDeployments: 0, failedDeployments: 0, openIncidents: 0,
      successRate: null, avgDurationMs: null, mttrMs: null, daily: [], health: [],
    });
  });

  it('includes only deployments within each rolling window', async () => {
    const { send, userId } = await register();
    const serviceId = await service(send);
    const now = Date.now();
    // Insert dated fixtures directly because API creation assigns the current time.
    await Deployment.insertMany([2, 15, 45].map(age => ({
      userId, serviceId, environment: 'production', version: 'v' + age,
      status: 'pending', createdAt: new Date(now - age * 86400000),
    })), { timestamps: false });
    for (const [days, count] of [[7, 1], [30, 2], [90, 3]]) {
      const res = await send('get', '/analytics/overview?days=' + days).expect(200);
      expect(res.body.data.totalDeployments).toBe(count);
    }
  });
});
