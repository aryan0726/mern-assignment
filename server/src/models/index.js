import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true });
const opts = { timestamps: true };

export const User = model('User', new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true, select: false },
}, opts));

const service = new Schema({
  userId: ref('User'),
  name: { type: String, required: true },
  description: String,
  repositoryUrl: String,
  techStack: [String],
  owner: String,
  archived: { type: Boolean, default: false },
}, opts);
service.index({ userId: 1, name: 1 }, { unique: true });
export const Service = model('Service', service);

const deployment = new Schema({
  userId: ref('User'),
  serviceId: ref('Service'),
  version: { type: String, required: true },
  environment: { type: String, enum: ['development', 'staging', 'production'], required: true },
  commitHash: String,
  branch: String,
  notes: String,
  deployedBy: String,
  status: { type: String, enum: ['pending', 'in_progress', 'success', 'failed', 'cancelled'], default: 'pending' },
  startedAt: Date,
  completedAt: Date,
  durationMs: Number,
  rollbackOf: { type: Schema.Types.ObjectId, ref: 'Deployment' },
}, opts);
deployment.index({ userId: 1, createdAt: -1 });
deployment.index({ userId: 1, serviceId: 1, environment: 1, createdAt: -1 });
export const Deployment = model('Deployment', deployment);

const incident = new Schema({
  userId: ref('User'),
  serviceId: ref('Service'),
  deploymentId: { type: Schema.Types.ObjectId, ref: 'Deployment' },
  title: { type: String, required: true },
  description: String,
  severity: { type: String, enum: ['critical', 'high', 'medium', 'low'], required: true },
  status: { type: String, enum: ['open', 'investigating', 'monitoring', 'resolved'], default: 'open' },
  rootCause: String,
  resolutionSummary: String,
  resolvedAt: Date,
  timeline: [{ type: { type: String }, message: String, at: { type: Date, default: Date.now } }],
}, opts);
incident.index({ userId: 1, status: 1, createdAt: -1 });
export const Incident = model('Incident', incident);

const activity = new Schema({
  userId: ref('User'),
  action: { type: String, required: true },
  resourceType: String,
  resourceId: Schema.Types.ObjectId,
}, opts);
activity.index({ userId: 1, createdAt: -1 });
export const Activity = model('Activity', activity);
