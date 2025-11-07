This project was modified to add an Admin system and payment-proof feature.
Files added/updated (server and client):
  - server/models/Customer.js (role + addresses)
  - server/models/Product.js
  - server/models/Order.js (payment fields)
  - server/middleware/admin.js
  - server/middleware/upload.js (multer)
  - server/routes/adminRoutes.js
  - server/routes/orderRoutes.js
  - server/scripts/createAdmin.js
  - server/index.js (updated to mount admin & orders routes and serve /uploads)
  - client/src/AdminLogin.jsx
  - client/src/AdminDashboard.jsx
  - client/src/AdminProducts.jsx
  - client/src/AdminOrders.jsx
  - client/src/AdminPayments.jsx
  - client/src/api.js

How to use:
  1. cd to server, run npm install (ensure dependencies: express, mongoose, multer, bcrypt, jsonwebtoken, express-validator, cookie-parser, cors, helmet, express-rate-limit)
  2. create admin: node server/scripts/createAdmin.js admin@admin.com YourPass
  3. start server: node server/index.js
  4. start client: cd client && npm install && npm run dev

NOTE: I made conservative edits; please review and run locally. If something in your original project conflicts, merge carefully.
