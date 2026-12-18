// SSE 编解码（只在框架内部出现一次）：`data: <JSON>\n\n`，心跳是注释帧 `: ping`。

/** SSE 响应的选项。 */
export interface SseResponseOptions {
  readonly status?: number | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  /** 心跳间隔（毫秒）；`0` 关闭心跳。缺省 15000。 */
  readonly heartbeatMs?: number | undefined;
}

const DEFAULT_HEARTBEAT_MS = 15_000;

/**
 * 把帧迭代器包成 `text/event-stream` 响应。
 * @param frames - 帧迭代器。
 * @param options - 状态码、响应头与心跳。
 * @returns 流式响应。
 */
export function sseResponse<F>(
  frames: AsyncIterable<F>,
  options: SseResponseOptions = {},
): Response {
  const encoder = new TextEncoder();
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
  const iterator = frames[Symbol.asyncIterator]();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stop = (): void => {
    if (heartbeat !== undefined) {
      clearInterval(heartbeat);
      heartbeat = undefined;
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (heartbeatMs > 0) {
        heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(": ping\n\n"));
          } catch {
            // 流已关闭：下一次迭代结束时会一起收掉定时器。
            stop();
          }
        }, heartbeatMs);
      }
      try {
        for (;;) {
          const next = await iterator.next();
          if (next.done === true) break;
          controller.enqueue(encoder.encode("data: " + JSON.stringify(next.value) + "\n\n"));
        }
        stop();
        controller.close();
        await iterator.return?.();
      } catch (error) {
        stop();
        controller.error(error);
      }
    },
    async cancel() {
      stop();
      await iterator.return?.();
    },
  });
  const headers = new Headers(options.headers);
  headers.set("content-type", "text/event-stream; charset=utf-8");
  headers.set("cache-control", "no-cache");
  return new Response(stream, { status: options.status ?? 200, headers });
}

function dataOf(event: string): string | undefined {
  const parts: string[] = [];
  for (const line of event.split("\n")) {
    if (line.startsWith(":")) continue;
    if (line.startsWith("data:")) parts.push(line.slice(5).trimStart());
  }
  return parts.length === 0 ? undefined : parts.join("\n");
}

/**
 * 读一条 SSE 响应体成帧迭代器（忽略注释行与空行，`data: [DONE]` 结束，兼容外部事件流）。
 *
 * 帧不做 schema 校验（帧形状由实现保证）：这是唯一把 JSON 值交给调用方声明类型的位置。
 * @param body - 响应体流。
 * @returns 帧迭代器。
 */
export async function* readSseFrames<F>(body: ReadableStream<Uint8Array>): AsyncGenerator<F> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      buffer += decoder.decode(next.value, { stream: true });
      let at = buffer.indexOf("\n\n");
      while (at >= 0) {
        const event = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        const data = dataOf(event);
        if (data !== undefined && data !== "[DONE]") {
          const parsed: unknown = JSON.parse(data);
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 帧不做 schema 校验（见本函数 JSDoc）：唯一把 JSON 值交给调用方声明类型的位置
          yield parsed as F;
        }
        at = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}
