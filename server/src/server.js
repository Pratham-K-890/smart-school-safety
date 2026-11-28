const http = require('http');
const config = require('./config/env');
const connectDB = require('./config/db');
const { describeUri, explainConnectionError } = connectDB;
const app = require('./app');
const { initSocket } = require('./socket');

(async () => {
  await connectDB();
  console.log(`Connected to MongoDB at ${describeUri(config.mongoUri)}`);
  const server = http.createServer(app);
  app.set('io', initSocket(server));
  // Hosts such as Render pass the port in PORT and expect the app to listen on all interfaces.
  server.listen(config.port, '0.0.0.0', () => console.log(`API listening on port ${config.port}`));
})().catch((err) => {
  console.error(`Failed to start: ${err.message}`);
  const hint = explainConnectionError(err);
  if (hint) console.error(`Hint: ${hint}`);
  process.exit(1);
});
