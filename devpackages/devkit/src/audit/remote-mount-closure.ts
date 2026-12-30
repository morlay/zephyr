// `remote.<组>` 的**读 ↔ 挂**闭合：两条互为反面的判据，跨包、全仓。
//
// ① 有人按名字读 `remote.<组>`，就必须有人挂那一组 —— 漏挂的症状是装配期
//    `既没交 deps、也不在 store 里的依赖：remote.job`，或者运行期 `remote.subagents is not mounted yet`。
// ② 每个 `$mount(remoteDescriptorsOf(<契约>))` 的组名，都要在「谁在读这个名字」的清单里 —— 这层看起来像
//    多余（转发根本不经过它），但它的职责是 `publishNamespace`：把 `remote.<组>` 注册成 cordis 服务名，
//    给**按名字读**的消费方。那些消费方在 `vendor/**` 里、以 `inject: ['remote.job']` 这类字符串写在数组里，
//    `rg` 很难搜到，于是很容易被判成「没有消费方」删掉 —— 删了立刻报上面那句装配期错误（实测）。
//
// 读法（消费方）都算：`inject: ['remote.x']`、`whenNamespace("x")`、`remoteNamespaceOf(remote, "x")`，
// 以及组面就位读口——`RemoteGroupFaces` 的 `require` / `requireNow` / `faceOf` / `when`（属性访问的接收者）
// 与 `requireGroupFace` / `groupFaceOf` 的第二参：实参是字符串字面量、同文件字符串常量，或契约类（经契约上的
// `@RemoteGroup({ name })` 解析成组名）；静态解析不出的形参 / 变量不算读法（不误报）。
// 挂法三种：
//
// 1. **客户端形态**（常态）：`@RemoteClient()` + `extends <契约>` 的类——装载行 `RemoteGroupsClient` 扫到实例后
//    按契约上的 `loadTypertRemote` 挂这一组。组名从被继承的那份契约读。
// 2. 手写 `$mount(remoteDescriptorsOf(<契约>))`（紧邻形态，或展开进选项 `$mount({ package, ... })`，
//    见 {@link MOUNT_PATTERNS}）——框架收口之后各域不该再有，留着是兼容。
// 3. 挂**上游贡献**且没有我们的契约实例的（`$mount(TYPERT_REMOTE)` 这类，组名静态看不出，走白名单 + 证据）。
//
// **为什么是工具（audit 规则），不是包内用例**：判据跨包（扫 `packages/**` 全部承载者），把它放进任何一个
// 单包的 `__tests__` 都会让那个包的 `just test` 绿红取决于别的包的状态 —— 局部不闭环。用户裁决原话：
// 「这种测试边界错误了吧，没办法保证局部闭环」。归属与 CI 时序见
// `devpackages/devkit/.agents/adrs/20261202-跨包判据归audit不归包内用例.md`。
//
// **两条判据共用一次扫描**：整树 `readdir` + 逐文件 `readFile` 只做一遍，两条判据在内存里各取所需。
// 剪枝（`SKIPPED_DIRS`）与并发上限（`READ_CONCURRENCY`）是为性能定的，不是可选项：
// 递归列举不跳目录会把判据从毫秒级拖成分钟级。
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { parse } from "oxc-parser";
import { declaredGroupOf } from "./endpoint-file-names.ts";
import { isAstNode, propertyOf, stringOf } from "../shape.ts";

/**
 * 挂**上游贡献**的组名（静态看不出，必须写清证据）。
 *
 * 这些组的 descriptor 来自上游（`TYPERT_REMOTE` 产物），不是我们的契约，所以扫源码推不出组名。
 * 白名单里每一项都要能指到「哪一行的哪个 `$mount`」。
 */
export const UPSTREAM_MOUNTED: Readonly<Record<string, string>> = {
  // 目前为空：`agentTeams` 曾是唯一一项（当时那一组没有我们的客户端形态类，只能手写 `$mount` 上游产物），
  // 现在它有了 `agent-teams.endpoint.client.ts`，组名从契约推得出，白名单里再留着它就等于放行第二份挂载。
};

