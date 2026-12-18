/**
 * 出站发送器（`outbound.ts` 的公开面）：expression 解析、webhooks 发送器打本地测试 server、callbacks 发送器。
 *
 * 不依赖 api-router：这里只测「一次 fetch + 请求体与响应按 schema 校验 + 目标地址怎么来」。
 * 测试 server 起在随机端口（port 0），每条用例自己起停（`vitest/no-hooks` 不许用钩子）。
 */
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { z } from "zod";
import { ApiGroup } from "../api-annotation.ts";
import type { ApiCallbackMeta } from "../api-meta.ts";
import { Content } from "../content.ts";
import {
  apiWebhooks,
  callbacksOf,
  CallbackTargetError,
  OutboundFailed,
  resolveCallbackTarget,
  type CallbackRequestContext,
} from "../outbound.ts";
import { statusErrors } from "../status-error.ts";

const ItemEvent = z.object({ id: z.string(), title: z.string() });
const Ack = z.object({ ok: z.boolean() });

/** 只声明 webhooks 的 api-group（出站面不需要业务路由）。 */
@ApiGroup("outbound", "v1", {
  webhooks: {
    itemChanged: {
      method: "POST",
      summary: "条目变更",
      body: Content.Json(ItemEvent),
      output: Content.Empty(),
      errors: [statusErrors.Internal],
    },
    itemAck: {
      method: "PUT",
      summary: "条目确认",
      body: Content.Json(ItemEvent),
      output: Content.Json(Ack),
      errors: [statusErrors.BadRequest],
    },
  },
})
class OutboundContract {}

/** 测试 server 收到的一次请求。 */
interface TestRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

/** 测试 server 的回包。 */
interface TestReply {
  readonly status: number;
  readonly json?: unknown;
}

/** 起在随机端口上的本地测试 server。 */
interface TestServer {
  readonly url: string;
  readonly requests: TestRequest[];
  close(): Promise<void>;
}

/**
 * 起一个本地测试 server（随机端口，只听 127.0.0.1）。
 * @param reply - 每次请求的回包。
 * @returns 地址、收到的请求与关闭函数。
 */
async function startServer(reply: (request: TestRequest) => TestReply): Promise<TestServer> {
  const requests: TestRequest[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    request.on("end", () => {
      const recorded: TestRequest = {
        method: request.method ?? "",
        path: request.url ?? "",
        headers: request.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      };
      requests.push(recorded);
      const answered = reply(recorded);
      if (answered.json === undefined) {
        response.writeHead(answered.status);
        response.end();
        return;
      }
      response.writeHead(answered.status, { "content-type": "application/json" });
      response.end(JSON.stringify(answered.json));
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("测试 server 没拿到端口");
  return {
    url: "http://127.0.0.1:" + String(address.port),
    requests,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) {
            resolve();
            return;
          }
          reject(error);
        });
      });
    },
  };
}

/** 测试 server 收到的那唯一一条请求。 */
function soleRequest(server: TestServer): TestRequest {
  const request = server.requests[0];
  if (request === undefined) throw new Error("测试 server 没收到请求");
  return request;
}

/** 一次请求的上下文（expression 从这几处取值）。 */
function contextOf(): CallbackRequestContext {
  return {
    url: new URL(
      "http://127.0.0.1:7331/api/demo/v1/items/7?cb=https%3A%2F%2Fexample.com%2Fquery-cb",
    ),
    headers: new Headers({ "x-cb": "https://example.com/header-cb" }),
    body: {
      callbackUrl: "https://example.com/body-cb",
      nested: { url: "https://example.com/nested-cb" },
    },
    pathParams: { id: "7", target: "/hooks/7" },
  };
}

/** 取一个 webhook 发送器（取不到就抛，别在 undefined 上静默失败）。 */
function senderOf(
  contract: Function,
  name: string,
): (targetUrl: string, body: unknown) => Promise<unknown> {
  const sender = apiWebhooks(contract)[name];
  if (sender === undefined) throw new Error("没有 webhook 发送器：" + name);
  return sender;
}

