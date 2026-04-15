import { useState } from "react";
import { useParams, Link } from "wouter";
import SshTerminal from "@/components/Terminal";
import {
  useGetServer,
  useGetServerSystem,
  useGetServerDisk,
  useGetServerSites,
  useGetServerLogs,
  useGetServerProcesses,
  useCleanupLogs,
  useCleanupApt,
  useCleanupNpm,
  useTestServerConnection,
  useGetServerPm2,
  usePm2Restart,
  usePm2Stop,
  usePm2Start,
  usePm2Flush,
  usePm2Delete,
  useGetPm2Logs,
  useListFiles,
  useGetFileContent,
  useGetNginxSites,
  useGetNginxSiteConfig,
  useReloadNginx,
  useGetCronJobs,
  useGetUfwRules,
  useDeploySite,
  type Pm2Process,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import {
  Server,
  ArrowLeft,
  HardDrive,
  Cpu,
  MemoryStick,
  Clock,
  Globe,
  FileText,
  Activity,
  Trash2,
  RefreshCw,
  CheckCircle,
  XCircle,
  Loader2,
  Terminal,
  Play,
  Square,
  RotateCcw,
  Eraser,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  SquareTerminal,
  Folder,
  File,
  ChevronRight,
  X,
  Shield,
  Link2,
  CalendarClock,
  Upload,
  Database,
  Rocket,
} from "lucide-react";

function DiskBar({ percent }: { percent: number }) {
  const color =
    percent >= 90
      ? "bg-destructive"
      : percent >= 75
      ? "bg-yellow-500"
      : "bg-green-500";
  return (
    <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
      <div
        className={`h-2 rounded-full transition-all ${color}`}
        style={{ width: `${Math.min(100, percent)}%` }}
      />
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wider mb-2">
        <Icon className="w-3.5 h-3.5" />
        {label}
      </div>
      <div className="text-2xl font-mono font-semibold text-foreground">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}

type Tab = "overview" | "sites" | "logs" | "processes" | "pm2" | "files" | "nginx" | "terminal" | "deploy" | "cleanup";

function Pm2StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    online: "bg-green-500/15 text-green-400 border-green-500/30",
    stopped: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
    errored: "bg-destructive/15 text-destructive border-destructive/30",
    stopping: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
    launching: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  };
  const cls = styles[status] ?? "bg-zinc-500/15 text-zinc-400 border-zinc-500/30";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-mono font-semibold ${cls}`}>
      {status}
    </span>
  );
}

function formatMemory(bytes: number) {
  if (!bytes) return "0 MB";
  const mb = bytes / 1024 / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(0)} MB`;
}

