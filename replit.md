# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Project: ServerCtrl — VPS Management Dashboard

### Artifacts
- **server-manager** (`artifacts/server-manager/`) — React + Vite frontend, preview at `/`
- **api-server** (`artifacts/api-server/`) — Express SSH backend, port 8080

### Features Implemented
- Server CRUD (add, list, delete) with encrypted SSH credentials in PostgreSQL
- SSH connection test with latency
- System overview: CPU, memory, uptime, load average, OS info
- Disk usage with threshold color-coding (green < 75%, amber >= 75%, red >= 90%)
  - DISK WARNING label at >=75%, DISK CRITICAL label at >=90%
- Sites disk breakdown per `/home/*/htdocs/`
- Log file browser (`/var/log`)
- Process list (top by CPU)
- PM2 process manager tab:
  - Lists all PM2 processes across all users under `/home/*/`
  - Status badges (online/stopped/errored)
  - Restart, Stop/Start, Flush Logs actions
  - Collapsible log viewer (stderr/stdout, last 200 lines)
- Cleanup actions: log rotation, apt cache, npm cache

### API Endpoints
All routes are under `/api/`:
- `GET/POST /servers` — list/create servers
- `GET/DELETE /servers/:id` — get/delete server
- `POST /servers/:id/test` — SSH connection test
- `GET /servers/:id/system` — CPU/memory/uptime
- `GET /servers/:id/disk` — disk usage
- `GET /servers/:id/sites` — sites disk breakdown
- `GET /servers/:id/logs` — log files in /var/log
- `GET /servers/:id/processes` — top processes by CPU
- `POST /servers/:id/cleanup/logs|apt|npm` — cleanup actions
- `GET /servers/:id/pm2` — list all PM2 processes
- `POST /servers/:id/pm2/:name/restart|stop|start|flush` — PM2 actions
- `GET /servers/:id/pm2/:name/logs?type=out|err&owner=<user>` — PM2 log tail
- `GET /servers/:id/files?path=<path>` — SFTP directory listing
- `GET /servers/:id/files/content?path=<path>` — SFTP file content (base64)
- `GET /servers/:id/nginx` — Nginx sites list
- `GET /servers/:id/nginx/:domain` — Nginx site config
- `POST /servers/:id/nginx/reload` — reload Nginx
- `GET /servers/:id/cron` — cron jobs listing
- `GET /servers/:id/ufw` — UFW firewall rules
- `POST /servers/:id/deploy` — deploy Node.js app (multipart: domain, port, entryPoint, zipFile, createDb?, dbName?, dbUser?, dbPassword?)

### Additional Features
- **SFTP File Browser**: browse `/home` and `/etc` with sorting by name/size/date, file content viewer
- **Nginx Management**: list sites, view configs, reload Nginx
- **UFW Firewall**: display active firewall rules
- **Cron Jobs**: list system and user cron entries (handles @reboot/@daily shortcuts)
- **Live Terminal**: xterm.js + WebSocket SSH terminal
- **Node.js App Deployment**: upload zip, set domain/port/entry point, optional PostgreSQL creation, auto-start via PM2. Uses CloudPanel CLI when available, falls back to manual setup.

### Security
- All SSH commands centralized in `ssh-commands.ts` ALLOWED object with input validation
- SFTP paths restricted to `/home` and `/etc` with canonical path enforcement
- Deploy zip archives validated for unsafe paths (path traversal, absolute paths) before extraction
- Database identifiers and entry points validated with regex patterns

### Codegen
Run `cd lib/api-spec && pnpm run codegen` after editing openapi.yaml.
