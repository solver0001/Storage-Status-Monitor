import { Router } from "express";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, serversTable } from "@workspace/db";
import {
  CreateServerBody,
  GetServerParams,
  DeleteServerParams,
  TestServerConnectionParams,
  GetServerSystemParams,
  GetServerDiskParams,
  GetServerSitesParams,
  GetServerLogsParams,
  GetServerProcessesParams,
  CleanupLogsParams,
  CleanupAptParams,
  CleanupNpmParams,
  GetServerPm2Params,
  Pm2RestartParams,
  Pm2RestartBody,
  Pm2StopParams,
  Pm2StopBody,
  Pm2StartParams,
  Pm2StartBody,
  Pm2FlushParams,
  Pm2FlushBody,
  Pm2DeleteParams,
  Pm2DeleteBody,
  GetPm2LogsParams,
  GetPm2LogsQueryParams,
  ListFilesParams,
  ListFilesQueryParams,
  GetFileContentParams,
  GetFileContentQueryParams,
  GetNginxSitesParams,
  GetNginxSiteConfigParams,
  ReloadNginxParams,
  GetCronJobsParams,
  GetUfwRulesParams,
  DeploySiteParams,
} from "@workspace/api-zod";
import multer from "multer";
import {
  testConnection,
  getSystemInfo,
  getDiskUsage,
  getSitesDisk,
  getLogFiles,
  getProcesses,
  cleanupLogs,
  cleanupApt,
  cleanupNpm,
  getPm2Processes,
  pm2Action,
  getPm2Logs,
  listDirectory,
  readSftpFile,
  getNginxSites,
  getNginxSiteConfig,
  reloadNginx,
  getCronJobs,
  getUfwRules,
  deploySite,
  SFTP_ROOT_DIRS,
} from "../lib/ssh.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });
const router = Router();

router.get("/servers", async (req, res) => {
  const servers = await db
    .select({
      id: serversTable.id,
      name: serversTable.name,
      host: serversTable.host,
      port: serversTable.port,
      username: serversTable.username,
      authType: serversTable.authType,
      createdAt: serversTable.createdAt,
    })
    .from(serversTable);
  res.json(servers);
});

router.post("/servers", async (req, res) => {
  const body = CreateServerBody.parse(req.body);
  const id = randomUUID();
  const [server] = await db
    .insert(serversTable)
    .values({
      id,
      name: body.name,
      host: body.host,
      port: body.port ?? 22,
      username: body.username,
      authType: body.authType,
      password: body.password ?? null,
      privateKey: body.privateKey ?? null,
    })
    .returning();
  res.status(201).json({
    id: server!.id,
    name: server!.name,
    host: server!.host,
    port: server!.port,
    username: server!.username,
    authType: server!.authType,
    createdAt: server!.createdAt.toISOString(),
  });
});

router.get("/servers/:id", async (req, res) => {
  const { id } = GetServerParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  res.json({
    id: server.id,
    name: server.name,
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType,
    createdAt: server.createdAt.toISOString(),
  });
});

router.delete("/servers/:id", async (req, res) => {
  const { id } = DeleteServerParams.parse(req.params);
  await db.delete(serversTable).where(eq(serversTable.id, id));
  res.status(204).send();
});

