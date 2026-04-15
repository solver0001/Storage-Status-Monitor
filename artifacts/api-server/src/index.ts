import { createServer } from "http";
import app from "./app";
import { logger } from "./lib/logger";
import { handleTerminalUpgrade } from "./routes/terminal";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const httpServer = createServer(app);

httpServer.on("upgrade", (req, socket, head) => {
  const handled = handleTerminalUpgrade(req, socket as import("stream").Duplex, head);
  if (!handled) {
    socket.destroy();
  }
});

httpServer.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