describe("callback 目标解析（resolveCallbackTarget）", () => {
  test("{$request.body#/x}：按 JSON Pointer 从请求体取（含嵌套）", () => {
    expect(resolveCallbackTarget("{$request.body#/callbackUrl}", contextOf())).toBe(
      "https://example.com/body-cb",
    );
    expect(resolveCallbackTarget("{$request.body#/nested/url}", contextOf())).toBe(
      "https://example.com/nested-cb",
    );
  });

  test("{$request.query.cb}：从查询串取", () => {
    expect(resolveCallbackTarget("{$request.query.cb}", contextOf())).toBe(
      "https://example.com/query-cb",
    );
  });

  test("{$request.path.x}：同源路径按当前 origin 补齐；取到的不是 URL 就抛", () => {
    expect(resolveCallbackTarget("{$request.path.target}", contextOf())).toBe(
      "http://127.0.0.1:7331/hooks/7",
    );
    expect(() => resolveCallbackTarget("{$request.path.id}", contextOf())).toThrow(
      CallbackTargetError,
    );
  });

  test("{$request.header.x-cb}：从请求头取", () => {
    expect(resolveCallbackTarget("{$request.header.x-cb}", contextOf())).toBe(
      "https://example.com/header-cb",
    );
  });

  test("字面量：绝对地址原样，`/` 开头的同源路径补 origin", () => {
    expect(resolveCallbackTarget("https://example.com/literal", contextOf())).toBe(
      "https://example.com/literal",
    );
    expect(resolveCallbackTarget("/hooks/literal", contextOf())).toBe(
      "http://127.0.0.1:7331/hooks/literal",
    );
  });

  test("解不出目标：一律抛 CallbackTargetError", () => {
    expect(() => resolveCallbackTarget("{$request.body#/missing}", contextOf())).toThrow(
      CallbackTargetError,
    );
    expect(() => resolveCallbackTarget("{$request.header.x-missing}", contextOf())).toThrow(
      CallbackTargetError,
    );
    expect(() => resolveCallbackTarget("{$request.query.missing}", contextOf())).toThrow(
      CallbackTargetError,
    );
    expect(() => resolveCallbackTarget("{$request.cookie.session}", contextOf())).toThrow(
      CallbackTargetError,
    );
    expect(() => resolveCallbackTarget("not-a-url", contextOf())).toThrow(CallbackTargetError);
  });
});

