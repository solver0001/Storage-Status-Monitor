/**
 * Centralized SSH command allowlist.
 *
 * All SSH commands executed by the API are defined here as explicit builders
 * that validate every argument before command string construction. No raw
 * string interpolation of untrusted input outside this module.
 */

const DOMAIN_RE = /^[a-zA-Z0-9][a-zA-Z0-9\-.]*[a-zA-Z0-9]$|^[a-zA-Z0-9]$/;
const USERNAME_RE = /^[\w\-]{1,64}$/;
const DB_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;
const ENTRY_RE = /^[\w\-]+(?:\/[\w\-]+)*\.(?:js|ts|mjs|cjs)$/;
const PORT_RE = /^\d{1,5}$/;

function assertDomain(domain: string): string {
  if (!DOMAIN_RE.test(domain)) throw new Error(`Invalid domain: ${domain}`);
  return domain;
}

function assertUsername(user: string): string {
  if (!USERNAME_RE.test(user)) throw new Error(`Invalid username: ${user}`);
  return user;
}

function assertDbIdent(v: string, label: string): string {
  if (!DB_IDENT_RE.test(v)) throw new Error(`Invalid ${label}: ${v}`);
  return v;
}

function assertPort(p: number): number {
  if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error(`Invalid port: ${p}`);
  return p;
}

function assertEntryPoint(e: string): string {
  if (!ENTRY_RE.test(e)) throw new Error(`Invalid entry point: ${e}`);
  return e;
}