/** 组名 → 谁在读 `remote.<组名>`（人工核过的合同，每项都能指名道姓）。 */
export const CONSUMERS: Readonly<Record<string, string>> = {
  job: "上游 job-controller 的 client 行（`api/job-controller/src/client` 的 `inject: ['remote', 'remote.job']`，`ui-jobs` 经它读）",
  subagents: "dsh-conversation 的 remote-session（remote.subagents 面）",
  settings:
    "上游设置页各 client 行（`ui-settings` / `ui-settings-general` / `ui-settings-models` 与 `ui-permission` 的 `inject: [..., 'remote.settings']`：默认档位与主题文档都读写这一面）；挂载归装载行，客户端形态是 `dsh-setting` 的 `settings.endpoint.client.ts`",
  sessionStatus:
    "上游 `ui-session-status`（`apply` 里 `new SessionReadModel(ctx.remote.sessionStatus)`，紧接着读 `.follow`）与我们的 `SessionStatusSlots`；挂载归装载行，客户端形态是 `dsh-conversation` 的 `session-status.endpoint.client.ts`",
  agentTeams:
    "上游 `client-ui-agent-team`（`ctx.inject(['remote', 'remote.agentTeams'])` 只认这条 cordis 服务名）；挂载归装载行，客户端形态是 `dsh-agent-team` 的 `agent-teams.endpoint.client.ts`",
  sessionReferenceResolver: "上游 ui-reference（remote.sessionReferenceResolver）",
  commands:
    "上游 ui-commands / ui-plan / session-controller client（`inject: ['remote.commands']`，调 `remote.commands.list/execute`）",
  workspaceFiles:
    "上游 ui-sidebar-documentpreview / ui-open-in-app（inject: remote.workspaceFiles）",
  desktopFiles:
    "上游 ui-open-in-app（`inject: [..., 'remote.desktopFiles']`，`open-path.ts` 读那一面）与 ui-file-actions（`ctx.inject` 同名列）",
  directoryPicker:
    "上游 ui-workspace 的 client 行（`inject: ['remote.directoryPicker']`，`navigation.ts` 的 `pickDirectory()` 读那一面的 `pick`；装配在 dsh-conversation 的 `workspace-slots.ts`，挂载在 dsh-workspace 的 `directory-picker.endpoint.client.ts`）",
  fileUploads: "上游 client/file-upload 的 `runtime.ts`（`remote.fileUploads.upload(...)`）",
  session:
    "上游 session-controller / ui-deliverables / ui-chat / ui-plan / ui-model-selection 的 `inject: [..., 'remote.session']`",
  workspace: "上游 ClientWorkspaceModel 与我们的 workspace-controller（remote.workspace）",
  terminal:
    "我们的终端消费方（组面读口读 TerminalEndpoint：requireGroupFace / groupFaceOf；remote.terminal.attach）",
  fileReferences:
    "上游 ui-reference（`inject: ['remote.fileReferences']` + `ctx.remote.fileReferences.list(...)`：`client/index.ts:57` / `:109`；挂载归装载行，客户端形态是 `file-references.endpoint.client.ts`）",
  llm: "上游设置页（`ui-settings-models` 的 `inject: ['remote.llm']`）；挂载归装载行，客户端形态是 `dsh-agent` 的 `llm.endpoint.client.ts`",
  permissionPresets:
    "上游 `ui-permission`（`PermissionCatalogDirectory` 构造期调 `.catalog()`）与我们权限面的摊平（`ui-permission.service.ts` 只等面、不挂）；挂载归装载行，客户端形态是 `dsh-permission` 的 `permission-presets.endpoint.client.ts`",
  userQuestions:
    "上游 `ui-user-questions`（`inject: ['remote.userQuestions']`，`attachWait` / `answer` 读那一面）与我们的用户提问位置（`user-questions-slots.ts`）；挂载归装载行，客户端形态是 `dsh-permission` 的 `user-questions.endpoint.client.ts`",
  toolResults:
    "上游 `ui-trajectory`（`inject: [... 'remote.toolResults']`，`watch-tool-result.ts` 的 `remote.toolResults.watch(...)`）；挂载归装载行，客户端形态是 `dsh-conversation` 的 `tool-results.endpoint.client.ts`（本仓自造的 wire 组，descriptor 由契约编译）",
  sidechat:
    "我们的旁支会话行（`dsh-conversation` 的 `sidechat.provide.ts`：`SidechatSlots` 注入契约令牌 `SidechatEndpoint`，`fork` / `archiveUnused` 读那一面；上游 `client-ui-sidechat` 的 `apply` 不再装）；挂载归装载行，客户端形态是 `dsh-conversation` 的 `sidechat.endpoint.client.ts`",
  web: "上游「网页搜索与获取」卡片（`ui-settings-web-search` 的 `inject: [..., 'remote:web']`，`listProviders` 与 `web/providers-changed`）；挂载归装载行，客户端形态是 `dsh-web-access` 的 `web.endpoint.client.ts`",
  credentials:
    "上游「网页搜索与获取」卡片（`ui-settings-web-search` 的 `inject: [..., 'remote:credentials']`，读写凭据引用）；挂载归装载行，客户端形态是 `dsh-setting` 的 `credentials.endpoint.client.ts`",
  models:
    "上游「子智能体」卡片（`ui-settings-subagent` 的 `inject: [..., 'remote:models']`，模型目录）；挂载归装载行，客户端形态是 `dsh-setting` 的 `models.endpoint.client.ts`",
  mcpManager:
    "我们的连接器分组（`dsh-agent` 的 `ConnectorsExtraGroups` 经 `RemoteGroupFaces.require(McpManagerEndpoint)` 读 `watch`）；挂载归装载行，客户端形态是 `dsh-agent` 的 `mcp-manager.endpoint.client.ts`",
};

