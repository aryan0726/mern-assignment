import { Activity } from '../models/index.js';

export const log = (userId, action, resourceType, doc) =>
  Activity.create({ userId, action, resourceType, resourceId: doc._id });
