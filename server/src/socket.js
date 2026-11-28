const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const config = require('./config/env');
const User = require('./models/User');

/**
 * Real-time channel. The client connects with: io(URL, { auth: { token: <JWT> } })
 * Admins join room "admins"; staff/technicians join "school:<schoolId>".
 * Events: alert:new, alert:resolved, issue:new, issue:updated
 */
function initSocket(httpServer) {
  const io = new Server(httpServer, { cors: { origin: config.clientOrigin.split(',').map((o) => o.trim()) } });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) return next(new Error('unauthorized'));
      const payload = jwt.verify(token, config.jwtSecret);
      const user = await User.findById(payload.id);
      if (!user || !user.active) return next(new Error('unauthorized'));
      socket.user = user;
      next();
    } catch (_e) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket;
    if (user.role === 'admin') socket.join('admins');
    if (user.school) socket.join(`school:${user.school}`);
  });

  return io;
}

function emitSchoolEvent(app, event, schoolId, payload) {
  const io = app.get('io');
  if (!io) return;
  io.to('admins').to(`school:${schoolId}`).emit(event, payload);
}

module.exports = { initSocket, emitSchoolEvent };
