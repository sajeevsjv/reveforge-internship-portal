import mongoose from 'mongoose';
import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

export function notFound(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
// Database down / unreachable (Atlas network blip, wrong URI, paused cluster).
const isDbUnavailable = (err) =>
  /^Mongo(Server|Network)?(Selection|Network|Timeout)/.test(err?.name || '')
  || err?.name === 'MongoNotConnectedError'
  || /buffering timed out|connection .* closed|ECONNREFUSED|ETIMEDOUT/i.test(err?.message || '');

export function errorHandler(err, _req, res, _next) {
  // The response already started (e.g. a file download): let Express close the connection.
  if (res.headersSent) {
    console.error(err);
    return res.end();
  }
  let status = err.status || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
    message = Object.values(details).join(', ');
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid ${err.path}`;
  } else if (err?.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    message = `A record with this ${field} already exists`;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'The request body is not valid JSON';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    message = 'The request is too large';
  } else if (isDbUnavailable(err)) {
    status = 503;
    message = 'The database is not reachable right now. Please try again in a moment.';
  } else if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 5 MB)' : err.message;
  }

  if (status >= 500) {
    console.error(err);
    // Don't leak internal error text (stack details, driver messages) to the browser.
    if (status === 500 && !(err instanceof ApiError)) message = 'Something went wrong on the server. Please try again.';
  }
  res.status(status).json({ message, ...(details && { details }) });
}

export { ApiError };
