import { useEffect } from "react";
import { Link } from "wouter";
import { useListServers, useDeleteServer } from "@workspace/api-client-react";
import { Server, Plus, Trash2, ChevronRight, Activity, HardDrive, Cpu } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { getListServersQueryKey } from "@workspace/api-client-react";

export default function Home() {
  const { data: servers, isLoading, error } = useListServers();
  const deleteServer = useDeleteServer();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    const interval = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getListServersQueryKey() });
    }, 30000);
    return () => clearInterval(interval);
  }, [queryClient]);

  const handleDelete = async (id: string, name: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm(`Remove server "${name}"?`)) return;
    try {
      await deleteServer.mutateAsync({ params: { id } });
      queryClient.invalidateQueries({ queryKey: getListServersQueryKey() });
      toast({ title: "Server removed", description: `${name} has been removed.` });
    } catch {
      toast({ title: "Error", description: "Failed to remove server.", variant: "destructive" });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Server className="w-5 h-5 text-primary" />
          <span className="font-mono font-semibold text-sm tracking-widest uppercase text-foreground">
            ServerCtrl
          </span>
        </div>
        <Link href="/servers/new">
          <button className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity">
            <Plus className="w-4 h-4" />
            Add Server
          </button>
        </Link>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-foreground">Servers</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {servers?.length ?? 0} server{servers?.length !== 1 ? "s" : ""} configured
          </p>
        </div>

        {isLoading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded border border-border bg-card animate-pulse" />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded border border-destructive/30 bg-destructive/10 p-4 text-destructive text-sm">
            Failed to load servers. Make sure the API is reachable.
          </div>
        )}

        {!isLoading && !error && servers?.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-full bg-card border border-border flex items-center justify-center mb-4">
              <Server className="w-7 h-7 text-muted-foreground" />
            </div>
            <h2 className="text-lg font-medium text-foreground mb-2">No servers yet</h2>
            <p className="text-muted-foreground text-sm mb-6 max-w-xs">
              Add your first VPS server to start monitoring disk usage, sites, logs, and system health.
            </p>
            <Link href="/servers/new">
              <button className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded text-sm font-medium hover:opacity-90 transition-opacity">
                <Plus className="w-4 h-4" />
                Add Your First Server
              </button>
            </Link>
          </div>
        )}

        {!isLoading && servers && servers.length > 0 && (
          <div className="space-y-2">
            {servers.map((server) => (
              <Link key={server.id} href={`/servers/${server.id}`}>
                <div className="group relative rounded border border-border bg-card hover:border-primary/40 transition-colors cursor-pointer">
                  <div className="p-4 flex items-center gap-4">
                    <div className="w-10 h-10 rounded bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                      <Server className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground truncate">{server.name}</span>
                        <span className="text-xs font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded">
                          {server.authType === "key" ? "SSH Key" : "Password"}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-muted-foreground mt-0.5">
                        {server.username}@{server.host}:{server.port}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="hidden sm:flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <HardDrive className="w-3 h-3" />
                          Disk
                        </span>
                        <span className="flex items-center gap-1">
                          <Cpu className="w-3 h-3" />
                          CPU
                        </span>
                        <span className="flex items-center gap-1">
                          <Activity className="w-3 h-3" />
                          Memory
                        </span>
                      </div>
                      <button
                        onClick={(e) => handleDelete(server.id, server.name, e)}
                        className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100"
                        title="Remove server"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
