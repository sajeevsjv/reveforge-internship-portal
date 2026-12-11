import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

// Atlas "mongodb+srv://" URIs need an SRV DNS lookup, which some Windows/ISP resolvers refuse
// (querySrv ECONNREFUSED). Use public resolvers for those lookups instead.
// Override with DNS_SERVERS=8.8.8.8,1.1.1.1 in .env, or DNS_SERVERS=system to keep the OS resolver.
function useReliableDns() {
  if (!env.mongoUri.startsWith('mongodb+srv://')) return;
  const setting = (process.env.DNS_SERVERS || '8.8.8.8,1.1.1.1').trim();
  if (setting.toLowerCase() === 'system') return;
  dns.setServers(setting.split(',').map((s) => s.trim()).filter(Boolean));
}

export async function connectDB() {
  useReliableDns();
  mongoose.set('strictQuery', true);
  // Fail fast (10s) instead of hanging requests when the database can't be reached.
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10_000 });
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => console.log('MongoDB reconnected'));
  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));
}
