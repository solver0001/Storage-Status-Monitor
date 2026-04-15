import { Client } from "ssh2";
import type { ConnectConfig, SFTPWrapper } from "ssh2";

export interface SshConnection {
  host: string;
  port: number;
  username: string;
  authType: "password" | "key";
  password?: string | null;
  privateKey?: string | null;
}

export function buildConnectConfig(conn: SshConnection): ConnectConfig {
  const config: ConnectConfig = {
    host: conn.host,
    port: conn.port,
    username: conn.username,
    readyTimeout: 10000,
  };
  if (conn.authType === "key" && conn.privateKey) {
    config.privateKey = conn.privateKey;
  } else if (conn.password) {
    config.password = conn.password;
  }
  return config;
}

export function runCommand(
  conn: SshConnection,
  command: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let output = "";
    let errorOutput = "";

    client.on("ready", () => {
      client.exec(command, (err, stream) => {
        if (err) {
          client.end();
          return reject(err);
        }
        stream.on("close", () => {
          client.end();
          resolve(output || errorOutput);
        });
        stream.on("data", (data: Buffer) => {
          output += data.toString();
        });
        stream.stderr.on("data", (data: Buffer) => {
          errorOutput += data.toString();
        });
      });
    });

    client.on("error", (err) => {
      reject(err);
    });

    client.connect(buildConnectConfig(conn));
  });
}

export function runCommandWithExitCode(
  conn: SshConnection,
  command: string,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let stdout = "";
    let stderr = "";

    client.on("ready", () => {
      client.exec(command, (err, stream) => {
        if (err) {
          client.end();
          return reject(err);
        }
        stream.on("close", (code: number | null) => {
          client.end();
          resolve({ stdout, stderr, code: code ?? 1 });
        });
        stream.on("data", (data: Buffer) => {
          stdout += data.toString();
        });
        stream.stderr.on("data", (data: Buffer) => {
          stderr += data.toString();
        });
      });
    });

    client.on("error", (err) => {
      reject(err);
    });

    client.connect(buildConnectConfig(conn));
  });
}


export async function testConnection(
  conn: SshConnection,
): Promise<{ success: boolean; message: string; latencyMs: number }> {
  const start = Date.now();
  try {
    await runCommand(conn, "echo ok");
    return {
      success: true,
      message: "Connection successful",
      latencyMs: Date.now() - start,
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - start,
    };
  }
}

export async function getDiskUsage(conn: SshConnection) {
  const out = await runCommand(
    conn,
    "df -BG / | tail -1 | awk '{print $1,$2,$3,$4,$5,$6}'",
  );
  const parts = out.trim().split(/\s+/);
  const parseGb = (s: string) => parseFloat(s.replace("G", ""));
  return {
    filesystem: parts[0] || "/dev/root",
    totalGb: parseGb(parts[1] || "0"),
    usedGb: parseGb(parts[2] || "0"),
    freeGb: parseGb(parts[3] || "0"),
    usedPercent: parseFloat((parts[4] || "0%").replace("%", "")),
    mountpoint: parts[5] || "/",
  };
}

export async function getSystemInfo(conn: SshConnection) {
  const [hostnameOut, osOut, uptimeOut, cpuOut, memOut, loadOut] =
    await Promise.all([
      runCommand(conn, "hostname"),
      runCommand(conn, "lsb_release -d 2>/dev/null | cut -f2 || cat /etc/os-release | grep PRETTY_NAME | cut -d'\"' -f2"),
      runCommand(conn, "uptime -p"),
      runCommand(conn, "nproc"),
      runCommand(conn, "free -m | grep Mem | awk '{print $2,$3,$4}'"),
      runCommand(conn, "cat /proc/loadavg | awk '{print $1,$2,$3}'"),
    ]);

  const cpuPercOut = await runCommand(
    conn,
    "top -bn1 | grep 'Cpu(s)' | awk '{print $2}' | cut -d'%' -f1",
  ).catch(() => "0");

  const memParts = memOut.trim().split(/\s+/);
  return {
    hostname: hostnameOut.trim(),
    os: osOut.trim(),
    uptime: uptimeOut.trim(),
    cpuUsage: parseFloat(cpuPercOut.trim()) || 0,
    cpuCores: parseInt(cpuOut.trim()) || 1,
    memoryTotal: parseInt(memParts[0] || "0"),
    memoryUsed: parseInt(memParts[1] || "0"),
    memoryFree: parseInt(memParts[2] || "0"),
    loadAverage: loadOut.trim(),
  };
}

