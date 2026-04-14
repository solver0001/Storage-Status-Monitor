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

### Codegen
Run `cd lib/api-spec && pnpm exec orval --config orval.config.ts` after editing openapi.yaml.
