// 钉**投影口径**（不钉完整产物：那种快照上游一改就红一片，红了只能改快照）。
//
// 四件事各一个最小用例：
//   ① `abstract` 类 → 逐成员投影；
//   ② 具体类 → 单成员包装；
//   ③ `Context` 键 → 类名（缺省推导 + `contractNames` 覆盖）；
//   ④ lookup 参数 → `${key}Id`，`signal` 不进 `parameters`。
import { describe, expect, test } from "vitest";
import {
  contractClassOf,
  contractFileNameOf,
  renderContract,
  stripRemoteResult,
} from "../render.ts";
import { remoteMethodsOf, wireNameOf } from "../endpoint.ts";
import { type Node, parseSync } from "../oxc.ts";

/**
 * 一段源码 → program 节点（用例里构造最小上游形状）。
 * @param source - 源码。
 * @returns program 节点。
 */
function parseProbe(source: string): Node {
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  return parseSync("probe.ts", source).program;
}
import type { UpstreamFacts } from "../facts.ts";

/** 一份最小事实（用例只关心形态，不关心上游包名）。 */
const facts: UpstreamFacts = {
  name: "@deepseek-ai/dsh-probe",
  dir: "packages/probe/probe",
  hasRemoteFace: false,
  contextServices: [],
  brandModulePath: null,
  brandCastFunctions: [],
};

describe("契约投影的两支（`contractShapes` 显式声明，不靠 AST 的 abstract 判）", () => {
  test("`project` → 逐成员投影，**不写覆盖守卫**（签名是推导的，守卫同义反复）", () => {
    const text = renderContract(
      facts,
      { key: "probe", typeName: "ProbeService", side: "host" },
      [
        { name: "sandboxMode", kind: "getter" },
        { name: "resolve", kind: "method" },
      ],
      {
        className: "Probe",
        shape: "project",
        wrappedField: "probeService",
        injectableName: "probe",
      },
    );
    expect(text).toContain('@Injectable({ name: "probe" })');
    expect(text).toContain('abstract readonly sandboxMode: ProbeService["sandboxMode"];');
    // `method` kind 渲染成**带括号的方法**（语义是「它能被调用」）；只有 getter / property 才是只读字段。
    expect(text).toContain(
      'abstract resolve(...args: Parameters<ProbeService["resolve"]>): ReturnType<ProbeService["resolve"]>;',
    );
    // **不写守卫**：成员签名是从 `ProbeService["成员"]` 推导的，不是手抄的——
    // `AssertCoveredStrict<ProbeService, Probe>` 守的是「成员等于它自己的成员」，同义反复。
    expect(text).not.toContain("Covered");
  });

  test("`wrap` → 单成员包装，且**不写**覆盖守卫（成员对不上是必然的）", () => {
    const text = renderContract(
      facts,
      { key: "webTerminals", typeName: "ClientTerminals", side: "client" },
      // `wrap` 那一支的成员面即使传进来也不该被用上。
      [{ name: "view", kind: "method" }],
      { className: "WebTerminals", shape: "wrap", wrappedField: "terminals" },
    );
    expect(text).toContain("abstract readonly terminals: ClientTerminals;");
    expect(text).not.toContain("view");
    // 断言「没有守卫**声明**」——import 行里有 `AssertCoveredStrict` 这个名字，不能只查 `Covered`。
    expect(text).not.toContain("export type WebTerminalsCovered");
    // 上游 `ClientTerminals` 是 cordis `Service` 子类型 → **不写 name**（见下面「按发布形态决定」那组）。
    expect(text).toContain("@Injectable()");
  });

  test("契约类名撞上签名里的上游类型名 → 那个类型加 `Upstream` 别名（不换就是自己包自己）", () => {
    // 实测：`tools` 的 `tools` 键覆盖成 `ToolRegistry`（永久覆盖），而上游同一个包里还有
    // `interface ToolRegistry`。不处理就是 `import type { ToolRegistry }` 与 `export abstract class
    // ToolRegistry` 重复声明（TS2440），且签名里的 `Pick<ToolRegistry, …>` 静默指向我们自己的类。
    const text = renderContract(
      facts,
      { key: "probe", typeName: "ProbeService", side: "host" },
      [
        {
          name: "include",
          kind: "method",
          signature: "(registry: Pick<Probe, 'get'>): () => void",
          typeRefs: ["Probe"],
        },
      ],
      {
        className: "Probe",
        shape: "project",
        wrappedField: "probeService",
        typeSpecifiers: new Map([
          ["Probe", { specifier: "@deepseek-ai/dsh-probe/src/registry.ts", imported: "Probe" }],
        ]),
      },
    );
    expect(text).toContain(
      'import type { Probe as ProbeUpstream } from "@deepseek-ai/dsh-probe/src/registry.ts";',
    );
    expect(text).toContain("abstract include(registry: Pick<ProbeUpstream, 'get'>): () => void;");
    // 类名本身不变：改的是引用名，不是契约名。
    expect(text).toContain("export abstract class Probe {");
  });

  test('签名里对 cordis 类型做索引访问 → 退回 `UpstreamType["成员"]`（本仓解析不到 cordis 的增补）', () => {
    // 探针实测：`Context["effect"]` / `Context["fiber"]` 在本仓都是 TS2339（`declare module` 增补不进
    // 本仓 program）；`Context` 当参数类型用是好的，只有索引访问踩空。上游 `dsh-agent` 的
    // `register(agent): ReturnType<Context['effect']>` 就是这种写法。
    const text = renderContract(
      facts,
      { key: "probe", typeName: "ProbeService", side: "host" },
      [
        {
          name: "register",
          kind: "method",
          signature: "(agent: string): ReturnType<Context['effect']>",
          typeRefs: ["Context"],
        },
      ],
      {
        className: "Probe",
        shape: "project",
        wrappedField: "probeService",
        typeSpecifiers: new Map([
          ["Context", { specifier: "@deepseek-ai/cordis", imported: "Context" }],
        ]),
      },
    );
    expect(text).toContain(
      'abstract register(...args: Parameters<ProbeService["register"]>): ReturnType<ProbeService["register"]>;',
    );
    // 那个类型不再 import（产物的签名里已经不用它）；留着就是 no-unused-vars。
    expect(text).not.toContain("@deepseek-ai/cordis");
  });
});