export async function getSitesDisk(conn: SshConnection) {
  const out = await runCommand(
    conn,
    "du -sb /home/*/htdocs/* 2>/dev/null | sort -rn | head -30",
  );
  return out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [bytes, ...pathParts] = line.split("\t");
      const path = pathParts.join("\t");
      const sizeBytes = parseInt(bytes || "0");
      const domain = path.split("/").pop() || path;
      return {
        domain,
        sizeBytes,
        sizeHuman: formatBytes(sizeBytes),
        path,
      };
    });
}

export async function getLogFiles(conn: SshConnection) {
  const out = await runCommand(
    conn,
    "find /var/log -maxdepth 2 -type f -name '*.log' -o -name '*.gz' 2>/dev/null | head -30 | xargs ls -la --time-style=+%Y-%m-%dT%H:%M:%S 2>/dev/null",
  );
  return out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      const sizeBytes = parseInt(parts[4] || "0");
      const lastModified = parts[5] || "";
      const path = parts.slice(6).join(" ");
      return {
        name: path.split("/").pop() || path,
        path,
        sizeBytes,
        sizeHuman: formatBytes(sizeBytes),
        lastModified,
      };
    })
    .filter((f) => f.path);
}

export async function getProcesses(conn: SshConnection) {
  const out = await runCommand(
    conn,
    "ps aux --sort=-%cpu | head -16 | tail -15",
  );
  return out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      return {
        user: parts[0] || "",
        pid: parseInt(parts[1] || "0"),
        cpu: parseFloat(parts[2] || "0"),
        memory: parseFloat(parts[3] || "0"),
        command: parts.slice(10).join(" ") || parts.slice(4).join(" "),
      };
    });
}

export async function cleanupLogs(conn: SshConnection) {
  const beforeOut = await runCommand(
    conn,
    "du -sb /var/log 2>/dev/null | awk '{print $1}'",
  );
  await runCommand(
    conn,
    "find /var/log -type f -name '*.gz' -delete; find /var/log -type f -name '*.1' -delete; journalctl --vacuum-time=7d 2>/dev/null; truncate -s 0 /var/log/syslog 2>/dev/null || true",
  );
  const afterOut = await runCommand(
    conn,
    "du -sb /var/log 2>/dev/null | awk '{print $1}'",
  );
  const before = parseInt(beforeOut.trim()) || 0;
  const after = parseInt(afterOut.trim()) || 0;
  const freed = Math.max(0, before - after);
  return {
    success: true,
    message: `Cleaned old logs and rotated journal`,
    freedBytes: freed,
    freedHuman: formatBytes(freed),
  };
}

export async function cleanupApt(conn: SshConnection) {
  const beforeOut = await runCommand(
    conn,
    "du -sb /var/cache/apt 2>/dev/null | awk '{print $1}'",
  );
  await runCommand(conn, "apt-get clean 2>/dev/null; apt-get autoclean 2>/dev/null || true");
  const afterOut = await runCommand(
    conn,
    "du -sb /var/cache/apt 2>/dev/null | awk '{print $1}'",
  );
  const before = parseInt(beforeOut.trim()) || 0;
  const after = parseInt(afterOut.trim()) || 0;
  const freed = Math.max(0, before - after);
  return {
    success: true,
    message: `Cleaned apt package cache`,
    freedBytes: freed,
    freedHuman: formatBytes(freed),
  };
}

export async function cleanupNpm(conn: SshConnection) {
  const beforeOut = await runCommand(
    conn,
    "(du -sb ~/.npm 2>/dev/null; du -sb /root/.npm 2>/dev/null) | awk '{sum+=$1} END{print sum}'",
  );
  await runCommand(conn, "npm cache clean --force 2>/dev/null || true; find /home -name '.npm' -type d 2>/dev/null | xargs du -sb 2>/dev/null || true");
  await runCommand(conn, "npm cache clean --force 2>/dev/null || true");
  const afterOut = await runCommand(
    conn,
    "(du -sb ~/.npm 2>/dev/null; du -sb /root/.npm 2>/dev/null) | awk '{sum+=$1} END{print sum}'",
  );
  const before = parseInt(beforeOut.trim()) || 0;
  const after = parseInt(afterOut.trim()) || 0;
  const freed = Math.max(0, before - after);
  return {
    success: true,
    message: `Cleaned npm cache`,
    freedBytes: freed,
    freedHuman: formatBytes(freed),
  };
}

