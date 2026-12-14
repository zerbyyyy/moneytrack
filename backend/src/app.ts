import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { healthRouter } from './modules/health/health.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // L'API est derrière Nginx : on fait confiance au premier proxy pour l'IP du client
  app.set('trust proxy', 1);

  app.use(helmet());
  // Limitation globale du débit par IP (risque R-03) ; les routes de connexion
  // auront en plus une limite plus stricte.
  app.use(
    '/api',
    rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }),
  );
  app.use(express.json({ limit: '100kb' }));
  // Lecture des cookies : nécessaire pour le jeton de rafraîchissement (US-01)
  app.use(cookieParser());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter());
  // Prochains modules : auth, accounts, transactions, imports, categories, budgets

  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
