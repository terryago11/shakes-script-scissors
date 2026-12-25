// app.js — start file for web hosts that run Node.js apps through Phusion Passenger. The live site does not use it (docs/live-site.md).
// It serves the build, so run "npm run build" first.

// Before .env is read: one made from an older template says "development", and then pages do not match the build
process.env.NODE_ENV = "production";
require("dotenv").config();

const { createServer } = require("http");
const next = require("next");

const app = next({ dev: false });
const handle = app.getRequestHandler();

// Passenger may pass a Unix socket path or a TCP port number
const portOrSocket = process.env.PORT || 3000;

app.prepare().then(() => {
  createServer((req, res) => handle(req, res)).listen(portOrSocket, () => {
    console.log(`> ShakesScriptScissors ready on ${portOrSocket}`);
  });
});
