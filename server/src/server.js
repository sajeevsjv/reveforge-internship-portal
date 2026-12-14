import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { syncCollegeKeys } from './services/college.service.js';
import { app } from './app.js';

// Log instead of dying silently: a crash mid-request is what proxies report as "502 Bad Gateway".
process.on('unhandledRejection', (err) => console.error('Unhandled promise rejection:', err));
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  shutdown('uncaughtException', 1);
});

let server;
let closing = false;

/** Stop taking new requests, let the ones in progress finish, then close the database. */
function shutdown(reason, code = 0) {
  if (closing) return;
  closing = true;
  console.log(`Shutting down (${reason})...`);
  const force = setTimeout(() => process.exit(code), 10_000).unref();
  const done = () => mongoose.disconnect().catch(() => {}).finally(() => { clearTimeout(force); process.exit(code); });
  if (server) {
    server.close(done);
    server.closeIdleConnections?.();
  } else done();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

try {
  await connectDB();
  server = app.listen(env.port, () => console.log(`API running on http://localhost:${env.port}`));
  // Keep idle connections open longer than proxies/load balancers do (Nginx, Render, tunnels: ~60s).
  // Otherwise Node closes a socket the proxy is about to reuse, and that request fails with a 502.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  // College matching rules may have changed: bring stored keys up to date (never blocks startup).
  syncCollegeKeys()
    .then((n) => n && console.log(`Updated matching keys for ${n} college${n > 1 ? 's' : ''}`))
    .catch((err) => console.error('College key sync failed:', err.message));
} catch (err) {
  console.error('Failed to start server:', err.message);
  process.exit(1);
}