describe("`@Injectable({ name })`：按**上游发布形态**决定写不写（与 host/client 分侧无关）", () => {
  test("`provide` 型 → 写 name，且**等于那个键**（不是 kebab(类名)）", () => {
    // 上游 `client/ui-layout/src/client/index.ts:196` 是 `ctx.provide('layout', …)`；装配期走
    // `faceFromStore(cordis, tokenMetaOf(token).name)`（`from-cordis.ts:716,721`）精确匹配这个名字，
    // 名字不对就取不到面。类名 `ILayout` 的 kebab（`i-layout`）在这里是**错**的。
    const text = renderContract(
      facts,
      { key: "layout", typeName: "ILayout", side: "client" },
      [{ name: "measure", kind: "method" }],
      { className: "ILayout", shape: "project", wrappedField: "layout", injectableName: "layout" },
    );
    expect(text).toContain('@Injectable({ name: "layout" })');
    expect(text).not.toContain("@Injectable()");
  });

  test("cordis `Service` 子类型 → **不写** name（装配期直接 `new upstream(...)`，不按名字取面）", () => {
    // 上游 `client/ui-renderer/src/client/registry.ts:139` 是 `class SlotRegistry extends Service`，
    // 构造里 `super(ctx, 'slots')` 自己注册；派生名（`zephyr-` + kebab）足够，写 name 反而把令牌
    // 声明成「上游别名」，与事实不符。
    const text = renderContract(
      facts,
      { key: "slots", typeName: "SlotRegistry", side: "client" },
      [{ name: "register", kind: "method" }],
      { className: "SlotRegistry", shape: "project", wrappedField: "slotRegistry" },
    );
    expect(text).toContain("@Injectable()");
    // 派生名由 `token.ts` 算，产物里不该出现任何名字。
    expect(text).not.toContain("zephyr-slot-registry");
    expect(text).not.toContain('name: "slots"');
  });
});

