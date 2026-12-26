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
const { Deployment, Activity } = await import('../src/models/index.js');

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

async function fixture() {
  const { send, userId } = await register();
  const id = await deploy(send, await service(send));
  const patch = status => send('patch', '/deployments/' + id + '/status', { status });
  const start = await patch('in_progress').expect(200);
  expect(start.body.data.status).toBe('in_progress');
  const startedAt = Date.parse(start.body.data.startedAt);
  expect(Number.isFinite(startedAt)).toBe(true);
  const read = () => Deployment.findOne({ _id: id, userId }).lean().orFail();
  return { id, userId, patch, read, startedAt };
}

// Both requests are sent together. Either can win, and the loser can
// conflict during validation or during the conditional database update.
async function race({ patch }, targets = ['success', 'failed']) {
  const responses = await Promise.all(targets.map(status => patch(status)));
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  const index = responses.findIndex(r => r.status === 200);
  expect(responses[index].body.data.status).toBe(targets[index]);
  return targets[index];
}

describe.skipIf(!uri)('concurrent deployment transitions', () => {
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

  it('accepts exactly one of two conflicting requests', async () => {
    await race(await fixture());
  });

  it('persists the status requested by the winner', async () => {
    const f = await fixture();
    const winner = await race(f);
    expect((await f.read()).status).toBe(winner);
  });

  it('preserves startedAt and records a consistent duration in milliseconds', async () => {
    const f = await fixture();
    await race(f);
    const doc = await f.read();
    expect(doc.startedAt.getTime()).toBe(f.startedAt);
    expect(doc.completedAt).toBeInstanceOf(Date);
    expect(doc.durationMs).toBeGreaterThanOrEqual(0);
    expect(doc.durationMs).toBe(doc.completedAt.getTime() - f.startedAt);
  });

  it('accepts only one of two identical success requests', async () => {
    const f = await fixture();
    await race(f, ['success', 'success']);
    expect((await f.read()).status).toBe('success');
  });

  it('rejects a retry without altering the terminal record', async () => {
    const f = await fixture();
    const winner = await race(f);
    const before = await f.read();
    expect(before.status).toBe(winner);
    await f.patch(winner === 'success' ? 'failed' : 'success').expect(409);
    const after = await f.read();
    for (const key of ['status', 'startedAt', 'completedAt', 'durationMs', 'updatedAt']) {
      expect(after[key]).toEqual(before[key]);
    }
  });

  it('logs only the winning terminal transition for this deployment', async () => {
    const f = await fixture();
    const winner = await race(f);
    const logs = await Activity.find({
      resourceType: 'deployment', resourceId: f.id, userId: f.userId,
      action: { $in: ['Deployment marked success', 'Deployment marked failed'] },
    }).lean();
    expect(logs.map(entry => entry.action)).toEqual(['Deployment marked ' + winner]);
  });
});
