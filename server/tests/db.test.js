import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

const uri = process.env.TEST_MONGODB_URI;
Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: 'unused', JWT_SECRET: 'x'.repeat(32), CLIENT_ORIGIN: 'http://localhost:5173' });
const { app } = await import('../src/app.js');

describe.skipIf(!uri)('database workflows', () => {
  const agent = () => {
    const a = request.agent(app);
    return (method, url, body) => a[method](`/api/v1${url}`).set('X-Requested-With', 'DeployTrack').send(body);
  };
  const me = agent(), other = agent();
  let serviceId;
  const deploy = async (version, result) => {
    const { body } = await me('post', '/deployments', { serviceId, version, environment: 'production' });
    for (const status of ['in_progress', result]) await me('patch', `/deployments/${body.data._id}/status`, { status });
    return body.data._id;
  };

  beforeAll(async () => {
    await mongoose.connect(uri, { dbName: `deploytrack_test_${Date.now()}` });
    await mongoose.syncIndexes();
    for (const [a, email] of [[me, 'a@test.dev'], [other, 'b@test.dev']])
      await a('post', '/auth/register', { name: 'Test', email, password: 'password123' });
    serviceId = (await me('post', '/services', { name: 'auth-service' })).body.data._id;
  });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

  it('isolates users', async () => {
    expect((await other('get', `/services/${serviceId}`)).status).toBe(404);
    expect((await other('post', '/incidents', { serviceId, title: 'Nope', severity: 'low' })).status).toBe(404);
  });
  it('validates rollbacks and calculates success rate', async () => {
    const good = await deploy('v1', 'success');
    const bad = await deploy('v2', 'failed');
    expect((await me('post', `/deployments/${good}/rollback`, { targetId: bad })).status).toBe(409);
    expect((await me('post', `/deployments/${bad}/rollback`, { targetId: good })).status).toBe(201);
    const { data } = (await me('get', '/analytics/overview?days=7')).body;
    expect(data).toMatchObject({ successRate: 50, totalDeployments: 3 });
  });
  it('requires a summary to resolve and records the timeline', async () => {
    const id = (await me('post', '/incidents', { serviceId, title: 'Login down', severity: 'critical' })).body.data._id;
    expect((await me('get', '/analytics/overview')).body.data.health[0].state).toBe('down');
    expect((await me('patch', `/incidents/${id}/status`, { status: 'resolved' })).status).toBe(400);
    const res = await me('patch', `/incidents/${id}/status`, { status: 'resolved', resolutionSummary: 'Restarted pool' });
    expect(res.body.data.timeline).toHaveLength(2);
  });

  it('handles archived services, empty updates and activity search', async () => {
    const id = (await me('post', '/services', { name: 'old-service' })).body.data._id;
    await me('post', '/incidents', { serviceId: id, title: 'Old fault', severity: 'low' });
    const before = (await me('get', '/analytics/overview')).body.data.openIncidents;
    expect((await me('patch', `/services/${id}`, {})).status).toBe(400);
    expect((await me('patch', `/incidents/${id}`, {})).status).toBe(400);
    await me('patch', `/services/${id}/archive`);
    expect((await me('post', '/incidents', { serviceId: id, title: 'Again', severity: 'low' })).status).toBe(404);
    expect((await me('get', '/analytics/overview')).body.data.openIncidents).toBe(before - 1);
    expect((await me('get', '/activities?q=archived')).body.data.total).toBe(1);
  });

  it('clears a repository URL', async () => {
    await me('patch', `/services/${serviceId}`, { repositoryUrl: 'https://github.com/a/b' });
    const res = await me('patch', `/services/${serviceId}`, { repositoryUrl: '' });
    expect(res.body.data.repositoryUrl).toBe('');
  });
});
