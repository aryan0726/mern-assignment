import { Incident, Service, Deployment } from '../models/index.js';
import { ApiError } from '../utils/http.js';
import { log } from './activity.js';

export async function createIncident(userId, data) {
  const { serviceId, deploymentId } = data;
  if (!(await Service.exists({ _id: serviceId, userId, archived: false }))) throw new ApiError(404, 'Active service not found');
  if (deploymentId && !(await Deployment.exists({ _id: deploymentId, serviceId, userId })))
    throw new ApiError(400, 'Deployment does not belong to this service');
  const incident = await Incident.create({ ...data, userId, timeline: [{ type: 'status', message: 'Incident opened' }] });
  await log(userId, 'Incident created', 'incident', incident);
  return incident;
}

export async function setIncidentStatus(userId, id, { status, resolutionSummary }) {
  const change = { status };
  if (status === 'resolved') Object.assign(change, { resolutionSummary, resolvedAt: new Date() });
  // Resolved is final; the filter also stops repeat or concurrent changes.
  const incident = await Incident.findOneAndUpdate(
    { _id: id, userId, status: { $nin: ['resolved', status] } },
    { ...change, $push: { timeline: { type: 'status', message: `Status changed to ${status}` } } },
    { new: true });
  if (!incident) {
    if (!(await Incident.exists({ _id: id, userId }))) throw new ApiError(404, 'Incident not found');
    throw new ApiError(409, 'Incident is resolved or already in this status');
  }
  await log(userId, status === 'resolved' ? 'Incident resolved' : `Incident marked ${status}`, 'incident', incident);
  return incident;
}
