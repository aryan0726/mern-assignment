import { Deployment, Service } from '../models/index.js';
import { log } from './activity.js';
import { ApiError } from '../utils/http.js';

const transitions = {
  pending: ['in_progress', 'cancelled'],
  in_progress: ['success', 'failed'],
};
export const canTransition = (from, to) => transitions[from]?.includes(to) ?? false;

export async function createDeployment(userId, data) {
  const owned = await Service.exists({ _id: data.serviceId, userId, archived: false });
  if (!owned) throw new ApiError(404, 'Active service not found');
  const created = await Deployment.create({ ...data, userId });
  await log(userId, 'Deployment created', 'deployment', created);
  return created;
}

export async function changeStatus(userId, id, status) {
  const current = await Deployment.findOne({ _id: id, userId });
  if (!current) throw new ApiError(404, 'Deployment not found');
  if (!canTransition(current.status, status))
    throw new ApiError(409, `Cannot move from ${current.status} to ${status}`);

  const now = new Date();
  const update = { status };
  if (status === 'in_progress') update.startedAt = now;
  if (status === 'success' || status === 'failed') {
    update.completedAt = now;
    update.durationMs = now - current.startedAt;
  }
  // Matching the old status makes this atomic: a concurrent change wins only once.
  const updated = await Deployment.findOneAndUpdate(
    { _id: id, userId, status: current.status }, update, { new: true });
  if (!updated) throw new ApiError(409, 'Status changed meanwhile, please retry');
  await log(userId, `Deployment marked ${status}`, 'deployment', updated);
  return updated;
}

export async function rollback(userId, id, { targetId, notes }) {
  const [source, target] = await Promise.all(
    [id, targetId].map((_id) => Deployment.findOne({ _id, userId })));
  if (!source || !target) throw new ApiError(404, 'Deployment not found');
  const eligible = ['success', 'failed'].includes(source.status) && target.status === 'success'
    && target.serviceId.equals(source.serviceId) && target.environment === source.environment
    && target.createdAt < source.createdAt;
  if (!eligible)
    throw new ApiError(409, 'Target must be an earlier successful deployment of the same service and environment');
  const { serviceId, environment, version, commitHash, branch } = target;
  const created = await createDeployment(userId,
    { serviceId, environment, version, commitHash, branch, notes, rollbackOf: source._id });
  await log(userId, 'Rollback recorded', 'deployment', created);
  return created;
}
