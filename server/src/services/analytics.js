import mongoose from 'mongoose';
import { Service, Deployment, Incident } from '../models/index.js';

const count = (field) => [{ $group: { _id: field, count: { $sum: 1 } } }];
const toMap = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.count]));

export async function overview(id, days) {
  const userId = new mongoose.Types.ObjectId(id); // aggregate() does not cast ids
  const since = new Date(Date.now() - days * 86_400_000);
  const services = await Service.find({ userId, archived: false }, 'name');
  const active = { userId, serviceId: { $in: services.map((s) => s._id) } };
  const [[dep], [resolved], severity, unresolved] = await Promise.all([
    Deployment.aggregate([{ $match: { ...active, createdAt: { $gte: since } } }, { $facet: {
      status: count('$status'),
      daily: [...count({ $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }), { $sort: { _id: 1 } }],
      duration: [{ $match: { durationMs: { $ne: null } } }, { $group: { _id: null, avg: { $avg: '$durationMs' } } }],
    } }]),
    Incident.aggregate([{ $match: { ...active, resolvedAt: { $gte: since } } },
      { $group: { _id: null, avg: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } } } }]),
    Incident.aggregate([{ $match: { ...active, createdAt: { $gte: since } } }, ...count('$severity')]),
    Incident.find({ ...active, status: { $ne: 'resolved' } }, 'serviceId severity'),
  ]);
  const byStatus = toMap(dep.status);
  const { success = 0, failed = 0 } = byStatus;
  const health = services.map((s) => {
    const levels = unresolved.filter((i) => i.serviceId.equals(s._id)).map((i) => i.severity);
    const state = levels.includes('critical') ? 'down' : levels.length ? 'degraded' : 'healthy';
    return { id: s._id, name: s.name, state };
  });
  return {
    totalServices: services.length,
    totalDeployments: Object.values(byStatus).reduce((a, b) => a + b, 0),
    failedDeployments: failed,
    successRate: success + failed ? (success / (success + failed)) * 100 : null,
    avgDurationMs: dep.duration[0]?.avg ?? null,
    openIncidents: unresolved.length,
    mttrMs: resolved?.avg ?? null,
    byStatus,
    daily: dep.daily.map((d) => ({ date: d._id, count: d.count })),
    bySeverity: toMap(severity),
    health,
  };
}
