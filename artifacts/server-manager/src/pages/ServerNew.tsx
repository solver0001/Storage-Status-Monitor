import { useState } from "react";
import { useLocation } from "wouter";
import { Link } from "wouter";
import {
  useCreateServer,
  useTestServerConnection,
  getListServersQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Server, ArrowLeft, CheckCircle, XCircle, Loader2 } from "lucide-react";

export default function ServerNew() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const createServer = useCreateServer();
  const testConnection = useTestServerConnection();
  const { toast } = useToast();

  const [form, setForm] = useState({
    name: "",
    host: "",
    port: "22",
    username: "root",
    authType: "password" as "password" | "key",
    password: "",
    privateKey: "",
  });

  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleTest = async () => {
    if (!form.host || !form.username) {
      toast({ title: "Required fields missing", description: "Please fill in host and username first.", variant: "destructive" });
      return;
    }
    setTestResult(null);
    try {
      const server = await createServer.mutateAsync({
        data: {
          name: form.name || `${form.username}@${form.host}`,
          host: form.host,
          port: parseInt(form.port) || 22,
          username: form.username,
          authType: form.authType,
          password: form.authType === "password" ? form.password : undefined,
          privateKey: form.authType === "key" ? form.privateKey : undefined,
        },
      });
      setTestingId(server.id);
      const result = await testConnection.mutateAsync({ params: { id: server.id } });
      setTestResult(result);
    } catch (err) {
      setTestResult({ success: false, message: err instanceof Error ? err.message : "Test failed" });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let id = testingId;
      if (!id) {
        const server = await createServer.mutateAsync({
          data: {
            name: form.name || `${form.username}@${form.host}`,
            host: form.host,
            port: parseInt(form.port) || 22,
            username: form.username,
            authType: form.authType,
            password: form.authType === "password" ? form.password : undefined,
            privateKey: form.authType === "key" ? form.privateKey : undefined,
          },
        });
        id = server.id;
      }
      queryClient.invalidateQueries({ queryKey: getListServersQueryKey() });
      toast({ title: "Server added", description: "Server has been saved successfully." });
      navigate(`/servers/${id}`);
    } catch {
      toast({ title: "Error", description: "Failed to save server.", variant: "destructive" });
    }
  };

  const inputClass =
    "w-full bg-card border border-border rounded px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors font-mono";
  const labelClass = "block text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wider";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/">
          <button className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors text-sm">
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        </Link>
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-primary" />
          <span className="font-mono font-semibold text-sm tracking-widest uppercase text-foreground">
            ServerCtrl
          </span>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-6 py-10">
        <h1 className="text-xl font-semibold text-foreground mb-1">Add Server</h1>
        <p className="text-muted-foreground text-sm mb-8">Connect a new SSH server for monitoring and management.</p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className={labelClass}>Display Name</label>
              <input
                className={inputClass}
                placeholder="My VPS"
                value={form.name}
                onChange={set("name")}
              />
            </div>
            <div>
              <label className={labelClass}>Host / IP</label>
              <input
                className={inputClass}
                placeholder="161.248.201.222"
                value={form.host}
                onChange={set("host")}
                required
              />
            </div>
            <div>
              <label className={labelClass}>SSH Port</label>
              <input
                className={inputClass}
                placeholder="22"
                value={form.port}
                onChange={set("port")}
                type="number"
                min="1"
                max="65535"
              />
            </div>
            <div>
              <label className={labelClass}>Username</label>
              <input
                className={inputClass}
                placeholder="root"
                value={form.username}
                onChange={set("username")}
                required
              />
            </div>
            <div>
              <label className={labelClass}>Auth Type</label>
              <select
                className={inputClass}
                value={form.authType}
                onChange={set("authType") as React.ChangeEventHandler<HTMLSelectElement>}
              >
                <option value="password">Password</option>
                <option value="key">SSH Key</option>
              </select>
            </div>
          </div>

          {form.authType === "password" && (
            <div>
              <label className={labelClass}>Password</label>
              <input
                className={inputClass}
                type="password"
                placeholder="••••••••"
                value={form.password}
                onChange={set("password")}
              />
            </div>
          )}

          {form.authType === "key" && (
            <div>
              <label className={labelClass}>Private Key (PEM)</label>
              <textarea
                className={`${inputClass} h-36 resize-none`}
                placeholder="-----BEGIN RSA PRIVATE KEY-----&#10;..."
                value={form.privateKey}
                onChange={set("privateKey") as React.ChangeEventHandler<HTMLTextAreaElement>}
              />
            </div>
          )}

          {testResult && (
            <div
              className={`flex items-start gap-3 rounded border p-3 text-sm ${
                testResult.success
                  ? "border-green-500/30 bg-green-500/10 text-green-400"
                  : "border-destructive/30 bg-destructive/10 text-destructive"
              }`}
            >
              {testResult.success ? (
                <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              )}
              <div>
                <div className="font-medium">{testResult.success ? "Connection successful" : "Connection failed"}</div>
                <div className="text-xs mt-0.5 opacity-80">
                  {testResult.message}
                  {testResult.latencyMs !== undefined && ` — ${testResult.latencyMs}ms latency`}
                </div>
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testConnection.isPending || createServer.isPending}
              className="flex items-center gap-2 border border-border bg-card text-foreground px-4 py-2 rounded text-sm font-medium hover:border-primary/40 transition-colors disabled:opacity-50"
            >
              {testConnection.isPending || (createServer.isPending && !testingId) ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle className="w-4 h-4" />
              )}
              Test Connection
            </button>
            <button
              type="submit"
              disabled={createServer.isPending}
              className="flex-1 flex items-center justify-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {createServer.isPending && !testingId ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : null}
              Save Server
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