/**
 * 扫描时**整棵不进的目录**：产物（`node_modules` / `dist` / `target`）与非生产目录（`__tests__` / `__examples__`）。
 *
 * 这是 `readdir(recursive)` 做不到的剪枝：递归列举不会跳目录，走进去会把判据从毫秒级拖成分钟级。
 */
export const SKIPPED_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "target",
  "__tests__",
  "__examples__",
]);

/** 读文件的并发上限：串行读上千个文件是这条判据唯一会超预算的原因。 */
export const READ_CONCURRENCY = 32;

/** 一份待判的源文件（读盘那一步在 {@link scanRemoteMountClosure}，判据只吃文本）。 */
export interface RemoteMountSource {
  /** 仓库相对路径（`/` 分隔）。 */
  readonly file: string;
  /** 源码全文。 */
  readonly source: string;
}

/** 一处 `$mount(remoteDescriptorsOf(<契约类>))`。 */
export interface MountSite {
  /** 出现这处挂载的文件（排错用）。 */
  readonly file: string;
  /** 契约类名；组名要靠契约表解析（类与挂载点可能不在同一个文件）。 */
  readonly cls: string;
}

/** 一条不合规。 */
export interface RemoteMountViolation {
  /**
   * `read-without-mount`：有人按名字读、没人挂；`mount-without-reader`：挂了但没登记谁在读；
   * `unresolved-contract`：挂载点的契约没有 `@RemoteGroup({ name })`；
   * `dead-judgment`：一个挂载点都没扫到（判据自己失效，**不许当通过**）。
   */
  readonly kind:
    | "read-without-mount"
    | "mount-without-reader"
    | "unresolved-contract"
    | "dead-judgment";
  /** 涉及的组名（`dead-judgment` 为空串）。 */
  readonly group: string;
  /** 证据文件（挂载点 / 契约所在的文件；读者无文件可指时为空串）。 */
  readonly file: string;
  /** 一句人话（报告直接打这一行）。 */
  readonly detail: string;
}

/** 一次判定的结果。 */
export interface RemoteMountReport {
  /** 扫了多少份源文件。 */
  readonly files: number;
  /** 挂出来的组名（升序）。 */
  readonly mounted: readonly string[];
  /** 按名字读的组名（升序）。 */
  readonly readers: readonly string[];
  /** 不合规的那些（按 kind → group 升序）。 */
  readonly violations: readonly RemoteMountViolation[];
}

/**
 * 递归列目录下的 `.ts`（剪掉 {@link SKIPPED_DIRS}）。
 * @param dir 目录绝对路径。
 * @returns 文件的绝对路径。
 */
async function sourceFilesOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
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
 * @param items 待处理的项。
 * @param limit 同时在跑的上限。
 * @param fn 每一项的处理。
 * @returns 与 `items` 同序的结果。
 */
