/**
 * Centralized SSH command allowlist.
 *
 * All SSH commands executed by the API are defined here as explicit builders
 * that validate every argument before command string construction. No raw
 * string interpolation of untrusted input outside this module.
 */

const DOMAIN_RE = /^[a-zA-Z0-9][a-zA-Z0-9\-.]*[a-zA-Z0-9]$|^[a-zA-Z0-9]$/;
const USERNAME_RE = /^[\w\-]{1,64}$/;

function assertDomain(domain: string): string {
  if (!DOMAIN_RE.test(domain)) throw new Error(`Invalid domain: ${domain}`);
  return domain;
}

function assertUsername(user: string): string {
  if (!USERNAME_RE.test(user)) throw new Error(`Invalid username: ${user}`);
  return user;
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
  diskUsage: () => "df -h",
  diskSitesUsage: () =>
    "du -sb /home/*/htdocs/* 2>/dev/null | sort -rn | head -30",

  // ── Logs ───────────────────────────────────────────────────────────────────
  listLogFiles: () => "du -sh /var/log/*.log /var/log/**/*.log 2>/dev/null | sort -rh | head -30",
  readLogFile: (logPath: string) => {
    if (!/^\/var\/log\/[\w/.\-]+\.log$/.test(logPath))
      throw new Error(`Log path not allowed: ${logPath}`);
    return `tail -200 ${logPath}`;
  },

  // ── Processes ──────────────────────────────────────────────────────────────
  topProcesses: () =>
    "ps aux --sort=-%cpu | head -20 | awk 'NR>1 {print $1,$2,$3,$4,$11}'",

  // ── Cleanup ────────────────────────────────────────────────────────────────
  diskBefore: () => "df -h / | tail -1",
  cleanupLogs: () =>
    "journalctl --vacuum-size=50M 2>/dev/null; find /var/log -type f -name '*.gz' -delete 2>/dev/null; find /var/log -type f -name '*.1' -delete 2>/dev/null; echo done",
  aptClean: () => "apt-get clean 2>/dev/null; apt-get autoclean 2>/dev/null || true",
  npmCacheInfo: () =>
    "find /home -name '.npm' -type d 2>/dev/null | xargs du -sb 2>/dev/null || true",
  npmCacheClean: () => "npm cache clean --force 2>/dev/null || true",

  // ── PM2 ────────────────────────────────────────────────────────────────────
  pm2List: () => "pm2 list --json 2>/dev/null || echo '[]'",
  pm2Logs: (name: string, lines: number) => {
    assertDomain(name); // re-use domain-like validation for pm2 process names
    if (!Number.isInteger(lines) || lines < 1 || lines > 1000)
      throw new Error("Invalid line count");
    return `pm2 logs ${name} --lines ${lines} --nostream 2>&1 || true`;
  },
  pm2Action: (action: "restart" | "stop" | "start" | "flush" | "delete", name: string) => {
    if (!["restart", "stop", "start", "flush", "delete"].includes(action))
      throw new Error(`PM2 action not allowed: ${action}`);
    assertDomain(name);
    return `pm2 ${action} ${name} 2>&1`;
  },

  // ── Sites (home dirs) ──────────────────────────────────────────────────────
  listHomeUsers: () => "ls /home/ 2>/dev/null",
  homeUserSizes: () => "du -sb /home/*/ 2>/dev/null | sort -rn",

  // ── Nginx ──────────────────────────────────────────────────────────────────
  nginxListEnabled: () =>
    "ls /etc/nginx/sites-enabled/ 2>/dev/null; echo '==='; ls /etc/nginx/sites-available/ 2>/dev/null",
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
    return [
      `/etc/nginx/sites-enabled/${domain}.conf`,
      `/etc/nginx/sites-enabled/${domain}`,
      `/etc/nginx/sites-available/${domain}.conf`,
      `/etc/nginx/sites-available/${domain}`,
    ]
      .map((p) => `([ -f "${p}" ] || [ -L "${p}" ]) && echo "${p}"`)
      .join("; ");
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

  // ── Test connection ────────────────────────────────────────────────────────
  testConnection: () => "echo ok",
} as const;
