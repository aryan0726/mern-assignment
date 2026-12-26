import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ApiError } from '../utils/http.js';

export function requireAuth(req, _res, next) {
  try {
    req.userId = jwt.verify(req.cookies.token, env.JWT_SECRET, { algorithms: ['HS256'] }).sub;
    next();
  } catch {
    next(new ApiError(401, 'Authentication required'));
  }
}

// A custom header forces a CORS preflight, so other origins cannot forge mutations.
export function csrfGuard(req, _res, next) {
  const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (safe || req.get('X-Requested-With') === 'DeployTrack') return next();
  next(new ApiError(403, 'CSRF check failed'));
}

export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) return next(new ApiError(400, 'Validation failed', result.error.issues));
  req.valid = { ...req.valid, [source]: result.data };
  next();
};

export const validId = (req, _res, next, id) =>
  next(mongoose.isValidObjectId(id) ? undefined : new ApiError(400, 'Invalid id'));

export function errorHandler(err, _req, res, _next) {
  let { status = 500, message, errors = [] } = err;
  if (err.code === 11000) [status, message] = [409, 'Resource already exists'];
  if (status >= 500) {
    console.error(err);
    message = 'Something went wrong';
  }
  res.status(status).json({ success: false, message, errors });
}
