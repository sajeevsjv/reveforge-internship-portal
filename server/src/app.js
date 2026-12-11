import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import routes from './routes/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

export const app = express();

app.disable('x-powered-by');
if (env.trustProxy) app.set('trust proxy', env.trustProxy); // real client IPs for the login rate limit
app.use(helmet());
app.use(
  cors({
    origin: env.clientUrls.length === 1 ? env.clientUrls[0] : env.clientUrls,
    credentials: true,
    exposedHeaders: ['Content-Disposition'], // lets the frontend read download file names
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
if (!env.isProd) app.use(morgan('dev'));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);
