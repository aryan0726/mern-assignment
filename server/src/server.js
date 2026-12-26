import mongoose from 'mongoose';
import { env } from './config/env.js';
import { app } from './app.js';

try {
  await mongoose.connect(env.MONGODB_URI);
  app.listen(env.PORT, () => console.log(`API on port ${env.PORT}`));
} catch (err) {
  console.error('MongoDB connection failed:', err.message);
  process.exit(1);
}
