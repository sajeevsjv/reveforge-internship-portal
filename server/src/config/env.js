import 'dotenv/config';

const required = ['MONGO_URI', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required env variable: ${key}`);
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Frontend address(es) allowed to call the API. Comma-separated for more than one.
  clientUrls: (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean),
  isProd: process.env.NODE_ENV === 'production',
  // lax: frontend and API on the same site (same domain, or app.x.com + api.x.com).
  // none: on unrelated domains (e.g. x.vercel.app + y.onrender.com); needs HTTPS.
  cookieSameSite: ['lax', 'strict', 'none'].includes((process.env.COOKIE_SAMESITE || '').toLowerCase())
    ? process.env.COOKIE_SAMESITE.toLowerCase()
    : 'lax',
  // Hosting behind a proxy / load balancer (Nginx, Render, Railway...): number of proxy hops.
  trustProxy: process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) || 0 : process.env.NODE_ENV === 'production' || process.env.RENDER ? 1 : 0,
  // AI remarks (Google Gemini). Without a key the feature is hidden.
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    // Optional: pin a model. Empty = pick automatically from the models the key can use.
    model: process.env.GEMINI_MODEL || '',
  },
  org: {
    name: process.env.ORG_NAME || 'Reveforge',
    venue: process.env.ORG_VENUE || 'Reveforge Office',
    // Shown on PDF headers, footers and the scorecard "About" panel (from reveforge.com).
    website: process.env.ORG_WEBSITE ?? 'reveforge.com',
    email: process.env.ORG_EMAIL ?? 'admissions@reveforge.com',
    phone: process.env.ORG_PHONE ?? '+91 93536 16596',
    tagline: process.env.ORG_TAGLINE ?? 'Most programs teach. We transform.',
    about: process.env.ORG_ABOUT
      ?? 'Reveforge is an AI-integrated IT training institute and career transformation company in Edappal, Kerala. '
      + 'It runs job-focused tech programs with a 3-month internship, on campus and online across India.',
    programs: process.env.ORG_PROGRAMS
      ?? 'MERN · MEAN · Data Analytics & Power BI · Cloud & DevOps · ASP.NET Core & Angular · Automation Testing · UI/UX · Digital Marketing · Flutter',
  },
};
