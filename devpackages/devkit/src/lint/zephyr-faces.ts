// oxlint 插件：**面出口两条规则**（全仓 `packages/**` 生效，与域无关——它是面边界判据）。
//
// 用户口径（原文）：
//   1. 「约定出口就不要用相对路径了」→ 包内跨面引用必须走**包名出口**；
//   2. 「是必须开口，除非是那种纯实现」→ 有 `src/<面>/` 就必须开 `./<面>` 出口。
//
// 为什么是 lint 而不是 audit：两条都咬**写代码那一刻**的形态（这条 import 怎么写、这个面开没开出口），
// 写的时候红比事后扫一遍有用。规则 2 确实要读 `package.json`（lint 期同步读盘 + 按包缓存），
// 但触发点是 `src/<面>/index.ts` 这一个文件，不需要全仓索引。
//
// 判据的 home 是 `.agents/standards/HOW_TO_WRITE.md` 的「面边界」。
//
// 本文件是 `.ts`：`pnpm-workspace.yaml` 的 `nodeOptions: --import @oxc-node/core/register`
// 给所有 node 进程（含 oxlint 加载 JS 插件时起的那个）挂了 TS 转译。

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** 一条违规（oxlint 的 lint 消息面，只写用到的字段）。 */
interface Report {
  readonly node: unknown;
  readonly message: string;
}

/**
 * 面方向的邻接表（`HOW_TO_WRITE.md` 的「面边界」表，与 audit 的 `FACE_EDGES` 同源口径）。
 *
 * 为什么 lint 也要一份：audit 只判**相对路径**（`package-audit.ts` 里 `if (!spec.startsWith(".")) continue`），
 * 而「跨面引用走包名」规则一上线，每条 `../server/x.ts` 都会被推成 `@morlay/<pkg>/server`——
 * 于是那些**方向违规会从红变成看不见**。两条规则必须成对上线。
 */
const FACE_EDGES: ReadonlyMap<string, readonly string[]> = new Map([
  ["ui", ["ui", "contract", "endpoint"]],
  ["client", ["client", "contract", "endpoint"]],
  ["compat", ["compat", "contract", "endpoint"]],
  ["endpoint", ["endpoint", "contract"]],
  ["contract", ["contract"]],
  ["server", ["server", "contract", "endpoint", "root"]],
  ["root", ["root", "ui", "client", "compat", "endpoint", "contract", "server", "testing"]],
]);

/** 包内已知的面名（用于把 `@morlay/<pkg>/<段>` 的第二段认成面）。 */
const KNOWN_FACES = new Set([
  "contract",
  "endpoint",
  "server",
  "ui",
  "client",
  "compat",
  "testing",
]);

/**
 * 一条 `@morlay/<pkg>/<面>` 说明符若指向**本包自己**，取它的面名。
 *
 * 跨包说明符不归这条判据管：`HOW_TO_WRITE.md` 的面边界表只定义「**包内**四个面」之间的方向；
 * 跨包的宿主面约束是另一条（第 91-92 行的「浏览器半不引宿主包根」）。
 * @param specifier - import 说明符。
 * @param selfPackageName - 当前文件所属包的包名。
 * @returns 目标面名；不是自引或第二段不是已知面时 `undefined`。
 */
function selfFaceOf(specifier: string, selfPackageName: string): string | undefined {
  if (!specifier.startsWith(selfPackageName + "/")) return undefined;
  const rest = specifier.slice(selfPackageName.length + 1);
  const head = rest.split("/")[0] ?? "";
  return KNOWN_FACES.has(head) ? head : undefined;
}

/** oxlint 传进来的上下文（只声明用到的那几个成员）。 */
interface RuleContext {
  report(descriptor: Report): void;
  /** 当前文件路径（ESLint 插件 API 的标准成员，oxlint 兼容实现；是**绝对路径**）。 */
  readonly filename?: string;
}

/** ESTree 节点的最小面（判据不依赖完整 AST 类型）。 */
/** ESTree 节点的最小面（判据不依赖完整 AST 类型，用到哪个字段加哪个）。 */
interface Node {
  readonly type?: string;
  readonly name?: string;
  readonly value?: unknown;
  readonly source?: Node;
  /** `TSTypeAliasDeclaration.id`（类型别名的名字）。 */
  readonly id?: Node;
  /** `TSTypeAliasDeclaration.typeAnnotation`（别名指向的类型节点）。 */
  readonly typeAnnotation?: Node;
  /** `ClassDeclaration.implements`（实现子句数组）。 */
  readonly implements?: readonly Node[];
  /** `TSClassImplements.expression`（实现子句里被实现的那个名字）。 */
  readonly expression?: Node;
}

