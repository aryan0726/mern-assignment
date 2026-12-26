// Development only. Replaces the demo user's data and touches no other user.
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, Service, Deployment, Incident, Activity } from '../src/models/index.js';

const uri = process.env.MONGODB_URI ?? '';
if (process.env.NODE_ENV === 'production' || !/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) {
  console.error('Refusing to seed: only a local development database is allowed.');
  process.exit(1);
}
const email = 'demo@deploytrack.dev';
const password = 'DemoPass123!';
const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY);
const after = (date, minutes) => new Date(date.getTime() + minutes * 60_000);

await mongoose.connect(uri);
const user = await User.findOne({ email })
  ?? await User.create({ name: 'Demo User', email, passwordHash: await bcrypt.hash(password, 12) });
const userId = user._id;
await Promise.all([Service, Deployment, Incident, Activity].map((M) => M.deleteMany({ userId })));

const names = ['auth-service', 'payment-service', 'notification-service', 'order-service', 'inventory-service', 'api-gateway'];
const stamp = (at) => ({ createdAt: at, updatedAt: at });
const activities = [];
const log = (action, resourceType, doc, at) =>
  activities.push({ userId, action, resourceType, resourceId: doc._id, ...stamp(at) });
const oid = () => new mongoose.Types.ObjectId();

const services = names.map((name) => ({ _id: oid(), userId, name, description: `Handles ${name.split('-')[0]} workloads`,
  techStack: ['Node.js', 'MongoDB'], owner: 'Platform team', ...stamp(ago(90)) }));
services.forEach((s) => log('Service registered', 'service', s, s.createdAt));

// 60 deployments, 1.5 days apart, every 7th one failed.
const deployments = Array.from({ length: 60 }, (_, i) => {
  const at = ago(89.5 - i * 1.5);
  const minutes = 3 + (i % 9);
  const status = i % 7 === 3 ? 'failed' : 'success';
  const doc = { _id: oid(), userId, serviceId: services[i % 6]._id, version: `v1.${Math.floor(i / 6)}.0`,
    environment: ['production', 'staging', 'production', 'development'][i % 4], branch: 'main',
    commitHash: doc_hash(i), deployedBy: 'Demo User', status, startedAt: at, completedAt: after(at, minutes),
    durationMs: minutes * 60_000, createdAt: at, updatedAt: after(at, minutes) };
  log('Deployment created', 'deployment', doc, at);
  log(`Deployment marked ${status}`, 'deployment', doc, doc.completedAt);
  return doc;
});
function doc_hash(i) { return ((i + 1) * 2654435761 % 2 ** 28).toString(16).padStart(7, '0'); }

// 15 incidents, each on a deployment of the same service; the 3 newest stay unresolved.
const incidents = Array.from({ length: 15 }, (_, i) => {
  const dep = deployments[i * 4 + 3];
  const at = after(dep.completedAt, 10);
  const done = i < 12;
  const resolvedAt = done ? after(at, 30 + i * 12) : undefined;
  const status = done ? 'resolved' : ['investigating', 'open', 'monitoring'][i - 12];
  const timeline = [{ type: 'status', message: 'Incident opened', at },
    { type: 'note', message: 'Checked logs and recent changes', at: after(at, 8) }];
  if (status !== 'open') timeline.push({ type: 'status', message: `Status changed to ${status}`, at: resolvedAt ?? after(at, 15) });
  const doc = { _id: oid(), userId, serviceId: dep.serviceId, deploymentId: dep._id,
    title: ['Elevated error rate', 'High response latency', 'Health check failures'][i % 3],
    severity: ['medium', 'high', 'low', 'critical'][i % 4], status, timeline, resolvedAt,
    ...(done && { rootCause: 'Configuration mismatch', resolutionSummary: 'Corrected configuration and verified recovery' }),
    createdAt: at, updatedAt: timeline.at(-1).at };
  log('Incident created', 'incident', doc, at);
  if (status !== 'open') log(done ? 'Incident resolved' : `Incident marked ${status}`, 'incident', doc, doc.updatedAt);
  return doc;
});

for (const [Model, docs] of [[Service, services], [Deployment, deployments], [Incident, incidents], [Activity, activities]])
  await Model.insertMany(docs, { timestamps: false });
console.log(`Seeded ${services.length} services, ${deployments.length} deployments, ${incidents.length} incidents. Login: ${email} / ${password}`);
await mongoose.disconnect();