function formatUptime(ms: number): string {
  if (ms < 0) return "restarting";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

export async function getPm2Processes(conn: SshConnection) {
  const homeOut = await runCommand(
    conn,
    "ls -d /home/*/.pm2 2>/dev/null | sed 's|/home/||;s|/.pm2||'",
  ).catch(() => "");
  const users = homeOut.trim().split("\n").filter(Boolean);

  const allProcs: Array<Record<string, unknown> & { _owner: string }> = [];

  for (const user of users) {
    if (!/^[\w\-]+$/.test(user)) continue;
    try {
      const out = await runCommand(
        conn,
        `sudo -u ${user} bash -c "export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; pm2 jlist 2>/dev/null || echo '[]'"`,
      );
      const trimmed = out.trim();
      if (trimmed && trimmed !== "[]") {
        try {
          const procs = JSON.parse(trimmed);
          if (Array.isArray(procs)) {
            procs.forEach((p: Record<string, unknown>) =>
              allProcs.push({ ...p, _owner: user }),
            );
          }
        } catch {
        }
      }
    } catch {
    }
  }

  return allProcs.map((p) => {
    const env = (p.pm2_env as Record<string, unknown>) ?? {};
    const monit = (p.monit as Record<string, unknown>) ?? {};
    const pmUptime = env.pm_uptime as number | undefined;
    const status = (env.status as string) || "unknown";
    return {
      id: (p.pm_id as number) ?? 0,
      name: (p.name as string) || "unknown",
      status,
      uptime:
        status === "online" && pmUptime
          ? formatUptime(Date.now() - pmUptime)
          : null,
      restarts: (env.restart_time as number) || 0,
      cpu: (monit.cpu as number) || 0,
      memory: (monit.memory as number) || 0,
      pid: (p.pid as number) || null,
      owner: p._owner,
      outLog: (env.pm_out_log_path as string) || null,
      errLog: (env.pm_err_log_path as string) || null,
    };
  });
}

async function verifyProcessOwner(
  conn: SshConnection,
  owner: string,
  processName: string,
): Promise<boolean> {
  if (!/^[\w\-]+$/.test(owner)) return false;
  try {
    const out = await runCommand(
      conn,
      `sudo -u ${owner} bash -c "export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; pm2 jlist 2>/dev/null || echo '[]'"`,
    );
    const procs = JSON.parse(out.trim() || "[]");
    if (!Array.isArray(procs)) return false;
    return procs.some((p: Record<string, unknown>) => p.name === processName);
  } catch {
    return false;
  }
}

export async function pm2Action(
  conn: SshConnection,
  owner: string,
  processName: string,
  action: "restart" | "stop" | "start" | "flush" | "delete",
): Promise<{ success: boolean; output: string }> {
  if (!/^[\w\-]+$/.test(processName))
    throw new Error("Invalid process name");
  if (!/^[\w\-]+$/.test(owner))
    throw new Error("Invalid owner");

  const valid = await verifyProcessOwner(conn, owner, processName);
  if (!valid) {
    return { success: false, output: `Process "${processName}" not found for user "${owner}".` };
  }

  try {
    const { stdout, stderr, code } = await runCommandWithExitCode(
      conn,
      `sudo -u ${owner} bash -c "export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; pm2 ${action} ${processName} 2>&1"`,
    );
    const output = (stdout + stderr).trim();
    return { success: code === 0, output };
  } catch (err) {
    return {
      success: false,
      output: err instanceof Error ? err.message : String(err),
    };
  }
}

function shellEscapePath(p: string): string {
  if (!/^[\w\-./~@]+$/.test(p)) {
    throw new Error(`Unsafe path detected: ${p}`);
  }
  return p;
}

export async function getPm2Logs(
  conn: SshConnection,
  owner: string,
  processName: string,
  type: "out" | "err",
): Promise<{ lines: string; logPath: string }> {
  if (!/^[\w\-]+$/.test(processName))
    throw new Error("Invalid process name");
  if (!/^[\w\-]+$/.test(owner))
    throw new Error("Invalid owner");

  const valid = await verifyProcessOwner(conn, owner, processName);
  if (!valid) {
    return { lines: `Process "${processName}" not found for user "${owner}".`, logPath: "" };
  }

  const logSuffix = type === "out" ? "out" : "error";
  const defaultPath = `/home/${owner}/.pm2/logs/${processName}-${logSuffix}.log`;

  let logPath = defaultPath;
  try {
    const jlistOut = await runCommand(
      conn,
      `sudo -u ${owner} bash -c "export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; pm2 jlist 2>/dev/null || echo '[]'"`,
    );
    const procs = JSON.parse(jlistOut.trim() || "[]");
    if (Array.isArray(procs)) {
      const proc = procs.find(
        (p: Record<string, unknown>) => p.name === processName,
      );
      if (proc) {
        const env = (proc.pm2_env as Record<string, unknown>) ?? {};
        const found =
          type === "out"
            ? (env.pm_out_log_path as string)
            : (env.pm_err_log_path as string);
        if (found) logPath = found;
      }
    }
  } catch {
  }

  let safePath: string;
  try {
    safePath = shellEscapePath(logPath);
  } catch {
    return { lines: `(unsafe log path rejected)`, logPath };
  }

  const lines = await runCommand(
    conn,
    `sudo -u ${owner} tail -n 200 ${safePath} 2>/dev/null || echo "(log file not found: ${safePath})"`,
  );
  return { lines: lines.trim(), logPath };
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

// ─── SFTP helpers ────────────────────────────────────────────────────────────

const ALLOWED_PATH_PREFIXES = [
  "/home",
  "/etc",
  "/var/log",
  "/var/www",
];

export const SFTP_ROOT_DIRS = ALLOWED_PATH_PREFIXES;

export function normalizeSftpPath(p: string): string {
  if (!p || p === "/") return "";
  return p.replace(/\/+/g, "/").replace(/\/$/, "");
}

export function validateSftpPath(p: string): void {
  if (!p || !p.startsWith("/")) throw new Error("Path must be absolute");
  const normalized = normalizeSftpPath(p);
  const parts = normalized.split("/");
  if (parts.some((seg) => seg === "..")) throw new Error("Path traversal not allowed");
  const allowed = ALLOWED_PATH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(prefix + "/"),
  );
  if (!allowed) throw new Error(`Path not in allowed directories. Allowed: ${ALLOWED_PATH_PREFIXES.join(", ")}`);
}

function withSftp<T>(
  conn: SshConnection,
  fn: (sftp: SFTPWrapper) => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    client.on("ready", () => {
      client.sftp((err, sftp) => {
        if (err) {
          client.end();
          return reject(err);
        }
        fn(sftp)
          .then((result) => {
            client.end();
            resolve(result);
          })
          .catch((e) => {
            client.end();
            reject(e);
          });
      });
    });
    client.on("error", reject);
    client.connect(buildConnectConfig(conn));
  });
}