/**
 * 包内的**面**：四个有目录的共享面 + root（`src/*.ts`）。
 *
 * 与 `.agents/standards/HOW_TO_WRITE.md` 的「面边界」表同一组名字；`server` 也在这里，
 * 因为规则 2 要判「这个面开没开出口」——`server` 面同样有 `index.ts`。
 */
const FACES: readonly string[] = ["contract", "endpoint", "server", "ui", "client", "testing"];

/** `exports` 的键（可变数组，读 JSON 后逐项推入；对外仍按只读集合给）。 */

/**
 * 一个绝对路径在包内的面与包目录。
 *
 * @param filename - 绝对路径（`/…/packages/<层>/<包>/src/<面>/x.ts`）。
 * @returns `pkgDir` 是包根绝对路径，`face` 是面名（`src/*.ts` 给 `"root"`）；不在 `src/` 下时 `undefined`。
 */
function faceOf(filename: string): { readonly pkgDir: string; readonly face: string } | undefined {
  const path = filename.split("\\").join("/");
  const marker = path.lastIndexOf("/src/");
  if (marker < 0) return undefined;
  const rest = path.slice(marker + "/src/".length);
  const pkgDir = path.slice(0, marker);
  const segment = rest.includes("/") ? (rest.split("/")[0] ?? "") : "";
  if (segment === "" || !FACES.includes(segment)) return { pkgDir, face: "root" };
  return { pkgDir, face: segment };
}

/**
 * 这个绝对路径是不是**子面的出口文件**（`src/<面>/index.ts`）。
 *
 * 子面出口是「把本面的东西收拢成这个面的入口」的那一处，**跨面转出是它的职责**：
 * `src/testing/index.ts` 从 `../api-gateway` 取东西，正是「这个面有出口」的实现。
 *
 * **不含 `src/index.ts`**（那是包根 = `root` 面）：包根是门面，不是任何面的镜像。
 * 它转出**共享面**（`contract` / `endpoint`）是职责（由「目标面是共享面」那条判，不靠这里豁免），
 * 但转出**实现面**（`server` / `ui` / `client`）就是把别人的符号冒名成门面的——
 * 那正是「跨面 re-export 不许」要拦的形态，不该被这里放行。
 * @param path - 绝对路径（正斜杠）。
 * @returns 是则为 true。
 */
function isFaceBarrel(path: string): boolean {
  return FACES.some((face) => path.endsWith("/src/" + face + "/index.ts"));
}

/**
 * 这个文件在**浏览器半**里（`src/ui/**` 或 `src/client/**`）。
 * @param path - 绝对路径（正斜杠）。
 * @returns 是则为 true。
 */
function isBrowserHalf(path: string): boolean {
  return path.includes("/src/ui/") || path.includes("/src/client/");
}

/**
 * 这个包是不是 **UI 包**（包名以 `-ui` 结尾，如 `@morlay/zephyr-ui`）。
 *
 * UI 包的包根就是它的浏览器入口：包根转出 `src/ui` 是出口职责，不是「把宿主实现冒名成门面」——
 * 那条判据防的是宿主依赖被浏览器半顺着包根拖进 bundle，而 `-ui` 包没有宿主面。
 * @param pkgDir - 包根绝对路径。
 * @returns 是则为 true。
 */
function isUiPackage(pkgDir: string): boolean {
  return packageNameOf(pkgDir).endsWith("-ui");
}
/**
 * 这个文件在**测试装配面**里（`src/testing/**`）。
 *
 * 那个面的职能就是「装整个应用」：`full-app.ts` 起整份 provider 清单、`mock-host.ts` 拼宿主面、
 * `local-transport.ts` 换传输——它必须够到各面的实现，跨面是它的本职。
 * 这与 `package-audit.ts` 的 `isSubentryDisciplineExempt` 同一口径（那里也豁免 `src/testing/**`），
 * 也与 `.agents/standards/HOW_TO_WRITE.md` 的「测试装整个应用是正当的」一致。
 * @param path - 绝对路径（正斜杠）。
 * @returns 是则为 true。
 */
