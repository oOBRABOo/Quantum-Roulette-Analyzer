import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { signToken } from '@qra/auth';
import { env } from '../../config/env';

const registerSchema = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(6) });
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(6) });

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/auth/register', async (request) => {
    const data = registerSchema.parse(request.body);
    const token = signToken({ sub: data.email, role: 'CUSTOMER' }, env.JWT_SECRET);
    return { ok: true, user: { id: 'usr-new', name: data.name, email: data.email }, token };
  });

  app.post('/auth/login', async (request) => {
    const data = loginSchema.parse(request.body);
    const token = signToken({ sub: data.email, role: 'CUSTOMER' }, env.JWT_SECRET);
    return { ok: true, token, user: { id: 'usr-demo', name: 'Demo User', email: data.email, role: 'CUSTOMER' } };
  });

  app.get('/auth/me', async () => ({ ok: true, user: { id: 'usr-demo', name: 'Demo User', email: 'demo@qra.local', role: 'CUSTOMER' } }));
}
