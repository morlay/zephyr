// **本包契约 vs 本包上游**：本包每个 `@RemoteGroup({ name })` 契约的方法集，必须与上游同名组的 `@Remote`
// 方法集**逐字相等**（本包：`fileReferences` / `sessionReferenceResolver` / `sessionStatus` / `sidechat` /
// `toolResults`）。
//
// 基准是**上游 codegen 产物**（`<上游包>/lib/typert.remote-client.ts` 的 `TYPERT_REMOTE.descriptors`），不是类型：
// `@Remote` 是运行期标记（`mark()` 往原型上写 `remote-methods`，见
// `vendor/deepseek-harness/packages/typert/protocol/src/index.ts:493`），它**不进类型**。`AssertCoveredStrict` /
// `AssertWireFace` 拿到的上游面是 class 成员：漏一个方法，那一条在类型上只是「我们没列出来的成员」，
// 只要守卫那一侧是 `Pick<Wire, 我们手写的名单>` 就永远绿；而 cordis `Service` 的 index signature 会让
// `Uncovered<Wire, Contract>` 退化成 `string`，同样看不见。论证与三条判据的措辞在
// `packages/zephyr/zephyr/src/testing/remote-contract-methods.ts`；决定见
// `packages/zephyr/.agents/adrs/20261208-契约方法集判本包契约对本包上游产物.md`。
//
// **本包只判本包**：只读本包 `src/**` 与下面列出的那几份上游产物，**不扫 `packages/**`**——别的包的契约
// 与上游对不上，由那个包自己红（`devpackages/devkit/.agents/adrs/20261202-跨包判据归audit不归包内用例.md`）。
//
// 五份产物逐一对应本包五个端点契约的真源（`src/endpoint/*.ts` 的 `@generated … from` 那一行）：
// `toolResults` ← `client/ui-trajectory`、`sessionStatus` ← `client/ui-session-status`、
// `sessionReferenceResolver` ← `context/session-reference`、`sidechat` ← `experimental/client-ui-sidechat`、
// `fileReferences` ← `context/file-reference`
// （上游 0.2.3 把 `fileReferences` 从 `api/session-controller` 挪到了 file-reference 包）。
// 漏列一份，那一组就会两边都空、双向比对假绿。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditOf,
  describe,
  expect,
  extraMethodsOf,
  livenessViolationsOf,
  missingMethodsOf,
  test,
  unimplementedHostMethodsOf,
  unmatchedGroupsOf,
} from "@morlay/zephyr/testing";

/** 本包根（**绝对路径**：`isolate: false` 时别的 spec 可能改过 cwd，相对路径会扫空）。 */
const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** 上游源码树（`vendor/` 里那份只读副本）的根（绝对路径）。 */
const VENDOR = join(PACKAGE_ROOT, "..", "..", "..", "vendor", "deepseek-harness", "packages");

/**
 * 一份上游 remote 产物：上游 codegen 出来的 wire 面，就是网关认的那张表。
 * @param dir - 上游包在 `vendor/deepseek-harness/packages` 下的目录。
 * @returns 产物文件的绝对路径。
 */
function productOf(dir: string): string {
  return join(VENDOR, dir, "lib", "typert.remote-client.ts");
}

/** 本包上游的 remote 产物（比对基准）：只列**本包**承载的那几份。 */
const UPSTREAM_PRODUCTS = [
  productOf("client/ui-trajectory"), // `toolResults` 组（`@deepseek-ai/dsh-client-ui-trajectory`）
  productOf("client/ui-session-status"), // `sessionStatus` 组（`@deepseek-ai/dsh-client-ui-session-status`）
  productOf("context/session-reference"), // `sessionReferenceResolver` 组（`@deepseek-ai/dsh-session-reference`）
  productOf("context/file-reference"), // `fileReferences` 组（`@deepseek-ai/dsh-file-reference`）
  productOf("experimental/client-ui-sidechat"), // `sidechat` 组（`@deepseek-ai/dsh-client-ui-sidechat` 的宿主半）
];

/** 本包的一次扫描（同一个文件里的用例共用：`test` 在同一个文件里串行跑，只求值一次）。 */
const audit = auditOf({ packageRoot: PACKAGE_ROOT, upstreamProducts: UPSTREAM_PRODUCTS });

describe("投影契约的 `@Remote` 方法集与上游逐字相等（双向）", () => {
  test("上游有、我们没有：浏览器调它必然 404（`subagents/selectModelByUser` 的形态）", async () => {
    // 这些组的契约少了上游的 `@Remote` 方法（前端调它们就是 404）。
    expect(missingMethodsOf(await audit())).toEqual([]);
  });
  test("我们有、上游没有：那不是投影，是往投影契约上加了方法（框架层红线④）", async () => {
    // 这些组的契约声明了上游没有的方法（dsh 形态下读到的是 `undefined`）。
    expect(extraMethodsOf(await audit())).toEqual([]);
  });
  test("本包的每个组都对得上上游（或它就是自己编 descriptor 的那一份）：组名写错 / 上游清单漏了会假绿", async () => {
    // 这些组在上游产物里一个都对不上（把比较对象写丢了，双向比对就变成假绿）。
    expect(unmatchedGroupsOf(await audit())).toEqual([]);
  });
  test("契约有、宿主行没 override：前端调到它拿到的是契约类的「未实现」异常（500，不是 404 但同样不可用）", async () => {
    // 这些宿主行没有实现契约声明的方法（调到就是 500）。
    expect(unimplementedHostMethodsOf(await audit())).toEqual([]);
  });
  test("判据没失效：扫到了契约组与上游产物，且确实比上了（不是两边都空）", async () => {
    expect(livenessViolationsOf(await audit())).toEqual([]);
  });
});
