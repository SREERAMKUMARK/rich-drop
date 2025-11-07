const cookie = require('cookie');
const jwt = require('jsonwebtoken');
let CustomerModel = null;
try { CustomerModel = require('./models/Customer'); } catch (e) {}
module.exports = function attachSockets(io) {
  io.on('connection', (socket) => {
    console.log('Socket connected', socket.id);
    (async () => {
      try {
        let token = socket.handshake?.auth?.token;
        if (!token) {
          const raw = socket.handshake?.headers?.cookie || '';
          const parsed = cookie.parse(raw || '');
          token = parsed[process.env.COOKIE_NAME || 'token'] || null;
        }
        if (token) {
          try {
            const payload = jwt.verify(token, process.env.JWT_SECRET || 'fallback_dev_secret');
            socket.user = payload;
            if (payload && payload.role === 'admin') socket.join('admins');
            else if (CustomerModel && payload && payload.id) {
              try { const doc = await CustomerModel.findById(payload.id).lean(); if (doc && doc.role === 'admin') socket.join('admins'); } catch(e){}
            }
          } catch (err) {}
        }
      } catch (err) { console.warn('Error processing handshake auth token:', err.message || err); }
    })();
    socket.on('joinAdmin', async ({ token }) => {
      try {
        if (!token) { socket.emit('joinAdmin:failed', { reason: 'no_token' }); return; }
        let payload;
        try { payload = jwt.verify(token, process.env.JWT_SECRET || 'fallback_dev_secret'); } catch (e) { socket.emit('joinAdmin:failed', { reason: 'invalid_token' }); return; }
        if (payload.role === 'admin') { socket.join('admins'); socket.user = payload; socket.emit('joinAdmin:ok'); return; }
        if (CustomerModel && payload.id) {
          try { const user = await CustomerModel.findById(payload.id).lean(); if (user && user.role === 'admin') { socket.join('admins'); socket.user = payload; socket.emit('joinAdmin:ok'); return; } else { socket.emit('joinAdmin:failed', { reason: 'not_admin' }); return; } } catch (err) { socket.emit('joinAdmin:failed', { reason: 'db_error' }); return; }
        }
        socket.emit('joinAdmin:failed', { reason: 'not_admin' });
      } catch (err) { socket.emit('joinAdmin:failed', { reason: 'server_error' }); }
    });
    socket.on('joinUserRoom', (userId) => { if (userId) { socket.join(`user_${userId}`); console.log('Socket joined user room:', `user_${userId}`, socket.id); } });
    socket.on('disconnect', ()=>{ console.log('Socket disconnected', socket.id); });
  });
};