export interface DirectoryEntry {
  name: string;
  path: string;
  type: "file" | "dir" | "link";
  size: number;
  sizeHuman: string;
  modified: string;
}

export async function listDirectory(
  conn: SshConnection,
  path: string,
): Promise<{ path: string; entries: DirectoryEntry[] }> {
  validateSftpPath(path);
  const normalized = path.replace(/\/+/g, "/").replace(/(.)\/$/, "$1") || "/";

  return withSftp(conn, (sftp) => {
    return new Promise((resolve, reject) => {
      sftp.readdir(normalized, (err, list) => {
        if (err) return reject(err);
        const entries: DirectoryEntry[] = (list || []).map((entry) => {
          const mode = entry.attrs.mode ?? 0;
          const ifmt = mode & 0o170000;
          const isDir = ifmt === 0o040000;
          const isLink = ifmt === 0o120000;
          return {
            name: entry.filename,
            path: `${normalized.replace(/\/$/, "")}/${entry.filename}`,
            type: isLink ? ("link" as const) : isDir ? ("dir" as const) : ("file" as const),
            size: entry.attrs.size ?? 0,
            sizeHuman: formatBytes(entry.attrs.size ?? 0),
            modified: entry.attrs.mtime
              ? new Date((entry.attrs.mtime as number) * 1000).toISOString()
              : "",
          };
        });
        entries.sort((a, b) => {
          if (a.type !== b.type) {
            if (a.type === "dir") return -1;
            if (b.type === "dir") return 1;
          }
          return a.name.localeCompare(b.name);
        });
        resolve({ path: normalized, entries });
      });
    });
  });
}

const MAX_FILE_READ = 512 * 1024;

