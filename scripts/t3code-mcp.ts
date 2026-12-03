import { isRecord } from "../shared/harness-tool.ts";

const PROTOCOL = "2025-06-18";
const MAX_RESPONSE = 512 * 1024;

export class T3Error extends Error {
  constructor(message: string, readonly code = -32603) { super(message); }
}

export function endpoint(value: string): URL {
  const url = URL.parse(value);
  if (!url || url.username || url.password || url.hash || url.search || url.pathname !== "/mcp"
    || (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))) {
    throw new T3Error("OVIS_T3_MCP_URL must be an HTTPS or loopback HTTP /mcp URL.");
  }
  return url;
}

async function responseText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new T3Error("T3 MCP returned an empty response.");
  const decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE) throw new T3Error("T3 MCP response exceeds the size limit.");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

function replies(text: string, eventStream: boolean): unknown[] {
  try {
    if (!eventStream) return [JSON.parse(text)];
    return text.split(/\r?\n\r?\n/).flatMap(event => {
      const data = event.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).replace(/^ /, "")).join("\n");
      return data ? [JSON.parse(data)] : [];
    });
  } catch (error) {
    if (error instanceof SyntaxError) throw new T3Error("T3 MCP returned invalid JSON.");
    throw error;
  }
}

/** T3's Streamable HTTP session; transport errors never include request or upstream body text. */
export class T3Mcp {
  private id = 0;
  private session: string | null = null;
  private ready: Promise<void> | null = null;
  constructor(private readonly config: { url: URL; token: string; fetch: (url: URL, init: RequestInit) => Promise<Response> }) {}

  private async post(method: string, params: unknown, notification = false): Promise<Record<string, unknown>> {
    const id = ++this.id;
    const response = await this.config.fetch(this.config.url, {
      method: "POST",
      headers: {
        "authorization": `Bearer ${this.config.token}`,
        "accept": "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-protocol-version": PROTOCOL,
        ...(this.session && { "mcp-session-id": this.session }),
        "t3-mode-limit": "approval-required/default",
      },
      body: JSON.stringify({ jsonrpc: "2.0", method, params, ...(!notification && { id }) }),
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403) throw new T3Error("Authorize a Supervised T3 MCP client and replace the bearer file.", -32000);
      throw new T3Error(`T3 MCP returned HTTP ${response.status}.`);
    }
    if (method === "initialize") this.session = response.headers.get("mcp-session-id");
    if (notification) {
      await response.body?.cancel();
      return {};
    }
    const json = replies(await responseText(response), response.headers.get("content-type")?.startsWith("text/event-stream") === true);
    for (const value of json) {
      if (!isRecord(value) || value.jsonrpc !== "2.0" || value.id !== id) continue;
      if (isRecord(value.result)) return value.result;
      break;
    }
    throw new T3Error(`T3 MCP did not complete ${method}.`);
  }

  private async connect(): Promise<void> {
    const result = await this.post("initialize", {
      protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "ovis-t3code", version: "1" },
    });
    if (result.protocolVersion !== PROTOCOL) throw new T3Error("T3 MCP did not negotiate the supported protocol version.");
    await this.post("notifications/initialized", {}, true);
  }

  async call(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    await (this.ready ??= this.connect());
    const result = await this.post("tools/call", { name, arguments: args });
    if (result.isError !== true && isRecord(result.structuredContent)) return result.structuredContent;
    if (result.isError !== true && Array.isArray(result.content) && result.content.length === 1) {
      const [block] = result.content;
      if (isRecord(block) && block.type === "text" && typeof block.text === "string") {
        const [value] = replies(block.text, false);
        if (isRecord(value) && typeof value.code !== "string") return value;
      }
    }
    throw new T3Error(`T3 refused ${name} or returned no structured result.`);
  }
}