describe("端点面剥 `RemoteResult`（本仓端点契约回裸值）", () => {
  test("`Promise<RemoteResult<X | undefined>>` → `Promise<X | undefined>`", () => {
    // 上游产物给的是 `Promise<RemoteResult<…>>`（网关 await 之后才包），照抄就与宿主实现
    // （返回裸值）对不上 —— TS2416。口径见 `typert/params.ts` 的 `AsyncReturn`。
    expect(stripRemoteResult("(id: Id) => Promise<RemoteResult<Job | undefined>>")).toBe(
      "(id: Id) => Promise<Job | undefined>",
    );
  });

  test("嵌一层的也配对（`RemoteResult<Record<string, X>>`）", () => {
    expect(stripRemoteResult("() => Promise<RemoteResult<Record<string, Job>>>")).toBe(
      "() => Promise<Record<string, Job>>",
    );
  });

  test("`RemoteStream` / `AsyncIterable` **不动**（流式返回本来就不是它包着的）", () => {
    const signature = "() => Promise<RemoteStreamHandle>";
    expect(stripRemoteResult(signature)).toBe(signature);
    expect(stripRemoteResult("() => AsyncIterable<RemoteResult<X>>")).toBe(
      "() => AsyncIterable<X>",
    );
  });
});

describe("命名：`Context` 键 → 契约类名 / 文件名", () => {
  test("缺省是键的 PascalCase", () => {
    expect(contractClassOf("shell")).toBe("Shell");
    expect(contractClassOf("shellEnv")).toBe("ShellEnv");
    expect(contractClassOf("webTerminals")).toBe("WebTerminals");
    // 上游的键有带点的（`connection.authentication`）：只把首字母大写会得到非法标识符。
    expect(contractClassOf("connection.authentication")).toBe("ConnectionAuthentication");
  });

  test("文件名按**键**的 kebab（不是类型名），client 侧带 `.client`", () => {
    expect(
      contractFileNameOf({ key: "shellEnv", typeName: "ShellEnvRegistry", side: "host" }),
    ).toBe("shell-env.contract.ts");
    // `.client` 的判据是上游 `contextServices` 的那张表（`side`），**不是** `@Injectable()` 有没有 name：
    // 两侧现在都写 name（键就是上游注册名）。文件名用 `.client` 分开，与 `src/ui/*.endpoint.client.ts`
    // 同一个惯例。
    expect(
      contractFileNameOf({ key: "webTerminals", typeName: "ClientTerminals", side: "client" }),
    ).toBe("web-terminals.contract.client.ts");
  });
});

describe("wire 名与参数过滤", () => {
  test("lookup 参数 → `${key}Id`", () => {
    expect(wireNameOf("agent")).toBe("agentId");
    expect(wireNameOf("session")).toBe("sessionId");
    expect(wireNameOf("workspaceFileScope")).toBe("workspaceFileScopeId");
  });

  test("**`signal` 不进 `parameters`**（上游用它做取消通道，wire 上没有它的位置）", () => {
    // 直接钉 `remoteMethodsOf` 的过滤口径：从一段最小源码投影。
    const source = [
      "import { Remote } from '@x/cordis'",
      "class Probe {",
      "  @Remote",
      "  attach(agent: Agent, id: string, signal: AbortSignal): Promise<void> { throw new Error() }",
      "  @Remote",
      "  list(sessionId: string): readonly string[] { return [] }",
      "}",
    ].join(String.fromCharCode(10));
    const parsed = [{ path: "probe.ts", source, program: parseProbe(source) }];
    const methods = remoteMethodsOf(parsed, "Probe");
    expect(methods.map((method) => method.name)).toEqual(["attach", "list"]);
    // `signal` 被滤掉；`agent` 走 lookup 名。
    expect(methods[0]?.parameters).toEqual(["agentId", "id"]);
    expect(methods[1]?.parameters).toEqual(["sessionId"]);
  });

  test("普通参数原样保留", () => {
    expect(wireNameOf("id")).toBe("id");
    expect(wireNameOf("request")).toBe("request");
    expect(wireNameOf("title")).toBe("title");
  });
});
