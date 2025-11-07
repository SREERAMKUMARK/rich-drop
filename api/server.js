// api/server.js
const serverless = require("serverless-http");

let app;
try {
  // Import the express app exported from server/index.js
  // IMPORTANT: server/index.js must export `app` (not start a server via listen()).
  app = require("../server/index");
} catch (err) {
  // Provide a helpful error response if import fails
  console.error(
    "Failed to import ../server/index:",
    err && err.message ? err.message : err
  );
  // Create a minimal fallback handler so the function still responds with 500 instead of crashing Vercel
  const express = require("express");
  const fallback = express();
  fallback.get("*", (req, res) => {
    res.status(500).json({
      error: "Server import failed. See function logs for details.",
      details: err && err.message ? err.message : String(err),
    });
  });
  module.exports = serverless(fallback);
  return;
}

// If the imported module itself wrapped into a serverless handler already, export it directly
if (typeof app === "function" && app.name === "handler") {
  // already likely a serverless handler
  module.exports = app;
} else {
  // Otherwise assume it's an Express `app` instance
  module.exports = serverless(app);
}
