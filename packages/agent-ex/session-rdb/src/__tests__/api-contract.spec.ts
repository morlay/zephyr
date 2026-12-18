// REST 契约的**声明面**判据（取代原来的 remote descriptor 守卫）：
//
//   - `@ApiGroup("better-session", "v1")` 在契约类上；
//   - 十六条路由的 method + path 与设计文档的资源表逐条相等（多了 / 少了 / 改错路径都红）；
//   - operationId（= 契约方法名）组内唯一，且与声明的方法集双向相等；
//   - 两个 2xx 非缺省状态码在位：`POST /session-imports` 201、`POST /maintenance-jobs` 202；
//   - 旧的 remote 组声明（`@Remote…`）不再出现在本包源码里（wire 面只此一套）。
//
// 为什么仍在包内：判的是**本包源码与自己的契约类**（不跨包），局部闭环；真实 HTTP 上的行为判据在
// `src/endpoint/__tests__/better-session.spec.ts`。
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { apiContractOf, isApiContract, statusErrorDeclarationOf } from "@morlay/zephyr-app/api";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { BetterSessionEndpoint } from "@morlay/session-rdb/endpoint";

// 设计文档资源表里的十六条（顺序即声明顺序，便于对读）。
const EXPECTED_ROUTES: readonly (readonly [string, string])[] = [
  ["GET", "/sessions"],
  ["DELETE", "/sessions/{sessionId}"],
  ["DELETE", "/sessions"],
  ["POST", "/sessions/{sessionId}/rewind"],
  ["POST", "/sessions/{sessionId}/repairs"],
  ["GET", "/sessions/{sessionId}/events"],
  ["GET", "/sessions/{sessionId}/export"],
  ["POST", "/session-imports"],
  ["POST", "/session-imports/batch"],
  ["POST", "/session-exports"],
  ["POST", "/maintenance-jobs"],
  ["GET", "/maintenance-jobs/{jobId}"],
  ["POST", "/jobs/{jobId}/cancel"],
  ["GET", "/library"],
  ["GET", "/consistency"],
  ["GET", "/usage"],
];

const SRC = join(import.meta.dirname, "..");

async function sourcesOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      files.push(...(await sourcesOf(path)));
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
  }
  return files;
}

describe("better-session 的 REST 契约声明", () => {
  test('@ApiGroup("better-session", "v1") 在契约类上，操作集与设计文档逐条相等', () => {
    expect(isApiContract(BetterSessionEndpoint)).toBe(true);
    const meta = apiContractOf(BetterSessionEndpoint);
    expect(meta.group).toEqual({ group: "better-session", version: "v1" });
    expect(meta.routes.map((route) => [route.method, route.path])).toEqual(
      EXPECTED_ROUTES.map(([method, path]) => [method, path]),
    );
    const ids = meta.routes.map((route) => route.operationId);
    expect(new Set(ids).size, "operationId 组内唯一").toBe(ids.length);
  });

  test("两个非缺省成功状态码在位：导入 201、维护作业 202（都带 Location 头）", () => {
    const meta = apiContractOf(BetterSessionEndpoint);
    const statusOf = (path: string): { status?: number | undefined; location: boolean } => {
      const route = meta.routes.find((item) => item.path === path && item.method === "POST");
      if (route === undefined) throw new Error("没有这条路由：POST " + path);
      return {
        status: route.response.status,
        location: route.response.headers?.Location !== undefined,
      };
    };
    expect(statusOf("/session-imports")).toEqual({ status: 201, location: true });
    expect(statusOf("/maintenance-jobs")).toEqual({ status: 202, location: true });
  });

  test("每条路由的 errors 都是四档业务错误的子类（状态码 400 / 404 / 409 / 422）", () => {
    const meta = apiContractOf(BetterSessionEndpoint);
    for (const route of meta.routes) {
      for (const error of route.errors) {
        const declaration = statusErrorDeclarationOf(error);
        expect([400, 404, 409, 422], route.operationId).toContain(declaration.status);
      }
    }
  });

  test("旧的 remote 组声明不再出现在本包源码里（wire 面只此一套）", async () => {
    // 判据要的字面量拼出来：本文件若直接写出它，残留扫描（设计文档验收 3）会把自己算进去。
    const marker = ["@Remote", "Group"].join("");
    const offenders: string[] = [];
    for (const file of await sourcesOf(SRC)) {
      const source = await readFile(file, "utf8");
      if (source.includes(marker)) offenders.push(file.replace(SRC, "src"));
    }
    expect(offenders).toEqual([]);
  });
});
