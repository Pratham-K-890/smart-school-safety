require('dotenv').config({ quiet: true });

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/school_safety',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Base URL encoded into printed QR codes. Must be the permanent public address of the web app.
  publicAppUrl: process.env.PUBLIC_APP_URL || (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0],
  // Optional: comma-separated DNS servers (e.g. 8.8.8.8,1.1.1.1) for networks where the default DNS cannot resolve mongodb+srv:// addresses.
  // Optional AI assistant: any OpenAI-compatible chat API (default Groq). Leave LLM_API_KEY empty to switch every AI feature off.
  llm: {
    apiKey: process.env.LLM_API_KEY || '',
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
    model: process.env.LLM_MODEL || 'llama-3.3-70b-versatile',
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 30000,
  },
  dnsServers: (process.env.DNS_SERVERS || '').split(',').map((s) => s.trim()).filter(Boolean),
};

if (config.nodeEnv === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
  throw new Error('JWT_SECRET must be set in production');
}

module.exports = config;