function isTestingFace(path: string): boolean {
  return path.includes("/src/testing/");
}

/**
 * 一个相对说明符解析后落在哪个面（`undefined` = 不在任何面目录里，即落回 root 或同级文件）。
 * @param filename - 当前文件的绝对路径。
 * @param specifier - 说明符（相对路径）。
 * @returns 解析后的面名；落点不在面目录时 `"root"`。
 */
function resolvedFaceOf(filename: string, specifier: string): string {
  const target = resolve(dirname(filename), specifier).split("\\").join("/");
  const marker = target.lastIndexOf("/src/");
  if (marker < 0) return "root";
  const rest = target.slice(marker + "/src/".length);
  const segment = rest.split("/")[0] ?? "";
  return FACES.includes(segment) ? segment : "root";
}

/**
 * 包目录 → 包名（`packages/agent/dsh-command` → `@morlay/dsh-command`）。
 *
 * 本仓约定「目录名 = 包名去 scope」（`just audit` 的「目录名 = 包名去 scope」守着它），
 * 所以不需要读 `package.json` 就能给出报错文案里的那个名字。
 * @param pkgDir - 包根绝对路径。
 * @returns 包名。
 */
function packageNameOf(pkgDir: string): string {
  const normalized = pkgDir.split("\\").join("/");
  return "@morlay/" + normalized.slice(normalized.lastIndexOf("/") + 1);
}

/** 示例目录的路径标记：示例就近放在 `src/.../__examples__/` 下（与 `__tests__` 同档的非生产目录）。 */
const EXAMPLES_MARKER = "/__examples__/";

/**
 * 这个路径所在的包根（`/…/packages/<层>/<包>/src/…` → `/…/packages/<层>/<包>`）。
 * @param path - 绝对路径（正斜杠）。
 * @returns 包根；不在 `packages/` 下时 `undefined`。
 */
function packageDirOfPath(path: string): string | undefined {
  const marker = "/packages/";
  const at = path.lastIndexOf(marker);
  if (at < 0) return undefined;
  const parts = path.slice(at + marker.length).split("/");
  if (parts.length < 3) return undefined;
  return path.slice(0, at + marker.length) + (parts[0] ?? "") + "/" + (parts[1] ?? "");
}

/**
 * 该包的 `exports` 里有哪些子面键（读一次缓存住：lint 会对每个文件建一次规则实例）。
 * @param pkgDir - 包根绝对路径。
 * @returns `exports` 的键集合；读不到时给空集。
 */
const exportKeysCache = new Map<string, ReadonlySet<string>>();
function exportKeysOf(pkgDir: string): ReadonlySet<string> {
  const cached = exportKeysCache.get(pkgDir);
  if (cached !== undefined) return cached;
  const manifestPath = join(pkgDir, "package.json");
  // **同步读盘是必须的**：oxlint 的规则 `create` / visitor 是同步接口，没有 async 通道；
  // 而这条判据的证据（这个面开没开出口）只在 `package.json` 里。按包缓存一次，
  // 每个包只在第一次触发时读一次盘。
  // oxlint-disable-next-line node/no-sync -- 规则接口同步，见上
  const text = existsSync(manifestPath) ? readFileSync(manifestPath, "utf8") : "{}";
  const keys: string[] = [];
  try {
    const parsed: unknown = JSON.parse(text);
    const exportsField =
      typeof parsed === "object" && parsed !== null && "exports" in parsed
        ? (parsed as { exports?: unknown }).exports
        : undefined;
    if (typeof exportsField === "object" && exportsField !== null) {
      for (const key of Object.keys(exportsField)) keys.push(key);
    }
  } catch {
    // `package.json` 解析不了不是这条规则的职责：别的判据会报。这里按「没有出口」处理，
    // 让红项落在「缺出口」上——那是本条要人做的事。
  }
  const set: ReadonlySet<string> = new Set(keys);
  exportKeysCache.set(pkgDir, set);
  return set;
}

/** 已读过的文件 → 它从 `@deepseek-ai/*` 引进来的本地名（同一文件只读一次盘）。 */
const upstreamLocalsCache = new Map<string, ReadonlySet<string>>();

