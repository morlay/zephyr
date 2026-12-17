// node:http 与 api-group 载体之间的桥：请求体整份缓冲成 WHATWG `Request`、响应逐 chunk 流式写回。
//
// 两处载体共用同一份：本仓的 `ConnectionDefault`（自己形态的 `/api` 前缀 handler）与 dsh 宿主形态
// （上游 `client-connection` 的 `/api` 前缀行经 `connection/request` waterfall 递到这里）。
import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * `new Request` 的初始化面：node 的 fetch 对**流式**请求体要求声明 `duplex`，而 `RequestInit` 里没有这一项。
 */
interface RequestInitWithDuplex extends RequestInit {
  readonly duplex?: "half";
}

/**
 * node:http 请求 → WHATWG `Request`（请求体整份缓冲成 `Uint8Array`，`GET` / `HEAD` 无体）。
 *
 * 请求体**只读一次**：调用方拿到的 `Request` 是后面所有处理方共用的那一份（api-group 载体与上游
 * `connection.fetch` 同一条请求只过一道桥）。
 * @param req - node 请求。
 * @returns 造好的 `Request`。
 */
export async function nodeRequestOf(req: IncomingMessage): Promise<Request> {
  const method = req.method ?? "GET";
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else headers.set(name, value);
  }
  const body = method === "GET" || method === "HEAD" ? undefined : await readAll(req);
  const url = "http://" + (req.headers.host ?? "127.0.0.1") + (req.url ?? "/");
  const init: RequestInitWithDuplex = {
    method,
    headers,
    ...(body === undefined ? {} : { body, duplex: "half" }),
  };
  return new Request(url, init);
}

/**
 * 把 api-group载体的响应流式写回 node 响应（逐 chunk，SSE 不缓冲）。
 * @param res - node 响应。
 * @param method - 请求方法（`HEAD` 不写正文）。
 * @param response - 载体给出的 `Response`。
 * @param log - 流中途失败时的日志出口（缺省静默）。
 */
export async function writeRouterResponse(
  res: ServerResponse,
  method: string,
  response: Response,
  log?: (error: unknown) => void,
): Promise<void> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    headers[name] = value;
  });
  res.writeHead(response.status, headers);
  if (method === "HEAD" || response.body === null) {
    res.end();
    return;
  }
  const reader = response.body.getReader();
  const cancel = (): void => {
    void reader.cancel().catch(() => {});
  };
  res.on("close", cancel);
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      if (res.destroyed) {
        await reader.cancel().catch(() => {});
        break;
      }
      res.write(next.value);
    }
  } catch (error) {
    // 流中途失败（迭代器抛错或连接断开）：头已发出，记日志后结束响应，不往正文里补字。
    log?.(error);
    await reader.cancel().catch(() => {});
  } finally {
    res.off("close", cancel);
    reader.releaseLock();
  }
  if (!res.writableEnded) res.end();
}

/**
 * 读完请求体（`buffered` 路由要的形态）。
 *
 * 返回 `Uint8Array<ArrayBuffer>` 而不是 `Buffer`：`Buffer<ArrayBufferLike>` 与 `BodyInit` 里的
 * `BufferSource`（`ArrayBufferView<ArrayBuffer>`）对不上，`new Request(url, { body })` 会编不过。
 * 代价是拼完再拷一次（请求体是 API 负载，量级很小）。
 * @param req - 原始请求。
 * @returns 请求体字节。
 */
async function readAll(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return new Uint8Array(Buffer.concat(chunks));
}
