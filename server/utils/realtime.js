// server/utils/realtime.js
// Small helper wrappers to emit events using either an io instance or a request (req).
// Usage:
//   const realtime = require("../utils/realtime");
//   // direct functions:
//   realtime.emitToUser(req, userId, 'event', payload);
//   // or get a small object for compat with older code:
//   const rt = realtime.getRealtime(req); rt.emitToUser(userId, 'event', payload);

function _getIoFrom(reqOrIo) {
  if (!reqOrIo) return null;
  // If an io instance passed directly (has emit function)
  if (reqOrIo && typeof reqOrIo.emit === "function") return reqOrIo;
  // If a request-like object passed (express req)
  if (reqOrIo.app && typeof reqOrIo.app.get === "function")
    return reqOrIo.app.get("io");
  return null;
}

function emitToAdmins(ioOrReq, event, payload) {
  try {
    const io = _getIoFrom(ioOrReq);
    if (!io) {
      // silent warn so we don't spam logs repeatedly in production
      console.warn("realtime.emitToAdmins: io not available");
      return;
    }
    io.to("admins").emit(event, payload);
  } catch (err) {
    console.warn("realtime.emitToAdmins error:", err && err.message);
  }
}

function emitToUser(ioOrReq, userId, event, payload) {
  try {
    const io = _getIoFrom(ioOrReq);
    if (!io) {
      console.warn("realtime.emitToUser: io not available");
      return;
    }
    if (!userId) return;
    io.to(`user_${userId}`).emit(event, payload);
  } catch (err) {
    console.warn("realtime.emitToUser error:", err && err.message);
  }
}

function emitToRoom(ioOrReq, room, event, payload) {
  try {
    const io = _getIoFrom(ioOrReq);
    if (!io) {
      console.warn("realtime.emitToRoom: io not available");
      return;
    }
    if (!room) return;
    io.to(room).emit(event, payload);
  } catch (err) {
    console.warn("realtime.emitToRoom error:", err && err.message);
  }
}

/**
 * getRealtime(reqOrIo)
 * Returns an object with methods:
 *   { emitToUser(userId, event, payload), emitToAdmins(event, payload), emitToRoom(room, event, payload) }
 * Useful for code that expects a "realtime" object rather than calling functions directly.
 */
function getRealtime(reqOrIo) {
  const io = _getIoFrom(reqOrIo);
  return {
    emitToUser: (userId, event, payload) =>
      emitToUser(io || reqOrIo, userId, event, payload),
    emitToAdmins: (event, payload) =>
      emitToAdmins(io || reqOrIo, event, payload),
    emitToRoom: (room, event, payload) =>
      emitToRoom(io || reqOrIo, room, event, payload),
  };
}

// Exports: direct functions + a compatibility getter
module.exports = {
  emitToAdmins,
  emitToUser,
  emitToRoom,
  getRealtime,
};