function shellQuote(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

export const ALLOWED = {
  // ── System info ────────────────────────────────────────────────────────────
  ping: () => "echo ok" as const,
  hostname: () => "hostname" as const,
  osRelease: () =>
    "lsb_release -d 2>/dev/null | cut -f2 || cat /etc/os-release | grep PRETTY_NAME | cut -d'\"' -f2",
  uptime: () => "uptime -p",
  nproc: () => "nproc",
  memInfo: () => "free -m | grep Mem | awk '{print $2,$3,$4}'",
  loadAvg: () => "cat /proc/loadavg | awk '{print $1,$2,$3}'",
  cpuPercent: () =>
    "top -bn2 -d0.5 | grep 'Cpu(s)' | tail -1 | awk '{print $2+$4}'",
  diskRootUsage: () =>
    "df -BG / | tail -1 | awk '{print $1,$2,$3,$4,$5,$6}'",
  diskSitesUsage: () =>
    "du -sb /home/*/htdocs/* 2>/dev/null | sort -rn | head -30",

  // ── Logs ───────────────────────────────────────────────────────────────────
  listLogFiles: () =>
    "find /var/log -maxdepth 2 -type f \\( -name '*.log' -o -name '*.gz' \\) 2>/dev/null | head -30 | xargs ls -la --time-style=+%Y-%m-%dT%H:%M:%S 2>/dev/null",

  // ── Processes ──────────────────────────────────────────────────────────────
  topProcesses: () => "ps aux --sort=-%cpu | head -16 | tail -15",

  // ── Cleanup ────────────────────────────────────────────────────────────────
  diskLogsBefore: () => "du -sb /var/log 2>/dev/null | awk '{print $1}'",
  cleanupLogs: () =>
    "find /var/log -type f -name '*.gz' -delete; find /var/log -type f -name '*.1' -delete; journalctl --vacuum-time=7d 2>/dev/null; truncate -s 0 /var/log/syslog 2>/dev/null || true",
  diskAptBefore: () => "du -sb /var/cache/apt 2>/dev/null | awk '{print $1}'",
  aptClean: () => "apt-get clean 2>/dev/null; apt-get autoclean 2>/dev/null || true",
  diskNpmBefore: () =>
    "(du -sb ~/.npm 2>/dev/null; du -sb /root/.npm 2>/dev/null) | awk '{sum+=$1} END{print sum}'",
  npmCacheClean: () =>
    "npm cache clean --force 2>/dev/null || true; find /home -name '.npm' -type d 2>/dev/null | xargs du -sb 2>/dev/null || true",

  // ── PM2 ────────────────────────────────────────────────────────────────────
  pm2FindUsers: () =>
    "ls -d /home/*/.pm2 2>/dev/null | sed 's|/home/||;s|/.pm2||'",
  pm2ListForUser: (user: string) => {
    assertUsername(user);
    return (
      `sudo -u ${user} bash -c ` +
      `"export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; ` +
      `pm2 jlist 2>/dev/null || echo '[]'"`
    );
  },
  pm2ActionForUser: (
    action: "restart" | "stop" | "start" | "flush" | "delete",
    user: string,
    processName: string,
  ) => {
    if (!["restart", "stop", "start", "flush", "delete"].includes(action))
      throw new Error(`PM2 action not allowed: ${action}`);
    assertUsername(user);
    assertUsername(processName);
    return (
      `sudo -u ${user} bash -c ` +
      `"export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; ` +
      `pm2 ${action} ${processName} 2>&1"`
    );
  },
  pm2ReadLog: (user: string, logPath: string) => {
    assertUsername(user);
    const PM2_LOG_RE = /^\/home\/[\w\-]+\/\.pm2\/logs\/[\w\-.]+-(?:out|error)\.log$/;
    if (!PM2_LOG_RE.test(logPath))
      throw new Error(`PM2 log path not allowed: ${logPath}`);
    return `sudo -u ${user} tail -n 200 '${logPath}' 2>/dev/null || echo "(log file not found: ${logPath})"`;
  },

  // ── Sites (home dirs) ──────────────────────────────────────────────────────
  listHomeUsers: () => "ls /home/ 2>/dev/null",
  homeUserSizes: () => "du -sb /home/*/ 2>/dev/null | sort -rn",

  // ── Nginx ──────────────────────────────────────────────────────────────────
  nginxListEnabled: () =>
    "for f in /etc/nginx/sites-enabled/*; do [ -f \"$f\" ] || [ -L \"$f\" ] && echo \"$(basename \"$f\")=$(readlink -f \"$f\" 2>/dev/null || realpath \"$f\" 2>/dev/null || echo \"$f\")\"; done 2>/dev/null; echo '==='; ls /etc/nginx/sites-available/ 2>/dev/null",
  nginxCloudPanelCheck: () =>
    "command -v clpctl >/dev/null 2>&1 && clpctl site:list --format=text 2>/dev/null || echo ''",
  nginxDirCheck: (domains: string[]) => {
    domains.forEach(assertDomain);
    return (
      "(" +
      domains.map((d) => `test -d /home/${d}/htdocs && echo "${d}"`).join("; ") +
      ") 2>/dev/null"
    );
  },
  nginxFindConfig: (domain: string) => {
    assertDomain(domain);
    const candidates = [
      `/etc/nginx/sites-enabled/${domain}.conf`,
      `/etc/nginx/sites-enabled/${domain}`,
      `/etc/nginx/sites-available/${domain}.conf`,
      `/etc/nginx/sites-available/${domain}`,
    ];
    return (
      "for p in " +
      candidates.map((p) => `"${p}"`).join(" ") +
      '; do if [ -f "$p" ] || [ -L "$p" ]; then realpath "$p" 2>/dev/null || readlink -f "$p" 2>/dev/null || echo "$p"; break; fi; done'
    );
  },
  nginxReload: () => "nginx -t 2>&1 && systemctl reload nginx 2>&1",

  // ── Cron ───────────────────────────────────────────────────────────────────
  cronAll: () =>
    `echo "=ROOT="; crontab -l 2>/dev/null || echo ''; ` +
    `echo "=CROND="; for f in /etc/cron.d/*; do [ -f "$f" ] && echo "=FILE:$f=" && cat "$f"; done 2>/dev/null; ` +
    `echo "=USERS="; for u in $(ls /home/ 2>/dev/null); do [[ "$u" =~ ^[a-zA-Z0-9_-]+$ ]] && echo "=USER:$u=" && crontab -l -u "$u" 2>/dev/null || true; done`,
  // Kept for potential future use — direct per-user fetch with validated arg
  cronUser: (user: string) => {
    assertUsername(user);
    return `crontab -l -u ${user} 2>/dev/null || echo ''`;
  },

  // ── UFW ────────────────────────────────────────────────────────────────────
  ufwStatus: () => "ufw status numbered 2>/dev/null || echo inactive",

  // ── Path resolution ────────────────────────────────────────────────────────
  // Resolves a path to its canonical (symlink-free) absolute path via the SSH
  // exec channel. Called before SFTP operations to enforce allowed-root policy.
  canonicalPath: (p: string) => {
    if (!p || !p.startsWith("/") || p.includes("'") || p.includes('"'))
      throw new Error("Path not suitable for realpath");
    return `realpath -e '${p}' 2>/dev/null || readlink -f '${p}' 2>/dev/null`;
  },

  // ── Deploy helpers ─────────────────────────────────────────────────────────
  checkClpctl: () => "command -v clpctl >/dev/null 2>&1 && echo 'yes' || echo 'no'",

  clpctlAddNodeSite: (domain: string, nodeVersion: number, port: number) => {
    assertDomain(domain);
    assertPort(port);
    if (![16, 18, 20, 22].includes(nodeVersion)) throw new Error(`Invalid node version: ${nodeVersion}`);
    return `clpctl site:add:nodejs --domainName=${domain} --nodejsVersion=${nodeVersion} --appPort=${port} 2>&1`;
  },

  clpctlGetSiteUser: (domain: string) => {
    assertDomain(domain);
    return `stat -c '%U' /home/*/htdocs/${domain} 2>/dev/null | head -1`;
  },

  clpctlDbAdd: (domain: string, dbName: string, dbUser: string, dbPassword: string) => {
    assertDomain(domain);
    assertDbIdent(dbName, "dbName");
    assertDbIdent(dbUser, "dbUser");
    return `clpctl db:add --domainName=${domain} --databaseName=${dbName} --databaseUserName=${dbUser} --databaseUserPassword=${shellQuote(dbPassword)} 2>&1`;
  },

  findSiteDir: (domain: string) => {
    assertDomain(domain);
    return `find /home -maxdepth 3 -type d -name ${shellQuote(domain)} -path '*/htdocs/*' 2>/dev/null | head -1`;
  },

  mkdirSiteDir: (user: string, domain: string) => {
    assertUsername(user);
    assertDomain(domain);
    return `mkdir -p '/home/${user}/htdocs/${domain}' 2>&1`;
  },

  listZipEntries: (zipPath: string) => {
    if (zipPath.includes("'")) throw new Error("Invalid path characters");
    return `unzip -l '${zipPath}' 2>&1`;
  },

  extractZip: (zipPath: string, destDir: string) => {
    if (zipPath.includes("'") || destDir.includes("'"))
      throw new Error("Invalid path characters");
    return `cd '${destDir}' && unzip -o '${zipPath}' 2>&1 && rm -f '${zipPath}'`;
  },

  npmInstallInDir: (dir: string, user: string) => {
    assertUsername(user);
    if (dir.includes("'")) throw new Error("Invalid directory path");
    return `sudo -u ${user} bash -c "cd '${dir}' && export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; npm install 2>&1"`;
  },

  npmRunBuildInDir: (dir: string, user: string, buildCmd: string) => {
    assertUsername(user);
    if (dir.includes("'")) throw new Error("Invalid directory path");
    if (!/^npm run [\w\-]+$/.test(buildCmd)) throw new Error(`Invalid build command: ${buildCmd}`);
    return `sudo -u ${user} bash -c "cd '${dir}' && export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; ${buildCmd} 2>&1"`;
  },

  pm2StartSite: (user: string, dir: string, entryPoint: string, appName: string, port: number) => {
    assertUsername(user);
    assertEntryPoint(entryPoint);
    assertUsername(appName);
    assertPort(port);
    if (dir.includes("'")) throw new Error("Invalid directory path");
    return (
      `sudo -u ${user} bash -c ` +
      `"cd '${dir}' && export NVM_DIR=\\$HOME/.nvm && [ -s \\$NVM_DIR/nvm.sh ] && source \\$NVM_DIR/nvm.sh 2>/dev/null; ` +
      `PORT=${port} pm2 start ${entryPoint} --name ${appName} 2>&1 && pm2 save 2>&1"`
    );
  },

  chownDir: (user: string, dir: string) => {
    assertUsername(user);
    if (dir.includes("'")) throw new Error("Invalid directory path");
    return `chown -R ${user}:${user} '${dir}' 2>&1`;
  },

  createPostgresDb: (dbName: string, dbUser: string, dbPassword: string) => {
    assertDbIdent(dbName, "dbName");
    assertDbIdent(dbUser, "dbUser");
    return (
      `sudo -u postgres psql -c "CREATE USER ${dbUser} WITH PASSWORD ${shellQuote(dbPassword)};" 2>&1; ` +
      `sudo -u postgres psql -c "CREATE DATABASE ${dbName} OWNER ${dbUser};" 2>&1; ` +
      `sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE ${dbName} TO ${dbUser};" 2>&1`
    );
  },

  // ── Test connection ────────────────────────────────────────────────────────
  testConnection: () => "echo ok",
} as const;