export async function mapLimit<T, R>(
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

/**
 * 一份源码里「类名 → 组名」的对应（`@RemoteGroup({ name })` 声明在契约类上）。
 *
 * 用 AST 而不是字面正则：装饰器多一个字段（`TypertRemote` / `loadTypertRemote`）或换行写，正则就全扫不到，
 * 而症状是「按名字读的组没人挂」这种**指向别处**的红。
 * @param file 仓库相对路径（`oxc` 按它认方言）。
 * @param source 源码。
 * @returns 类名与组名（按出现顺序）。
 */
async function contractGroupsIn(
  file: string,
  source: string,
): Promise<{
  readonly groups: readonly (readonly [string, string])[];
  readonly clientFaces: readonly string[];
}> {
  const { program } = await parse(file, source);
  const groups: (readonly [string, string])[] = [];
  const clientFaces: string[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (!isAstNode(node)) return;
    if (node.type === "ClassDeclaration") {
      const name = stringOf(propertyOf(node, "id"), "name");
      const group = declaredGroupOf(propertyOf(node, "decorators"));
      if (name !== undefined && group !== "") groups.push([name, group]);
      // 客户端形态：装载行按这类实例挂载，所以「被继承的契约」就是判据要的挂载点。
      // 两种写法都认：`@RemoteClient()` + `extends <契约>`，以及 `extends remoteClientOf(<契约>)`。
      const face = clientFaceOf(node);
      if (face !== undefined) clientFaces.push(face);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "type" || key === "parent") continue;
      visit(value);
    }
  };
  visit(program);
  return { groups, clientFaces };
}

/**
 * 一个类声明是不是**客户端形态**，是的话返回它继承的那份契约类名。
 *
 * 两种写法都算：`@RemoteClient()` / `@RemoteClientDecorator()` + `extends <契约>`，以及
 * `extends remoteClientOf(<契约>)`（mixin：两格注入与转发器都由它装好，装饰器就不写了）。
 * @param node - `ClassDeclaration` 节点。
 * @returns 契约类名，或 `undefined`。
 */
function clientFaceOf(node: unknown): string | undefined {
  const sup = propertyOf(node, "superClass");
  const direct = stringOf(sup, "name");
  if (direct !== undefined && hasRemoteClientDecorator(propertyOf(node, "decorators")))
    return direct;
  if (stringOf(propertyOf(sup, "callee"), "name") !== "remoteClientOf") return undefined;
  const args = propertyOf(sup, "arguments");
  if (!Array.isArray(args)) return undefined;
  return stringOf(args[0], "name");
}

/**
 * 类上的装饰器里有没有 `@RemoteClient()` / `@RemoteClientDecorator()`。
 *
 * 两者是同一条装饰器的两个名字：契约面为避开出口撞名把它别名成 `RemoteClientDecorator`（见
 * `zephyr-app` 的 `contract/_internal/index.ts`），各包按习惯任写一个。
 * @param decorators - 类声明的 `decorators` 节点。
 * @returns 有客户端形态标记时为 `true`。
 */
function hasRemoteClientDecorator(decorators: unknown): boolean {
  if (!Array.isArray(decorators)) return false;
  return decorators.some((item) => {
    const callee = propertyOf(propertyOf(item, "expression"), "callee");
    const name = stringOf(callee, "name");
    return name === "RemoteClient" || name === "RemoteClientDecorator";
  });
}

/**
 * `$mount` 的两种写法（组名都在第一个捕获组里，值是契约类名）。
 *
 * 第一种是紧邻形态；第二种把同一份产物展开进选项对象——`[^{}]` 挡住跨对象误配，上限挡住跨语句误配。
 */
