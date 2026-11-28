const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config/env');
const { protect, authorize } = require('../middleware/auth');
const validateId = require('../middleware/validateId');
const { uploadPhotos } = require('../middleware/upload');

const auth = require('../controllers/authController');
const users = require('../controllers/userController');
const schools = require('../controllers/schoolController');
const assets = require('../controllers/assetController');
const issues = require('../controllers/issueController');
const inspections = require('../controllers/inspectionController');
const alerts = require('../controllers/alertController');
const drills = require('../controllers/drillController');
const analytics = require('../controllers/analyticsController');
const reports = require('../controllers/reportController');
const ai = require('../controllers/aiController');
const llm = require('../utils/llm');
const qr = require('../controllers/qrController');
const photos = require('../controllers/photoController');
const mongoose = require('mongoose');

const limiter = (max) =>
  config.nodeEnv === 'test' ? (_req, _res, next) => next() : rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false });

const router = express.Router();
router.param('id', validateId);

router.get('/health', (_req, res) =>
  res.json({
    data: {
      status: 'ok',
      db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      ai: { enabled: llm.isEnabled(), model: llm.isEnabled() ? config.llm.model : null },
    },
  }));
router.get('/photos/:key', photos.get);

// ---- Public ----
router.get('/public/schools', schools.publicList);
router.post('/issues/anonymous', limiter(20), uploadPhotos, issues.createAnonymous);
// QR labels: scanning opens the web app at /r/:token, which calls these two endpoints
router.get('/public/qr/:token', limiter(300), qr.resolve);
router.post('/public/qr/:token/issues', limiter(20), uploadPhotos, qr.report);
router.post('/auth/register', limiter(20), auth.register);
router.post('/auth/login', limiter(30), auth.login);

// ---- Everything below needs a valid token ----
router.use(protect);

router.get('/auth/me', auth.me);
router.patch('/auth/password', auth.changePassword);

// Users
router.get('/users/technicians', authorize('admin', 'staff'), users.technicians);
router.get('/users', authorize('admin'), users.list);
router.post('/users', authorize('admin'), users.create);
router.patch('/users/:id', authorize('admin'), users.update);

// Schools
router.get('/schools', schools.list);
router.post('/schools', authorize('admin'), schools.create);
router.get('/schools/:id', schools.get);
router.patch('/schools/:id', authorize('admin'), schools.update);
router.get('/schools/:id/score', schools.score);
router.get('/schools/:id/qr-sheet.pdf', authorize('admin', 'staff'), qr.sheet);

// Assets
router.get('/assets/due', assets.due);
router.get('/assets', assets.list);
router.post('/assets/bulk', authorize('admin', 'staff'), assets.bulkCreate);
router.post('/assets', authorize('admin', 'staff'), assets.create);
router.get('/assets/:id/qr', authorize('admin', 'staff'), qr.info);
router.get('/assets/:id/qr.png', authorize('admin', 'staff'), qr.image);
router.post('/assets/:id/qr/regenerate', authorize('admin', 'staff'), qr.regenerate);
router.get('/assets/:id', assets.get);
router.patch('/assets/:id', authorize('admin', 'staff'), assets.update);
router.delete('/assets/:id', authorize('admin', 'staff'), assets.remove);

// Issues
router.get('/issues', issues.list);
router.post('/issues', uploadPhotos, issues.create);
router.get('/issues/:id', issues.get);
router.patch('/issues/:id', authorize('admin', 'staff'), issues.update);
router.patch('/issues/:id/assign', authorize('admin', 'staff'), issues.assign);
router.patch('/issues/:id/status', issues.setStatus);

// Inspections
router.get('/inspections/templates', inspections.templates);
router.get('/inspections', authorize('admin', 'staff'), inspections.list);
router.post('/inspections', authorize('admin', 'staff'), inspections.create);
router.get('/inspections/:id', authorize('admin', 'staff'), inspections.get);

// Alerts
router.post('/alerts/sos', alerts.sos);
router.get('/alerts', alerts.list);
router.patch('/alerts/:id/resolve', authorize('admin', 'staff'), alerts.resolve);

// Drills
router.get('/drills', drills.list);
router.post('/drills', authorize('admin', 'staff'), drills.create);
router.patch('/drills/:id', authorize('admin', 'staff'), drills.update);
router.patch('/drills/:id/complete', authorize('admin', 'staff'), drills.complete);

// Analytics and reports
router.get('/analytics/overview', authorize('admin', 'staff'), analytics.overview);
router.get('/analytics/ranking', authorize('admin'), analytics.ranking);
router.get('/analytics/issues-by-month', authorize('admin', 'staff'), analytics.issuesByMonth);
router.get('/reports/school/:id/pdf', authorize('admin', 'staff'), reports.schoolPdf);
router.post('/reports/school/:id/narrative', authorize('admin', 'staff'), limiter(20), reports.narrative);
router.post('/reports/school/:id/narrative.pdf', authorize('admin', 'staff'), reports.narrativePdf);

// AI assistant (needs LLM_API_KEY; otherwise these return 503)
router.get('/ai/brief', authorize('admin', 'staff'), limiter(30), ai.brief);
router.post('/ai/ask', authorize('admin', 'staff'), limiter(60), ai.ask);

module.exports = router;
