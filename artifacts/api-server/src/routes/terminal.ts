import type { IncomingMessage } from "http";
import type { Duplex } from "stream";
import { WebSocketServer, WebSocket } from "ws";
import { Client } from "ssh2";
import type { ClientChannel } from "ssh2";
import { db, serversTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { buildConnectConfig } from "../lib/ssh";

const TERMINAL_PATH_RE = /^\/api\/servers\/([^/]+)\/terminal$/;

export const terminalWss = new WebSocketServer({ noServer: true });

terminalWss.on("connection", async (ws: WebSocket, req: IncomingMessage) => {
  const match = TERMINAL_PATH_RE.exec(req.url ?? "");
  if (!match) {
    ws.close(1008, "Invalid path");
    return;
  }

  const serverId = match[1];

  let server;
  try {
    [server] = await db
      .select()
      .from(serversTable)
      .where(eq(serversTable.id, serverId))
      .limit(1);
  } catch {
    ws.close(1011, "Database error");
    return;
  }

  if (!server) {
    ws.close(1008, "Server not found");
    return;
  }

  const conn = new Client();
  let sshStream: ClientChannel | null = null;
  let ready = false;

  const send = (data: Buffer | string) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  };

  conn.on("ready", () => {
    ready = true;
    conn.shell(
      { term: "xterm-256color", cols: 80, rows: 24 },
      (err, stream) => {
        if (err) {
          send(`\r\nSSH shell error: ${err.message}\r\n`);
          ws.close(1011, "SSH shell error");
          conn.end();
          return;
        }

        sshStream = stream;

        stream.on("data", (data: Buffer) => {
          send(data);
        });

        stream.stderr.on("data", (data: Buffer) => {
          send(data);
        });

        stream.on("close", () => {
          send("\r\n\x1b[90m[connection closed]\x1b[0m\r\n");
          ws.close(1000, "SSH stream closed");
          conn.end();
        });

        ws.on("message", (msg: Buffer | string) => {
          const str = typeof msg === "string" ? msg : msg.toString("utf8");

          if (str.startsWith("{")) {
            try {
              const parsed = JSON.parse(str) as Record<string, unknown>;
              if (parsed.type === "resize") {
                const cols = typeof parsed.cols === "number" ? parsed.cols : 80;
                const rows = typeof parsed.rows === "number" ? parsed.rows : 24;
                stream.setWindow(rows, cols, 0, 0);
                return;
              }
            } catch {
            }
          }

          if (stream.writable) {
            stream.write(typeof msg === "string" ? msg : msg);
          }
        });
      },
    );
  });

  conn.on("error", (err) => {
    if (!ready) {
      send(`\r\nSSH connection error: ${err.message}\r\n`);
    } else {
      send(`\r\n\x1b[31mSSH error: ${err.message}\x1b[0m\r\n`);
    }
    ws.close(1011, "SSH error");
  });

  conn.on("end", () => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.close(1000, "SSH connection ended");
    }
  });

  ws.on("close", () => {
    if (sshStream) {
      try {
        sshStream.end();
      } catch {
      }
    }
    conn.end();
  });

  conn.connect(
    buildConnectConfig({
      host: server.host,
      port: server.port,
      username: server.username,
      authType: server.authType as "password" | "key",
      password: server.password,
      privateKey: server.privateKey,
    }),
  );
});

export function handleTerminalUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
): boolean {
  const url = req.url ?? "";
  if (!TERMINAL_PATH_RE.test(url)) return false;

  terminalWss.handleUpgrade(req, socket, head, (ws) => {
    terminalWss.emit("connection", ws, req);
  });

  return true;
}
