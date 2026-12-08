// **本包契约 vs 本包上游**：本包每个 `@RemoteGroup({ name })` 契约的方法集，必须与上游同名组的 `@Remote`
// 方法集**逐字相等**（本包：`sessionAdmin`）。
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
// **本组没有上游产物**：`loadTypertRemote: async () => remoteDescriptorsOf(SessionAdminEndpoint)` 从契约类**自己**
// 编 descriptor（`src/endpoint/session-admin.endpoint.ts:194`），wire 面就是契约面本身。所以「上游有 / 我们没有」
// 两条无从谈起（判据里 `upstreamProducts` 为空就走那一支），剩下「宿主行没 override」与「判据没失效」两条——
// 后者要求本包每个组都**确实**自派发，否则就是漏写了上游清单。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditOf,
  describe,
  expect,
  livenessViolationsOf,
  test,
  unimplementedHostMethodsOf,
  unmatchedGroupsOf,
} from "@morlay/zephyr/testing";

/** 本包根（**绝对路径**：`isolate: false` 时别的 spec 可能改过 cwd，相对路径会扫空）。 */
const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * 本包的组**没有上游产物**：`loadTypertRemote` 从契约类自己编 descriptor，wire 面就是契约面本身。
 *
 * 传空数组，而不是随便找一份上游产物来比：那种「比一份不相干的产物」会以假绿收场。
 */
const UPSTREAM_PRODUCTS: readonly string[] = [];

/** 本包的一次扫描（同一个文件里的用例共用：`test` 在同一个文件里串行跑，只求值一次）。 */
const audit = auditOf({ packageRoot: PACKAGE_ROOT, upstreamProducts: UPSTREAM_PRODUCTS });

describe("投影契约的 `@Remote` 方法集与上游逐字相等（双向）", () => {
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
