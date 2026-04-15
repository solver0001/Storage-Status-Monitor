import { Client } from "ssh2";
import type { ConnectConfig, SFTPWrapper } from "ssh2";
import { ALLOWED } from "./ssh-commands.js";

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
    await runCommand(conn, ALLOWED.ping());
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
  const out = await runCommand(conn, ALLOWED.diskRootUsage());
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
      runCommand(conn, ALLOWED.hostname()),
      runCommand(conn, ALLOWED.osRelease()),
      runCommand(conn, ALLOWED.uptime()),
      runCommand(conn, ALLOWED.nproc()),
      runCommand(conn, ALLOWED.memInfo()),
      runCommand(conn, ALLOWED.loadAvg()),
    ]);

  const cpuPercOut = await runCommand(
    conn,
    ALLOWED.cpuPercent(),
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
  const out = await runCommand(conn, ALLOWED.diskSitesUsage());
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
  const out = await runCommand(conn, ALLOWED.listLogFiles());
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
  const out = await runCommand(conn, ALLOWED.topProcesses());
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
  const beforeOut = await runCommand(conn, ALLOWED.diskLogsBefore());
  await runCommand(conn, ALLOWED.cleanupLogs());
  const afterOut = await runCommand(conn, ALLOWED.diskLogsBefore());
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
  const beforeOut = await runCommand(conn, ALLOWED.diskAptBefore());
  await runCommand(conn, ALLOWED.aptClean());
  const afterOut = await runCommand(conn, ALLOWED.diskAptBefore());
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
  const beforeOut = await runCommand(conn, ALLOWED.diskNpmBefore());
  await runCommand(conn, ALLOWED.npmCacheClean());
  const afterOut = await runCommand(conn, ALLOWED.diskNpmBefore());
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
  const homeOut = await runCommand(conn, ALLOWED.pm2FindUsers()).catch(() => "");
  const users = homeOut.trim().split("\n").filter(Boolean);

  const allProcs: Array<Record<string, unknown> & { _owner: string }> = [];

  for (const user of users) {
    if (!/^[\w\-]+$/.test(user)) continue;
    try {
      const out = await runCommand(conn, ALLOWED.pm2ListForUser(user));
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
    const out = await runCommand(conn, ALLOWED.pm2ListForUser(owner));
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
      ALLOWED.pm2ActionForUser(action, owner, processName),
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
    const jlistOut = await runCommand(conn, ALLOWED.pm2ListForUser(owner));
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

  try {
    const lines = await runCommand(conn, ALLOWED.pm2ReadLog(owner, logPath));
    return { lines: lines.trim(), logPath };
  } catch {
    return { lines: `(unsafe log path rejected)`, logPath };
  }
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

// ─── SFTP helpers ────────────────────────────────────────────────────────────

const ALLOWED_PATH_PREFIXES = ["/home", "/etc"];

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
  fn: (sftp: SFTPWrapper, client: InstanceType<typeof Client>) => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    client.on("ready", () => {
      client.sftp((err, sftp) => {
        if (err) {
          client.end();
          return reject(err);
        }
        fn(sftp, client)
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

function execOnClient(
  client: InstanceType<typeof Client>,
  command: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    client.exec(command, (err, stream) => {
      if (err) return reject(err);
      let out = "";
      stream.on("data", (d: Buffer) => { out += d.toString(); });
      stream.stderr.on("data", (_d: Buffer) => {});
      stream.on("close", () => resolve(out));
    });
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

  return withSftp(conn, async (sftp, client) => {
    // Resolve canonical path on the same SSH connection as SFTP to avoid
    // an extra connection round-trip. Hard-reject if resolution fails.
    const canonicalOut = await execOnClient(client, ALLOWED.canonicalPath(normalized)).catch(() => "");
    const canonical = canonicalOut.trim().split("\n")[0]?.trim() || "";
    if (!canonical) throw new Error("Could not resolve canonical path — access denied");
    const allowed = ALLOWED_PATH_PREFIXES.some(
      (prefix) => canonical === prefix || canonical.startsWith(prefix + "/"),
    );
    if (!allowed) throw new Error(`Canonical path '${canonical}' is outside allowed directories`);

    return new Promise((resolve, reject) => {
      sftp.readdir(canonical, (err, list) => {
        if (err) return reject(err);
        const entries: DirectoryEntry[] = (list || []).map((entry) => {
          const mode = entry.attrs.mode ?? 0;
          const ifmt = mode & 0o170000;
          const isDir = ifmt === 0o040000;
          const isLink = ifmt === 0o120000;
          return {
            name: entry.filename,
            path: `${canonical.replace(/\/$/, "")}/${entry.filename}`,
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
        resolve({ path: canonical, entries });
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

  return withSftp(conn, async (sftp, client) => {
    // Resolve canonical path on the same SSH connection as SFTP.  Hard-reject
    // on empty result or if the canonical path escapes allowed roots.
    const canonicalOut = await execOnClient(client, ALLOWED.canonicalPath(path)).catch(() => "");
    const canonical = canonicalOut.trim().split("\n")[0]?.trim() || "";
    if (!canonical) throw new Error("Could not resolve canonical path — access denied");
    const allowedCanon = ALLOWED_PATH_PREFIXES.some(
      (prefix) => canonical === prefix || canonical.startsWith(prefix + "/"),
    );
    if (!allowedCanon) throw new Error(`Canonical path '${canonical}' is outside allowed directories`);

    return new Promise((resolve, reject) => {
      sftp.stat(canonical, (statErr, attrs) => {
        const fileSize = statErr ? 0 : (attrs.size ?? 0);
        const truncated = fileSize > MAX_FILE_READ;
        const streamOpts = truncated ? { start: 0, end: MAX_FILE_READ - 1 } : {};
        const stream = sftp.createReadStream(canonical, streamOpts);
        const chunks: Buffer[] = [];

        stream.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        stream.on("close", () => {
          resolve({
            path: canonical,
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
  const out = await runCommand(conn, ALLOWED.nginxListEnabled()).catch(() => "===");

  const sep = out.indexOf("===");
  const enabledPart = sep >= 0 ? out.slice(0, sep) : out;
  const availablePart = sep >= 0 ? out.slice(sep + 4) : "";

  // enabledPart lines are "linkname=resolvedPath" (from new nginxListEnabled command)
  const enabledMap = new Map<string, string>();
  for (const line of enabledPart.trim().split("\n").filter(Boolean)) {
    const eqIdx = line.indexOf("=");
    if (eqIdx < 0) continue;
    const linkName = line.slice(0, eqIdx).trim();
    const resolvedPath = line.slice(eqIdx + 1).trim();
    if (linkName && resolvedPath) enabledMap.set(linkName, resolvedPath);
  }

  const availableFiles = new Set(availablePart.trim().split("\n").filter(Boolean));

  const domainMap = new Map<string, { filename: string; enabled: boolean; resolvedConfigPath?: string }>();
  for (const [f, resolved] of enabledMap) {
    if (f === "default" || f === "." || f === "..") continue;
    const domain = f.replace(/\.conf$/, "");
    if (DOMAIN_RE.test(domain)) {
      domainMap.set(domain, { filename: f, enabled: true, resolvedConfigPath: resolved });
    }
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
    const clpctlOut = await runCommand(conn, ALLOWED.nginxCloudPanelCheck()).catch(() => "");
    if (clpctlOut.trim()) {
      // Tokenize output (clpctl uses pipe/space delimiters) and exact-match
      // each domain to prevent "example.com" from matching "sub.example.com".
      const clpctlTokens = new Set(clpctlOut.split(/[\s|,;]+/).filter(Boolean));
      for (const domain of domains) {
        if (clpctlTokens.has(domain)) cloudPanelSet.add(domain);
      }
    } else {
      const validDomains = domains.filter((d) => DOMAIN_RE.test(d));
      if (validDomains.length > 0) {
        const checkOut = await runCommand(conn, ALLOWED.nginxDirCheck(validDomains)).catch(() => "");
        cloudPanelSet = new Set(checkOut.trim().split("\n").filter(Boolean));
      }
    }
  }

  return domains
    .map((domain) => {
      const { filename, enabled, resolvedConfigPath } = domainMap.get(domain)!;
      const dir = enabled ? "sites-enabled" : "sites-available";
      const fallbackPath = `/etc/nginx/${dir}/${filename}`;
      return {
        domain,
        enabled,
        configPath: resolvedConfigPath ?? fallbackPath,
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

  const checkOut = await runCommand(conn, ALLOWED.nginxFindConfig(domain)).catch(() => "");

  const configPath = checkOut.trim().split("\n").filter(Boolean)[0] || "";
  if (!configPath) throw new Error(`No nginx config found for domain: ${domain}`);
  if (!configPath.startsWith("/etc/nginx/")) throw new Error("Invalid config path");

  const { content } = await readSftpFile(conn, configPath);
  return { domain, configPath, content };
}

export async function reloadNginx(
  conn: SshConnection,
): Promise<{ success: boolean; output: string }> {
  const { stdout, stderr, code } = await runCommandWithExitCode(conn, ALLOWED.nginxReload());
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
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("MAILTO") && !l.startsWith("PATH") && !l.startsWith("SHELL") && !l.startsWith("HOME"))
    .map((line) => {
      const parts = line.split(/\s+/);
      // Handle @keyword entries: @reboot/@daily/@weekly/etc.
      if (parts[0]?.startsWith("@")) {
        if (parts.length < 2) return null;
        const schedule = parts[0];
        if (hasSysUserField && parts.length >= 3) {
          return { user: parts[1] || defaultUser, schedule, command: parts.slice(2).join(" "), source };
        }
        return { user: defaultUser, schedule, command: parts.slice(1).join(" "), source };
      }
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
  const out = await runCommand(conn, ALLOWED.cronAll()).catch(() => "");

  const rootIdx = out.indexOf("=ROOT=");
  const cronDIdx = out.indexOf("=CROND=");
  const usersIdx = out.indexOf("=USERS=");

  const rootSection =
    rootIdx >= 0 && cronDIdx >= 0
      ? out.slice(rootIdx + 7, cronDIdx)
      : rootIdx >= 0
        ? out.slice(rootIdx + 7, usersIdx >= 0 ? usersIdx : undefined)
        : "";

  parseCronLines(rootSection, "root", "crontab", false).forEach((e) =>
    entries.push(e),
  );

  const cronDSection =
    cronDIdx >= 0
      ? out.slice(cronDIdx + 8, usersIdx >= 0 ? usersIdx : undefined)
      : "";

  const blocks = cronDSection.split(/^=FILE:/m).filter(Boolean);
  for (const block of blocks) {
    const eqIdx = block.indexOf("=");
    if (eqIdx < 0) continue;
    const sourceFile = block.slice(0, eqIdx).trim();
    const content = block.slice(eqIdx + 1);
    parseCronLines(content, "*", sourceFile, true).forEach((e) =>
      entries.push(e),
    );
  }

  const usersSection = usersIdx >= 0 ? out.slice(usersIdx + 8) : "";
  const userBlocks = usersSection.split(/^=USER:/m).filter(Boolean);
  for (const block of userBlocks) {
    const eqIdx = block.indexOf("=");
    if (eqIdx < 0) continue;
    const user = block.slice(0, eqIdx).trim();
    if (!/^[\w\-]+$/.test(user)) continue;
    const content = block.slice(eqIdx + 1);
    parseCronLines(content, user, "crontab", false).forEach((e) =>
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

// ─── Deploy helpers ──────────────────────────────────────────────────────────

export interface DeployStep {
  step: string;
  status: "ok" | "error" | "skipped";
  message: string;
}

export interface DeployOpts {
  domain: string;
  port: number;
  entryPoint: string;
  buildCommand?: string;
  zipBuffer: Buffer;
  createDb: boolean;
  dbName?: string;
  dbUser?: string;
  dbPassword?: string;
}

export async function deploySite(
  conn: SshConnection,
  opts: DeployOpts,
): Promise<{ success: boolean; steps: DeployStep[]; siteUser?: string; siteDir?: string }> {
  const steps: DeployStep[] = [];
  let siteUser = "";
  let siteDir = "";

  // Step 1: Check CloudPanel
  const hasClp = (await runCommand(conn, ALLOWED.checkClpctl()).catch(() => "no")).trim();
  steps.push({ step: "Check CloudPanel", status: hasClp === "yes" ? "ok" : "skipped", message: hasClp === "yes" ? "CloudPanel CLI available" : "CloudPanel not found, using manual setup" });

  // Step 2: Create site
  if (hasClp === "yes") {
    try {
      const out = await runCommand(conn, ALLOWED.clpctlAddNodeSite(opts.domain, 20, opts.port));
      steps.push({ step: "Create site", status: "ok", message: out.trim().slice(0, 200) || "Site created via CloudPanel" });
    } catch (e) {
      steps.push({ step: "Create site", status: "error", message: e instanceof Error ? e.message : String(e) });
      return { success: false, steps };
    }

    // Get site user
    const userOut = await runCommand(conn, ALLOWED.clpctlGetSiteUser(opts.domain)).catch(() => "");
    siteUser = userOut.trim();
    if (!siteUser) {
      steps.push({ step: "Find site user", status: "error", message: "Could not determine site user" });
      return { success: false, steps };
    }
    steps.push({ step: "Find site user", status: "ok", message: `User: ${siteUser}` });
  } else {
    // Manual: derive user from domain (first part before dot)
    siteUser = opts.domain.replace(/\./g, "").slice(0, 32);
    steps.push({ step: "Create site", status: "skipped", message: "Manual mode: no CloudPanel site creation" });
    steps.push({ step: "Find site user", status: "ok", message: `Derived user: ${siteUser}` });
  }

  // Step 3: Find site directory
  const siteDirOut = await runCommand(conn, ALLOWED.findSiteDir(opts.domain)).catch(() => "");
  siteDir = siteDirOut.trim();
  if (!siteDir) {
    siteDir = `/home/${siteUser}/htdocs/${opts.domain}`;
    await runCommand(conn, ALLOWED.mkdirSiteDir(siteUser, opts.domain)).catch(() => "");
  }
  steps.push({ step: "Site directory", status: "ok", message: siteDir });

  // Step 4: Upload zip via SFTP
  const zipRemotePath = `${siteDir}/__deploy_upload.zip`;
  try {
    await uploadViaSftp(conn, opts.zipBuffer, zipRemotePath);
    steps.push({ step: "Upload zip", status: "ok", message: `Uploaded ${(opts.zipBuffer.length / 1024 / 1024).toFixed(2)} MB` });
  } catch (e) {
    steps.push({ step: "Upload zip", status: "error", message: e instanceof Error ? e.message : String(e) });
    return { success: false, steps };
  }

  // Step 5: Validate + extract zip
  try {
    const listOut = await runCommand(conn, ALLOWED.listZipEntries(zipRemotePath));
    const unsafeEntry = listOut.split("\n").some((line) => {
      const parts = line.trim().split(/\s+/);
      const name = parts[parts.length - 1] || "";
      return name.startsWith("/") || name.includes("..") || name.startsWith("~");
    });
    if (unsafeEntry) {
      steps.push({ step: "Extract zip", status: "error", message: "Archive contains unsafe paths (absolute, .., or ~). Aborting." });
      return { success: false, steps };
    }
    const extractOut = await runCommand(conn, ALLOWED.extractZip(zipRemotePath, siteDir));
    steps.push({ step: "Extract zip", status: "ok", message: extractOut.trim().split("\n").slice(-2).join("; ").slice(0, 200) || "Extracted" });
  } catch (e) {
    steps.push({ step: "Extract zip", status: "error", message: e instanceof Error ? e.message : String(e) });
    return { success: false, steps };
  }

  // Step 6: Chown
  try {
    await runCommand(conn, ALLOWED.chownDir(siteUser, siteDir));
    steps.push({ step: "Set ownership", status: "ok", message: `chown ${siteUser}:${siteUser}` });
  } catch (e) {
    steps.push({ step: "Set ownership", status: "error", message: e instanceof Error ? e.message : String(e) });
  }

  // Step 7: npm install
  try {
    const npmOut = await runCommand(conn, ALLOWED.npmInstallInDir(siteDir, siteUser));
    const lastLines = npmOut.trim().split("\n").slice(-3).join("; ");
    steps.push({ step: "npm install", status: "ok", message: lastLines.slice(0, 200) || "Dependencies installed" });
  } catch (e) {
    steps.push({ step: "npm install", status: "error", message: e instanceof Error ? e.message : String(e) });
  }

  // Step 7b: Build (optional)
  if (opts.buildCommand) {
    try {
      const buildOut = await runCommand(conn, ALLOWED.npmRunBuildInDir(siteDir, siteUser, opts.buildCommand));
      const lastLines = buildOut.trim().split("\n").slice(-3).join("; ");
      steps.push({ step: "Build", status: "ok", message: lastLines.slice(0, 200) || "Build complete" });
    } catch (e) {
      steps.push({ step: "Build", status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  } else {
    steps.push({ step: "Build", status: "skipped", message: "No build command specified" });
  }

  // Step 8: Create database (optional)
  if (opts.createDb && opts.dbName && opts.dbUser && opts.dbPassword) {
    try {
      if (hasClp === "yes") {
        const dbOut = await runCommand(conn, ALLOWED.clpctlDbAdd(opts.domain, opts.dbName, opts.dbUser, opts.dbPassword));
        steps.push({ step: "Create database", status: "ok", message: dbOut.trim().slice(0, 200) || "Database created via CloudPanel" });
      } else {
        const dbOut = await runCommand(conn, ALLOWED.createPostgresDb(opts.dbName, opts.dbUser, opts.dbPassword));
        steps.push({ step: "Create database", status: "ok", message: dbOut.trim().slice(0, 200) || "PostgreSQL database created" });
      }
    } catch (e) {
      steps.push({ step: "Create database", status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  } else {
    steps.push({ step: "Create database", status: "skipped", message: "Not requested" });
  }

  // Step 9: Start with PM2
  const appName = opts.domain.replace(/\./g, "-");
  try {
    const pm2Out = await runCommand(conn, ALLOWED.pm2StartSite(siteUser, siteDir, opts.entryPoint, appName, opts.port));
    steps.push({ step: "Start PM2", status: "ok", message: pm2Out.trim().split("\n").slice(-2).join("; ").slice(0, 200) || "App started" });
  } catch (e) {
    steps.push({ step: "Start PM2", status: "error", message: e instanceof Error ? e.message : String(e) });
  }

  const hasError = steps.some((s) => s.status === "error");
  return { success: !hasError, steps, siteUser, siteDir };
}

function uploadViaSftp(conn: SshConnection, buffer: Buffer, remotePath: string): Promise<void> {
  return withSftp(conn, async (sftp) => {
    return new Promise((resolve, reject) => {
      const ws = sftp.createWriteStream(remotePath);
      ws.on("close", () => resolve());
      ws.on("error", reject);
      ws.end(buffer);
    });
  });
}

export async function getUfwRules(conn: SshConnection): Promise<UfwRule[]> {
  const out = await runCommand(conn, ALLOWED.ufwStatus()).catch(() => "inactive");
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