export async function readSftpFile(
  conn: SshConnection,
  path: string,
): Promise<{ path: string; content: string; truncated: boolean }> {
  validateSftpPath(path);

  return withSftp(conn, (sftp) => {
    return new Promise((resolve, reject) => {
      sftp.stat(path, (statErr, attrs) => {
        const fileSize = statErr ? 0 : (attrs.size ?? 0);
        const truncated = fileSize > MAX_FILE_READ;
        const streamOpts = truncated ? { start: 0, end: MAX_FILE_READ - 1 } : {};
        const stream = sftp.createReadStream(path, streamOpts);
        const chunks: Buffer[] = [];

        stream.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        stream.on("close", () => {
          resolve({
            path,
            content: Buffer.concat(chunks).toString("utf8"),
            truncated,
          });
        });
        stream.on("error", reject);
      });
    });
  });
}

// ─── Nginx helpers ───────────────────────────────────────────────────────────

const DOMAIN_RE = /^[a-zA-Z0-9][a-zA-Z0-9\-\.]*[a-zA-Z0-9]$|^[a-zA-Z0-9]$/;

export interface NginxSiteInfo {
  domain: string;
  enabled: boolean;
  configPath: string;
  hasCloudPanel: boolean;
}

export async function getNginxSites(
  conn: SshConnection,
): Promise<NginxSiteInfo[]> {
  const out = await runCommand(
    conn,
    "ls /etc/nginx/sites-enabled/ 2>/dev/null; echo '==='; ls /etc/nginx/sites-available/ 2>/dev/null",
  ).catch(() => "===");

  const sep = out.indexOf("===");
  const enabledPart = sep >= 0 ? out.slice(0, sep) : out;
  const availablePart = sep >= 0 ? out.slice(sep + 4) : "";

  const enabledFiles = new Set(enabledPart.trim().split("\n").filter(Boolean));
  const availableFiles = new Set(availablePart.trim().split("\n").filter(Boolean));

  const domainMap = new Map<string, { filename: string; enabled: boolean }>();
  for (const f of enabledFiles) {
    if (f === "default" || f === "." || f === "..") continue;
    const domain = f.replace(/\.conf$/, "");
    if (DOMAIN_RE.test(domain)) domainMap.set(domain, { filename: f, enabled: true });
  }
  for (const f of availableFiles) {
    if (f === "default" || f === "." || f === "..") continue;
    const domain = f.replace(/\.conf$/, "");
    if (DOMAIN_RE.test(domain) && !domainMap.has(domain)) {
      domainMap.set(domain, { filename: f, enabled: false });
    }
  }

  const domains = [...domainMap.keys()];
  let cloudPanelSet = new Set<string>();
  if (domains.length > 0) {
    const clpctlOut = await runCommand(
      conn,
      "command -v clpctl >/dev/null 2>&1 && clpctl site:list --format=text 2>/dev/null || echo ''",
    ).catch(() => "");
    if (clpctlOut.trim()) {
      for (const domain of domains) {
        if (clpctlOut.includes(domain)) cloudPanelSet.add(domain);
      }
    } else {
      const checks = domains
        .filter((d) => DOMAIN_RE.test(d))
        .map((d) => `test -d /home/${d}/htdocs && echo "${d}"`)
        .join("; ");
      if (checks) {
        const checkOut = await runCommand(conn, `(${checks}) 2>/dev/null`).catch(() => "");
        cloudPanelSet = new Set(checkOut.trim().split("\n").filter(Boolean));
      }
    }
  }

  return domains
    .map((domain) => {
      const { filename, enabled } = domainMap.get(domain)!;
      const dir = enabled ? "sites-enabled" : "sites-available";
      return {
        domain,
        enabled,
        configPath: `/etc/nginx/${dir}/${filename}`,
        hasCloudPanel: cloudPanelSet.has(domain),
      };
    })
    .sort((a, b) => a.domain.localeCompare(b.domain));
}

export async function getNginxSiteConfig(
  conn: SshConnection,
  domain: string,
): Promise<{ domain: string; configPath: string; content: string }> {
  if (!DOMAIN_RE.test(domain)) throw new Error("Invalid domain");

  const checkOut = await runCommand(
    conn,
    [
      `/etc/nginx/sites-enabled/${domain}.conf`,
      `/etc/nginx/sites-enabled/${domain}`,
      `/etc/nginx/sites-available/${domain}.conf`,
      `/etc/nginx/sites-available/${domain}`,
    ]
      .map((p) => `([ -f "${p}" ] || [ -L "${p}" ]) && echo "${p}"`)
      .join("; "),
  ).catch(() => "");

  const configPath = checkOut.trim().split("\n").filter(Boolean)[0] || "";
  if (!configPath) throw new Error(`No nginx config found for domain: ${domain}`);
  if (!configPath.startsWith("/etc/nginx/")) throw new Error("Invalid config path");

  const { content } = await readSftpFile(conn, configPath);
  return { domain, configPath, content };
}