describe("webhooks 发送器（apiWebhooks）", () => {
  test("按调用方给的 targetUrl 发一次：方法 / content-type / 请求体都在", async () => {
    const server = await startServer(() => ({ status: 204 }));
    try {
      const send = senderOf(OutboundContract, "itemChanged");
      await send(server.url + "/hook/item", { id: "1", title: "条目" });
      const request = soleRequest(server);
      expect(request.method).toBe("POST");
      expect(request.path).toBe("/hook/item");
      expect(request.headers["content-type"]).toBe("application/json");
      const parsed: unknown = JSON.parse(request.body);
      expect(parsed).toEqual({ id: "1", title: "条目" });
    } finally {
      await server.close();
    }
  });

  test("响应是 json：按 output schema 解出 body", async () => {
    const server = await startServer(() => ({ status: 200, json: { ok: true } }));
    try {
      const send = senderOf(OutboundContract, "itemAck");
      const sent = await send(server.url + "/ack", { id: "1", title: "条目" });
      expect(soleRequest(server).method).toBe("PUT");
      expect(sent).toEqual({
        status: 200,
        headers: expect.any(Headers),
        body: { ok: true },
      });
    } finally {
      await server.close();
    }
  });

  test("请求体不合声明：本地抛错，一个请求都不发", async () => {
    const server = await startServer(() => ({ status: 204 }));
    try {
      const send = senderOf(OutboundContract, "itemChanged");
      await expect(send(server.url + "/hook/item", { id: 1 })).rejects.toThrow(
        /出站请求体不符合声明/,
      );
      expect(server.requests.length).toBe(0);
    } finally {
      await server.close();
    }
  });

  test("响应不合声明：抛 OutboundFailed", async () => {
    const server = await startServer(() => ({ status: 200, json: { ok: "yes" } }));
    try {
      const send = senderOf(OutboundContract, "itemAck");
      await expect(send(server.url + "/ack", { id: "1", title: "条目" })).rejects.toThrow(
        OutboundFailed,
      );
    } finally {
      await server.close();
    }
  });

  test("非 2xx：抛 OutboundFailed，消息里带状态码", async () => {
    const server = await startServer(() => ({
      status: 500,
      json: { code: 500, msg: "boom", errors: [] },
    }));
    try {
      const send = senderOf(OutboundContract, "itemChanged");
      let caught: unknown;
      try {
        await send(server.url + "/hook/item", { id: "1", title: "条目" });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(OutboundFailed);
      if (!(caught instanceof OutboundFailed)) throw new Error("没有抛 OutboundFailed");
      expect(caught.status).toBe(502);
      expect(caught.code).toBe("OUTBOUND_FAILED");
      expect(caught.message).toContain("出站调用返回 500");
    } finally {
      await server.close();
    }
  });

  test("连不上目标：抛 OutboundFailed", async () => {
    const send = senderOf(OutboundContract, "itemChanged");
    await expect(send("http://127.0.0.1:1/hook/item", { id: "1", title: "条目" })).rejects.toThrow(
      OutboundFailed,
    );
  });
});

describe("callbacks 发送器（callbacksOf）", () => {
  test("按 expression 从这次请求解出目标并打过去", async () => {
    const server = await startServer(() => ({ status: 204 }));
    try {
      const callbacks: readonly ApiCallbackMeta[] = [
        {
          name: "onRemoved",
          expression: "{$request.body#/callbackUrl}",
          method: "POST",
          request: { kind: "json", contentType: "application/json", schema: ItemEvent },
          response: { kind: "empty", contentType: "" },
          errors: [],
        },
      ];
      const context: CallbackRequestContext = {
        url: new URL("http://127.0.0.1:7331/api/demo/v1/items/7"),
        headers: new Headers(),
        body: { callbackUrl: server.url + "/cb" },
        pathParams: { id: "7" },
      };
      const sender = callbacksOf(callbacks, context)["onRemoved"];
      if (sender === undefined) throw new Error("callbacksOf 没给 onRemoved");
      await Reflect.apply(sender, undefined, [{ id: "1", title: "条目" }]);
      const request = soleRequest(server);
      expect(request.method).toBe("POST");
      expect(request.path).toBe("/cb");
      const parsed: unknown = JSON.parse(request.body);
      expect(parsed).toEqual({ id: "1", title: "条目" });
    } finally {
      await server.close();
    }
  });

  test("expression 取不到目标：调用发送器时抛 CallbackTargetError", async () => {
    const callbacks: readonly ApiCallbackMeta[] = [
      {
        name: "onRemoved",
        expression: "{$request.body#/callbackUrl}",
        method: "POST",
        response: { kind: "empty", contentType: "" },
        errors: [],
      },
    ];
    const context: CallbackRequestContext = {
      url: new URL("http://127.0.0.1:7331/api/demo/v1/items/7"),
      headers: new Headers(),
      body: {},
      pathParams: { id: "7" },
    };
    const sender = callbacksOf(callbacks, context)["onRemoved"];
    if (sender === undefined) throw new Error("callbacksOf 没给 onRemoved");
    await expect(Reflect.apply(sender, undefined, [{ id: "1" }])).rejects.toThrow(
      CallbackTargetError,
    );
  });
});