function Pm2LogViewer({
  serverId,
  processName,
  owner,
}: {
  serverId: string;
  processName: string;
  owner: string;
}) {
  const [logType, setLogType] = useState<"out" | "err">("err");
  const { data, isLoading, refetch } = useGetPm2Logs(
    serverId,
    processName,
    { type: logType, owner },
  );

  return (
    <div className="mt-3 rounded border border-border bg-background">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground font-mono">
            {data?.logPath ?? "..."}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded border border-border overflow-hidden">
            {(["err", "out"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setLogType(t)}
                className={`px-3 py-1 text-xs font-mono transition-colors ${
                  logType === t
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t === "err" ? "stderr" : "stdout"}
              </button>
            ))}
          </div>
          <button
            onClick={() => refetch()}
            className="p-1.5 rounded border border-border hover:border-primary/40 transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>
      {isLoading ? (
        <div className="p-4 text-center text-muted-foreground text-xs">Loading logs...</div>
      ) : (
        <pre className="p-3 text-xs font-mono text-muted-foreground overflow-auto max-h-64 whitespace-pre-wrap break-all">
          {data?.lines || "(empty)"}
        </pre>
      )}
    </div>
  );
}

export default function ServerDetail() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>("overview");
  const { toast } = useToast();
  const [expandedPm2, setExpandedPm2] = useState<string | null>(null);
  const [filePath, setFilePath] = useState("/");
  const [viewingFile, setViewingFile] = useState<string | null>(null);
  const [fileSortBy, setFileSortBy] = useState<"name" | "size" | "modified">("name");
  const [fileSortDir, setFileSortDir] = useState<"asc" | "desc">("asc");
  const [selectedNginxDomain, setSelectedNginxDomain] = useState<string | null>(null);
  const [deployForm, setDeployForm] = useState({
    domain: "",
    port: "3000",
    entryPoint: "index.js",
    buildCommand: "",
    createDb: false,
    dbName: "",
    dbUser: "",
    dbPassword: "",
  });
  const [deployFile, setDeployFile] = useState<File | null>(null);
  const [deployResult, setDeployResult] = useState<{ success: boolean; steps: { step: string; status: string; message: string }[]; message: string } | null>(null);

  const { data: server, isLoading: loadingServer } = useGetServer(id!, {
    query: { enabled: !!id },
  });
  const { data: system, isLoading: loadingSystem, refetch: refetchSystem } = useGetServerSystem(id!, {
    query: { enabled: !!id },
  });
  const { data: disk, isLoading: loadingDisk, refetch: refetchDisk } = useGetServerDisk(id!, {
    query: { enabled: !!id },
  });
  const { data: sites, isLoading: loadingSites } = useGetServerSites(id!, {
    query: { enabled: !!id && tab === "sites" },
  });
  const { data: logs, isLoading: loadingLogs } = useGetServerLogs(id!, {
    query: { enabled: !!id && tab === "logs" },
  });
  const { data: processes, isLoading: loadingProcesses } = useGetServerProcesses(id!, {
    query: { enabled: !!id && tab === "processes" },
  });

  const { data: pm2List, isLoading: loadingPm2, refetch: refetchPm2 } = useGetServerPm2(id!, {
    query: { enabled: !!id && tab === "pm2" },
  });

  const { data: fileList, isLoading: loadingFiles, error: fileListError } = useListFiles(
    id!,
    { path: filePath },
    { query: { enabled: !!id && tab === "files" } },
  );
  const { data: fileContent, isLoading: loadingFile, error: fileError } = useGetFileContent(
    id!,
    { path: viewingFile! },
    { query: { enabled: !!id && !!viewingFile } },
  );
  const { data: nginxSites, isLoading: loadingNginxSites, refetch: refetchNginxSites } = useGetNginxSites(id!, {
    query: { enabled: !!id && tab === "nginx" },
  });
  const { data: nginxConfig, isLoading: loadingNginxConfig } = useGetNginxSiteConfig(id!, selectedNginxDomain!, {
    query: { enabled: !!id && !!selectedNginxDomain },
  });
  const { data: cronJobs, isLoading: loadingCron } = useGetCronJobs(id!, {
    query: { enabled: !!id && tab === "processes" },
  });
  const { data: ufwRules, isLoading: loadingUfw } = useGetUfwRules(id!, {
    query: { enabled: !!id && tab === "overview" },
  });
  const reloadNginxMutation = useReloadNginx();

  const testConnection = useTestServerConnection();
  const cleanupLogs = useCleanupLogs();
  const cleanupApt = useCleanupApt();
  const cleanupNpm = useCleanupNpm();
  const deployMutation = useDeploySite();
  const pm2Restart = usePm2Restart();
  const pm2Stop = usePm2Stop();
  const pm2Start = usePm2Start();
  const pm2Flush = usePm2Flush();

  const [testResult, setTestResult] = useState<{ success: boolean; message: string; latencyMs?: number } | null>(null);
  const [cleanupResults, setCleanupResults] = useState<Record<string, { success: boolean; message: string; freedHuman: string }>>({});

  const handleTest = async () => {
    setTestResult(null);
    try {
      const result = await testConnection.mutateAsync({ params: { id: id! } });
      setTestResult(result);
    } catch {
      setTestResult({ success: false, message: "Connection test failed" });
    }
  };

  const pm2Delete = usePm2Delete();

  const handlePm2Action = async (
    proc: Pm2Process,
    action: "restart" | "stop" | "start" | "flush" | "delete",
  ) => {
    const labels: Record<typeof action, string> = {
      restart: "Restart",
      stop: "Stop",
      start: "Start",
      flush: "Flush logs",
      delete: "Delete",
    };
    const confirmMsg =
      action === "flush"
        ? `Clear all logs for "${proc.name}"? This cannot be undone.`
        : action === "delete"
        ? `Permanently delete process "${proc.name}" (${proc.owner}) from PM2? This cannot be undone.`
        : `${labels[action]} the process "${proc.name}" (${proc.owner})?`;
    if (!window.confirm(confirmMsg)) return;

    const mutators = { restart: pm2Restart, stop: pm2Stop, start: pm2Start, flush: pm2Flush, delete: pm2Delete };
    const mutator = mutators[action];
    try {
      const result = await (mutator as typeof pm2Restart).mutateAsync({
        id: id!,
        processName: proc.name,
        data: { owner: proc.owner },
      });
      toast({
        title: `PM2 ${action} ${result.success ? "succeeded" : "failed"}`,
        description: result.output.slice(0, 120) || `${proc.name} ${action}`,
        variant: result.success ? "default" : "destructive",
      });
      refetchPm2();
    } catch {
      toast({ title: `PM2 ${action} failed`, variant: "destructive" });
    }
  };

  const handleNginxReload = async () => {
    if (!window.confirm("Run nginx -t and reload nginx? This will briefly interrupt active connections.")) return;
    try {
      const result = await reloadNginxMutation.mutateAsync({ id: id! });
      toast({
        title: result.success ? "Nginx reloaded" : "Nginx reload failed",
        description: result.output.slice(0, 200) || (result.success ? "Config OK, nginx reloaded." : "Check nginx config."),
        variant: result.success ? "default" : "destructive",
      });
      refetchNginxSites();
    } catch {
      toast({ title: "Nginx reload failed", variant: "destructive" });
    }
  };

  const handleCleanup = async (type: "logs" | "apt" | "npm") => {
    const mutate =
      type === "logs" ? cleanupLogs : type === "apt" ? cleanupApt : cleanupNpm;
    try {
      const result = await (mutate as typeof cleanupLogs).mutateAsync({ params: { id: id! } });
      setCleanupResults((r) => ({ ...r, [type]: result }));
      toast({ title: "Cleanup complete", description: `${result.freedHuman} freed` });
      refetchDisk();
    } catch {
      toast({ title: "Cleanup failed", description: `Failed to run ${type} cleanup.`, variant: "destructive" });
    }
  };

  const tabs: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: "overview", label: "Overview", icon: Activity },
    { id: "sites", label: "Sites", icon: Globe },
    { id: "files", label: "Files", icon: Folder },
    { id: "nginx", label: "Nginx", icon: Link2 },
    { id: "logs", label: "Logs", icon: FileText },
    { id: "processes", label: "Processes", icon: Terminal },
    { id: "pm2", label: "PM2", icon: Play },
    { id: "terminal", label: "Terminal", icon: SquareTerminal },
    { id: "deploy", label: "Deploy", icon: Rocket },
    { id: "cleanup", label: "Cleanup", icon: Trash2 },
  ];

  if (loadingServer) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href="/">
            <button className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors text-sm">
              <ArrowLeft className="w-4 h-4" />
              Servers
            </button>
          </Link>
          <div className="w-px h-4 bg-border" />
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-primary" />
            <span className="font-semibold text-sm">{server?.name ?? "..."}</span>
            {server && (
              <span className="text-xs font-mono text-muted-foreground">
                {server.username}@{server.host}:{server.port}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {testResult && (
            <span
              className={`flex items-center gap-1 text-xs px-2 py-1 rounded border ${
                testResult.success
                  ? "border-green-500/30 bg-green-500/10 text-green-400"
                  : "border-destructive/30 bg-destructive/10 text-destructive"
              }`}
            >
              {testResult.success ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
              {testResult.success ? `Online ${testResult.latencyMs}ms` : "Offline"}
            </span>
          )}
          <button
            onClick={handleTest}
            disabled={testConnection.isPending}
            className="flex items-center gap-2 border border-border bg-card text-sm px-3 py-1.5 rounded hover:border-primary/40 transition-colors disabled:opacity-50"
          >
            {testConnection.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
            Test
          </button>
          <button
            onClick={() => { refetchSystem(); refetchDisk(); }}
            className="flex items-center gap-2 border border-border bg-card text-sm px-3 py-1.5 rounded hover:border-primary/40 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </header>

      {disk && (
        <div
          className={`border-b px-6 py-3 ${
            disk.usedPercent >= 90
              ? "border-destructive/40 bg-destructive/5"
              : disk.usedPercent >= 75
              ? "border-yellow-500/30 bg-yellow-500/5"
              : "border-border bg-card/50"
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <HardDrive className="w-3.5 h-3.5" />
              <span>Disk</span>
            </div>
            <div className="flex-1 max-w-xs">
              <DiskBar percent={disk.usedPercent} />
            </div>
            <span
              className={`text-xs font-mono font-semibold ${
                disk.usedPercent >= 90
                  ? "text-destructive"
                  : disk.usedPercent >= 75
                  ? "text-yellow-400"
                  : "text-green-400"
              }`}
            >
              {disk.usedPercent.toFixed(1)}%
            </span>
            <span className="text-xs text-muted-foreground font-mono">
              {disk.usedGb.toFixed(1)} / {disk.totalGb.toFixed(1)} GB used
            </span>
            {disk.usedPercent >= 90 && (
              <span className="flex items-center gap-1 text-xs font-bold text-destructive uppercase tracking-wider">
                <AlertTriangle className="w-3.5 h-3.5" />
                DISK CRITICAL
              </span>
            )}
            {disk.usedPercent >= 75 && disk.usedPercent < 90 && (
              <span className="flex items-center gap-1 text-xs font-bold text-yellow-400 uppercase tracking-wider">
                <AlertTriangle className="w-3.5 h-3.5" />
                DISK WARNING
              </span>
            )}
          </div>
        </div>
      )}

      <div className="border-b border-border px-6 flex gap-1">
        {tabs.map(({ id: tabId, label, icon: Icon }) => (
          <button
            key={tabId}
            onClick={() => setTab(tabId)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              tab === tabId
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {loadingSystem ? (
                Array(4).fill(0).map((_, i) => (
                  <div key={i} className="h-24 rounded border border-border bg-card animate-pulse" />
                ))
              ) : system ? (
                <>
                  <StatCard icon={Cpu} label="CPU" value={`${system.cpuUsage.toFixed(1)}%`} sub={`${system.cpuCores} cores · ${system.loadAverage}`} />
                  <StatCard icon={MemoryStick} label="Memory" value={`${((system.memoryUsed / system.memoryTotal) * 100).toFixed(1)}%`} sub={`${system.memoryUsed}MB / ${system.memoryTotal}MB`} />
                  <StatCard icon={HardDrive} label="Disk" value={loadingDisk ? "..." : disk ? `${disk.usedPercent.toFixed(1)}%` : "N/A"} sub={disk ? `${disk.usedGb.toFixed(1)} / ${disk.totalGb.toFixed(1)} GB` : ""} />
                  <StatCard icon={Clock} label="Uptime" value={system.uptime.replace("up ", "").split(",")[0] || "—"} sub={system.hostname} />
                </>
              ) : (
                <div className="col-span-4 rounded border border-border bg-card p-6 text-center text-muted-foreground text-sm">
                  Could not load system info. Make sure you can SSH into this server.
                </div>
              )}
            </div>

            {system && (
              <div className="rounded border border-border bg-card p-4">
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">System</h3>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Hostname</dt>
                    <dd className="font-mono text-foreground">{system.hostname}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">OS</dt>
                    <dd className="font-mono text-foreground">{system.os}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Uptime</dt>
                    <dd className="font-mono text-foreground">{system.uptime}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Load Average</dt>
                    <dd className="font-mono text-foreground">{system.loadAverage}</dd>
                  </div>
                </dl>
              </div>
            )}

            <div className="rounded border border-border bg-card overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
                <Shield className="w-3.5 h-3.5 text-muted-foreground" />
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">UFW Firewall Rules</h3>
              </div>
              {loadingUfw && (
                <div className="p-4 text-center text-muted-foreground text-xs">Loading firewall rules...</div>
              )}
              {!loadingUfw && (!ufwRules || ufwRules.length === 0) && (
                <div className="p-4 text-center text-muted-foreground text-xs">No UFW rules found or UFW is inactive.</div>
              )}
              {ufwRules && ufwRules.length > 0 && (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">#</th>
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">To</th>
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">Action</th>
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">From</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ufwRules.map((rule) => (
                      <tr key={rule.num} className="border-b border-border last:border-0">
                        <td className="px-4 py-2 font-mono text-muted-foreground">{rule.num}</td>
                        <td className="px-4 py-2 font-mono text-foreground">{rule.to}</td>
                        <td className="px-4 py-2 font-mono">
                          <span className={`${rule.action.includes("ALLOW") ? "text-green-400" : "text-destructive"}`}>
                            {rule.action}
                          </span>
                        </td>
                        <td className="px-4 py-2 font-mono text-muted-foreground">{rule.from}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {tab === "sites" && (
          <div>
            <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
              Sites — disk usage per domain
            </h2>
            {loadingSites && (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-14 rounded border border-border bg-card animate-pulse" />
                ))}
              </div>
            )}
            {sites && sites.length === 0 && (
              <div className="text-center py-12 text-muted-foreground text-sm">
                No sites found at /home/*/htdocs/
              </div>
            )}
            {sites && sites.length > 0 && (
              <div className="rounded border border-border bg-card overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Domain</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">Path</th>
                      <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sites.map((site, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="px-4 py-3 font-mono text-foreground">{site.domain}</td>
                        <td className="px-4 py-3 font-mono text-muted-foreground text-xs hidden sm:table-cell truncate max-w-xs">{site.path}</td>
                        <td className="px-4 py-3 font-mono text-right text-foreground">{site.sizeHuman}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "logs" && (
          <div>
            <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
              Log files — /var/log
            </h2>
            {loadingLogs && (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded border border-border bg-card animate-pulse" />
                ))}
              </div>
            )}
            {logs && logs.length === 0 && (
              <div className="text-center py-12 text-muted-foreground text-sm">
                No log files found
              </div>
            )}
            {logs && logs.length > 0 && (
              <div className="rounded border border-border bg-card overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">File</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">Modified</th>
                      <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="px-4 py-3">
                          <div className="font-mono text-foreground text-xs">{log.name}</div>
                          <div className="font-mono text-muted-foreground text-xs truncate max-w-xs">{log.path}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-muted-foreground text-xs hidden md:table-cell">{log.lastModified}</td>
                        <td className="px-4 py-3 font-mono text-right text-foreground text-xs">{log.sizeHuman}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "processes" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
                Top processes by CPU
              </h2>
              {loadingProcesses && (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-12 rounded border border-border bg-card animate-pulse" />
                  ))}
                </div>
              )}
              {processes && processes.length === 0 && (
                <div className="text-center py-12 text-muted-foreground text-sm">No processes found</div>
              )}
              {processes && processes.length > 0 && (
                <div className="rounded border border-border bg-card overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">PID</th>
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">User</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">CPU%</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">MEM%</th>
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Command</th>
                      </tr>
                    </thead>
                    <tbody>
                      {processes.map((proc, i) => (
                        <tr key={i} className="border-b border-border last:border-0">
                          <td className="px-4 py-2 font-mono text-muted-foreground text-xs">{proc.pid}</td>
                          <td className="px-4 py-2 font-mono text-xs">{proc.user}</td>
                          <td className="px-4 py-2 font-mono text-right text-xs">
                            <span className={proc.cpu > 50 ? "text-destructive" : proc.cpu > 20 ? "text-yellow-500" : "text-foreground"}>
                              {proc.cpu.toFixed(1)}
                            </span>
                          </td>
                          <td className="px-4 py-2 font-mono text-right text-xs">{proc.memory.toFixed(1)}</td>
                          <td className="px-4 py-2 font-mono text-xs text-muted-foreground truncate max-w-xs">{proc.command}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded border border-border bg-card overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
                <CalendarClock className="w-3.5 h-3.5 text-muted-foreground" />
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Cron Jobs</h3>
              </div>
              {loadingCron && (
                <div className="p-4 text-center text-muted-foreground text-xs">Loading cron jobs...</div>
              )}
              {!loadingCron && (!cronJobs || cronJobs.length === 0) && (
                <div className="p-4 text-center text-muted-foreground text-xs">No cron jobs found.</div>
              )}
              {cronJobs && cronJobs.length > 0 && (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">User</th>
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">Schedule</th>
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground">Command</th>
                      <th className="text-left px-4 py-2 font-medium text-muted-foreground hidden md:table-cell">Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cronJobs.map((job, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="px-4 py-2 font-mono text-foreground">{job.user}</td>
                        <td className="px-4 py-2 font-mono text-muted-foreground whitespace-nowrap">{job.schedule}</td>
                        <td className="px-4 py-2 font-mono text-muted-foreground truncate max-w-xs">{job.command}</td>
                        <td className="px-4 py-2 font-mono text-muted-foreground truncate max-w-[120px] hidden md:table-cell">{job.source.split("/").pop() || job.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {tab === "pm2" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                PM2 Process Manager
              </h2>
              <button
                onClick={() => refetchPm2()}
                className="flex items-center gap-2 border border-border bg-card text-xs px-3 py-1.5 rounded hover:border-primary/40 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                Refresh
              </button>
            </div>

            {loadingPm2 && (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded border border-border bg-card animate-pulse" />
                ))}
              </div>
            )}

            {pm2List && pm2List.length === 0 && (
              <div className="text-center py-12 text-muted-foreground text-sm">
                No PM2 processes found. PM2 must be installed and running for at least one user under /home/*.
              </div>
            )}

            {pm2List && pm2List.length > 0 && (
              <div className="space-y-2">
                {pm2List.map((proc) => {
                  const pm2Key = `${proc.owner}:${proc.name}`;
                  const isExpanded = expandedPm2 === pm2Key;
                  const isOnline = proc.status === "online";
                  const isWorking =
                    pm2Restart.isPending ||
                    pm2Stop.isPending ||
                    pm2Start.isPending ||
                    pm2Flush.isPending ||
                    pm2Delete.isPending;
                  return (
                    <div key={`${proc.owner}-${proc.name}`} className="rounded border border-border bg-card overflow-hidden">
                      <div className="flex items-center gap-3 px-4 py-3">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="font-mono text-sm font-semibold text-foreground truncate">
                            {proc.name}
                          </span>
                          <Pm2StatusBadge status={proc.status} />
                          <span className="text-xs text-muted-foreground font-mono hidden sm:inline">
                            #{proc.id} · {proc.owner}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground shrink-0">
                          <span title="CPU">
                            <span className={proc.cpu > 50 ? "text-destructive" : proc.cpu > 20 ? "text-yellow-400" : ""}>
                              {proc.cpu.toFixed(1)}%
                            </span>
                            {" CPU"}
                          </span>
                          <span title="Memory">{formatMemory(proc.memory)}</span>
                          {proc.uptime && <span title="Uptime">{proc.uptime}</span>}
                          <span title="Restarts" className={proc.restarts > 5 ? "text-yellow-400" : ""}>
                            {proc.restarts} restarts
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handlePm2Action(proc, "restart")}
                            disabled={isWorking}
                            title="Restart"
                            className="p-1.5 rounded border border-border hover:border-primary/40 hover:text-primary transition-colors disabled:opacity-40"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          {isOnline ? (
                            <button
                              onClick={() => handlePm2Action(proc, "stop")}
                              disabled={isWorking}
                              title="Stop"
                              className="p-1.5 rounded border border-border hover:border-destructive/40 hover:text-destructive transition-colors disabled:opacity-40"
                            >
                              <Square className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => handlePm2Action(proc, "start")}
                              disabled={isWorking}
                              title="Start"
                              className="p-1.5 rounded border border-border hover:border-green-500/40 hover:text-green-400 transition-colors disabled:opacity-40"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handlePm2Action(proc, "flush")}
                            disabled={isWorking}
                            title="Flush logs"
                            className="p-1.5 rounded border border-border hover:border-yellow-500/40 hover:text-yellow-400 transition-colors disabled:opacity-40"
                          >
                            <Eraser className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handlePm2Action(proc, "delete")}
                            disabled={isWorking}
                            title="Delete process"
                            className="p-1.5 rounded border border-border hover:border-destructive/60 hover:text-destructive transition-colors disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              setExpandedPm2(isExpanded ? null : pm2Key)
                            }
                            title="View logs"
                            className="p-1.5 rounded border border-border hover:border-primary/40 transition-colors"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="px-4 pb-4">
                          <Pm2LogViewer serverId={id!} processName={proc.name} owner={proc.owner} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "files" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 text-xs font-mono text-muted-foreground flex-wrap">
                <button onClick={() => setFilePath("/")} className={filePath === "/" ? "text-foreground" : "hover:text-foreground transition-colors"}>
                  /
                </button>
                {filePath !== "/" && filePath.split("/").filter(Boolean).map((seg, i, arr) => {
                  const path = "/" + arr.slice(0, i + 1).join("/");
                  return (
                    <span key={i} className="flex items-center gap-1">
                      <ChevronRight className="w-3 h-3" />
                      <button
                        onClick={() => setFilePath(path)}
                        className={i === arr.length - 1 ? "text-foreground" : "hover:text-foreground transition-colors"}
                      >
                        {seg}
                      </button>
                    </span>
                  );
                })}
              </div>
              {filePath !== "/" && (
                <button
                  onClick={() => setFilePath(filePath.split("/").slice(0, -1).join("/") || "/")}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors border border-border px-2 py-1 rounded"
                >
                  ..
                </button>
              )}
            </div>

            {fileListError && (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-3 text-destructive text-xs font-mono">
                {String(fileListError)}
              </div>
            )}

            {loadingFiles && (
              <div className="space-y-1">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-9 rounded border border-border bg-card animate-pulse" />
                ))}
              </div>
            )}

            {fileList && (
              <div className="rounded border border-border bg-card overflow-hidden">
                {fileList.entries.length === 0 ? (
                  <div className="p-6 text-center text-muted-foreground text-xs">Empty directory</div>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border">
                        {(["name", "size", "modified"] as const).map((col) => (
                          <th
                            key={col}
                            onClick={() => {
                              if (fileSortBy === col) {
                                setFileSortDir(fileSortDir === "asc" ? "desc" : "asc");
                              } else {
                                setFileSortBy(col);
                                setFileSortDir("asc");
                              }
                            }}
                            className={`${col === "name" ? "text-left" : "text-right"} px-4 py-2 font-medium text-muted-foreground cursor-pointer select-none hover:text-foreground transition-colors ${col === "size" ? "hidden sm:table-cell" : ""} ${col === "modified" ? "hidden md:table-cell" : ""}`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {col.charAt(0).toUpperCase() + col.slice(1)}
                              {fileSortBy === col && (
                                <span className="text-primary">{fileSortDir === "asc" ? "↑" : "↓"}</span>
                              )}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...fileList.entries]
                        .sort((a, b) => {
                          if (a.type === "dir" && b.type !== "dir") return -1;
                          if (a.type !== "dir" && b.type === "dir") return 1;
                          let cmp = 0;
                          if (fileSortBy === "name") cmp = a.name.localeCompare(b.name);
                          else if (fileSortBy === "size") cmp = (a.size ?? 0) - (b.size ?? 0);
                          else if (fileSortBy === "modified") cmp = (a.modified ?? "").localeCompare(b.modified ?? "");
                          return fileSortDir === "asc" ? cmp : -cmp;
                        })
                        .map((entry) => (
                          <tr
                            key={entry.name}
                            className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors cursor-pointer"
                            onClick={() => {
                              if (entry.type === "dir") {
                                setFilePath(entry.path);
                              } else {
                                setViewingFile(entry.path);
                              }
                            }}
                          >
                            <td className="px-4 py-2">
                              <span className="flex items-center gap-2 font-mono">
                                {entry.type === "dir" ? (
                                  <Folder className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                ) : entry.type === "link" ? (
                                  <Link2 className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                                ) : (
                                  <File className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                )}
                                <span className={entry.type === "dir" ? "text-foreground" : "text-muted-foreground"}>
                                  {entry.name}
                                </span>
                              </span>
                            </td>
                            <td className="px-4 py-2 font-mono text-right text-muted-foreground hidden sm:table-cell">
                              {entry.type === "file" ? entry.sizeHuman : "—"}
                            </td>
                            <td className="px-4 py-2 font-mono text-right text-muted-foreground hidden md:table-cell">
                              {entry.modified ? new Date(entry.modified).toLocaleDateString() : "—"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {viewingFile && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setViewingFile(null)}>
                <div className="relative w-full max-w-4xl max-h-[85vh] rounded border border-border bg-card flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0">
                    <span className="text-xs font-mono text-muted-foreground truncate pr-4">{viewingFile}</span>
                    <button onClick={() => setViewingFile(null)} className="p-1 rounded hover:bg-muted transition-colors shrink-0">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {fileError && (
                    <div className="p-4 text-destructive text-xs font-mono">{String(fileError)}</div>
                  )}
                  {loadingFile && (
                    <div className="p-8 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                    </div>
                  )}
                  {fileContent && (
                    <>
                      {fileContent.truncated && (
                        <div className="px-4 py-2 text-xs text-yellow-400 bg-yellow-500/10 border-b border-yellow-500/20 shrink-0">
                          File truncated — showing first 512KB
                        </div>
                      )}
                      <pre className="p-4 text-xs font-mono text-muted-foreground overflow-auto whitespace-pre-wrap break-all flex-1">
                        {fileContent.content || "(empty file)"}
                      </pre>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "nginx" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                Nginx Sites
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => refetchNginxSites()}
                  className="flex items-center gap-2 border border-border bg-card text-xs px-3 py-1.5 rounded hover:border-primary/40 transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
                <button
                  onClick={handleNginxReload}
                  disabled={reloadNginxMutation.isPending}
                  className="flex items-center gap-2 border border-border bg-card text-xs px-3 py-1.5 rounded hover:border-yellow-500/40 hover:text-yellow-400 transition-colors disabled:opacity-50"
                >
                  {reloadNginxMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  Reload Nginx
                </button>
              </div>
            </div>

            {loadingNginxSites && (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded border border-border bg-card animate-pulse" />
                ))}
              </div>
            )}

            {nginxSites && nginxSites.length === 0 && (
              <div className="text-center py-12 text-muted-foreground text-sm">
                No nginx sites found in /etc/nginx/sites-enabled/ or sites-available/
              </div>
            )}

            {nginxSites && nginxSites.length > 0 && (
              <div className="rounded border border-border bg-card overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Domain</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">Config</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">CloudPanel</th>
                      <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nginxSites.map((site) => (
                      <tr key={site.domain} className="border-b border-border last:border-0">
                        <td className="px-4 py-3 font-mono text-foreground text-sm">{site.domain}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-mono font-semibold ${
                            site.enabled
                              ? "bg-green-500/15 text-green-400 border-green-500/30"
                              : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                          }`}>
                            {site.enabled ? "enabled" : "disabled"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-muted-foreground text-xs truncate max-w-[200px] hidden md:table-cell">
                          {site.configPath.split("/").slice(-2).join("/")}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {site.hasCloudPanel ? (
                            <span className="text-blue-400 font-mono">yes</span>
                          ) : (
                            <span className="text-muted-foreground font-mono">no</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setSelectedNginxDomain(
                              selectedNginxDomain === site.domain ? null : site.domain
                            )}
                            className={`text-xs border px-3 py-1 rounded transition-colors ${
                              selectedNginxDomain === site.domain
                                ? "border-primary/40 text-primary bg-primary/10"
                                : "border-border hover:border-primary/40 hover:text-primary"
                            }`}
                          >
                            {selectedNginxDomain === site.domain ? "Hide config" : "View config"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {selectedNginxDomain && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setSelectedNginxDomain(null)}>
                <div className="relative w-full max-w-3xl max-h-[85vh] rounded border border-border bg-card flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0">
                    <span className="text-xs font-mono text-muted-foreground truncate pr-4">
                      {nginxConfig?.configPath ?? `nginx config — ${selectedNginxDomain}`}
                    </span>
                    <button onClick={() => setSelectedNginxDomain(null)} className="p-1 rounded hover:bg-muted transition-colors shrink-0">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {loadingNginxConfig && (
                    <div className="p-8 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading config...
                    </div>
                  )}
                  {nginxConfig && (
                    <pre className="p-4 text-xs font-mono text-muted-foreground overflow-auto flex-1 whitespace-pre-wrap">
                      {nginxConfig.content || "(empty config)"}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "terminal" && (
          <div className="flex flex-col" style={{ height: "calc(100vh - 160px)" }}>
            <SshTerminal serverId={id!} active={tab === "terminal"} />
          </div>
        )}

        {tab === "deploy" && (
          <div className="space-y-6">
            <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
              Deploy Node.js Application
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Domain</label>
                  <input
                    type="text"
                    placeholder="myapp.example.com"
                    value={deployForm.domain}
                    onChange={(e) => setDeployForm((f) => ({ ...f, domain: e.target.value }))}
                    className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">Port</label>
                    <input
                      type="number"
                      value={deployForm.port}
                      onChange={(e) => setDeployForm((f) => ({ ...f, port: e.target.value }))}
                      className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary/50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">Entry Point</label>
                    <input
                      type="text"
                      placeholder="index.js"
                      value={deployForm.entryPoint}
                      onChange={(e) => setDeployForm((f) => ({ ...f, entryPoint: e.target.value }))}
                      className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary/50"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Build Command (optional)</label>
                  <input
                    type="text"
                    placeholder="npm run build"
                    value={deployForm.buildCommand}
                    onChange={(e) => setDeployForm((f) => ({ ...f, buildCommand: e.target.value }))}
                    className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50"
                  />
                  <div className="text-xs text-muted-foreground mt-1">For TypeScript apps, use "npm run build"</div>
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Application ZIP</label>
                  <label className="flex items-center gap-2 border border-dashed border-border rounded px-4 py-3 cursor-pointer hover:border-primary/40 transition-colors">
                    <Upload className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">
                      {deployFile ? deployFile.name : "Choose zip file..."}
                    </span>
                    <input
                      type="file"
                      accept=".zip"
                      className="hidden"
                      onChange={(e) => setDeployFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {deployFile && (
                    <div className="text-xs text-muted-foreground mt-1">
                      {(deployFile.size / 1024 / 1024).toFixed(2)} MB
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="createDb"
                    checked={deployForm.createDb}
                    onChange={(e) => setDeployForm((f) => ({ ...f, createDb: e.target.checked }))}
                    className="rounded border-border"
                  />
                  <label htmlFor="createDb" className="text-sm text-foreground flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-muted-foreground" />
                    Create PostgreSQL database
                  </label>
                </div>
                {deployForm.createDb && (
                  <div className="space-y-3 pl-5 border-l border-border">
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1">Database Name</label>
                      <input
                        type="text"
                        placeholder="myapp_db"
                        value={deployForm.dbName}
                        onChange={(e) => setDeployForm((f) => ({ ...f, dbName: e.target.value }))}
                        className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary/50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1">Database User</label>
                      <input
                        type="text"
                        placeholder="myapp_user"
                        value={deployForm.dbUser}
                        onChange={(e) => setDeployForm((f) => ({ ...f, dbUser: e.target.value }))}
                        className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary/50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1">Database Password</label>
                      <input
                        type="password"
                        value={deployForm.dbPassword}
                        onChange={(e) => setDeployForm((f) => ({ ...f, dbPassword: e.target.value }))}
                        className="w-full bg-background border border-border rounded px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary/50"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  if (!deployFile || !deployForm.domain.trim()) return;
                  setDeployResult(null);
                  deployMutation.mutate(
                    {
                      id: id!,
                      data: {
                        domain: deployForm.domain.trim(),
                        port: parseInt(deployForm.port, 10),
                        entryPoint: deployForm.entryPoint.trim(),
                        buildCommand: deployForm.buildCommand.trim() || undefined,
                        zipFile: deployFile as unknown as Blob,
                        createDb: deployForm.createDb ? "true" : undefined,
                        dbName: deployForm.createDb ? deployForm.dbName : undefined,
                        dbUser: deployForm.createDb ? deployForm.dbUser : undefined,
                        dbPassword: deployForm.createDb ? deployForm.dbPassword : undefined,
                      },
                    },
                    {
                      onSuccess: (data) => {
                        setDeployResult(data as typeof deployResult);
                        toast({ title: (data as any).success ? "Deployment complete" : "Deployment had errors", description: (data as any).message });
                      },
                      onError: (err) => {
                        toast({ title: "Deploy failed", description: err.message, variant: "destructive" });
                      },
                    }
                  );
                }}
                disabled={deployMutation.isPending || !deployFile || !deployForm.domain.trim()}
                className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                {deployMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                {deployMutation.isPending ? "Deploying..." : "Deploy"}
              </button>
            </div>
            {deployResult && (
              <div className="space-y-2">
                <div className={`flex items-center gap-2 text-sm font-medium ${deployResult.success ? "text-green-400" : "text-destructive"}`}>
                  {deployResult.success ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  {deployResult.message}
                </div>
                <div className="rounded border border-border bg-card overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground text-xs">
                        <th className="text-left px-4 py-2 font-medium">Step</th>
                        <th className="text-left px-4 py-2 font-medium">Status</th>
                        <th className="text-left px-4 py-2 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deployResult.steps.map((s, i) => (
                        <tr key={i} className="border-b border-border last:border-0">
                          <td className="px-4 py-2 text-foreground">{s.step}</td>
                          <td className="px-4 py-2">
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${
                              s.status === "ok" ? "bg-green-500/15 text-green-400 border-green-500/30"
                              : s.status === "error" ? "bg-red-500/15 text-red-400 border-red-500/30"
                              : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                            }`}>
                              {s.status === "ok" ? <CheckCircle className="w-3 h-3" /> : s.status === "error" ? <XCircle className="w-3 h-3" /> : null}
                              {s.status}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-muted-foreground text-xs font-mono break-all">{s.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "cleanup" && (
          <div className="space-y-4">
            <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
              Cleanup actions — free up disk space
            </h2>
            {disk && disk.usedPercent > 80 && (
              <div className="rounded border border-yellow-500/30 bg-yellow-500/10 p-3 text-yellow-400 text-sm flex items-center gap-2">
                <HardDrive className="w-4 h-4 flex-shrink-0" />
                Disk usage is at {disk.usedPercent.toFixed(1)}% — consider running cleanup actions below.
              </div>
            )}
            {[
              {
                key: "logs",
                label: "Clean Log Files",
                desc: "Remove old rotated logs (.gz, .1), vacuum journal to 7 days, and truncate syslog.",
                action: () => handleCleanup("logs"),
                loading: cleanupLogs.isPending,
              },
              {
                key: "apt",
                label: "Clean APT Cache",
                desc: "Run apt-get clean and autoclean to remove cached package files.",
                action: () => handleCleanup("apt"),
                loading: cleanupApt.isPending,
              },
              {
                key: "npm",
                label: "Clean NPM Cache",
                desc: "Clear npm cache for root and all home users.",
                action: () => handleCleanup("npm"),
                loading: cleanupNpm.isPending,
              },
            ].map(({ key, label, desc, action, loading }) => (
              <div key={key} className="rounded border border-border bg-card p-4 flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="font-medium text-foreground text-sm">{label}</div>
                  <div className="text-xs text-muted-foreground mt-1">{desc}</div>
                  {cleanupResults[key] && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-green-400">
                      <CheckCircle className="w-3.5 h-3.5" />
                      {cleanupResults[key].message} — {cleanupResults[key].freedHuman} freed
                    </div>
                  )}
                </div>
                <button
                  onClick={action}
                  disabled={loading}
                  className="flex items-center gap-2 border border-border bg-background text-sm px-4 py-2 rounded hover:border-primary/40 transition-colors disabled:opacity-50 flex-shrink-0"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Run
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