export async function reloadNginx(
  conn: SshConnection,
): Promise<{ success: boolean; output: string }> {
  const { stdout, stderr, code } = await runCommandWithExitCode(
    conn,
    "nginx -t 2>&1 && systemctl reload nginx 2>&1",
  );
  return { success: code === 0, output: (stdout + stderr).trim() };
}

// ─── Cron helpers ────────────────────────────────────────────────────────────

export interface CronEntry {
  user: string;
  schedule: string;
  command: string;
  source: string;
}

function parseCronLines(
  text: string,
  defaultUser: string,
  source: string,
  hasSysUserField: boolean,
): CronEntry[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("MAILTO") && !l.startsWith("PATH") && !l.startsWith("SHELL") && !l.startsWith("HOME") && !l.startsWith("@"))
    .map((line) => {
      const parts = line.split(/\s+/);
      if (hasSysUserField) {
        if (parts.length < 7) return null;
        return {
          user: parts[5] || defaultUser,
          schedule: parts.slice(0, 5).join(" "),
          command: parts.slice(6).join(" "),
          source,
        };
      } else {
        if (parts.length < 6) return null;
        return {
          user: defaultUser,
          schedule: parts.slice(0, 5).join(" "),
          command: parts.slice(5).join(" "),
          source,
        };
      }
    })
    .filter((e): e is CronEntry => e !== null && e.command.length > 0);
}

export async function getCronJobs(conn: SshConnection): Promise<CronEntry[]> {
  const entries: CronEntry[] = [];

  const [usersOut, rootCron, cronDOut] = await Promise.all([
    runCommand(conn, "ls /home/ 2>/dev/null").catch(() => ""),
    runCommand(conn, "crontab -l 2>/dev/null || echo ''").catch(() => ""),
    runCommand(
      conn,
      "for f in /etc/cron.d/*; do [ -f \"$f\" ] && echo \"=FILE:$f=\" && cat \"$f\"; done 2>/dev/null",
    ).catch(() => ""),
  ]);

  parseCronLines(rootCron, "root", "crontab", false).forEach((e) =>
    entries.push(e),
  );

  const users = usersOut
    .trim()
    .split("\n")
    .filter((u) => u && /^[\w\-]+$/.test(u));
  for (const user of users) {
    const userCron = await runCommand(
      conn,
      `crontab -l -u ${user} 2>/dev/null || echo ''`,
    ).catch(() => "");
    parseCronLines(userCron, user, "crontab", false).forEach((e) =>
      entries.push(e),
    );
  }

  const blocks = cronDOut.split(/^=FILE:/m).filter(Boolean);
  for (const block of blocks) {
    const eqIdx = block.indexOf("=");
    if (eqIdx < 0) continue;
    const sourceFile = block.slice(0, eqIdx).trim();
    const content = block.slice(eqIdx + 1);
    parseCronLines(content, "*", sourceFile, true).forEach((e) =>
      entries.push(e),
    );
  }

  return entries;
}

// ─── UFW helpers ─────────────────────────────────────────────────────────────

export interface UfwRule {
  num: number;
  to: string;
  action: string;
  from: string;
  proto: string;
}

export async function getUfwRules(conn: SshConnection): Promise<UfwRule[]> {
  const out = await runCommand(
    conn,
    "ufw status numbered 2>/dev/null || echo inactive",
  ).catch(() => "inactive");
  const rules: UfwRule[] = [];
  for (const line of out.split("\n")) {
    const m = line.match(
      /^\[\s*(\d+)\]\s+(\S+)\s+(ALLOW|DENY|REJECT|LIMIT)(?:\s+(IN|OUT|FWD))?\s+(.*?)$/i,
    );
    if (m) {
      const [, num, to, action, direction, from] = m;
      const proto = to.includes("/") ? to.split("/")[1]! : "any";
      rules.push({
        num: parseInt(num),
        to: to.trim(),
        action: (action + (direction ? ` ${direction}` : "")).trim(),
        from: from.trim() || "Anywhere",
        proto,
      });
    }
  }
  return rules;
}