router.post("/servers/:id/test", async (req, res) => {
  const { id } = TestServerConnectionParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const result = await testConnection({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(result);
});

router.get("/servers/:id/system", async (req, res) => {
  const { id } = GetServerSystemParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const info = await getSystemInfo({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(info);
});

router.get("/servers/:id/disk", async (req, res) => {
  const { id } = GetServerDiskParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const disk = await getDiskUsage({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(disk);
});

router.get("/servers/:id/sites", async (req, res) => {
  const { id } = GetServerSitesParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const sites = await getSitesDisk({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(sites);
});

router.get("/servers/:id/logs", async (req, res) => {
  const { id } = GetServerLogsParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const logs = await getLogFiles({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(logs);
});

router.get("/servers/:id/processes", async (req, res) => {
  const { id } = GetServerProcessesParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const processes = await getProcesses({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(processes);
});

router.post("/servers/:id/cleanup/logs", async (req, res) => {
  const { id } = CleanupLogsParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const result = await cleanupLogs({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(result);
});

router.post("/servers/:id/cleanup/apt", async (req, res) => {
  const { id } = CleanupAptParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const result = await cleanupApt({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(result);
});

router.post("/servers/:id/cleanup/npm", async (req, res) => {
  const { id } = CleanupNpmParams.parse(req.params);
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const result = await cleanupNpm({
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  });
  res.json(result);
});

async function getServerConn(id: string) {
  const [server] = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.id, id));
  if (!server) return null;
  return {
    host: server.host,
    port: server.port,
    username: server.username,
    authType: server.authType as "password" | "key",
    password: server.password,
    privateKey: server.privateKey,
  };
}

router.get("/servers/:id/pm2", async (req, res) => {
  const { id } = GetServerPm2Params.parse(req.params);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const procs = await getPm2Processes(conn);
  res.json(procs);
});

const PM2_NAME_RE = /^[A-Za-z0-9_-]+$/;
const PM2_OWNER_RE = /^[\w\-]+$/;


router.post("/servers/:id/pm2/:processName/restart", async (req, res) => {
  const { id, processName } = Pm2RestartParams.parse(req.params);
  const { owner } = Pm2RestartBody.parse(req.body);
  if (!PM2_NAME_RE.test(processName)) { res.status(400).json({ error: "Invalid process name" }); return; }
  if (!PM2_OWNER_RE.test(owner)) { res.status(400).json({ error: "Invalid owner" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const result = await pm2Action(conn, owner, processName, "restart");
  res.json(result);
});

router.post("/servers/:id/pm2/:processName/stop", async (req, res) => {
  const { id, processName } = Pm2StopParams.parse(req.params);
  const { owner } = Pm2StopBody.parse(req.body);
  if (!PM2_NAME_RE.test(processName)) { res.status(400).json({ error: "Invalid process name" }); return; }
  if (!PM2_OWNER_RE.test(owner)) { res.status(400).json({ error: "Invalid owner" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const result = await pm2Action(conn, owner, processName, "stop");
  res.json(result);
});

router.post("/servers/:id/pm2/:processName/start", async (req, res) => {
  const { id, processName } = Pm2StartParams.parse(req.params);
  const { owner } = Pm2StartBody.parse(req.body);
  if (!PM2_NAME_RE.test(processName)) { res.status(400).json({ error: "Invalid process name" }); return; }
  if (!PM2_OWNER_RE.test(owner)) { res.status(400).json({ error: "Invalid owner" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const result = await pm2Action(conn, owner, processName, "start");
  res.json(result);
});

router.post("/servers/:id/pm2/:processName/flush", async (req, res) => {
  const { id, processName } = Pm2FlushParams.parse(req.params);
  const { owner } = Pm2FlushBody.parse(req.body);
  if (!PM2_NAME_RE.test(processName)) { res.status(400).json({ error: "Invalid process name" }); return; }
  if (!PM2_OWNER_RE.test(owner)) { res.status(400).json({ error: "Invalid owner" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const result = await pm2Action(conn, owner, processName, "flush");
  res.json(result);
});

router.post("/servers/:id/pm2/:processName/delete", async (req, res) => {
  const { id, processName } = Pm2DeleteParams.parse(req.params);
  const { owner } = Pm2DeleteBody.parse(req.body);
  if (!PM2_NAME_RE.test(processName)) { res.status(400).json({ error: "Invalid process name" }); return; }
  if (!PM2_OWNER_RE.test(owner)) { res.status(400).json({ error: "Invalid owner" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const result = await pm2Action(conn, owner, processName, "delete");
  res.json(result);
});

router.get("/servers/:id/pm2/:processName/logs", async (req, res) => {
  const { id, processName } = GetPm2LogsParams.parse(req.params);
  if (!PM2_NAME_RE.test(processName)) { res.status(400).json({ error: "Invalid process name" }); return; }
  const { type, owner } = GetPm2LogsQueryParams.parse(req.query);
  if (!owner || !PM2_OWNER_RE.test(owner)) { res.status(400).json({ error: "Invalid owner" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const logs = await getPm2Logs(conn, owner, processName, type as "out" | "err");
  res.json(logs);
});

const DOMAIN_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9\-\.]*[a-zA-Z0-9]$|^[a-zA-Z0-9]$/;

router.get("/servers/:id/files", async (req, res) => {
  const { id } = ListFilesParams.parse(req.params);
  const { path } = ListFilesQueryParams.parse(req.query);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  try {
    if (!path || path === "/") {
      const virtualRoot = {
        path: "/",
        entries: SFTP_ROOT_DIRS.map((dir) => ({
          name: dir.slice(1),
          path: dir,
          type: "dir" as const,
          size: 0,
          sizeHuman: "",
          modified: "",
        })),
      };
      res.json(virtualRoot);
      return;
    }
    const listing = await listDirectory(conn, path);
    res.json(listing);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/servers/:id/files/read", async (req, res) => {
  const { id } = GetFileContentParams.parse(req.params);
  const { path } = GetFileContentQueryParams.parse(req.query);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  try {
    const result = await readSftpFile(conn, path);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/servers/:id/nginx/sites", async (req, res) => {
  const { id } = GetNginxSitesParams.parse(req.params);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const sites = await getNginxSites(conn);
  res.json(sites);
});

router.get("/servers/:id/nginx/sites/:domain/config", async (req, res) => {
  const { id, domain } = GetNginxSiteConfigParams.parse(req.params);
  if (!DOMAIN_NAME_RE.test(domain)) { res.status(400).json({ error: "Invalid domain" }); return; }
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  try {
    const result = await getNginxSiteConfig(conn, domain);
    res.json(result);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.post("/servers/:id/nginx/reload", async (req, res) => {
  const { id } = ReloadNginxParams.parse(req.params);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const result = await reloadNginx(conn);
  res.json(result);
});

router.get("/servers/:id/cron", async (req, res) => {
  const { id } = GetCronJobsParams.parse(req.params);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const entries = await getCronJobs(conn);
  res.json(entries);
});

router.get("/servers/:id/ufw", async (req, res) => {
  const { id } = GetUfwRulesParams.parse(req.params);
  const conn = await getServerConn(id);
  if (!conn) { res.status(404).json({ error: "Server not found" }); return; }
  const rules = await getUfwRules(conn);
  res.json(rules);
});

router.post("/servers/:id/deploy", upload.single("zipFile"), async (req, res) => {
  try {
    const { id } = DeploySiteParams.parse(req.params);
    const conn = await getServerConn(id);
    if (!conn) { res.status(404).json({ error: "Server not found" }); return; }

    const file = req.file;
    if (!file) { res.status(400).json({ error: "zipFile is required" }); return; }

    const domain = String(req.body.domain || "").trim();
    const port = parseInt(req.body.port, 10);
    const entryPoint = String(req.body.entryPoint || "").trim();
    const createDb = req.body.createDb === "true";

    if (!domain || !port || isNaN(port) || port < 1 || port > 65535) {
      res.status(400).json({ error: "Valid domain and port (1-65535) are required" });
      return;
    }
    if (!entryPoint || !/^[\w\-]+(?:\/[\w\-]+)*\.(?:js|ts|mjs|cjs)$/.test(entryPoint)) {
      res.status(400).json({ error: "Entry point must be a valid JS/TS filename (e.g. index.js, dist/index.cjs)" });
      return;
    }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9\-.]*[a-zA-Z0-9]$/.test(domain) && !/^[a-zA-Z0-9]$/.test(domain)) {
      res.status(400).json({ error: "Invalid domain name" });
      return;
    }
    if (createDb) {
      const dbIdRe = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;
      if (!req.body.dbName || !dbIdRe.test(req.body.dbName)) { res.status(400).json({ error: "Invalid database name" }); return; }
      if (!req.body.dbUser || !dbIdRe.test(req.body.dbUser)) { res.status(400).json({ error: "Invalid database user" }); return; }
      if (!req.body.dbPassword) { res.status(400).json({ error: "Database password is required" }); return; }
    }

    const buildCommand = req.body.buildCommand ? String(req.body.buildCommand).trim() : undefined;
    if (buildCommand && !/^npm run [\w\-]+$/.test(buildCommand)) {
      res.status(400).json({ error: "Build command must be 'npm run <script>' format" });
      return;
    }

    const result = await deploySite(conn, {
      domain,
      port,
      entryPoint,
      buildCommand,
      zipBuffer: file.buffer,
      createDb,
      dbName: req.body.dbName || undefined,
      dbUser: req.body.dbUser || undefined,
      dbPassword: req.body.dbPassword || undefined,
    });

    res.json({
      success: result.success,
      steps: result.steps,
      message: result.success ? `Deployed to ${domain}` : "Deployment failed — check steps for details",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ success: false, steps: [], message: `Deploy error: ${msg}` });
  }
});

export default router;
