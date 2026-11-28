const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();

// Behind a hosting proxy (Render, Railway...) the real client IP is in X-Forwarded-For; needed for rate limiting.
if (config.nodeEnv === 'production') app.set('trust proxy', 1);

// Photos (/api/photos/...) are embedded by the frontend from a different origin, so allow cross-origin embedding.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.clientOrigin.split(',') }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
