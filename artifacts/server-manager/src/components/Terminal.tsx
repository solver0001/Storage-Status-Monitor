import { useEffect, useRef, useState, useCallback } from "react";
import { Terminal as XTerm } from "xterm";
import { FitAddon } from "@xterm/addon-fit";
import "xterm/css/xterm.css";

interface Props {
  serverId: string;
  active: boolean;
}

type Status = "connecting" | "connected" | "disconnected" | "error";

function buildWsUrl(serverId: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/servers/${serverId}/terminal`;
}

export default function Terminal({ serverId, active }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<Status>("disconnected");

  const connect = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState < WebSocket.CLOSING) {
      wsRef.current.close();
    }

    setStatus("connecting");

    const term = xtermRef.current;
    if (!term) return;

    term.clear();
    term.write("\x1b[90mConnecting...\x1b[0m\r\n");

    const ws = new WebSocket(buildWsUrl(serverId));
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.addEventListener("open", () => {
      setStatus("connected");
      term.clear();

      const fitAddon = fitAddonRef.current;
      if (fitAddon) {
        fitAddon.fit();
        const { cols, rows } = term;
        ws.send(JSON.stringify({ type: "resize", cols, rows }));
      }
    });

    ws.addEventListener("message", (evt) => {
      const data = evt.data;
      if (data instanceof ArrayBuffer) {
        term.write(new Uint8Array(data));
      } else {
        term.write(data as string);
      }
    });

    ws.addEventListener("close", (evt) => {
      setStatus("disconnected");
      if (evt.code !== 1000) {
        term.write(`\r\n\x1b[90m[disconnected: ${evt.reason || "connection closed"}]\x1b[0m\r\n`);
      }
    });

    ws.addEventListener("error", () => {
      setStatus("error");
      term.write("\r\n\x1b[31m[connection error]\x1b[0m\r\n");
    });
  }, [serverId]);

  useEffect(() => {
    if (!containerRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
      fontSize: 13,
      lineHeight: 1.2,
      theme: {
        background: "#0a0a0a",
        foreground: "#e0e0e0",
        cursor: "#e0e0e0",
        black: "#000000",
        red: "#ff5555",
        green: "#50fa7b",
        yellow: "#f1fa8c",
        blue: "#6272a4",
        magenta: "#ff79c6",
        cyan: "#8be9fd",
        white: "#bfbfbf",
        brightBlack: "#4d4d4d",
        brightRed: "#ff6e6e",
        brightGreen: "#69ff94",
        brightYellow: "#ffffa5",
        brightBlue: "#d6acff",
        brightMagenta: "#ff92df",
        brightCyan: "#a4ffff",
        brightWhite: "#ffffff",
      },
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    term.onData((data) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    return () => {
      wsRef.current?.close();
      wsRef.current = null;
      term.dispose();
      xtermRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!active) {
      wsRef.current?.close();
      wsRef.current = null;
      setStatus("disconnected");
      return;
    }
    connect();
  }, [active, connect]);

  useEffect(() => {
    const fitAddon = fitAddonRef.current;
    const term = xtermRef.current;
    if (!fitAddon || !term) return;

    const handleResize = () => {
      fitAddon.fit();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const statusColor =
    status === "connected"
      ? "text-green-400"
      : status === "error"
      ? "text-destructive"
      : "text-muted-foreground";

  const statusLabel =
    status === "connecting"
      ? "Connecting..."
      : status === "connected"
      ? "Connected"
      : status === "error"
      ? "Connection error"
      : "Disconnected";

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border shrink-0">
        <span className={`text-xs font-mono ${statusColor}`}>
          {statusLabel}
        </span>
        {(status === "disconnected" || status === "error") && (
          <button
            onClick={connect}
            className="text-xs font-mono px-3 py-1 rounded border border-border hover:border-primary/60 hover:text-primary transition-colors"
          >
            Reconnect
          </button>
        )}
      </div>
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-hidden p-2 bg-[#0a0a0a]"
        style={{ height: "100%" }}
      />
    </div>
  );
}