/**
 * 这个文件从 `@deepseek-ai/*` 引进来的**本地名**（`import { A as B }` 记 B）。
 *
 * 为什么读原文而不走 AST 收集：一条规则实例一次 `create`，而 `implements` 子句要判的那个名字
 * 在文件**开头**的 import 里；为它攒一遍子树的 visitor 反而更绕。这里只认 `import … from "@deepseek-ai/…"`
 * 这一种形状（契约面引上游只有这一种写法），`import type` 同样算。
 * @param filename - 当前文件的绝对路径。
 * @returns 上游本地名集合；文件读不到时给空集。
 */
function upstreamLocalsOf(filename: string): ReadonlySet<string> {
  const cached = upstreamLocalsCache.get(filename);
  if (cached !== undefined) return cached;
  // oxlint-disable-next-line node/no-sync -- 规则接口同步，见 exportKeysOf 的同一条注
  const text = existsSync(filename) ? readFileSync(filename, "utf8") : "";
  const locals = new Set<string>();
  for (const match of text.matchAll(
    /^\s*import\s+(?:type\s+)?([\s\S]*?)\s+from\s+["']@deepseek-ai\/[^"']+["']/gmu,
  )) {
    for (const name of (match[1] ?? "").matchAll(
      /\b([A-Za-z_$][\w$]*)\b(?:\s+as\s+([A-Za-z_$][\w$]*))?/gu,
    )) {
      locals.add(name[2] ?? name[1] ?? "");
    }
  }
  locals.delete("");
  const set: ReadonlySet<string> = locals;
  upstreamLocalsCache.set(filename, set);
  return set;
}