const MOUNT_PATTERNS: readonly RegExp[] = [
  /\$mount\(\s*remoteDescriptorsOf\((\w+)\)/g,
  /\$mount\(\{\s*[^{}]{0,600}?\.\.\.remoteDescriptorsOf\((\w+)\)/g,
];

/**
 * 新读口调用里的一个实参：字符串字面量直接是组名；标识符要经契约表或同文件字符串常量解析。
 */
interface SubjectRef {
  readonly file: string;
  readonly subject: string;
  readonly literal: boolean;
}

/**
 * 一个新读口的实参（字面量或标识符）入候选；两个捕获组只有一个有值。
 * @param refs 候选列表。
 * @param file 出现调用的文件。
 * @param literal 字符串字面量。
 * @param ident 标识符。
 */
function pushSubjectRef(
  refs: SubjectRef[],
  file: string,
  literal: string | undefined,
  ident: string | undefined,
): void {
  if (literal !== undefined) refs.push({ file, subject: literal, literal: true });
  else if (ident !== undefined) refs.push({ file, subject: ident, literal: false });
}

/** 一次判定的中间结果：两条判据各取所需。 */
interface SourceFacts {
  /** 契约类名 → 组名。 */
  readonly contractGroups: ReadonlyMap<string, string>;
  /** `$mount` 里带上 `remoteDescriptorsOf(<契约类>)` 的每一处（两种写法，见 {@link MOUNT_PATTERNS}）。 */
  readonly mountSites: readonly MountSite[];
  /** 按名字读 `remote.<组>` 的组名。 */
  readonly readers: ReadonlySet<string>;
}

/**
 * 收齐判据要的全部事实（一次遍历，两条判据共用）。
 * @param sources 待判的源文件。
 * @returns 契约表、挂载点、读者。
 */
async function factsOf(sources: readonly RemoteMountSource[]): Promise<SourceFacts> {
  const contractGroups = new Map<string, string>();
  const readers = new Set<string>();
  const mountSites: MountSite[] = [];
  /** 同文件的 `const <名字> = "<字符串>"`（新读口允许用常量声明组名，如 `SESSION_NAMESPACE`）。 */
  const stringConstants = new Map<string, Map<string, string>>();
  /** 新读口的实参候选：契约类要等**全仓**契约表收齐才能解析，循环后再解。 */
  const subjectRefs: SubjectRef[] = [];
  for (const { file, source } of sources) {
    // 组名从 AST 取；只有提到 `@RemoteGroup` 的文件才值得解析（全仓一千多份，契约一百来份）。
    if (
      source.includes("@RemoteGroup") ||
      source.includes("@RemoteClient") ||
      source.includes("remoteClientOf")
    ) {
      const parsed = await contractGroupsIn(file, source);
      for (const [cls, group] of parsed.groups) contractGroups.set(cls, group);
      // 客户端形态的 `extends` 就是挂载点（装载行照它的契约挂）。
      for (const cls of parsed.clientFaces) mountSites.push({ file, cls });
    }
    // 消费方的三种读法。只认「按名字读服务」的字符串：`Symbol("remote.next")` 这类描述不是服务名
    // （排除掉，否则假红）。
    // 服务键名 0.4 起用 `:`（`remote:<组>`），旧 `.` 仍被 cordis 规范化兼容；两种都算「按名字读」。
    for (const match of source.matchAll(/(?<!Symbol\()['"]remote[:.](\w+)['"]/g)) {
      if (match[1] !== undefined) readers.add(match[1]);
    }
    for (const match of source.matchAll(/whenNamespace\(['"](\w+)['"]\)/g)) {
      if (match[1] !== undefined) readers.add(match[1]);
    }
    for (const match of source.matchAll(/remoteNamespaceOf\([^,]+,\s*['"]([\w.]+)['"]\)/g)) {
      if (match[1] !== undefined) readers.add(match[1]);
    }
    // 两种写法都算挂载：`$mount(remoteDescriptorsOf(<契约>))`，以及把同一份产物展开进选项
    // `$mount({ package, ...remoteDescriptorsOf(<契约>) })`。后者是「一份绑定 + 额外字段」的常见写法
    // （`$mount` 只读 `descriptors`，`package` 那类字段不参与），组名同样从契约的 `@RemoteGroup` 推出；
    // 不认它会把这些包判成「没挂」，而它们是挂了（`dsh-job` / `dsh-command` / `dsh-workspace` 实测）。
    for (const pattern of MOUNT_PATTERNS) {
      for (const match of source.matchAll(pattern)) {
        const cls = match[1];
        if (cls !== undefined) mountSites.push({ file, cls });
      }
    }
    // 新读口：`RemoteGroupFaces` 的方法（`.` 接收者：`faces.require(...)` 这类；裸 `require("x")` 是 CJS，不算）
    // 与 `requireGroupFace` / `groupFaceOf` 的第二参。
    for (const match of source.matchAll(
      /\.(?:require|requireNow|faceOf|when)\(\s*(?:['"]([\w.]+)['"]|([A-Za-z_$][\w$]*))\s*[,)]/gu,
    )) {
      pushSubjectRef(subjectRefs, file, match[1], match[2]);
    }
    for (const match of source.matchAll(
      /\b(?:requireGroupFace|groupFaceOf)\([^,]+,\s*(?:['"]([\w.]+)['"]|([A-Za-z_$][\w$]*))\s*[,)]/gu,
    )) {
      pushSubjectRef(subjectRefs, file, match[1], match[2]);
    }
    const constants = new Map<string, string>();
    for (const match of source.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*['"]([\w.]+)['"]/gu)) {
      const name = match[1];
      const value = match[2];
      if (name !== undefined && value !== undefined) constants.set(name, value);
    }
    if (constants.size > 0) stringConstants.set(file, constants);
  }
  // 读法的实参 → 组名：字面量直接用；标识符先查契约类（`@RemoteGroup({ name })`），再查同文件字符串常量。
  for (const ref of subjectRefs) {
    if (ref.literal) {
      readers.add(ref.subject);
      continue;
    }
    const group =
      contractGroups.get(ref.subject) ?? stringConstants.get(ref.file)?.get(ref.subject);
    if (group !== undefined) readers.add(group);
  }
  return { contractGroups, mountSites, readers };
}

/**
 * 把挂载点解析成组名。
 * @param facts 事实。
 * @returns `mounted` 是挂出来的组名；`unresolved` 是契约上没有 `@RemoteGroup({ name })` 的那些（**不能当通过**）。
 */
function mountedOf(facts: SourceFacts): { mounted: Set<string>; unresolved: MountSite[] } {
  const mounted = new Set<string>();
  const unresolved: MountSite[] = [];
  for (const site of facts.mountSites) {
    const group = facts.contractGroups.get(site.cls);
    if (group === undefined) unresolved.push(site);
    else mounted.add(group);
  }
  return { mounted, unresolved };
}

/**
 * 判一组源文件的「读 ↔ 挂」闭合（两条判据，互为反面）。
 *
 * 自检也在这里：一个挂载点都没扫到时返回 `dead-judgment`——剪枝剪坏了必须红，不许静默通过。
 * @param sources 待判的源文件。
 * @returns 挂出来的组、按名字读的组，以及不合规的那些。
 */
export async function findRemoteMountViolations(
  sources: readonly RemoteMountSource[],
): Promise<RemoteMountReport> {
  const facts = await factsOf(sources);
  const { mounted, unresolved } = mountedOf(facts);
  const violations: RemoteMountViolation[] = [];
  // 判据 ①：读了没挂。上游贡献的那几个组静态看不出，靠白名单；其余一律要有我们的 `$mount`。
  const known = new Set([...mounted, ...Object.keys(UPSTREAM_MOUNTED)]);
  for (const group of facts.readers) {
    if (known.has(group)) continue;
    violations.push({
      kind: "read-without-mount",
      group,
      file: "",
      detail:
        "有人按名字读 `remote." +
        group +
        "`，但没有任何 client 行 `$mount` 它（装配期会报「不在 store 里的依赖」）",
    });
  }
  // 判据 ② 的前置：挂载点的契约必须声明组名，否则组名推不出来，判据会在这一步瞎掉。
  for (const site of unresolved) {
    violations.push({
      kind: "unresolved-contract",
      group: "",
      file: site.file,
      detail:
        "挂载点的契约没有 `@RemoteGroup({ name })`：" + site.cls + "（组名推不出来，判据失效）",
    });
  }
  // 判据 ②：挂了没人读。剪枝剪到扫不到任何挂载点时下面那句天然为空 —— `dead-judgment` 才是「判据没失效」的证据。
  if (mounted.size === 0) {
    violations.push({
      kind: "dead-judgment",
      group: "",
      file: "",
      detail: "一个 `$mount(remoteDescriptorsOf(…))` 挂载点都没扫到：判据失效，别当通过",
    });
  }
  for (const group of mounted) {
    if (CONSUMERS[group] !== undefined) continue;
    violations.push({
      kind: "mount-without-reader",
      group,
      file: "",
      detail:
        "组挂了 `$mount`（发布 `remote." +
        group +
        "`）但没写清谁在读：登记到 `CONSUMERS`（每条都要能指名道姓）",
    });
  }
  violations.sort((left, right) =>
    left.kind === right.kind
      ? left.group.localeCompare(right.group)
      : left.kind.localeCompare(right.kind),
  );
  return {
    files: sources.length,
    mounted: [...mounted].sort(),
    readers: [...facts.readers].sort(),
    violations,
  };
}

/**
 * 扫一遍 `packages/**`，判「`remote.<组>` 的读 ↔ 挂」闭合。
 * @param root 仓库根（绝对路径）。
 * @returns 判了多少份源文件，以及不合规的那些。
 */
export async function scanRemoteMountClosure(root: string): Promise<RemoteMountReport> {
  const files = await sourceFilesOf(join(root, "packages"));
  const sources = await mapLimit(files, READ_CONCURRENCY, async (file) => ({
    file: relative(root, file).split("\\").join("/"),
    source: await readFile(file, "utf8"),
  }));
  return await findRemoteMountViolations(sources);
}
