import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { mockQuery } = vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/testdb';
  process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
  return { mockQuery: vi.fn() };
});

vi.mock('../src/db/pool.js', () => ({
  pool: {
    query: mockQuery,
    on: vi.fn(),
    end: vi.fn(),
  },
}));

import { app } from '../src/app.js';

describe('Auth & Role checks', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('POST /api/auth/register creates a normal user and sets httpOnly cookie', async () => {
    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, email: 'alice@example.com', role: 'user' }],
    });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: 1, email: 'alice@example.com', role: 'user' });
    expect(res.headers['set-cookie'][0]).toContain('HttpOnly');
  });

  it('GET /api/auth/me returns 401 when not logged in', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('GET /api/auth/me returns user when cookie is valid', async () => {
    const token = jwt.sign(
      { id: 1, email: 'alice@example.com', role: 'user' },
      process.env.JWT_SECRET!,
    );

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`token=${token}`]);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 1, email: 'alice@example.com', role: 'user' });
  });

  it('POST /api/products returns 401 when not logged in', async () => {
    const res = await request(app)
      .post('/api/products')
      .send({ name: 'T-Shirt', priceCents: 1999 });

    expect(res.status).toBe(401);
  });

  it('POST /api/products returns 403 for normal user', async () => {
    const token = jwt.sign(
      { id: 1, email: 'alice@example.com', role: 'user' },
      process.env.JWT_SECRET!,
    );

    const res = await request(app)
      .post('/api/products')
      .set('Cookie', [`token=${token}`])
      .send({ name: 'T-Shirt', priceCents: 1999 });

    expect(res.status).toBe(403);
  });

  it('POST /api/products returns 201 for admin', async () => {
    const token = jwt.sign(
      { id: 99, email: 'admin@example.com', role: 'admin' },
      process.env.JWT_SECRET!,
    );

    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [
        {
          id: 10,
          name: 'T-Shirt',
          slug: 't-shirt-abcd',
          description: '',
          price_cents: 1999,
          is_active: true,
        },
      ],
    });

    const res = await request(app)
      .post('/api/products')
      .set('Cookie', [`token=${token}`])
      .send({ name: 'T-Shirt', priceCents: 1999 });

    expect(res.status).toBe(201);
    expect(res.body.product.name).toBe('T-Shirt');
  });
});