/** 插件对象。 */
export default {
  meta: { name: "zephyr-faces" },
  rules: {
    // ── 示例（`__examples__`）不得用相对路径跨目录引用 ──────────────────────────────────────────
    //
    // `__examples__` 与 `__tests__` 同档（非生产目录，不发布）：但示例是**给 gallery / 陈列用的展示组件**，
    // 引用生产代码要走包名出口（`@morlay/<包>`），与「包内跨面引用走包名出口」同一条口径——
    // 相对路径一穿出 `__examples__` 目录就与生产源码的目录结构耦死，搬一个组件目录示例全红。
    // 同一个 `__examples__` 目录内的相对引用（`./shared`）放行：示例之间共用的小件就近放。
    "examples-need-package-name": {
      meta: {
        type: "problem",
        docs: {
          description: "示例（__examples__）跨目录引用走包名出口（同目录内 ./x 放行）",
        },
      },
      create(context: RuleContext) {
        const check = (node: Node): void => {
          if (typeof context.filename !== "string") return;
          const path = context.filename.split("\\").join("/");
          const at = path.lastIndexOf(EXAMPLES_MARKER);
          if (at < 0) return;
          const specifier = typeof node.source?.value === "string" ? node.source.value : "";
          if (!specifier.startsWith("./") && !specifier.startsWith("../")) return;
          const examplesRoot = path.slice(0, at + EXAMPLES_MARKER.length);
          const target = resolve(dirname(path), specifier).split("\\").join("/");
          // 同一个 `__examples__` 目录之内（含它的子目录）→ 绿。
          if (target.startsWith(examplesRoot)) return;
          const pkgDir = packageDirOfPath(target);
          const name = pkgDir === undefined ? "包名出口（@morlay/<包>）" : packageNameOf(pkgDir);
          context.report({
            node,
            message:
              '示例（`__examples__`）不是生产代码，跨目录引用走包名出口：改 import "' +
              name +
              '"——相对路径 "' +
              specifier +
              '" 从 ' +
              examplesRoot +
              " 穿到 " +
              target +
              "（同一个 `__examples__` 目录内可用 `./x`）。",
          });
        };
        return {
          ImportDeclaration: check,
          ExportNamedDeclaration: check,
          ExportAllDeclaration: check,
        };
      },
    },
    "cross-face-needs-package-name": {
      meta: {
        type: "problem",
        docs: {
          description: "包内跨面引用必须走包名出口（相对路径穿面会让面边界无法判）",
        },
      },
      create(context: RuleContext) {
        const check = (node: Node): void => {
          if (typeof context.filename !== "string") return;
          const specifier = typeof node.source?.value === "string" ? node.source.value : "";
          // 只看相对路径：包名说明符本来就是我们要的形态。
          if (!specifier.startsWith("./") && !specifier.startsWith("../")) return;
          // **出口文件豁免**：面自己的 `index.ts` 跨面转出正是「面有出口」的实现，见 `isFaceBarrel`。
          if (isFaceBarrel(context.filename.split("\\").join("/"))) return;
          // 测试装配面：装整个应用是它的本职，跨面放行（与 `package-audit.ts` 同一口径）。
          if (isTestingFace(context.filename.split("\\").join("/"))) return;
          const here = faceOf(context.filename);
          if (here === undefined) return;
          const there = resolvedFaceOf(context.filename, specifier);
          // 同面（含 root→root 的根级文件互引）→ 绿。
          if (here.face === there) return;
          // root 面引另一个面的**根级文件**（`src/x.service.ts` → `./y.service.ts`）也绿：那是同面。
          // 目标面的**正确说明符**：`root` 是包根出口 `.`，其余是 `@morlay/<pkg>/<面>`。
          // 写成 `@morlay/<pkg>/root` 会引到一个不存在的出口（实测：按那条建议改完 TS2305 一片）。
          const target =
            there === "root"
              ? packageNameOf(here.pkgDir)
              : packageNameOf(here.pkgDir) + "/" + there;
          context.report({
            node,
            message:
              '跨面引用走包名出口：改 import "' +
              target +
              '"——相对路径 "' +
              specifier +
              '" 从 ' +
              (here.face === "root" ? "包根" : "`src/" + here.face + "/`") +
              " 穿到 `src/" +
              (there === "root" ? "" : there + "/") +
              "`，会让面边界无法判（`root→ui` 与 `root→contract` 在文本上无从区分）。",
          });
        };
        // **只判 `import`**：跨面 re-export 是另一条（`cross-face-reexport`），
        // 它的正确处置是「删掉」，不是「改走包名」——两条的文案必须不同，
        // 否则会把人引向错误方向（对着一个该删的转出，教他改成包名出口）。
        return { ImportDeclaration: check };
      },
    },
    // ── 跨面 re-export：一律不许（目标面是共享面时除外） ──────────────────────────────────────────────
    "cross-face-reexport": {
      meta: {
        type: "problem",
        docs: {
          description:
            "跨面 re-export 不许（目标面是共享面 contract / endpoint 时除外）：它把别的面的符号冒名成本面的",
        },
      },
      create(context: RuleContext) {
        const check = (node: Node): void => {
          if (typeof context.filename !== "string") return;
          const path = context.filename.split("\\").join("/");
          // **子面出口豁免**：`src/<面>/index.ts` 收拢本面是职责。
          // `src/index.ts`（包根）**不豁免**——见 `isFaceBarrel` 的说明。
          if (isFaceBarrel(path)) return;
          if (isTestingFace(path)) return;
          const here = faceOf(context.filename);
          if (here === undefined) return;
          const specifier = typeof node.source?.value === "string" ? node.source.value : "";
          if (specifier === "") return;
          const there = resolvedFaceOf(context.filename, specifier);
          // 同面（含 root→root）→ 绿。
          if (here.face === there) return;
          // UI 包（包名以 `-ui` 结尾）的包根转出自己的 `src/ui`：包根本来就是浏览器入口。
          if (here.face === "root" && there === "ui" && isUiPackage(here.pkgDir)) return;
          context.report({
            node,
            message:
              '跨面 re-export 不许：删掉这个转出（"' +
              specifier +
              '"）。' +
              (here.face === "root"
                ? "\n  包根同时转出本包的**服务实现与装配函数**，那些都拖宿主依赖。" +
                  "\n  浏览器半要取契约/端点类型时只能走 `./contract` / `./endpoint` 出口；" +
                  "\n  **包根也转 contract 的话，浏览器半引一次包根就把宿主实现带进前端 bundle。**" +
                  "（`dsh-permission/src/index.ts` 的注释自己写着这件事，但第一行仍在转——这就是历史遗留形态。）"
                : "\n  它把 " +
                  (there === "root" ? "包根" : "`src/" + there + "/`") +
                  " 的符号冒名成 `src/" +
                  here.face +
                  "/` 的东西——读的人以为它住在这里。") +
              "\n  要用那个符号就 `import`，不要转出。",
          });
        };
        return {
          ExportNamedDeclaration: check,
          ExportAllDeclaration: check,
        };
      },
    },
    // ── 浏览器半不许引本包根（前端 bundle 污染的**直接**防线） ─────────────────────────
    "browser-no-own-root": {
      meta: {
        type: "problem",
        docs: {
          description:
            "`src/ui/**` 与 `src/client/**` 不许引本包根：包根转出宿主服务实现，引一次就把它带进前端 bundle",
        },
      },
      create(context: RuleContext) {
        const check = (node: Node): void => {
          if (typeof context.filename !== "string") return;
          const path = context.filename.split("\\").join("/");
          if (!isBrowserHalf(path)) return;
          if (isTestingFace(path)) return;
          const here = faceOf(context.filename);
          if (here === undefined) return;
          const specifier = typeof node.source?.value === "string" ? node.source.value : "";
          const ownPackage = packageNameOf(here.pkgDir);
          // **只判本包根**（不带面后缀）：跨包的宿主面约束是另一条判据。
          if (specifier !== ownPackage) return;
          context.report({
            node,
            message:
              '浏览器半不许引本包根（"' +
              specifier +
              '"）：包根同时转出本包的**服务实现与装配函数**，那些都拖宿主依赖——' +
              "\n  引一次包根，宿主实现就跟着进前端 bundle。" +
              '\n  要契约/端点类型就走出口："' +
              ownPackage +
              '/contract" 或 "' +
              ownPackage +
              '/endpoint"。' +
              "\n  （这条比「包根不许转面」更直接命中危害：即使包根还转着，只要浏览器半不引它，就不会带进去。）",
          });
        };
        return { ImportDeclaration: check };
      },
    },
    "face-needs-export": {
      meta: {
        type: "problem",
        docs: {
          description: "`src/<面>/index.ts` 存在就必须开 `./<面>` 出口（纯实现面除外）",
        },
      },
      create(context: RuleContext) {
        return {
          Program(node: Node): void {
            if (typeof context.filename !== "string") return;
            const path = context.filename.split("\\").join("/");
            // **只在 `src/<面>/index.ts` 上触发**：那是「这个面有入口」的唯一证据点，
            // 一个面报一次、报在缺出口的那个文件上，不会被同包的每个文件重复报。
            if (!/\/src\/[a-z]+\/index\.ts$/u.test(path)) return;
            const here = faceOf(context.filename);
            if (here === undefined || here.face === "root") return;
            const keys = exportKeysOf(here.pkgDir);
            if (keys.has("./" + here.face)) return;
            context.report({
              node,
              message:
                "`src/" +
                here.face +
                "/` 存在但没开 `./" +
                here.face +
                '` 出口：加 "' +
                here.face +
                '": "./src/' +
                here.face +
                '/index.ts" 到 `package.json` 的 `exports`（再由 `just build` 写回发布态）。' +
                "纯实现面（包内外都没有跨面消费者）可以不开，但要说明理由。",
            });
          },
        };
      },
    },
    // ── 面方向：自引的包名说明符也要判 ────────────────────────────────────────────────────────────────
    "cross-face-direction": {
      meta: {
        type: "problem",
        docs: {
          description: "面方向按 HOW_TO_WRITE.md 的表判；`@morlay/<本包>/<面>` 与相对路径同权",
        },
      },
      create(context: RuleContext) {
        const check = (node: Node): void => {
          if (typeof context.filename !== "string") return;
          const here = faceOf(context.filename);
          if (here === undefined) return;
          const specifier = typeof node.source?.value === "string" ? node.source.value : "";
          if (specifier === "") return;
          // 只判**自引**：跨包的宿主面约束是另一条（浏览器半不引宿主包根），不在这里重复。
          const to = selfFaceOf(specifier, packageNameOf(here.pkgDir));
          if (to === undefined) return;
          const allowed = FACE_EDGES.get(here.face);
          if (allowed === undefined || allowed.includes(to)) return;
          context.report({
            node,
            message:
              "面方向错：" +
              (here.face === "root" ? "包根" : "`src/" + here.face + "/`") +
              " 不许引 `" +
              to +
              "`（" +
              specifier +
              "）。" +
              "面之间的方向在 `.agents/standards/HOW_TO_WRITE.md` 的「面边界」表上——" +
              "走包名说明符不改变这个方向：它只是换了写法，跨的还是同一道边界。",
          });
        };
        // **只判 `import`**：re-export 的方向不做判据——它压根不许存在（`cross-face-reexport`）。
        return { ImportDeclaration: check };
      },
    },
    // ── 契约面：不许手写 wire 方法名清单 ──────────────────────────────────────────────────────────────
    "handwritten-remote-methods": {
      meta: {
        type: "problem",
        docs: {
          description:
            '`export type XxxRemoteMethods = "a" | "b"` 是手抄：改用 `keyof <契约>`，方法集由运行期判据对上游产物',
        },
      },
      create(context: RuleContext) {
        return {
          TSTypeAliasDeclaration(node: Node): void {
            if (typeof context.filename !== "string") return;
            const path = context.filename.split("\\").join("/");
            if (!/\/src\/endpoint\//u.test(path)) return;
            const name = typeof node.id?.name === "string" ? node.id.name : "";
            if (!name.endsWith("RemoteMethods")) return;
            // 只看**字面量联合**：`keyof X` / 引用别的别名都不算手抄。
            if (node.typeAnnotation?.type !== "TSUnionType") return;
            context.report({
              node,
              message:
                "`" +
                name +
                "` 是手写的 wire 方法名清单：上游给这一组加一个 `@Remote` 方法时它不会红，" +
                "等于白写。改成 `Pick<…, keyof <契约类>>`（方法集自动跟随契约），并让运行期判据" +
                "（各承载者包的 `src/__tests__/remote-contract-methods.spec.ts`）对上游产物做双向比对。",
            });
          },
        };
      },
    },
    // ── 契约面：不许 `implements` 上游接口 ────────────────────────────────────────────────────────────
    //
    // **本轮基线之后的判据**：契约面上的投影面**一律是生成物**（`src/contract/*.contract.ts`，带
    // `@generated` 头注），生成器逐成员 `abstract` 投影、从不 `implements`；手写只允许出现在实现上。
    // 两处都没有 `implements <上游>` 的位置：
    //
    //   - 生成物里它是多余的（成员已经是投影出来的）；
    //   - 手写面里它是**不够的**：`implements` 单向（只查「我们有没有上游要求的成员」），方向②
    //     「我们多了一个成员」它看不见——那个成员在 dsh 形态下是 `undefined`，类型上却一声不响。
    //
    // 所以规则收窄到**只咬上游接口**：`implements <本仓自己的面>`（`_internal/` 里那些本层扩展面，
    // 例如 `SidebarRightRow implements SidebarRightSurfaces`）是正常写法，不该被这条挡。
    // 判据的 home 见 `packages/zephyr/AGENTS.md` 红线④。
    "no-implements-upstream": {
      meta: {
        type: "problem",
        docs: {
          description:
            "契约面不许 `implements <上游接口>`：投影面是生成物（从不 implements）；手写面进 `_internal/` 记债 + 双向守卫",
        },
      },
      create(context: RuleContext) {
        return {
          // `abstract class X implements Y` / `class X implements Y`
          ClassDeclaration(node: Node): void {
            if (typeof context.filename !== "string") return;
            const path = context.filename.split("\\").join("/");
            if (!/\/src\/contract\//u.test(path)) return;
            const implemented = node.implements;
            if (!Array.isArray(implemented) || implemented.length === 0) return;
            const upstream = upstreamLocalsOf(context.filename);
            const hit = implemented.some((clause) => {
              const expression = clause.expression;
              return expression?.type === "Identifier" && typeof expression.name === "string"
                ? upstream.has(expression.name)
                : false;
            });
            if (!hit) return;
            context.report({
              node,
              message:
                "`implements <上游接口>` 两头都不是这一层该有的写法：生成物里它是多余的（成员已经投影出来了），" +
                "手写面里它是**单向**的（只查「我们有没有上游要求的成员」，看不见「我们多了一个」——" +
                "多出来的那个在 dsh 形态下是 `undefined`，类型上看不出来）。" +
                "投影面交给 `@local/contract-generator`（`domains.ts` 加 owner、读不到声明就补 facts/project）；" +
                "生成器还读不到的写 `契约归属：待生成 —— <缺哪条事实>`；上游没有这个面才允许手写，并写 `契约归属：本仓自造`。",
            });
          },
        };
      },
    },
  },
};
