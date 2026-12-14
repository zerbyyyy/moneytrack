import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from './error-handler.js';
import { requireCsrfHeader } from './require-csrf-header.js';

const app = express();
app.post('/action', requireCsrfHeader, (_req, res) => {
  res.status(204).end();
});
app.use(errorHandler);

describe('requireCsrfHeader', () => {
  it('laisse passer une requête envoyée par l’interface MoneyTrack', async () => {
    const res = await request(app).post('/action').set('X-Requested-With', 'MoneyTrack');
    expect(res.status).toBe(204);
  });

  it('refuse une requête sans l’en-tête, comme un formulaire envoyé depuis un autre site', async () => {
    const res = await request(app).post('/action').type('form').send('champ=valeur');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Requête refusée' });
  });

  it('refuse une valeur d’en-tête incorrecte', async () => {
    const res = await request(app).post('/action').set('X-Requested-With', 'XMLHttpRequest');
    expect(res.status).toBe(403);
  });
});