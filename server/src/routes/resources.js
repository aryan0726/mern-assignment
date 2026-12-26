import { Router } from 'express';
import { Service, Deployment, Incident, Activity } from '../models/index.js';
import { requireAuth, validate, validId } from '../middleware/index.js';
import * as v from '../validators/index.js';
import { createDeployment, changeStatus, rollback } from '../services/deployment.js';
import { createIncident, setIncidentStatus } from '../services/incident.js';
import { overview } from '../services/analytics.js';
import { log } from '../services/activity.js';
import { ApiError, handle, send } from '../utils/http.js';

const router = Router();
router.param('id', validId);
router.use(['/services', '/deployments', '/incidents', '/analytics', '/activities'], requireAuth);

async function paginate(Model, filter, { page, limit, order }) {
  const [items, total] = await Promise.all([
    Model.find(filter).sort({ createdAt: order === 'asc' ? 1 : -1 }).skip((page - 1) * limit).limit(limit),
    Model.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}
// Escape user input so it is matched literally, never run as a regex pattern.
const like = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
function buildFilter(userId, { q, from, to, serviceId, environment, severity, status }, fields) {
  const filter = JSON.parse(JSON.stringify({ serviceId, environment, severity, status }));
  filter.userId = userId;
  if (q) filter.$or = fields.map((f) => ({ [f]: like(q) }));
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  return filter;
}
const found = (doc) => {
  if (!doc) throw new ApiError(404, 'Not found');
  return doc;
};
const updateService = (req, data) => Service.findOneAndUpdate(
  { _id: req.params.id, userId: req.userId }, data, { new: true });

router.get('/services', validate(v.serviceQuery, 'query'), handle(async (req, res) =>
  send(res, await paginate(Service, { ...buildFilter(req.userId, req.valid.query, ['name', 'description']), archived: false }, req.valid.query))));
router.post('/services', validate(v.serviceSchema), handle(async (req, res) => {
  const doc = await Service.create({ ...req.valid.body, userId: req.userId });
  await log(req.userId, 'Service registered', 'service', doc);
  send(res, doc, 'Service created', 201);
}));
router.get('/services/:id', handle(async (req, res) =>
  send(res, found(await Service.findOne({ _id: req.params.id, userId: req.userId })))));
router.patch('/services/:id', validate(v.serviceEditSchema), handle(async (req, res) => {
  const doc = found(await updateService(req, req.valid.body));
  await log(req.userId, 'Service updated', 'service', doc);
  send(res, doc, 'Service updated');
}));
router.patch('/services/:id/archive', handle(async (req, res) =>
  {
    const key = { _id: req.params.id, userId: req.userId };
    const doc = await Service.findOneAndUpdate({ ...key, archived: false }, { archived: true }, { new: true });
    if (doc) await log(req.userId, 'Service archived', 'service', doc);
    send(res, doc ?? found(await Service.findOne(key)), 'Service archived');
  }));

router.get('/deployments', validate(v.deploymentQuery, 'query'), handle(async (req, res) =>
  send(res, await paginate(Deployment, buildFilter(req.userId, req.valid.query, ['version', 'commitHash']), req.valid.query))));
router.post('/deployments', validate(v.deploymentSchema), handle(async (req, res) =>
  send(res, await createDeployment(req.userId, req.valid.body), 'Deployment created', 201)));
router.get('/deployments/:id', handle(async (req, res) =>
  send(res, found(await Deployment.findOne({ _id: req.params.id, userId: req.userId })))));
router.patch('/deployments/:id/status', validate(v.statusSchema), handle(async (req, res) =>
  send(res, await changeStatus(req.userId, req.params.id, req.valid.body.status), 'Status updated')));

router.post('/deployments/:id/rollback', validate(v.rollbackSchema), handle(async (req, res) =>
  send(res, await rollback(req.userId, req.params.id, req.valid.body), 'Rollback recorded', 201)));

router.get('/incidents', validate(v.incidentQuery, 'query'), handle(async (req, res) =>
  send(res, await paginate(Incident, buildFilter(req.userId, req.valid.query, ['title']), req.valid.query))));
router.post('/incidents', validate(v.incidentSchema), handle(async (req, res) =>
  send(res, await createIncident(req.userId, req.valid.body), 'Incident created', 201)));
router.get('/incidents/:id', handle(async (req, res) =>
  send(res, found(await Incident.findOne({ _id: req.params.id, userId: req.userId })))));
router.patch('/incidents/:id', validate(v.incidentEditSchema), handle(async (req, res) =>
  send(res, found(await Incident.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId }, req.valid.body, { new: true })), 'Incident updated')));
router.patch('/incidents/:id/status', validate(v.incidentStatusSchema), handle(async (req, res) =>
  send(res, await setIncidentStatus(req.userId, req.params.id, req.valid.body), 'Status updated')));
router.post('/incidents/:id/notes', validate(v.noteSchema), handle(async (req, res) =>
  send(res, found(await Incident.findOneAndUpdate({ _id: req.params.id, userId: req.userId },
    { $push: { timeline: { type: 'note', message: req.valid.body.message } } }, { new: true })), 'Note added', 201)));

router.get('/analytics/overview', validate(v.rangeSchema, 'query'), handle(async (req, res) =>
  send(res, await overview(req.userId, req.valid.query.days))));
router.get('/activities', validate(v.serviceQuery, 'query'), handle(async (req, res) =>
  send(res, await paginate(Activity, buildFilter(req.userId, req.valid.query, ['action']), req.valid.query))));

export default router;
