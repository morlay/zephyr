// **投影契约的 `@Remote` 双向判据的机制面**：一个 `@RemoteGroup({ name })` 契约的方法集，必须与本包上游
// 同名组的 `@Remote` 方法集**逐字相等**。
//
// 为什么这条必须在**用例里**、而不是编译期：`@Remote` 是**运行期**标记（`mark()` 往原型上写
// `@deepseek-ai/dsh-typert-protocol/remote-methods`，见 `vendor/.../typert/protocol/src/index.ts:493`），
// 它**不进类型**。类型层的 `AssertCoveredStrict` / `AssertWireFace` 拿到的上游面是 `SubagentRuntime`
// 这个 class 的成员——漏了 `selectModelByUser` 时，那一条在类型上只是一个「我们没列出来的成员」，
// 只要守卫那一侧是 `Pick<Wire, 我们手写的名单>` 就永远绿。实测过：把 `Uncovered<Wire, Contract>`
// 打出来，cordis `Service` 的 index signature 会让它退化成 `string`，同样看不见。
//
// 所以判据的基准是**上游 codegen 产物**（`<包>/lib/typert.remote-client.ts` 的 `TYPERT_REMOTE.descriptors`），
// 不是类型：上游多一个 `@Remote`，那份产物就多一条 descriptor，于是这里红。
//
// 咬住的真实缺陷：上游 `subagents` 有三个 `@Remote`（`prompt` / `interruptByUser` / `selectModelByUser`），
// 我们的契约只有两个，浏览器调 `subagents/selectModelByUser` 直接 404，而编译期一声不响。
//
// **判据的主体是「本包端点契约 vs 本包上游产物」**，两边都在本包可及范围，所以判据挂在**承载者包自己的**
// spec 上（`src/__tests__/remote-contract-methods.spec.ts`）：它只读 `<packageRoot>/src/**` 与它自己列出
// 的那几份上游产物，**不扫 `packages/**`**。一个包的契约与上游对不上，由那个包自己红——别的包不该替它
// 承担状态，也不该因为它的改动而红。
//
// 这个文件只放**机制**（扫一遍、算差集），不放 `describe` / `test` / `expect`：判据的措辞与断言在各包的
// spec 里。它是被 17 个包引用的库，vitest 那组规则（`valid-title` / `expect-expect` / `no-conditional-expect`）
// 也是照着「这是用例」写的，把断言留在库里两边都别扭。
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { classAfter, remoteGroupDeclarationsOf } from "./remote-group-source.ts";
/** 扫描时整棵不进的目录：产物与测试自己（`__tests__` 里的 `@RemoteGroup({ name: "probe" })` 是造出来的组）。 */
const SKIPPED_DIRS = new Set(["node_modules", "dist", "target", "__tests__"]);

/** 读文件的并发上限（串行读上千个文件会把这条判据拖出 `testTimeout`）。 */
const READ_CONCURRENCY = 32;

/** 一条判据的作用域：**一个承载者包**，与它自己那几个上游产物。 */
export interface RemoteContractScope {
  /** 本包根目录（**绝对路径**：`isolate: false` 时别的 spec 可能改过 cwd）。 */
  readonly packageRoot: string;
  /**
   * 本包上游的 remote 产物（**绝对路径**，即 `<上游包>/lib/typert.remote-client.ts`）。
   *
   * 空数组 = 本包的组**没有上游**：`loadTypertRemote` 自己从契约编 descriptor（`remoteDescriptorsOf`），
   * wire 面就是契约面本身。那时「上游有 / 我们没有」两条无从谈起，只剩宿主行与「判据没失效」两条。
   */
  readonly upstreamProducts: readonly string[];
}

/** 一处 `@RemoteGroup({ name })` 契约：组名、声明的方法、文件（排错用）。 */
interface ContractGroup {
  /** wire 组名（`@RemoteGroup` 的实参）。 */
  readonly group: string;
  /** 声明它的**类名**（宿主行用 `extends <类名>` 指过来）。 */
  readonly declaredBy: string;
  /** 该契约声明的 `@RemoteMethod` 方法名（声明顺序）。 */
  readonly methods: readonly string[];
  /**
   * 这一处的 `loadTypertRemote` 是不是**自己派发**（`remoteDescriptorsOf(<本类>)`）。
   *
   * 自派发的组没有上游产物可比：descriptor 就从契约类本身编出来。判据要能区分「没有上游」与
   * 「上游清单漏写了这个组」——两者的处置完全不同（前者正常，后者是把比较对象写丢了）。
   */
  readonly selfDescribed: boolean;
  /** 声明它的文件（相对本包根）。 */
  readonly file: string;
}

