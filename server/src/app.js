import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { csrfGuard, errorHandler } from './middleware/index.js';
import auth from './routes/auth.js';
import resources from './routes/resources.js';

export const app = express();
app.use(helmet(), cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '50kb' }), cookieParser(), csrfGuard);
app.get('/api/v1/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));
app.use('/api/v1/auth', auth);
app.use('/api/v1', resources);
app.use(errorHandler);
