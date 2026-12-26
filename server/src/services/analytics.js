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
  // Build a map of serviceId -> state, defaulting to 'healthy'
  const stateMap = new Map();
  for (const s of services) {
    stateMap.set(s._id.toString(), 'healthy');
  }

  // Process unresolved incidents to set final states
  for (const incident of unresolved) {
    const key = incident.serviceId.toString();
    if (incident.severity === 'critical') {
      stateMap.set(key, 'down');
    } else {
      // non-critical severity
      const currentState = stateMap.get(key);
      if (currentState !== 'down') {
        stateMap.set(key, 'degraded');
      }
    }
  }

  // Build health array using the map
  const health = services.map((s) => {
    const key = s._id.toString();
    const state = stateMap.get(key);
    return { id: s._id, name: s.name, state: state ?? 'healthy' };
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
