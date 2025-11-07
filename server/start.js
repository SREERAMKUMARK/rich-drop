const http = require("http");
const app = require("./index"); // import the express app exported above
const { Server } = require("socket.io");
const cookie = require("cookie");
const path = require("path");

// read same env vars as server/index.js
const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

// Create HTTP server and attach Socket.IO (local/dev)
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN, methods: ["GET", "POST"], credentials: true },
});

// Move only the socket-specific wiring here. You can reuse your existing socket logic
// (verifyToken, io.use, io.on etc.) — copy relevant socket blocks from index.js into this file.
function verifyToken(token) {
  if (!token) return null;
  try {
    if (token.startsWith("Bearer ")) token = token.slice(7);
  } catch (e) {}
  try {
    const jwt = require("jsonwebtoken");
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    return payload;
  } catch (err) {
    return null;
  }
}

// Example minimal socket handlers — replace with your full socket logic (copied/adjusted)
io.on("connection", (socket) => {
  console.log("Socket connected", socket.id);
  // your custom handlers (joinAdmin, shipping:draft etc.)
});

app.set("io", io);

server.listen(PORT, () => {
  console.log(`Local server listening on port ${PORT}`);
});
