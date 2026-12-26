import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { requireAuth, validate } from '../middleware/index.js';
import { registerSchema, loginSchema } from '../validators/index.js';
import { ApiError, handle, send } from '../utils/http.js';

const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 });
const cookie = { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production' };

function startSession(res, user, status) {
  const token = jwt.sign({ sub: user.id }, env.JWT_SECRET, { expiresIn: '1d' });
  res.cookie('token', token, { ...cookie, maxAge: 86_400_000 });
  send(res, { id: user.id, name: user.name, email: user.email }, 'Signed in', status);
}

router.post('/register', limiter, validate(registerSchema), handle(async (req, res) => {
  const { password, ...data } = req.valid.body;
  const user = await User.create({ ...data, passwordHash: await bcrypt.hash(password, 12) });
  startSession(res, user, 201);
}));

router.post('/login', limiter, validate(loginSchema), handle(async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    throw new ApiError(401, 'Invalid email or password');
  startSession(res, user, 200);
}));

router.post('/logout', (_req, res) => send(res.clearCookie('token', cookie), {}, 'Logged out'));

router.get('/me', requireAuth, handle(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new ApiError(401, 'Authentication required');
  send(res, { id: user.id, name: user.name, email: user.email });
}));

export default router;
