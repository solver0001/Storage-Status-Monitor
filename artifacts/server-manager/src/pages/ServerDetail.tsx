import { useState } from "react";
import { useParams, Link } from "wouter";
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
} from "lucide-react";

function DiskBar({ percent }: { percent: number }) {
  const color =
    percent > 85
      ? "bg-destructive"
      : percent > 70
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

type Tab = "overview" | "sites" | "logs" | "processes" | "cleanup";

export default function ServerDetail() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>("overview");
  const { toast } = useToast();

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

  const testConnection = useTestServerConnection();
  const cleanupLogs = useCleanupLogs();
  const cleanupApt = useCleanupApt();
  const cleanupNpm = useCleanupNpm();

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
    { id: "logs", label: "Logs", icon: FileText },
    { id: "processes", label: "Processes", icon: Terminal },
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
        <div className="border-b border-border px-6 py-3 bg-card/50">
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
                disk.usedPercent > 85
                  ? "text-destructive"
                  : disk.usedPercent > 70
                  ? "text-yellow-500"
                  : "text-green-400"
              }`}
            >
              {disk.usedPercent.toFixed(1)}%
            </span>
            <span className="text-xs text-muted-foreground font-mono">
              {disk.usedGb.toFixed(1)} / {disk.totalGb.toFixed(1)} GB used
            </span>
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