/**
 * 递归列 `.ts`（剪掉 {@link SKIPPED_DIRS}）。
 * @param dir - 目录绝对路径。
 * @returns 文件的绝对路径。
 */
async function sourceFilesOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map(async (entry) => {
      if (SKIPPED_DIRS.has(entry.name)) return [];
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return await sourceFilesOf(path);
      return entry.name.endsWith(".ts") ? [path] : [];
    }),
  );
  return nested.flat();
}

/**
 * 按上限并发地跑 `fn`（保序）。
 * @param items - 待处理的项。
 * @param limit - 同时在跑的上限。
 * @param fn - 每一项的处理。
 * @returns 与 `items` 同序的结果。
 */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        const item = items[index];
        if (item === undefined) continue;
        results[index] = await fn(item);
      }
    }),
  );
  return results;
}

/** `loadTypertRemote` 自己从契约编 descriptor（`remoteDescriptorsOf(<契约类>)`）的写法。 */
const SELF_DESCRIBED =
  /loadTypertRemote\s*:\s*(?:async\s*)?\(\s*\)\s*=>\s*remoteDescriptorsOf\s*\(/u;

/**
 * 一份源文件里每一处 `@RemoteGroup({ name })` 声明各自声明的 `@RemoteMethod` 方法。
 *
 * 每个**带名字**的类各算一处：实现类照约定写无名的 `@RemoteGroup()`，但历史上有的实现类把组名又写
 * 了一遍（`credentials` / `llm`）——那不影响 wire 面（`remoteMethodsOf` 沿原型链收集，两份都算），
 * 所以这里**不做归并也不丢**，交给调用方按组名合并。
 * @param source - 文件内容。
 * @param file - 相对本包根的文件路径。
 * @returns 文件里每一处带名字的声明。
 */
function contractGroupsOf(source: string, file: string): ContractGroup[] {
  // 声明与组名从**参数体**取（见 `remote-group-source.ts`）：装饰器多字段 / 换行写都不影响。
  // 上一轮 13 个契约全部扫不到，就是因为契约上多了 `TypertRemote` / `loadTypertRemote`。
  const declarations = remoteGroupDeclarationsOf(source);
  const found: ContractGroup[] = [];
  for (const [index, declared] of declarations.entries()) {
    const group = declared.name;
    if (group === undefined) continue;
    const declaredBy = /class\s+(\w+)/u.exec(source.slice(declared.end))?.[1] ?? "";
    // 这一处声明的作用范围到下一处为止（同一个文件里可能有多个组）。
    const nextIndex = declarations[index + 1]?.index ?? source.length;
    const body = source.slice(declared.index, nextIndex);
    const methods = [
      ...body.matchAll(
        /@RemoteMethod\([^)]*\)\s*(?:export\s+)?(?:async\s+)?(?:\*\s*)?(?:override\s+)?(\w+)\s*[<(]/gu,
      ),
    ].map((match) => match[1] ?? "");
    found.push({
      group,
      declaredBy,
      methods: methods.filter((name) => name !== ""),
      selfDescribed: SELF_DESCRIBED.test(declared.body),
      file,
    });
  }
  return found;
}

/** 一处宿主实现：`@RemoteGroup()`（无名）的类，与它 `override` 的方法。 */
interface HostRow {
  /** 实现类名。 */
  readonly row: string;
  /** 它继承的契约类名（决定它属于哪一组）。 */
  readonly contract: string;
  /** 它 `override` 的方法名。 */
  readonly overrides: readonly string[];
  /**
   * 这一行是不是**适配行**（`extends fromCordis(契约, 上游类)`）。
   *
   * 适配行的实现**就是上游实例**（`mount()` 返回的那个对象），契约的方法由上游类提供，
   * 本行不需要也不该写 `override`——`fromCordis` 的契约面绑的就是它。所以「契约有、宿主行没
   * override」这条判据对适配行不成立。
   */
  readonly adapted: boolean;
  /** 文件（相对本包根）。 */
  readonly file: string;
}

/**
 * 一份源文件里声明的宿主实现类：`@RemoteGroup()`（**无名**，组名从契约继承）加 `extends <契约>`。
 *
 * 只看 `override` 方法：宿主行**不必**实现契约的每个方法——契约类的默认实现会抛「未实现」，
 * 而它一旦被前端调到就是 500。所以「谁没被 override」本身不是缺陷；这里收集它，是为了让
 * 「契约有、宿主行没实现」这件事**可见**（第三条判据）：404 是缺方法，500 是没实现，两者都要拦。
 * @param source - 文件内容。
 * @param file - 相对本包根的文件路径。
 * @returns 该文件里的宿主行（没有就是空数组）。
 */
function hostRowsOf(source: string, file: string): HostRow[] {
  // 裸 `@RemoteGroup()`（无名）就是宿主行：从**每一处**这样的声明往后找它那个 `class X extends Y`。
  // 用解析器的声明列表而不是字面正则：装饰器与 `class` 之间隔几个装饰器（`@Injectable()` 之类）、
  // 或声明里临时多一个字段，都不该让这条判据失配。
  const found: HostRow[] = [];
  for (const declaration of remoteGroupDeclarationsOf(source)) {
    if (declaration.name !== undefined) continue;
    const extendsOf = classAfter(source, declaration.end);
    if (extendsOf === undefined) continue;
    const adapted = /extends\s+fromCordis\s*\(/u.test(
      source.slice(declaration.end).split("\n").slice(0, 8).join("\n"),
    );
    found.push({
      ...extendsOf,
      overrides: overridesOf(source, declaration.end),
      adapted,
      file,
    });
  }
  return found;
}

/**
 * 一处宿主行上 `override` 的方法名（从这一处声明往后到文件末尾）。
 * @param source - 文件内容。
 * @param from - 起点偏移（声明结束之后）。
 * @returns 方法名（去空）。
 */
function overridesOf(source: string, from: number): readonly string[] {
  const body = source.slice(from);
  const overrides = [
    ...body.matchAll(/^\s{2}override\s+(?:async\s+)?(?:\*\s*)?(\w+)\s*[<(]/gmu),
  ].map((match) => match[1] ?? "");
  return overrides.filter((name) => name !== "");
}

/**
 * 上游一份 `lib/typert.remote-client.ts` 里的组与方法（`TYPERT_REMOTE.descriptors` 的 `namespace` / `method`）。
 *
 * 基准选这份**codegen 产物**：它就是网关认的 wire 面，`@Remote` 加一个方法它必然多一条 descriptor。
 * @param source - 产物文件内容。
 * @returns `组名 → 方法名集合`。
 */
function upstreamGroupsOf(source: string): Map<string, Set<string>> {
  const groups = new Map<string, Set<string>>();
  for (const match of source.matchAll(/namespace: '([^']+)',\s*\n\s*method: '([^']+)'/gu)) {
    const group = match[1];
    const method = match[2];
    if (group === undefined || method === undefined) continue;
    const known = groups.get(group) ?? new Set<string>();
    known.add(method);
    groups.set(group, known);
  }
  return groups;
}

/** 一次扫描的结果：本包的契约组、宿主实现行，与上游各组的 wire 方法。 */
export interface RemoteContractAudit {
  /** 本包声明的契约组。 */
  readonly contracts: readonly ContractGroup[];
  /** 本包的宿主实现行（`@RemoteGroup()` + `extends <契约>`）。 */
  readonly hosts: readonly HostRow[];
  /** 上游 `组名 → 方法名集合`（上游产物里一个组都没有时是空表）。 */
  readonly upstream: ReadonlyMap<string, ReadonlySet<string>>;
}

/**
 * 扫一遍**本包**（`<packageRoot>/src/**` 的契约与宿主行）与**本包上游**的那几份 remote 产物。
 * @param scope - 本包根与上游产物路径（都是绝对路径）。
 * @returns 契约组、宿主行与上游组。
 */
async function remoteContractAuditOf(scope: RemoteContractScope): Promise<RemoteContractAudit> {
  const files = await sourceFilesOf(join(scope.packageRoot, "src"));
  const contracts: ContractGroup[] = [];
  const hosts: HostRow[] = [];
  const ourSources = await mapLimit(files, READ_CONCURRENCY, async (file) => ({
    file,
    text: await readFile(file, "utf8"),
  }));
  for (const { file, text } of ourSources) {
    const relative = file.slice(scope.packageRoot.length + 1);
    contracts.push(...contractGroupsOf(text, relative));
    // 契约类自己的方法体是抛「未实现」（它们是无名 `@RemoteGroup()` 的**契约**基类与子类两种），
    // 所以实现面只算「`@RemoteGroup()` 后面那个 `class X extends 契约`」——判定在 `hostRowsOf` 里。
    // 曾经的写法是 `if (!text.includes("@RemoteGroup() extends "))`：那个字面串**任何真实文件都不含**
    // （宿主行是装饰器一行、`class` 一行），所以它是一道永远为真的假守卫，看着像剪枝、其实没有判据。
    hosts.push(...hostRowsOf(text, relative));
  }
  const upstream = new Map<string, Set<string>>();
  const productSources = await mapLimit(scope.upstreamProducts, READ_CONCURRENCY, async (file) => ({
    file,
    text: await readFile(file, "utf8"),
  }));
  for (const { text } of productSources) {
    for (const [group, methods] of upstreamGroupsOf(text)) {
      const known = upstream.get(group) ?? new Set<string>();
      for (const method of methods) known.add(method);
      upstream.set(group, known);
    }
  }
  return { contracts, hosts, upstream };
}

/** 一个组的**并集**：同名声明可能分布在多个类上（契约类 + 实现类），wire 面是两者的并集。 */
interface MergedGroup {
  /** wire 组名。 */
  readonly group: string;
  /** 该组声明过的全部方法名（去重后按名字排序）。 */
  readonly methods: readonly string[];
  /** 声明过它的文件（排错用）。 */
  readonly files: readonly string[];
  /** 它的任一声明自己派发 descriptor（见 `ContractGroup.selfDescribed`）。 */
  readonly selfDescribed: boolean;
}

/**
 * 把扫描到的声明按组名合并（同一组在多处声明时，各自的 `@RemoteMethod` 都是这一组的成员）。
 * @param contracts - 扫描结果。
 * @returns 按组名排序的合并视图。
 */
function mergeByGroup(contracts: readonly ContractGroup[]): MergedGroup[] {
  const methods = new Map<string, Set<string>>();
  const files = new Map<string, Set<string>>();
  const selfDescribed = new Set<string>();
  for (const contract of contracts) {
    const known = methods.get(contract.group) ?? new Set<string>();
    for (const method of contract.methods) known.add(method);
    methods.set(contract.group, known);
    const declaredIn = files.get(contract.group) ?? new Set<string>();
    declaredIn.add(contract.file);
    files.set(contract.group, declaredIn);
    if (contract.selfDescribed) selfDescribed.add(contract.group);
  }
  return [...methods.entries()]
    .map(([group, names]) => ({
      group,
      methods: [...names].sort(),
      files: [...(files.get(group) ?? [])].sort(),
      selfDescribed: selfDescribed.has(group),
    }))
    .sort((left, right) => (left.group < right.group ? -1 : 1));
}

/**
 * 一个合并后的组与上游同一组的差集（两个方向）。
 * @param ours - 本包的组（合并后）。
 * @param upstream - 上游该组的方法（上游没有这个组时为空集）。
 * @returns 缺的（上游有我们没有）与多的（我们有上游没有）。
 */
function diffOf(
  ours: MergedGroup,
  upstream: ReadonlySet<string>,
): { missing: string[]; extra: string[] } {
  const declared = new Set(ours.methods);
  return {
    missing: [...upstream].filter((method) => !declared.has(method)).sort(),
    extra: [...declared].filter((method) => !upstream.has(method)).sort(),
  };
}

/**
 * 「上游有、我们没有」的违规条目：前端调这些方法必然是 404。
 * @param audit - 扫描结果。
 * @returns 每个缺方法的组一条（`组：缺 a, b（文件）`）。
 */
export function missingMethodsOf(audit: RemoteContractAudit): string[] {
  return mergeByGroup(audit.contracts)
    .filter((ours) => audit.upstream.has(ours.group))
    .map((ours) => ({ ours, ...diffOf(ours, audit.upstream.get(ours.group) ?? new Set()) }))
    .filter((item) => item.missing.length > 0)
    .map(
      (item) =>
        item.ours.group +
        "：缺 " +
        item.missing.join(", ") +
        "（" +
        item.ours.files.join(" / ") +
        "）",
    );
}

/**
 * 「我们有、上游没有」的违规条目：那不是投影，是往投影契约上加了方法。
 * @param audit - 扫描结果。
 * @returns 每个多方法的组一条（`组：多 a, b（文件）`）。
 */
export function extraMethodsOf(audit: RemoteContractAudit): string[] {
  return mergeByGroup(audit.contracts)
    .filter((ours) => audit.upstream.has(ours.group))
    .map((ours) => ({ ours, ...diffOf(ours, audit.upstream.get(ours.group) ?? new Set()) }))
    .filter((item) => item.extra.length > 0)
    .map(
      (item) =>
        item.ours.group +
        "：多 " +
        item.extra.join(", ") +
        "（" +
        item.ours.files.join(" / ") +
        "）",
    );
}

/**
 * 「契约有、宿主行没 override」的违规条目：调到它拿到的是契约类的「未实现」异常。
 * @param audit - 扫描结果。
 * @returns 每个没实现的宿主行一条。
 */
export function unimplementedHostMethodsOf(audit: RemoteContractAudit): string[] {
  // 契约类名 → 组名（宿主行 `extends <契约>` 只写了类名）。
  const groupOfClass = new Map<string, string>();
  for (const contract of audit.contracts) {
    if (contract.declaredBy !== "") groupOfClass.set(contract.declaredBy, contract.group);
  }
  const offenders: string[] = [];
  for (const host of audit.hosts) {
    // 适配行的实现由上游实例提供（见 `HostRow.adapted` 的说明），不要求 override。
    if (host.adapted) continue;
    const group = groupOfClass.get(host.contract);
    // 契约类名解析不出来（写在别的文件、或类名与本表对不上）不算通过：这里显式报出来。
    if (group === undefined) {
      offenders.push(
        host.row + "：继承的契约 " + host.contract + " 没在扫描结果里（" + host.file + "）",
      );
      continue;
    }
    const declared = audit.contracts
      .filter((contract) => contract.group === group)
      .flatMap((contract) => contract.methods);
    const implemented = new Set(host.overrides);
    const missing = [...new Set(declared)].filter((method) => !implemented.has(method)).sort();
    if (missing.length > 0) {
      offenders.push(
        group + "：" + host.row + " 没 override " + missing.join(", ") + "（" + host.file + "）",
      );
    }
  }
  return offenders;
}

/**
 * 组在上游产物里**一个都对不上**、也不是自派发 descriptor 的（上游清单写漏了这个组，或组名写错了）。
 *
 * 这条不是新的产品判据，是前两条的**前提**：两边都空的时候双向比对会假绿（组名打错、上游产物清单
 * 漏了一个包，症状都是「什么都不比、什么都不红」）。自派发的组（`loadTypertRemote: … remoteDescriptorsOf`）
 * 是**没有上游**，不算漏。
 * @param audit - 扫描结果。
 * @returns 每个对不上的组一条。
 */
export function unmatchedGroupsOf(audit: RemoteContractAudit): string[] {
  return mergeByGroup(audit.contracts)
    .filter((ours) => !audit.upstream.has(ours.group) && !ours.selfDescribed)
    .map(
      (ours) =>
        ours.group +
        "：本包上游产物里没有这个组，也不是自派发 descriptor（" +
        ours.files.join(" / ") +
        "）",
    );
}

/**
 * 本包契约里**对得上上游**的组数（「判据没失效」那条要它大于 0）。
 * @param audit - 扫描结果。
 * @returns 参与比对的组数。
 */
function comparedGroupCountOf(audit: RemoteContractAudit): number {
  return mergeByGroup(audit.contracts).filter((ours) => audit.upstream.has(ours.group)).length;
}

/**
 * 本包的一次扫描（同一个 spec 文件里的几条用例共用一份：`test` 在同一个文件里串行跑，只求值一次）。
 * @param scope - 本包根与本包上游产物（都是绝对路径）。
 * @returns 取扫描结果的口（第一次调用才真扫）。
 */
export function auditOf(scope: RemoteContractScope): () => Promise<RemoteContractAudit> {
  let cached: Promise<RemoteContractAudit> | undefined;
  return async () => {
    cached ??= remoteContractAuditOf(scope);
    return await cached;
  };
}

/**
 * 判据的**前提**有没有失效（扫不到契约组、扫不到上游产物、一个组都对不上）。
 *
 * 与三条产品判据分开：前提破了的时候「没有违规条目」是**假绿**，必须自己红。
 * @param audit - 扫描结果。
 * @returns 每个失效的前提一条（空数组 = 判据有效）。
 */
export function livenessViolationsOf(audit: RemoteContractAudit): string[] {
  const merged = mergeByGroup(audit.contracts);
  const offenders: string[] = [];
  if (merged.length === 0) offenders.push("一个 `@RemoteGroup({ name })` 契约都没扫到：判据失效");
  if (audit.upstream.size === 0) {
    // 没有上游产物（自派发 descriptor）：本包的**每一个**组都必须真的自派发，否则就是漏写了上游清单。
    for (const ours of merged) {
      if (ours.selfDescribed) continue;
      offenders.push(
        ours.group +
          "：既没有自派发 descriptor、也没有上游可比（组名或 `loadTypertRemote` 变了）：" +
          ours.files.join(" / "),
      );
    }
    return offenders;
  }
  if (comparedGroupCountOf(audit) === 0) {
    offenders.push("没有一个契约组对得上上游组名：判据失效（组名解析或产物路径变了）");
  }
  return offenders;
}
