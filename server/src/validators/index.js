import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const text = z.string().trim().max(500);
const name = text.min(2).max(80);
const email = z.string().trim().toLowerCase().email();

export const registerSchema = z.object({ name, email, password: z.string().min(8).max(72) });
export const loginSchema = z.object({ email, password: z.string().min(1).max(72) });
export const serviceSchema = z.object({
  name,
  description: text.optional(),
  repositoryUrl: z.string().url().regex(/^https?:/).optional(),
  techStack: z.array(text).max(20).optional(),
  owner: text.optional(),
});
const notEmpty = [(b) => Object.keys(b).length > 0, { message: 'Provide at least one field' }];
export const serviceEditSchema = serviceSchema.partial()
  .extend({ repositoryUrl: serviceSchema.shape.repositoryUrl.or(z.literal('')) }).refine(...notEmpty);
export const deploymentSchema = z.object({
  serviceId: z.string().regex(/^[a-f\d]{24}$/i),
  version: text.min(1),
  environment: z.enum(['development', 'staging', 'production']),
  commitHash: text.optional(),
  branch: text.optional(),
  notes: text.optional(),
  deployedBy: text.optional(),
});
export const statusSchema = z.object({ status: z.enum(['in_progress', 'success', 'failed', 'cancelled']) });
export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const severity = z.enum(['critical', 'high', 'medium', 'low']);
const incidentStatus = z.enum(['open', 'investigating', 'monitoring', 'resolved']);
export const rollbackSchema = z.object({ targetId: objectId, notes: text.optional() });
export const incidentSchema = z.object({
  serviceId: objectId, deploymentId: objectId.optional(), title: text.min(3), description: text.optional(), severity,
});
export const incidentEditSchema = z.object({ title: text.min(3), description: text, severity, rootCause: text }).partial().refine(...notEmpty);
export const incidentStatusSchema = z.object({ status: incidentStatus, resolutionSummary: text.min(5).optional() })
  .refine((b) => b.status !== 'resolved' || b.resolutionSummary,
    { message: 'Resolution summary is required', path: ['resolutionSummary'] });
export const noteSchema = z.object({ message: text.min(1) });
const order = z.enum(['asc', 'desc']).default('desc');
export const serviceQuery = pageSchema.extend({ q: text.optional(), order });
export const deploymentQuery = serviceQuery.extend({
  serviceId: objectId.optional(), environment: deploymentSchema.shape.environment.optional(),
  status: z.enum(['pending', 'in_progress', 'success', 'failed', 'cancelled']).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
});
export const incidentQuery = serviceQuery.extend({
  serviceId: objectId.optional(), severity: severity.optional(), status: incidentStatus.optional(),
});
export const rangeSchema = z.object({ days: z.enum(['7', '30', '90']).default('30').transform(Number) });
