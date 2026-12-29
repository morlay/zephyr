// **生成入口**：把「事实 → 投影 → 渲染」串起来，产出 `{ 本仓包 → 文件列表 }`。
//
// 四类产物：
//   A. `contextServices` 每条 → `{键}.contract.ts`（host）/ `{键}.contract.client.ts`（client）
//   B. `hasRemoteFace` 且有 `@Remote` 方法 → `{组名}.endpoint.ts`
//   C. brand（`src/brand.ts` / 包根铸造器）在契约面 re-export
//   D. 两面的 `index.ts`（`src/server/index.ts` **不生成**——它转出的是手写装配函数）
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative as relativePathOf } from "node:path";
import { DOMAINS, directoryOf, owners, upstreamsOf, type DomainEntry } from "./domains.ts";
import { faceEnabled, type Face } from "./faces.ts";
import { formatGenerated } from "./format.ts";
import { readArtifactEndpoints } from "./endpoint-from-artifact.ts";
import type { remoteFactsOf } from "./endpoint.ts";
import {
  factsForDomain,
  factsOf,
  readManifest,
  refineContextServices,
  validateDomains,
  type ContextService,
  type ManifestEntry,
  type UpstreamFacts,
} from "./facts.ts";
import { eventsOf } from "./events.ts";
import {
  localeClassNameOf,
  renderLocaleDefinitions,
  renderLocaleIndex,
  renderSlotDefinitions,
  renderSlotIndex,
} from "./slot-render.ts";
import { readSlotFacts } from "./slots.ts";
import {
  contextDeclarationsOf,
  membersOf,
  missingParentsOf,
  moduleAugmentationFiles,
  parsePackage,
  tokenShapeOf,
  typeOriginsOf,
  type ContractMember,
  type ImportOrigin,
} from "./project.ts";
import { parseSync, type ParsedFile } from "./oxc.ts";
import {
  renderBrand,
  renderContract,
  renderEndpoint,
  renderEvents,
  renderIndex,
  renderTypeReexports,
  renderValueToken,
} from "./render.ts";
import { contractClassOf, contractFileNameOf, kebabOf } from "./render.ts";

/** 一个生成物。 */
export interface ArtifactFile {
  /** 相对仓库根的路径。 */
  readonly path: string;
  readonly text: string;
}

/** 一个本仓包的生成结果。 */
export interface PackageArtifacts {
  /** 本仓包名（`@morlay/dsh-shell`）。 */
  readonly owner: string;
  readonly files: readonly ArtifactFile[];
}

/** 生成参数。 */
export interface GenerateOptions {
  /** 上游根（`vendor/deepseek-harness`）。 */
  readonly upstreamRoot: string;
  /** 只生成这些上游包（空 = 映射里的全部）。 */
  readonly packages?: readonly string[];
  /**
   * 只生成这些**本仓包**的产物（空 = 全部）。
   *
   * 迁移按包推进时用它：一次只落一个包，提交粒度才是「一包一次」
   * （按上游包筛会把多个本仓包混在一批里）。
   */
  readonly owners?: readonly string[];
  /** 落盘（`false` = 只返回文本，供对照）。 */
  readonly write: boolean;
  /** 只产这些面（空 / `undefined` = 全部；与分域表的 `faces` 是 AND）。 */
  readonly faces?: readonly Face[] | undefined;
}

/**
 * 一个本仓包在仓库里的目录（先查 `packages/agent`，再 `packages/agent-ex`）。
 *
 * 不读 `pnpm-workspace.yaml`：只有两层可能，且这两层的目录名不能重复（`just audit` 守着
 * 「目录名 = 包名去 scope」），所以直接探两处比解析 workspace 更稳。
 * @param repoRoot - 仓库根。
 * @param owner - 本仓包名。
 * @returns 相对仓库根的目录；两处都没有时 `undefined`。
 */
async function layerDirOf(repoRoot: string, owner: string): Promise<string | undefined> {
  const dir = directoryOf(owner);
  // 三层都要查：映射里出现了 `@morlay/zephyr-app`（框架层），生成物也该落在它的 `src/contract/`。
  for (const layer of ["agent", "agent-ex", "zephyr"]) {
    const candidate = "packages/" + layer + "/" + dir;
    const text = await readFile(join(repoRoot, candidate, "package.json"), "utf8").catch(
      () => undefined,
    );
    if (text !== undefined) return candidate;
  }
  return undefined;
}

/**
 * 一个上游包的 endpoint 面（含承载 `@Remote` 的类名推断）。
 *
 * 承载类的类名 = `Context` 里那个 host 服务的**类型名**（`terminalController` 对应的 `TerminalController`）。
 * 不从组名推：组名是 `terminal`，类型名是 `TerminalController`，两者不同。
 * @param facts - 上游包事实。
 * @param upstreamRoot - 上游根。
 * @returns 方法面与 client 面的 Remote 类型名；生成不出时 `undefined`。
 */
async function endpointOf(
  facts: UpstreamFacts,
  upstreamRoot: string,
  owner: string,
  parsed: readonly ParsedFile[] | undefined,
): Promise<
  | readonly {
      readonly remote: NonNullable<ReturnType<typeof remoteFactsOf>>;
      readonly className: string;
      readonly signatures: ReadonlyMap<string, string>;
      readonly imports: ReadonlyMap<string, string>;
      /** 方法名 → （形参名 → wire 类型名）；`source: 'lookup'` 的形参才在里面。 */
      readonly lookupTypes: ReadonlyMap<string, ReadonlyMap<string, string>>;
    }[]
  | undefined
> {
  if (!facts.hasRemoteFace || facts.dir === null) return undefined;
  const packageDir = join(upstreamRoot, facts.dir);
  // **从产物读**（`lib/typert.remote-client.ts`），不从源码 AST 推。见 `endpoint-from-artifact.ts`。
  const artifactPath = join(packageDir, "lib", "typert.remote-client.ts");
  const artifactText = await readFile(artifactPath, "utf8").catch(() => undefined);
  // **读不出必须响**，且要能区分两种原因（否则下次不知道是哪种）：
  //   ① 产物不存在 → 上游产物缺失，sync 不完整；
  //   ② 产物里没 descriptors / TypertRemoteMap → 产物结构变了，读法要跟着改。
  if (artifactText === undefined) {
    throw new Error(
      `${facts.name} 的 lib/typert.remote-client.ts 不存在，但清单里 hasRemoteFace=true。` +
        "\n  → 上游产物缺失，sync 不完整（重新跑 `just prebuild` 的 typert 步骤）。",
    );
  }
  const artifact = readArtifactEndpoints(artifactText, artifactPath);
  if (artifact === undefined) {
    throw new Error(
      `${facts.name} 的产物里找不到 descriptors 或 TypertRemoteMap。` +
        "\n  → 产物结构变了，读法要跟着改（见 endpoint-from-artifact.ts 的头注）。",
    );
  }
  const hostService = facts.contextServices.find((service) => service.side === "host");
  if (hostService === undefined) return undefined;
  // `client` 面的 Remote 类型名：`TerminalController` → `TerminalRemote`。
  const className = hostService.typeName.replace(/Controller$/u, "") + "Remote";
  // **一个上游包可能暴露多组 wire 面**（`api/settings-controller` 同时有 `credentials` 与 `settings`）。
  // 只取第一组会静默丢掉其余组（实测 `dsh-setting` 少生成了 `settings.endpoint.ts`）。
  return Promise.all(
    artifact.groups.map(async (group) => {
      const signatures = new Map(group.methods.map((method) => [method.name, method.signature]));
      // **承载者优先**（与 contract / events 同一条红线）：产物里的 import 是写死的上游包名，
      // 本仓有承载者时别直连上游那一面。
      const imports = await withOwnersFirst(artifact.imports, owner, repoRootOf(upstreamRoot));
      // **引用了拿不到的类型的成员，最后要退回索引访问形态**——先记名字，返回时再裁签名。
      const unresolved = new Set<string>();
      // **签名里出现的类型名都要有 import**：产物（`lib/typert.remote-client.ts`）只给了一部分——
      // `SessionId` 这种在签名里、却从没进过 `artifact.imports` 表的，写出去就是 TS2304（实测 6 处：
      // `agent-teams` / `commands` / `user-questions` / `file-uploads` 的端点）。
      // 缺的那些按契约同一条规矩解析（承载者出口 → 直连上游），顺便也过 G9 闸。
      const needed = new Set<string>();
      for (const signature of signatures.values()) {
        for (const match of signature.matchAll(/\b[A-Z][A-Za-z0-9_]*\b/gu)) {
          const name = match[0];
          if (!imports.has(name)) needed.add(name);
        }
      }
      if (parsed !== undefined && needed.size > 0) {
        const resolved = await signatureSpecifiersOf(
          parsed,
          facts.name,
          upstreamRoot,
          owner,
          needed,
        );
        for (const name of needed) {
          // **端点面不写别名 import**：这些名字来自 typert 产物，产物那侧的 import 段是它自己的声明
          // （`endpoint-from-artifact.ts` 按局部名读）。这里只取说明符。
          const specifier = resolved.get(name)?.specifier;
          if (specifier !== undefined) imports.set(name, specifier);
        }
      }
      // **产物给的说明符要验证**：typert 产物里那张 import 表可能把类型记到「包根」，而包根其实
      // 只是 `import` 了它、没有 `export`（实测 `dsh-cua` 的 `CuaApplicationId` / `CuaSystemPermission`：
      // 写包根就是 TS2459「declares locally, but not exported」）。验证不过就用 `subpathOfType` 找真入口。
      // **上游说明符（含外部包）也要验**：`dsh-client-ui-chat` 的 `ToolCallId` 就是上游没导出的名字，
      // 留着它会写 TS2305；验不过就删掉、让该成员退回 `Parameters/ReturnType` 形态。
      for (const [name, specifier] of Array.from(imports)) {
        if (specifier.startsWith("@morlay/")) continue;
        if (await exportsTypeFromSpecifier(upstreamRoot, specifier, name, false)) continue;
        const upstreamPackage = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
        const resolvedUpstream = await subpathOfType(upstreamRoot, upstreamPackage, name).catch(
          () => "",
        );
        if (resolvedUpstream !== "" && resolvedUpstream !== specifier) {
          imports.set(name, resolvedUpstream);
          continue;
        }
        imports.delete(name);
        unresolved.add(name);
      }
      for (const [name, specifier] of Array.from(imports)) {
        if (!specifier.startsWith(facts.name)) continue;
        if (await exportsTypeFromSpecifier(upstreamRoot, specifier, name)) continue;
        const resolved = await subpathOfType(upstreamRoot, facts.name, name);
        if (resolved !== "") {
          imports.set(name, resolved);
          continue;
        }
        // **找不到出处就不 import**：留着只会写出 TS2305。
        imports.delete(name);
        unresolved.add(name);
      }
      // **承载者出口给不出唯一答案时 → 直连上游**（与判环同一条原则）。
      //
      // `RemoteStream` 在 zephyr-app 名下有**两个含义不同**的定义（`dsh-api-gateway/client` 是 2 参数、
      // `dsh-typert-protocol` 是 1 参数），本仓把两个上游都归 zephyr-app ⇒ 一个名字两个定义，
      // 承载者出口**给不出唯一答案**。歧义不该被承载者出口伪装成唯一：用产物里记的**原始上游说明符**直连。
      for (const [name, specifier] of Array.from(imports)) {
        if (!specifier.startsWith("@morlay/")) continue;
        const carrier = /^(@morlay\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
        if ((await ensureCarrierExportsType(repoRootOf(upstreamRoot), carrier, name)) === "already")
          continue;
        const candidates: string[] = [];
        for (const entry of DOMAINS) {
          if (entry.owner !== carrier) continue;
          const found = await subpathOfType(upstreamRoot, entry.upstream, name).catch(() => "");
          if (found !== "") candidates.push(found);
        }
        // **候选多于一个时，按「wire 词汇的家」定夺**：`RemoteStream` 上游有两份——
        // `dsh-api-gateway/client` 的**运行时载具**（`class RemoteStream<Item>`，单参数，浏览器侧 `$stream` 用）
        // 与 `dsh-typert-protocol` 的**wire 类型**（`type RemoteStream<Out, In = never>`，双参数）。
        // 端点签名是 wire 面（`RemoteStream<TerminalFrame, TerminalInput>`），所以取 typert 协议那份；
        // 写成载具那份就是 TS2314（实测 `terminal.endpoint.ts`）。
        // 剩下的多义名字仍然不猜：退回 `Parameters/ReturnType` 形态需要上游那个 Remote 的**类型**，
        // 而 `<包>/remote` 的 default 是插件值（`InstanceType<…>` 过不了约束，实测 TS2344）——那是另一件事。
        const wireHome = candidates.filter((each) =>
          each.startsWith("@deepseek-ai/dsh-typert-protocol"),
        );
        if (candidates.length !== 1 && wireHome.length !== 1) continue;
        const picked = (candidates.length === 1 ? candidates : wireHome)[0];
        if (picked === undefined) continue;
        // 入选的那个说明符也要验：它可能是包根，而那个名字其实在 `./client`。
        if (await exportsTypeFromSpecifier(upstreamRoot, picked, name)) {
          imports.set(name, picked);
          continue;
        }
        const pickedPackage = /^(@[^/]+\/[^/]+)/u.exec(picked)?.[1] ?? picked;
        const resolvedUpstream = await subpathOfType(upstreamRoot, pickedPackage, name).catch(
          () => "",
        );
        imports.set(name, resolvedUpstream === "" ? picked : resolvedUpstream);
      }
      // **`source: 'lookup'` 的形参：类型要换成 wire 类型**（`codec.typeSymbol`），不是宿主形参类型。
      // 说明符走与契约签名同一套三步（承载者出口 → 语义入口 → 包根），顺带把 import 补进 `imports`。
      const lookupNames = new Set(
        group.methods.flatMap((method) => [...method.lookupTypes.values()]),
      );
      if (parsed !== undefined && lookupNames.size > 0) {
        const resolved = await signatureSpecifiersOf(
          parsed,
          facts.name,
          upstreamRoot,
          owner,
          lookupNames,
        );
        for (const name of lookupNames) {
          const specifier = resolved.get(name)?.specifier;
          if (specifier !== undefined) imports.set(name, specifier);
        }
      }
      return {
        remote: {
          namespace: group.namespace,
          methods: group.methods.map((method) => ({
            name: method.name,
            mode: method.mode,
            parameters: method.parameters,
          })),
        },
        lookupTypes: new Map(
          group.methods.map((method) => [method.name, method.lookupTypes] as const),
        ),
        className,
        // **引用了拿不到的类型的成员退回索引访问形态**（`Parameters<X["m"]>`）：形态差一点，但永远正确。
        signatures:
          unresolved.size === 0
            ? signatures
            : new Map(
                [...signatures].filter(
                  ([, signature]) =>
                    ![...unresolved].some((name) =>
                      new RegExp("\\b" + name + "\\b", "u").test(signature),
                    ),
                ),
              ),
        imports,
      };
    }),
  );
}
/**
 * 上游**模块增补**的索引：目标上游包 → 含该增补的解析结果。
 *
 * 上游有一类包**自己没有契约面**，只用 `declare module '<别的包>' { interface X { … } }` 给别人声明
 * 的接口加成员（`dsh-typert-registry` 就是：`shape: "values"`、两张 `contextServices` 都空，但给
 * protocol 的 `TypertRegistryContract` 加了 `register` / `get` / `list` / `resolve` / … 7 个方法）。
 *
 * **这件事不由分域表承担**：`domains.ts` 只回答「上游包归我们的哪个包」。
 * 清单先把范围收窄到「`installed` + 自己没有 `contextServices` + 不在分域表」的包，
 * 再文本扫 `declare module "<目标>"`（目标是分域表里的包才算），只有命中才 parse——parse 是 AST，贵。
 * @param upstreamRoot - 上游根（绝对路径）。
 * @param manifest - `package-exports.json` 的 `packages`。
 * @returns 目标包名 → 解析结果（多个增补包合并到同一目标）。
 */
async function moduleAugmentationIndex(
  upstreamRoot: string,
  manifest: Readonly<Record<string, ManifestEntry>>,
): Promise<Map<string, readonly { packageName: string; files: readonly ParsedFile[] }[]>> {
  const index = new Map<string, readonly { packageName: string; files: readonly ParsedFile[] }[]>();
  const inDomains = new Set(DOMAINS.map((entry) => entry.upstream));
  for (const [name, entry] of Object.entries(manifest)) {
    if (inDomains.has(name)) continue;
    if (typeof entry.dir !== "string") continue;
    if (entry.usage !== "installed") continue;
    const facts = factsOf(manifest, name);
    // **只可能是纯增补包**：自己有契约面的包不靠 `declare module` 给别人的接口加成员。
    if (facts === undefined || facts.contextServices.length > 0) continue;
    const targets = await declaredModuleTargetsOf(join(upstreamRoot, entry.dir, "src"));
    const relevant = [...targets].filter((target) => inDomains.has(target));
    if (relevant.length === 0) continue;
    const files = await parsePackage(join(upstreamRoot, entry.dir));
    for (const target of relevant) {
      // **带上「这些文件属于哪个包」**：增补文件里的相对 import 要按**它自己的包**解析，
      // 不是按被增补的那个包（`registry` 的 `./types.js` 指向 registry 的 types，不是 protocol 的）。
      index.set(target, [...(index.get(target) ?? []), { packageName: name, files }]);
    }
  }
  return index;
}

/**
 * 契约的**跨包父接口**所在的包（父接口名 → 那个包的解析结果）。
 *
 * 上游把一面拆在多个包时会 `interface A extends B`，而 `B` 在另一个包里
 * （`ClientRemote extends TypertClientRemote`）。只在本包找父接口的后果是**静默少成员**：
 * 契约编得过、消费方读 `$mount` 时才 `undefined is not a function`。
 *
 * **最多三轮**：父接口链可能跨两个包（A 在 X、B 在 Y、C 在 Z），每轮把新解析到的包并进池再查一次。
 * 解析不到的（名字不在 import 表、或那个包不在清单里）留在池外——契约缺成员会由下游的覆盖守卫抓。
 * @param files - 本包的解析结果。
 * @param packageName - 本包名。
 * @param typeName - 契约名。
 * @param upstreamRoot - 上游根。
 * @param manifest - `package-exports.json` 的 `packages`。
 * @returns 外部包池。
 */
async function externalParentsOf(
  files: readonly ParsedFile[],
  packageName: string,
  typeName: string,
  upstreamRoot: string,
  manifest: Readonly<Record<string, ManifestEntry>>,
): Promise<Map<string, { packageName: string; files: readonly ParsedFile[] }>> {
  const externals = new Map<string, { packageName: string; files: readonly ParsedFile[] }>();
  if (files.length === 0) return externals;
  const origins = typeOriginsOf(files, packageName);
  for (let round = 0; round < 3; round += 1) {
    const pool = [...files, ...[...externals.values()].flatMap((each) => each.files)];
    const missing = missingParentsOf(pool, typeName).filter((name) => !externals.has(name));
    if (missing.length === 0) break;
    let loaded = false;
    for (const name of missing) {
      // 父接口在哪个包：看**说明符**（别名只改名字，不改出处）。
      const specifier = origins.get(name)?.specifier;
      if (specifier === undefined) continue;
      const parentPackage = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
      if (parentPackage === packageName) continue;
      const dir = manifest[parentPackage]?.dir;
      if (typeof dir !== "string") continue;
      externals.set(name, {
        packageName: parentPackage,
        files: await parsePackage(join(upstreamRoot, dir)),
      });
      loaded = true;
    }
    if (!loaded) break;
  }
  return externals;
}

/**
 * 一个上游包源码里 `declare module "<目标>"` 声明的目标包名。
 *
 * 文本扫（只判「有没有、指向谁」，不值得为它解析整棵树）。
 * @param dir - 该包的 `src` 目录。
 * @returns 目标包名集合。
 */
async function declaredModuleTargetsOf(dir: string): Promise<Set<string>> {
  const targets = new Set<string>();
  const walk = async (current: string): Promise<void> => {
    for (const item of await readdir(current, { withFileTypes: true }).catch(() => [])) {
      if (["node_modules", "dist", "__tests__", "tests"].includes(item.name)) continue;
      const path = join(current, item.name);
      if (item.isDirectory()) {
        await walk(path);
        continue;
      }
      if (!item.name.endsWith(".ts") || item.name.endsWith(".d.ts")) continue;
      const text = await readFile(path, "utf8").catch(() => "");
      for (const match of text.matchAll(/declare module ["']([^"']+)["']/gu)) {
        if (match[1] !== undefined) targets.add(match[1]);
      }
    }
  };
  await walk(dir);
  return targets;
}

/**
 * 生成一批契约与端点。
 * @param options - 生成参数。
 * @returns 每个本仓包的产物（按包名排序、文件按路径排序）。
 * @throws 分域映射有问题时（拼错 / 多余 / 归属重复）。
 */
export async function generateContracts(options: GenerateOptions): Promise<PackageArtifacts[]> {
  const { upstreamRoot, write } = options;
  const repoRoot = join(upstreamRoot, "..", "..");
  const manifest = await readManifest(repoRoot);
  const problems = await validateDomains(manifest, upstreamRoot);
  if (problems.length > 0) {
    throw new Error(
      "分域映射有问题：\n" +
        problems.map((problem) => "  " + problem.upstream + ": " + problem.reason).join("\n"),
    );
  }
  // **空数组 = 不筛**（CLI 不带包名时 positionals 是 `[]`，不能当成「只生成 0 个」）。
  const only =
    options.packages === undefined || options.packages.length === 0
      ? undefined
      : new Set(options.packages);
  // **本次的面筛选**（`--face`）：空 = 全部。与分域表的 `faces` 是 AND（见 faces.ts）。
  const onlyFaces = options.faces;
  const results: PackageArtifacts[] = [];
  // **模块增补索引**（目标上游包 → 含该增补的解析结果）：上游有一类包自己不声明 `Context` 服务，
  // 只用 `declare module '<别的包>' { interface X { … } }` 给别人声明的接口加成员。
  // 那件事**不由分域表承担**——`domains.ts` 只回答「上游包归我们的哪个包」；这里从清单自动发现。
  const augmentations = await moduleAugmentationIndex(upstreamRoot, manifest);
  /** 某个上游包 + 某个接口的增补文件（展平）。 */
  const augmentationFilesOf = (upstream: string, typeName: string): readonly ParsedFile[] =>
    (augmentations.get(upstream) ?? []).flatMap((group) =>
      moduleAugmentationFiles(group.files, upstream, typeName),
    );
  // **位置定义面**：读上游 `SlotMap` 的声明（清单没有这一面，只能读源码）。一次读全映射里的
  // 上游包——「同一个键只能有一处声明」要跨包看；渲染时再按 owner 与 `--packages` 筛。
  const slotPackages: Record<string, string | null> = {};
  for (const entry of DOMAINS) {
    slotPackages[entry.upstream] = factsOf(manifest, entry.upstream)?.dir ?? null;
  }
  // **owner props 的出处要跨包找**：一部分 owner 类型声明在别的上游包里
  // （`MarkdownDelegateFenceInfo` 属 `dsh-client-ui-primitives`）。搜索池 = 清单里所有已安装包——
  // 只有它们能从本仓的 `node_modules` 里解析到，写别的包就是 TS2307。
  const installedPackages: Record<string, string | null> = {};
  for (const [name, entry] of Object.entries(manifest)) {
    if (entry.usage !== "installed") continue;
    installedPackages[name] = typeof entry.dir === "string" ? entry.dir : null;
  }
  const slotFactsByUpstream = new Map(
    (await readSlotFacts(upstreamRoot, slotPackages, installedPackages)).map((item) => [
      item.upstream,
      item,
    ]),
  );

  // 过期生成物（带 @generated 头注、但本次不再产出的旧文件）。
  const staleReport: string[] = [];
  // **不可判定**的服务：那个名字在上游包里既没有类型声明也没有值声明。
  // 不许默认落值令牌（那正是这一轮 15 个误判的成因），攒起来全轮跑完再报。
  const undecidable: string[] = [];
  // **产物引用了一个上游拿不到的名字**（每条 `import type` 都过一遍，见 `unresolvableUpstreamImportsOf`）。
  const unresolvableImports: string[] = [];
  // G11 的承载者出口补全：**全轮跑完再写**（承载者自己的重生成会把 index.ts 整个重建）。
  const allCarrierAdditions: { owner: string; typeName: string; from: string }[] = [];
  const onlyOwners =
    options.owners === undefined || options.owners.length === 0
      ? undefined
      : new Set(options.owners);
  for (const owner of owners()) {
    if (onlyOwners !== undefined && !onlyOwners.has(owner)) continue;
    const layerDir = await layerDirOf(repoRoot, owner);
    if (layerDir === undefined) {
      throw new Error(
        "本仓包不存在：" + owner + "（映射里写了它，但 packages/{agent,agent-ex,zephyr} 都没有）",
      );
    }
    // 契约面目录（相对包根）。所有包一律平铺 `src/contract/`——与 agent 层一致。
    // `zephyr-app` 的手写 barrel（编排不是定义）住 `src/contract/_internal/index.ts`，由 `hasInternalIndex` 判、
    // `renderIndex` 排第一转出；不需要为它换目录。
    const contractDir = "src/contract";
    const facts = factsForDomain(owner, manifest).filter(
      (entry) => only === undefined || only.has(entry.name),
    );
    const files: ArtifactFile[] = [];
    const contractFiles: string[] = [];
    // 走了特殊处置的服务（值令牌 / 空契约），供输出时打日志——**不静默跳过**。
    const skipped: string[] = [];

    const endpointFiles: string[] = [];
    // 位置定义面（`slot-definitions`）：一个上游包一份文件，不进 index（这一面不产 barrel）。
    const slotFiles: string[] = [];
    const slotArtifacts: ArtifactFile[] = [];
    // G11 要补的承载者出口（写入放到全轮之后，见 `applyCarrierAdditions`）。
    const carrierAdditions: { owner: string; typeName: string; from: string }[] = [];
    // **一个本仓包里，同一个 `Context` 键同一侧只该有一个契约**（去重键是 `侧|键`，不是 `上游包|键`）。
    // 实测 `dsh-api-gateway` 与 `dsh-api-remotes` 都声明 `ctx.remote: ClientRemote`，而后者的类型是
    // 从前者 `export type` 出来的**同一个类型**——按上游包去重会产出两个同名文件，后写的静默覆盖前一个。
    // 类型来源取**定义者**（在源码里真 `class` / `interface` / `type` 声明它的那个），不取转出者。
    const parsedCache = new Map<string, readonly ParsedFile[]>();
    for (const entry of facts) {
      if (entry.dir === null) continue;
      parsedCache.set(entry.name, await parsePackage(join(upstreamRoot, entry.dir)));
    }
    // **位置定义面**：一个上游包一份 `<UI 域>/slots/<上游包名去 scope>.slots.ts`，目录里再出一个
    // `index.ts`（barrel）。父子边（`children`）写进 `@Slot` 元数据：子位置类只在同承载包内可引，
    // 跨包的边由渲染器跳过并点名（框架层的位置子表多属上层包，引类会反向依赖上层）。
    const slotDir = SLOT_DIR;
    const slotPackagesOfOwner = upstreamsOf(owner).filter((slotDomain) => {
      if (only !== undefined && !only.has(slotDomain.upstream)) return false;
      // **`faces` 是覆盖推断的唯一开关**（与契约面同一条）：写了就只产列出来的那些。
      if (slotDomain.faces !== undefined && !slotDomain.faces.includes("slot-definitions"))
        return false;
      // 本次 `--face` 没列位置定义面 → 不产。
      if (!faceEnabled(onlyFaces, "slot-definitions")) return false;
      return slotFactsByUpstream.has(slotDomain.upstream);
    });
    /** 同承载包里本次生成的位置键 → 文件名（`children` 引子位置类用）。 */
    const slotFileOfKey = new Map<string, string>();
    for (const slotDomain of slotPackagesOfOwner) {
      const slotPackage = slotFactsByUpstream.get(slotDomain.upstream);
      if (slotPackage === undefined) continue;
      const fileName = slotFileNameOf(slotPackage.upstream);
      for (const slot of slotPackage.slots) slotFileOfKey.set(slot.key, fileName);
    }
    for (const slotDomain of slotPackagesOfOwner) {
      const slotPackage = slotFactsByUpstream.get(slotDomain.upstream);
      if (slotPackage === undefined) continue;
      if (slotPackage.slots.length === 0 && slotPackage.factories.length === 0) continue;
      const fileName = slotFileNameOf(slotPackage.upstream);
      slotFiles.push(fileName);
      slotArtifacts.push({
        path: layerDir + "/" + slotDir + "/" + fileName,
        text: renderSlotDefinitions({
          upstream: slotPackage.upstream,
          owner,
          fileName,
          files: slotFileOfKey,
          slots: slotPackage.slots,
          factories: slotPackage.factories,
        }),
      });
    }
    if (slotFiles.length > 0) {
      slotArtifacts.push({
        path: layerDir + "/" + slotDir + "/index.ts",
        text: renderSlotIndex(slotFiles),
      });
    }
    // **字典命名空间**：上游 `LocaleNamespaceMap` 的每条 → 一个 `@Locale({ ns })` 的字典类（`src/ui/locales/`）。
    const localeDir = "src/ui/locales";
    const localeFiles: string[] = [];
    const localeArtifacts: ArtifactFile[] = [];
    const localeDictionaryNames: { file: string; className: string }[] = [];
    for (const slotDomain of slotPackagesOfOwner) {
      if (!faceEnabled(onlyFaces, "locale-definitions")) continue;
      const slotPackage = slotFactsByUpstream.get(slotDomain.upstream);
      if (slotPackage === undefined || slotPackage.locales.length === 0) continue;
      // 自动注册清单只列「被转换产物接管的字典」（上游 apply 不再运行、没人替它注册的）：
      // 仍由上游适配行运行 apply 的包（layout / theme / sidebar-right / locale）自己注册，重复注册会抛。
      if (CONVERTED_UPSTREAMS.has(slotPackage.upstream))
        for (const locale of slotPackage.locales)
          localeDictionaryNames.push({
            file: slotFileNameOf(slotPackage.upstream).replace(/\.slots\.ts$/u, ".locales.ts"),
            className: localeClassNameOf(locale.ns),
          });
      const fileName = slotFileNameOf(slotPackage.upstream).replace(/\.slots\.ts$/u, ".locales.ts");
      localeFiles.push(fileName);
      localeArtifacts.push({
        path: layerDir + "/" + localeDir + "/" + fileName,
        text: renderLocaleDefinitions({
          upstream: slotPackage.upstream,
          locales: slotPackage.locales,
        }),
      });
    }
    if (localeFiles.length > 0) {
      localeArtifacts.push({
        path: layerDir + "/" + localeDir + "/index.ts",
        text: renderLocaleIndex(localeFiles, localeDictionaryNames),
      });
    }

    const winnerOf = new Map<string, { upstream: string; typeName: string }>();
    for (const entry of facts) {
      const parsed = parsedCache.get(entry.name);
      if (parsed === undefined) continue;
      const declared = contextDeclarationsOf(parsed);
      for (const service of refineContextServices([...declared.values()], entry.contextServices)) {
        const identity = service.side + "|" + service.key;
        const current = winnerOf.get(identity);
        if (current === undefined) {
          winnerOf.set(identity, { upstream: entry.name, typeName: service.typeName });
          continue;
        }
        // **换人只换一次方向：定义者胜出**（原先那个是转出者、这个是定义者 → 换成这个）。
        if (!declaresTypeIn(parsed, service.typeName)) continue;
        const currentParsed = parsedCache.get(current.upstream) ?? [];
        if (declaresTypeIn(currentParsed, current.typeName)) continue;
        winnerOf.set(identity, { upstream: entry.name, typeName: service.typeName });
      }
    }
    for (const entry of facts) {
      const parsed = parsedCache.get(entry.name);
      // A + C：每个 Context 服务一个契约文件（**不裁剪**：`contextServices` 有什么产什么）。
      const domainEntry = upstreamsOf(owner).find((item) => item.upstream === entry.name);
      // **用上游源码补全 Context 成员的细信息**：清单只存「键 → 首个标识符」，
      // `import(...)` 型与 `typeof <值>` 型都不够（前者要路径、后者要知道它不是服务面）。
      const declarations = parsed === undefined ? new Map() : contextDeclarationsOf(parsed);
      const services = refineContextServices([...declarations.values()], entry.contextServices);
      for (const service of services) {
        // **`faces` 是覆盖推断的唯一开关**：不写就按清单推（有 contextServices 就产契约），
        // 写了就只产列出来的那些。`[]` = 这一面我们**不承载**（手写在 `_internal/` 里，见
        // `dsh-agent` 的 `launch-environment`：值槽不是服务，投影成抽象类会把实例压回快照槽）。
        const faces = domainEntry?.faces;
        const face = service.side === "client" ? "contract-client" : "contract";
        if (faces !== undefined && !faces.includes(face)) continue;
        // 本次 `--face` 没列这个契约面 → 不产。
        if (!faceEnabled(onlyFaces, face)) continue;
        // **同一个键同一侧只生成一份**：不是赢家就跳过（见上面 `winnerOf`）。
        const winner = winnerOf.get(service.side + "|" + service.key);
        if (winner !== undefined && winner.upstream !== entry.name) {
          skipped.push(
            entry.name +
              "#" +
              service.key +
              " → 与 " +
              winner.upstream +
              " 同一个键同一侧，只生成一份",
          );
          continue;
        }
        // **`unknown` 表示「这个 Context 条目不是类型契约」**（`typeof X` / 标量 / 解析不出的形态，
        // 见 `facts.ts` 的 `firstIdentifierOf`）。跳过它，**不要拿文件名兜底**——
        // 兜底会产出 `unknown.contract.ts` 这种没有语义的文件，`contractNames` 也不该给它用
        // （那是给「类型名读得到但不好看」的）。
        if (service.typeName === "unknown" || service.typeName === "") {
          skipped.push(entry.name + "#" + service.key + " → 不是类型契约（unknown），跳过");
          continue;
        }
        // **嵌套键是子服务，不产契约**：`connection.authentication` 是 `connection` 的子服务
        // （上游同一个包里的 `ConnectionAuthentication`，README：「mounts the same-package … as the
        // independent nested service」）。它已经作为 `Connection.authentication` 的**成员类型**表达出来，
        // 再产一份同名抽象类就是与那条 import 撞名（TS2440）。
        if (service.key.includes(".")) {
          skipped.push(entry.name + "#" + service.key + " → 嵌套键（子服务），不产契约");
          continue;
        }
        // **值令牌只有一支：上游那个名字在该包里只有「值身份」**（`export const` / 函数值，
        // 且包里没有同名类型声明）——用户的判据：「上游是类型的，就没有可能用 `InjectionToken`，
        // `InjectionToken` 只有纯 plain-object 用的」。
        //
        // 判据落在**声明形态**上，不落在发布方式上：上游用 `ctx.provide(键, …)` 挂它，说的是
        // 「怎么发布」，跟它是类的面还是纯值毫无关系（上一版按 `.provide` 判，把全仓 15 个
        // class / interface 的面误判成令牌）。
        //
        // **判不出不许默认当值令牌**：既没有类型声明也没有值声明的名字进「不可判定」清单、
        // 不产值令牌——默认落值令牌正是那 15 个误判的成因。
        const identity = upstreamValueOnlyOf(parsed ?? [], service.typeName);
        // **第二条判据（值槽）**：有类型身份，但那个类型的**形状是 plain-object**（Record / 映射 / 全数据属性对象）。
        // 两条判据的区别：`upstreamValueOnlyOf` 从**声明侧**看（那个名字有没有类型声明），这条从**类型形状**看
        // （有类型声明时，那个类型是不是纯数据）。别合并——`interface Foo {}` 与 `Record<string, X>` 的成员数
        // 都是 0，但前者是空对象类型（走抽象类）、后者是 plain-object（走令牌）。
        const shape =
          identity === "type" || identity === "unknown"
            ? tokenShapeOf(
                [...(parsed ?? []), ...augmentationFilesOf(entry.name, service.typeName)],
                service.typeName,
              )
            : "face";
        if (identity === "unknown" && shape !== "plain-object") {
          undecidable.push(
            entry.name +
              "#" +
              service.key +
              " → " +
              service.typeName +
              "（包里找不到声明，不产值令牌）",
          );
          continue;
        }
        if (identity === "value" || shape === "plain-object") {
          const tokenName = contractNameOf(service.key, service.side);
          const tokenFile = contractFileNameOf(service);
          files.push({
            path: layerDir + "/" + contractDir + "/" + tokenFile,
            text: renderValueToken(entry, service.key, service.typeName, tokenName, {
              // 只有「只有值身份」才用 `typeof`；plain-object 值槽有类型身份，直接用类型。
              asValue: identity === "value",
              // **说明符与契约成员同一套解析**：承载者出口 → 上游语义入口 → 包根。
              importSpecifier: await valueTokenSpecifierOf(
                entry,
                service.typeName,
                upstreamRoot,
                owner,
                carrierAdditions,
              ),
            }),
          });
          contractFiles.push(tokenFile);
          skipped.push(`${entry.name}#${service.key} → 值令牌（InjectionToken）`);
          continue;
        }
        // **跨包父接口先并进来**：`ClientRemote extends TypertClientRemote` 的 `$mount` / `$on` 在父接口上，
        // 而父接口住在另一个包——只在本包找会把它们静默丢掉（契约编得过，消费方运行期读到 `undefined`）。
        const externals =
          parsed === undefined
            ? undefined
            : await externalParentsOf(parsed, entry.name, service.typeName, upstreamRoot, manifest);
        // **成员来源三选一**：`import(...)` 型要跟路径去读那个文件；普通型从本包解析结果投影。
        const members =
          service.importPath !== undefined && entry.dir !== null
            ? await importMembersOf(
                join(upstreamRoot, entry.dir),
                parsed ?? [],
                service.declaredIn,
                service.importPath,
                service.typeName,
              )
            : parsed === undefined
              ? []
              : membersOf(
                  membersSourceOf(
                    [
                      ...(parsed ?? []),
                      // **只并「确实增补了这个接口」的文件**（按「模块名 + 接口名」两件判）：把整包并进来
                      // 会把不相干包里的同名接口串到一起。
                      ...augmentationFilesOf(entry.name, service.typeName),
                    ],
                    service,
                  ),
                  service.typeName,
                  externals,
                );
        const className = contractNameOf(service.key, service.side);
        const fileName = contractFileNameOf(service);
        // 服务类型该从哪个出口取：老规矩（包根 / `client` 面）只是**假设**——上游不一定转出那个类
        // （`dsh-timeline` 的 `TimelineStorage` 只被 `src/index.ts` import 进来用，没有 export）。
        // 验证不过就按 `subpathOfType` 找真入口（可能落到 `src/*` 深路径：那是**上游没转出**，保留并报）。
        // **`import("./x.ts")` 型**：路径是相对**声明所在文件**的，要解析成真出口（见 `specifierOfDeclaredImport`）。
        const serviceSpecifier =
          service.importPath !== undefined && entry.dir !== null && service.declaredIn !== undefined
            ? await specifierOfDeclaredImport(
                upstreamRoot,
                entry.name,
                join(upstreamRoot, entry.dir),
                service.declaredIn,
                service.importPath,
              )
            : await serviceSpecifierOf(entry, service, upstreamRoot);
        // **签名里有拿不到出处的类型名 → 该成员退回索引访问形态**。
        //
        // 上游有些签名引用了**本文件私有**的类型（`type SlotInjectionEffect = (() => void) | …` 只声明
        // 不导出），那种名字**没有任何入口能 import**：照抄签名就是 TS2304，内联定义又等于重建类型
        // （违反「源码就是答案」）。退回 `Parameters<Service["m"]>` / `ReturnType<…>` 让 TS 自己从上游
        // 类型里取——那是生成器本来就有的一支（`signature` 缺失时走它）。
        const typeSpecifiers =
          parsed === undefined
            ? undefined
            : await signatureSpecifiersOf(
                parsed,
                entry.name,
                upstreamRoot,
                owner,
                // **只收「签名里真出现」的类型名**：`typeRefs` 是 AST 上「可能引用到」的集合，
                // 成员节点带着方法**体**，体里用到的类型也在内（`project.ts` 的 `typeRefsOf` 注释写明了这点）。
                // 不过滤就会替签名根本没引用的名字去找承载者出口——实测 `CompactionEngine` 的体用了
                // `ToolResultMessage`，`dsh-session` 的 `contract/index.ts` 因此多出一条**零消费**的
                // `export type`（把 `--write` 写脏了别的包）。判据与 `render.ts` 的 import 过滤同一口径。
                new Set(
                  members.flatMap((member) =>
                    member.signature === undefined
                      ? []
                      : (member.typeRefs ?? []).filter((name) =>
                          new RegExp("\\b" + name + "\\b", "u").test(member.signature ?? ""),
                        ),
                  ),
                ),
                // 父接口所在包的 import 表：成员的类型名在**那个包**里才有说明符。
                externals,
              );
        const renderable =
          typeSpecifiers === undefined
            ? members
            : members.map((member) => {
                // **成员自己的泛型参数不算「缺 import」**：`append<K extends keyof Map>(…, type: K, …)`
                // 里的 `K` 是这条签名自己声明的，它没有、也不该有说明符。
                // 不排除它，这条签名就会被误判成「有拿不到出处的名字」而退回索引访问形态——
                // 那会**丢掉泛型相关性**（`type` 与 `change` 的联动）并抹掉一串 import（实测 4 个文件）。
                const generics = genericParamsOf(member.signature);
                // **只看签名里真出现的名字**：`typeRefs` 扫的是整个成员节点（含方法**体**），
                // 体里的类型（`register` 里的 `Registered`）没有说明符也不该有——照它判，整条签名会被丢掉，
                // 于是全仓 25 个生成物退回 `Parameters<X["m"]>`。与上面 `needed` 同一口径。
                const referenced = (member.typeRefs ?? []).filter((name) =>
                  new RegExp("\\b" + name + "\\b", "u").test(member.signature ?? ""),
                );
                const resolvable = referenced.every(
                  (name) =>
                    typeSpecifiers.has(name) ||
                    BUILTIN_TYPES.has(name) ||
                    generics.has(name) ||
                    name === service.typeName,
                );
                // **人工指定的「走索引访问」成员**（`domains.ts` 的 `indexedAccessMembers`）：
                // 泛型约束依赖别的上游包的 declaration merging 时，抄原文就是 TS2344。
                const forcedIndexed =
                  domainEntry?.indexedAccessMembers?.[service.key]?.includes(member.name) === true;
                return resolvable && !forcedIndexed ? member : { ...member, signature: undefined };
              });
        // **注册名 = `Context` 的键，一律写、无例外**（用户的判据）：
        //
        // 上游 `declare module '@deepseek-ai/cordis' { interface Context { typert: TypertRegistryContract } }`
        // 那个**键就是注册名**——`super(ctx, 'typert')` 与 `provide('configForms', x)` 都是它。所以不需要
        // 「按上游发布形态分类」那一层：分类是为了猜 name，而 name 一直都有。
        //
        // 两条注册路径也都成立：适配行（`fromCordis` + Service 类）走 `mount()` → `new upstream(ctx)` →
        // 上游构造里自己 `super(ctx, name)`；非适配行（自造实现）走 `bootstrap` 的 `provide(meta.name, instance)`
        // ——注册的正是契约名 = 键，也正是它要替代的那个服务。
        const faceShape = shapeOf(domainEntry, service.key);
        // 服务类型是上游入口的 default 导出时，契约的 import 要写 `import type X from "…"`。
        const defaultExport =
          (serviceSpecifier === undefined || serviceSpecifier === entry.name) &&
          (await declaresDefaultExportAtRoot(entry, service.typeName, upstreamRoot));
        const contractText = renderContract(entry, service, renderable, {
          className,
          shape: faceShape,
          // **`project` 一律等于 `Context` 的键**（名字就是那个键，见上面的注释）。
          //
          // **`wrap` 不写 name**：它的语义是「包一个上游实例」，而那个实例是 cordis `Service` 子类，
          // 构造里 `super(ctx, '键')` 自己就注册了同一个名字。契约再写一次 name，装配期就是两处往同一个
          // 名字上注册（实测 `service "webTerminals" has been registered at <root>`：
          // 行注册契约实例、`new ClientTerminals(ctx, …)` 注册上游实例，后者必炸）。
          ...(faceShape === "wrap" ? {} : { injectableName: service.key }),
          wrappedField: wrappedFieldOf(domainEntry, service.key, service.typeName),
          ...(serviceSpecifier === undefined ? {} : { serviceSpecifier }),
          ...(defaultExport ? { defaultExport: true } : {}),
          // **必须传**：签名叫的是原文（`spec: JobSpec`），那些类型名各自要有 import。
          // 上轮漏了这一步，产物「有签名、没 import」而 lint 不红（可选参数不传也合法）。
          ...(typeSpecifiers === undefined ? {} : { typeSpecifiers }),
        });
        // **契约面不转出上游类型**：只有 brand 有独立的 `*.brand.ts`。
        // 消费方要类型就直连上游——契约面 1:1 投影上游服务面，不当类型中转站。
        files.push({ path: layerDir + "/" + contractDir + "/" + fileName, text: contractText });
        contractFiles.push(fileName);
      }
      // E：上游事件（`interface Events` 的投影）。**上游的事件也是上游面**，所以生成；
      // 我们自己加的事件走 `_internal/events.ts`。
      // 事件面与 brand 同属契约面（同一个目录、同一个 index）：`--face` 关掉契约两面就不产。
      const contractFaceOn =
        faceEnabled(onlyFaces, "contract") || faceEnabled(onlyFaces, "contract-client");
      if (parsed !== undefined && domainEntry?.noEvents !== true && contractFaceOn) {
        const events = eventsOf(parsed);
        if (events.length > 0) {
          // **一上游包一文件**：一个 owner 接多个上游包时，合并成一个 `events.ts` 就看不出
          // 「这个事件属于哪个上游面」。分文件后与上游一一对应（`events.agent.ts` / `events.tools.ts`）。
          // 文件名与 `{name}.contract.ts` **同一套规则**：`{name}` 取上游包短名，
          // 于是三面（contract / events / endpoint）排序后自然按包聚在一起：
          // `agent.contract.ts` / `agent.events.ts` / `agent-default-model.contract.ts`。
          const eventFile = shortNameOf(entry.name) + ".events.ts";
          // **载荷类型名按「事件声明所在文件」解析**：整包表里同名的另一处会盖掉局部绑定
          // （`dsh-client-connection` 的 `ServerResponse`：`connection/request` 里是 `node:http` 的，
          // 而 `rpc-schema` / `client/api` 转出的是上游 RPC 信封的同名接口——类型上不报错，语义是另一回事）。
          // 单文件表取不到的，再用整包表兜底（签名里用到的类型多半由声明文件自己 import）。
          const wholeOrigins = await eventTypeOriginsOf(parsed, entry.name, owner, upstreamRoot);
          const originsPerEvent = new Map<string, ReadonlyMap<string, ImportOrigin>>();
          for (const event of events) {
            const declared = parsed.find((file) => file.path === event.declaredIn);
            const local =
              declared === undefined
                ? undefined
                : await eventTypeOriginsOf([declared], entry.name, owner, upstreamRoot);
            originsPerEvent.set(
              event.name,
              local === undefined ? wholeOrigins : new Map([...wholeOrigins, ...local]),
            );
          }
          files.push({
            path: layerDir + "/" + contractDir + "/" + eventFile,
            text: renderEvents(
              entry,
              events,
              // **没有覆盖表**：事件类名只由事件名推（`tools/execute` → `ToolsExecute`）。
              {},
              originsPerEvent,
            ),
          });
          contractFiles.push(eventFile);
          // `events.ts` 在 index 里紧跟 `_internal` 之后（见 D 段的排序）。
        }
      }
      // C：brand 的 re-export 单出一份（契约面转出，判据不看是否有人用）。
      // **`noBrand` 的包不出这一份**：本仓已有等价手写替代品，再生成就是同名两个导出（TS2308）。
      if (
        contractFaceOn &&
        domainEntry?.noBrand !== true &&
        (entry.brandModulePath !== null || entry.brandCastFunctions.length > 0)
      ) {
        const fileName = brandFileNameOf(entry);
        // **手写自声明接管的品牌名不再重复转出**：本面 `_internal/` 已经声明同名（类型或值）时，
        // 再 `export type { X } from "上游"` 就是同一个出口里两个同名导出——要么 TS2308（两份类型 /
        // 两份值），要么值遮蔽类型（TS2749：消费方写 `callId: ToolCallId` 得到「指的是一个值」）。
        // 判据只看 `_internal/` 里手写物**声明了什么**（`declaresExportOf`），不看配置表：手写文件
        // 改名或新增，这里自动跟上（与 `hasInternalIndex` 同一条：生成器问目录，不问上一版产物）。
        const brandGroups = await brandReexportsOf(entry, upstreamRoot);
        const takenOver = await brandTakeoversOf(repoRoot, layerDir, [
          ...(brandGroups ?? []).flatMap((group) => group.names),
          ...entry.brandCastFunctions,
        ]);
        for (const takeover of takenOver) {
          skipped.push(
            `${entry.name}#brand → ${takeover.name} 由 ${takeover.file} 自声明接管，不重复转出`,
          );
        }
        files.push({
          path: layerDir + "/" + contractDir + "/" + fileName,
          text: renderBrand(entry, brandGroups, takenOver),
        });
        contractFiles.push(fileName);
      }
      // B：endpoint。
      const endpoints = await endpointOf(entry, upstreamRoot, owner, parsed);
      // **`faces` 不含 `endpoint` 就不产端点**（与契约那一支同一条开关）。
      const endpointFaces = domainEntry?.faces;
      const endpointOn =
        faceEnabled(onlyFaces, "endpoint") &&
        (endpointFaces === undefined || endpointFaces.includes("endpoint"));
      for (const endpoint of endpointOn ? (endpoints ?? []) : []) {
        // **文件名用 kebab，组名才用驼峰**（`directoryPicker` 组 → `directory-picker.endpoint.ts`）。
        // 与所有其它产物一致；驼峰文件名会被判成两套命名风格并存。
        const fileName = kebabOf(endpoint.remote.namespace) + ".endpoint.ts";
        // **框架层替域包挡住上游协议**：`RemoteStreamHandle` 这类 wire 词汇来自上游 typert 协议，
        // 那份协议由框架层承载，所以域包的端点契约从 `@morlay/zephyr-app/contract` 取它。
        // **只对框架层承载的包这么做**：别的 owner 的契约面不转出上游类型，换过去取不到。
        const endpointImports = new Map<string, string>();
        for (const [name, specifier] of endpoint.imports) {
          const upstreamPackage = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
          const carrier = DOMAINS.find((item) => item.upstream === upstreamPackage)?.owner;
          // **承载者出口里真的有这个名字**才换得过去：框架层只显式转出少数 wire 词汇
          // （`RemoteStreamHandle`），不是它的全部导出面（实测 `RemoteAccessFrame` 换过去就是 TS2724）。
          const carried =
            carrier !== undefined &&
            carrier.startsWith("@morlay/zephyr") &&
            (await ensureCarrierExportsType(repoRootOf(upstreamRoot), carrier, name)) === "already";
          endpointImports.set(name, carried ? carrier + "/contract" : specifier);
        }
        files.push({
          path: layerDir + "/src/endpoint/" + fileName,
          text: renderEndpoint(entry, endpoint.remote, endpoint.className, {
            imports: endpointImports,
            signatures: endpoint.signatures,
            lookupTypes: endpoint.lookupTypes,
          }),
        });
        endpointFiles.push(fileName);
      }
    }
    // **缺依赖不是生成器的事**：生成器只做机械转换，不保证产物能编译。
    // 依赖声明、类型解析这些完整性由后续环节（lint / 人）兜——生成器在这里拦，等于把
    // 「我算出来的东西是对的，只是这个包还没声明依赖」变成「一个文件都不写」，代价远大于收益。
    // **写盘前的最后一道闸**：目标目录里有不在清单里的手写 `*.contract.ts` → 终止，
    // 绝不静默覆盖（那是毁数据）。手写契约该住 `_internal/`。
    // **endpoint 面同样要检查**（用户：「endpoint 的生成也是一样的规则」）。
    const endpointConflicts = await handwrittenConflicts(
      repoRoot,
      layerDir,
      endpointFiles,
      "endpoint",
    );
    const slotConflicts = await handwrittenConflicts(
      repoRoot,
      layerDir,
      slotFiles,
      "slots",
      slotDir,
    );
    const conflicts = [
      ...(await handwrittenConflicts(repoRoot, layerDir, contractFiles)),
      ...endpointConflicts,
      ...slotConflicts,
    ];
    if (conflicts.length > 0 && write) {
      throw new Error(
        `${layerDir}/src/{contract,endpoint,slots}/ 里有手写的契约文件（不在本次生成清单里）：\n` +
          conflicts.map((name) => "  " + name).join("\n") +
          "\n三种处置：① 搬进 _internal/（手写契约的唯一的家）；" +
          "② 它对应的上游包没进分域映射（补 DOMAINS）；③ 它该由生成器接管（删手写的）。",
      );
    }
    // D：两面的 index（`src/server/index.ts` 不生成）。
    // `index.ts` 的转出顺序：`_internal/` 先（手写的），再 `events.ts`（上游事件），最后其余契约。
    // 这个顺序有语义：先看到「我们有自定义的」，再看到「上游的事件面」，最后是契约类。
    // `events.<短名>.ts` 按文件名自然排在 `e` 段，不需要特殊顺序——只有 `_internal/` 要排第一。
    const ordered = [...contractFiles].sort();
    // **手写物只从 `_internal/index.ts` 进这一面的出口**：不再扫旧 `index.ts` 里散落的 `export * from "./x.ts"`
    // 去「捞」它们。捞等于把上一版产物当事实源——散落的手写模块该搬进 `_internal/`（并在那个 `index.ts` 里
    // 写清它为什么不能生成），生成器就只需看目录问一句「有没有 `_internal/index.ts`」：两端同一套规则。
    const contractIndexRelative = layerDir + "/" + contractDir + "/index.ts";
    // 本次不产契约面时**不重写 index**（否则会把别的面生成过的转出抹成只剩 `_internal`）。
    const contractFaceOn =
      faceEnabled(onlyFaces, "contract") || faceEnabled(onlyFaces, "contract-client");
    if (
      contractFaceOn &&
      (ordered.length > 0 || (await hasInternalIndex(repoRoot, layerDir, "contract")))
    ) {
      // **保留已有的 G11 补全行**：那是别包的契约要用、由「别的包」那次生成写进来的；
      // 承载者自己的重生成会重建整个 `index.ts`，不保留就会把别人的出口**抹掉**
      // （实测 `dsh-sandbox` 的 `SandboxMode`：per-owner 跑一轮只要 sandbox 排在后面就丢）。
      // **G11 只有契约面有**（承载者出口是 `@morlay/<包>/contract`）：端点面没有这一层。
      // **不保留上一版补过的承载者出口**：G11 整条机制已删（消费方直连上游，门面不当类型中转站）。
      const preserved: string[] = [];
      // **面级转出**：`typeReexports` 说的「这一面要转出哪些上游类型」写在这里——门面一处，不是每份产物。
      // 与生成物已导出的名字去重（同名的转出会与产物里的契约类撞 TS2308）。
      const exportedNames = new Set<string>();
      for (const file of files) {
        for (const match of file.text.matchAll(
          /^export (?:abstract class|class|interface|type|const|function|enum) ([A-Za-z_$][\w$]*)/gmu,
        )) {
          const name = match[1];
          if (name !== undefined) exportedNames.add(name);
        }
      }
      // **契约面不转出上游类型**（见 `renderTypeReexports`）：只有 brand 走 `*.brand.ts`。
      const reexportLines = renderTypeReexports();
      const baseIndex = renderIndex(
        ordered,
        await hasInternalIndex(repoRoot, layerDir, "contract"),
      );
      // 只开契约的一面时，把**另一面**的转出行从现有 index 保留下来：否则 `--face contract` 落盘
      // 会把 client 契约的转出抹掉（index 只列本次产出的文件）。
      const otherFaceLines: string[] = [];
      if (!(faceEnabled(onlyFaces, "contract") && faceEnabled(onlyFaces, "contract-client"))) {
        const existingIndex = await readFile(join(repoRoot, contractIndexRelative), "utf8").catch(
          () => undefined,
        );
        if (existingIndex !== undefined) {
          for (const line of existingIndex.split("\n")) {
            if (!/^export \* (?:as \w+ )?from "\.\/.+";$/u.test(line)) continue;
            const fromClient = line.includes(".contract.client.ts");
            // 属于本次开启面的行由本次产出决定；只保留未开启面的行。
            if (fromClient === faceEnabled(onlyFaces, "contract-client")) continue;
            if (baseIndex.includes(line)) continue;
            otherFaceLines.push(line);
          }
        }
      }
      files.push({
        path: contractIndexRelative,
        text:
          baseIndex +
          (otherFaceLines.length === 0 ? "" : otherFaceLines.join("\n") + "\n") +
          (reexportLines.length === 0 ? "" : "\n" + reexportLines.join("\n") + "\n") +
          (preserved.length === 0 ? "" : "\n" + preserved.join("\n") + "\n"),
      });
    }
    // **端点面同一条规则**：手写端点物住 `src/endpoint/_internal/`，有就转出；没有就只列生成物。
    const endpointIndexRelative = layerDir + "/src/endpoint/index.ts";
    const endpointInternal = await hasInternalIndex(repoRoot, layerDir, "endpoint");
    if (faceEnabled(onlyFaces, "endpoint") && (endpointFiles.length > 0 || endpointInternal)) {
      files.push({
        path: endpointIndexRelative,
        text: renderIndex([...endpointFiles].sort(), endpointInternal),
      });
    }
    // **G11 的补充收集：本包产物里引用别家契约面的名字**（见下面全轮之后的同类收集）。
    //
    // 前面两处（`signatureSpecifiersOf` / `valueTokenSpecifierOf`）只在**它们各自那条路径**上收集，
    // 端点面（`withOwnersFirst` 把上游说明符换成承载者出口）**完全没收集**——于是
    // `job.endpoint.ts` 里 `import type { RemoteResult, RemoteStreamHandle } from "@morlay/zephyr-app/contract"`
    // 只补了 `RemoteResult`（契约那条路遇到的），`RemoteStreamHandle` 从来没进过 `carrierAdditions`
    // （`git log -S 'RemoteStreamHandle' -- src/contract/index.ts` 零命中）。
    //
    // 判据不看它从哪条路径来，只看**写出去的是什么**：`@morlay/<owner>/contract` 的每个名字，
    // 承载者必须真的导出它。同一个 import 语句里的第二个名字因此不会再漏。
    for (const file of files) {
      for (const match of file.text.matchAll(
        /import type \{([^}]*)\}\s*from\s*"(@morlay\/[^/"]+)\/contract"/gu,
      )) {
        const carrier = match[2];
        if (carrier === undefined || carrier === owner) continue;
        for (const raw of (match[1] ?? "").split(",")) {
          const name = raw.trim();
          if (name === "") continue;
          const state = await ensureCarrierExportsType(repoRoot, carrier, name);
          if (state !== "can-append") continue;
          const from = await upstreamSpecifierOf(carrier, name, upstreamRoot);
          // **找不出上游出处就不补**：补一行解析不到的 `export type` 只会把 TS2305 换个地方报。
          if (from === undefined) continue;
          carrierAdditions.push({ owner: carrier, typeName: name, from });
        }
      }
    }
    // **过期生成物报告**：有 @generated 头注、但本次不再产出——删它零风险。
    const stale = await staleArtifacts(
      repoRoot,
      layerDir,
      {
        contract: contractFiles,
        endpoint: endpointFiles,
        slots: slotFiles,
      },
      { slots: slotDir },
      onlyFaces,
    );
    for (const path of stale) staleReport.push(path);
    // **产物闸**：每条上游 `import type` 都要在它的说明符上真的取得到。判据不看它是从哪条路径写进来的，
    // 只看**写出去的是什么**（与 G9 同一条原则，但 G9 只查「包声明了没有」，这里查「名字拿得到没有」）。
    // **位置定义面同样过闸**：owner 的说明符按出处选（`/client` 未转出就走 `src` 路径、跨包就用那个包），
    // 闸能过就说明每条 `import type` 在上游真的取得到。
    files.push(...slotArtifacts);
    files.push(...localeArtifacts);
    unresolvableImports.push(...(await unresolvableUpstreamImportsOf(files, upstreamRoot)));
    // **第二道门**：说明符本身要解析得到（TS2307 与 TS2305 是两件事，前一道抓不到前一道）。
    unresolvableImports.push(...(await unresolvableUpstreamSpecifiersOf(files, upstreamRoot)));
    files.sort((left, right) => left.path.localeCompare(right.path));
    // **生成物一律过格式化器**（oxfmt，与手写代码同一套格式）：产物写出去就是格式化后的样子。
    const formattedFiles: ArtifactFile[] = [];
    for (const file of files)
      formattedFiles.push({ path: file.path, text: await formatGenerated(file.path, file.text) });
    files.length = 0;
    files.push(...formattedFiles);
    if (write) {
      for (const file of files) {
        await mkdir(dirname(join(repoRoot, file.path)), { recursive: true });
        await writeFile(join(repoRoot, file.path), file.text);
      }
    }
    results.push({ owner, files });
  }
  // **报告，不自动删**（人可能正在看 diff）。调用方可用 `--prune` 让 CLI 删。
  if (staleReport.length > 0) {
    console.log("⚠ 过期生成物（本次不再产出，可安全删除）：");
    for (const path of staleReport) console.log("  " + path);
  }
  // **判不出的必须报，不许默认**：那个名字在上游包里既没有类型声明也没有值声明。
  // 处置是人工查（名字拼错 / 上游改了声明 / 它其实是另一个包的类型）——静默跳过会留下一个
  // 凭空消失的契约面。
  if (undecidable.length > 0) {
    console.log("⚠ 不可判定（上游包里找不到声明，本轮不产契约）：");
    for (const item of undecidable) console.log("  " + item);
  }
  // **产物闸红了就不许当没事**：写出去就是 TS2305/TS2724，而报错位置在产物里、离根因很远。
  if (unresolvableImports.length > 0) {
    console.log("✗ 产物引用了上游拿不到的名字（该说明符上没导出它）：");
    for (const item of unresolvableImports) console.log("  " + item);
    throw new Error(
      "有 " +
        String(unresolvableImports.length) +
        " 处产物 import 上游拿不到的名字（见上表）：改说明符到能拿到它的入口，或让该成员退回索引访问形态。",
    );
  }
  // **G11 的收尾收集：跨包引用。**
  //
  // 每条产物的文本都可能写 `import type { A, B } from "@morlay/<owner>/contract"`——承载者必须真的导出
  // 这里面**每一个**名字。前面两处收集（`signatureSpecifiersOf` / `valueTokenSpecifierOf`）与上面那次
  // 「本包产物」的收集都只在**自己的路径/自己的文件**上做，端点面（`withOwnersFirst` 换承载者出口那条）
  // 谁都没收集——`job.endpoint.ts` 的 `import { RemoteResult, RemoteStreamHandle }` 因此只补了前者
  // （`git log -S 'RemoteStreamHandle' -- zephyr-app/src/contract/index.ts` 零命中）。
  //
  // 判据不看它从哪条路径来、也不看它在谁的产物里，只看**写出去的是什么**。
  if (write) {
    for (const result of results) {
      for (const file of result.files) {
        for (const match of file.text.matchAll(
          /import type \{([^}]*)\}\s*from\s*"(@morlay\/[^/"]+)\/contract"/gu,
        )) {
          const carrier = match[2];
          if (carrier === undefined || carrier === result.owner) continue;
          for (const raw of (match[1] ?? "").split(",")) {
            const name = raw.trim();
            if (name === "") continue;
            const state = await ensureCarrierExportsType(repoRoot, carrier, name);
            if (state !== "can-append") continue;
            const from = await upstreamSpecifierOf(carrier, name, upstreamRoot);
            if (from === undefined) continue;
            allCarrierAdditions.push({ owner: carrier, typeName: name, from });
          }
        }
      }
    }
  }

  // **缺依赖的总表一次性报全**（不是撞到第一个就抛）：每行是「本仓包 ← 上游包（触发它的类型）」。
  // 处置只有一条路：在左边那个包的 `package.json` 里声明右边的上游包（清单里有、vendor 里也有源码，
  // 只是没装）。不写坏 import 优先于写全产物——所以那些包本轮一个文件都没落盘。

  return results;
}

/**
 * 这一面的目录里有没有 `_internal/index.ts`——**手写物的唯一入口**。
 *
 * 判据只看目录，不看上一版 `index.ts` 里写了什么：手写物要么住 `_internal/`，要么它就不该在出口上。
 * 两个面（`contract` / `endpoint`）同一套规则，所以面是参数。
 * @param repoRoot - 仓库根。
 * @param layerDir - 本仓包目录。
 * @param face - 哪一面（`src/<face>/_internal/index.ts`）。
 * @returns 有则为 true。
 */
export async function hasInternalIndex(
  repoRoot: string,
  layerDir: string,
  face: "contract" | "endpoint",
): Promise<boolean> {
  const text = await readFile(
    join(repoRoot, layerDir, "src", face, "_internal", "index.ts"),
    "utf8",
  ).catch(() => undefined);
  return text !== undefined;
}
/**
 * 扫目标目录里「**带 `@generated` 头注、但不在本次生成清单里**」的文件（过期生成物）。
 *
 * 为什么需要：生成器是**幂等覆盖**，但不会删「不再产出的旧文件」。每改一次命名规则
 * （类名 / 文件名 / kebab），就产生一批孤儿——而它们看起来像正常产物，没人知道该删。
 *
 * 判据很硬：**头注是机器写的，不会骗人**。有头注 + 不在清单 → 它就是我们自己产的、现在不该存在了。
 * （这比「判断是不是手写」可靠得多。）
 *
 * **不自动删**：人可能正在看 diff。报告出来，删除由人确认（或 `--prune`）。
 * @param repoRoot - 仓库根。
 * @param layerDir - 本仓包目录。
 * @param generated - 本次生成的文件名（不含目录），按面分组。
 * @returns 过期生成物的相对路径（排序）。
 */
async function staleArtifacts(
  repoRoot: string,
  layerDir: string,
  generated: Readonly<Record<"contract" | "endpoint" | "slots", readonly string[]>>,
  dirs: Partial<Record<"contract" | "endpoint" | "slots", string>> = {},
  faces?: readonly Face[],
): Promise<string[]> {
  const stale: string[] = [];
  for (const face of ["contract", "endpoint", "slots"] as const) {
    // 本次不产这个面 → 它的目录一条都不算过期（`--face` 筛出来的那次运行不该报别人的孤儿）。
    const enabled =
      face === "slots"
        ? faceEnabled(faces, "slot-definitions")
        : face === "contract"
          ? faceEnabled(faces, "contract") || faceEnabled(faces, "contract-client")
          : faceEnabled(faces, "endpoint");
    if (!enabled) continue;
    // 位置定义面不落在 `src/<面>`，目录由 `slotDirOf(owner)` 定；另外两面固定 `src/<面>`。
    const relativeDir = dirs[face] ?? "src/" + face;
    const dir = join(repoRoot, layerDir, relativeDir);
    const expected = new Set(generated[face]);
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      if (!name.endsWith(".ts") || name === "index.ts") continue;
      if (expected.has(name)) continue;
      // 契约目录里 host / client 两面分开筛：只开了一面时别把另一面的文件报成过期。
      if (face === "contract") {
        if (name.endsWith(".contract.client.ts") && !faceEnabled(faces, "contract-client"))
          continue;
        if (name.endsWith(".contract.ts") && !faceEnabled(faces, "contract")) continue;
      }
      const text = await readFile(join(dir, name), "utf8").catch(() => "");
      // **只认带 @generated 头注的**：手写文件不在此列（那是另一种孤儿，要人判）。
      if (!text.includes("@generated by @local/contract-generator")) continue;
      stale.push(layerDir + "/" + relativeDir + "/" + name);
    }
  }
  return stale.sort();
}
/**
 * 检查目标目录里有没有**不在生成清单里的手写契约**（`*.<面>.ts`，面 = contract / endpoint / slots）。
 *
 * **绝不静默覆盖**：手写的 `*.contract.ts` 与生成的同名文件撞上就是毁数据。三种正确处置：
 * ① 搬进 `_internal/`（手写契约的唯一的家）；② 它对应的上游包没进分域映射（补映射）；
 * ③ 它其实该生成（删掉手写的，让生成器接管）。
 * @param repoRoot - 仓库根。
 * @param layerDir - 本仓包目录（`packages/agent/dsh-shell`）。
 * @param generated - 本次要生成的文件名（不含目录）。
 * @param face - 哪一面（决定目录 `src/<面>/` 与文件名后缀 `.<面>.ts`）。
 * @returns 冲突的手写文件名（排序）。
 */
export async function handwrittenConflicts(
  repoRoot: string,
  layerDir: string,
  generated: readonly string[],
  face: "contract" | "endpoint" | "slots" = "contract",
  dir: string = "src/" + face,
): Promise<string[]> {
  // **本轮不产这个面（清单为空）→ 一条都不算孤儿**：只迁移契约面时，`src/endpoint/` 下那些手写端点
  // 文件既不该搬 `_internal/`（它们属于端点面），也不缺映射，更不该删（这一轮根本不做端点面）。
  // 判据放在函数里而不是调用点：调用点有两个面，漏一处就又挡住写盘（债 20261207 就是这个坑）。
  if (generated.length === 0) return [];
  const targetDir = join(repoRoot, layerDir, dir);
  const names = await readdir(targetDir).catch(() => [] as string[]);
  const expected = new Set(generated);
  const conflicts: string[] = [];
  for (const name of names) {
    if (!name.endsWith(`.${face}.ts`)) continue;
    // **两个面的判据不同，因为手写物的地位不同**：
    // - 契约面 / 位置定义面：手写契约唯一的家是 `_internal/`，所以目录里任何手写 `*.contract.ts`
    //   （或 `*.slots.ts`）都是错位的；
    // - 端点面：**手写端点是常态**（全仓 10 个，`*.endpoint.client.ts` 那些带 `inject(Remote)`，
    //   不能搬进 `_internal/`——那里被端点面 `export *`，宿主半会跟着拖进 client 依赖）。
    //   所以这里只拦**会被覆盖的同名物**（那才是毁数据）。
    if (face === "endpoint" && !expected.has(name)) continue;
    if (expected.has(name) && face !== "endpoint") continue;
    // **带 `@generated` 头注的不算手写冲突**：它是我们自己的旧产物（改过命名规则后的孤儿），
    // 归 `staleArtifacts` 报、可安全删。这里要拦的只有**人手写的**——「绝不静默覆盖」说的是它。
    // 不区分这两者，改一次文件名规则就会把所有受影响的包整包挡住（C6 实测：5 个包全红）。
    const text = await readFile(join(targetDir, name), "utf8").catch(() => "");
    if (text.includes("@generated by @local/contract-generator")) continue;
    conflicts.push(name);
  }
  return conflicts.sort();
}
/**
 * 把「本仓有承载者」的上游说明符换成承载者出口。
 *
 * 与 `signatureSpecifiersOf` / `eventTypeOriginsOf` 同一条红线：
 * `@deepseek-ai/dsh-session` 在本仓有 `@morlay/dsh-session` 承载，别的包不许直连上游那一面。
 * @param imports - 类型名 → 说明符（来自上游产物）。
 * @param ownerPackage - 当前正在生成的本仓包（它自己是承载者时不换，否则自引成环）。
 * @returns 换过的新表。
 */
async function withOwnersFirst(
  imports: ReadonlyMap<string, string>,
  ownerPackage: string,
  repoRoot: string,
): Promise<Map<string, string>> {
  const ownerOfUpstream = new Map<string, string>();
  for (const entry of DOMAINS) ownerOfUpstream.set(entry.upstream, entry.owner);
  const next = new Map<string, string>();
  for (const [name, specifier] of imports) {
    const upstreamPackage = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
    const owner = ownerOfUpstream.get(upstreamPackage);
    // **G10：承载者出口只在「我们引得动它」时才有意义**——本包没声明依赖 owner，就直连上游。
    // **判环只是它的一个特例**：`dsh-session` 生成端点时，`@deepseek-ai/dsh-api-session-controller` 的
    // 某条 import 被换算成 `@morlay/dsh-conversation/contract`，而 `conversation` 依赖 `session`——
    // 反向依赖会连同产物一起被固化，比 lint 红严重得多（实测就是这一条）。
    // 另一半是不成环、但**同样引不动**：`dsh-shell` 的 `ShellEnvRegistry.collect(execution: ToolExecution)`
    // 由 `dsh-agent` 承载，而 agent 不依赖 shell、shell 也不依赖 agent——写成 `@morlay/dsh-agent/contract`
    // 就是 TS2307。两种情况是同一个问题的两面（引不动，就别假装能引），所以判据只有一条：
    // **当前包声明了依赖 owner，才走它的出口**。
    if (
      owner !== undefined &&
      owner !== ownerPackage &&
      !(await dependsOnPackage(repoRoot, ownerPackage, owner))
    ) {
      next.set(name, specifier);
      continue;
    }
    next.set(name, owner !== undefined && owner !== ownerPackage ? owner + "/contract" : specifier);
  }
  return next;
}
/**
 * 契约签名里的类型名 → import 说明符。**三步按顺序判，不许跳。**
 *
 * ① 定位 T 在上游包里的真 home（该包源码里的 import / 定义）；
 * ② 查 `DOMAINS`：T 所属的上游包**在本仓有没有 owner**——
 *    有 → `@morlay/<owner>/contract`（分层红线：非承载者不许直连上游）；
 *    无 → `@deepseek-ai/<上游包>/<子路径>`（子路径按类型在哪个导出文件算，多数 `/types`）。
 *
 * **`owner 存在 ≠ 承载者转出了 T`**：owner 有、但那边的 `contract/index.ts` 没转出 T 时，
 * 写出去的 import 就是断链（TS2305）。那种情况要在承载者补 `export type { T } from "…"`，
 * **不许为了绕开它退回直连上游**。
 *
 * 反例（实测）：`dsh-compaction` 的事件载荷 `Session` 被写成 `@deepseek-ai/dsh-session`，
 * 而本仓 `@morlay/dsh-session` 承载那个面——那违反 `just audit` 的「非承载者不许直连上游」。
 * 生成器此前只看上游包名、不看我们的分层，所以每一处载荷类型都可能直连上游。
 * **别名 import 走通式**：上游 `import type { Context as ClientContext } from '@deepseek-ai/cordis'`
 * 里，签名用的是局部名 `ClientContext`，而那个包导出的是 `Context`。所以这里**两条名字分工**：
 * 表的键是局部名（签名/渲染按它查），凡是要「去上游找这个名字」的地方一律用 `imported`（原名）。
 * 找错一边就是「拿局部名当导出名」——产物写 `import type { ClientContext } from "@deepseek-ai/cordis"`（TS2305）。
 * @param files - 该上游包的解析结果。
 * @param packageName - 上游包名。
 * @param upstreamRoot - 上游根（查该包的各子路径导出）。
 * @returns 局部名 → 出处（说明符 + 那里的导出名）。
 */
async function signatureSpecifiersOf(
  files: readonly ParsedFile[],
  packageName: string,
  upstreamRoot: string,
  ownerPackage: string,
  needed: ReadonlySet<string>,
  externals?: ReadonlyMap<
    string,
    { readonly packageName: string; readonly files: readonly ParsedFile[] }
  >,
): Promise<Map<string, ImportOrigin>> {
  // **不要复用 `eventTypeOriginsOf`**：它已经做过一次承载者换算（把 specifier 换成
  // `@morlay/<owner>/contract`），再回到这里查 `ownerOfUpstream` 就查不到了——
  // 结果「本包自己就是承载者」的自引判断失效（实测生成了 `@morlay/dsh-job/contract` 自引）。
  // 这里要的是**原始**说明符。
  const origins = typeOriginsOf(files, packageName);
  for (const [name, origin] of origins) {
    if (origin.specifier.startsWith("./") || origin.specifier.startsWith("../")) {
      origins.set(name, { ...origin, specifier: packageName });
    }
  }
  // **跨包父接口的成员，其类型名在父接口那个包的 import 表里**：不并进来，`$mount` 的
  // `TypertRemoteContribution` / `TypertDisposer` 就取不到说明符，整条签名退回
  // `Parameters<ClientRemote["$mount"]>`（读的人跳去上游看，而工具侧又解析不了那条继承来的索引访问）。
  for (const each of externals?.values() ?? []) {
    for (const [name, origin] of typeOriginsOf(each.files, each.packageName)) {
      if (!origins.has(name)) origins.set(name, origin);
    }
  }
  const ownerOfUpstream = new Map<string, string>();
  for (const entry of DOMAINS) ownerOfUpstream.set(entry.upstream, entry.owner);
  for (const [name, origin] of origins) {
    const specifier = origin.specifier;

    // **只处理签名真正引用到的类型**：
    // `typeOriginsOf` 建的是**整包**的 import 表，里面有大量与本次契约无关的名字
    // （`import * as McpClient from './index.ts'` 也在内）。不过滤就会去为它们找导出入口，
    // 然后报「McpClient 不是类型」——而它压根不该被处理（实测 `dsh-agent`）。
    if (!needed.has(name)) continue;
    // **specifier 可能带子路径**（`@deepseek-ai/dsh-session/types`），
    // 而 `DOMAINS` 的键是**纯包名**——不剥离就查不到承载者（实测漏了 35 条）。
    const upstreamPackage = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
    const owner = ownerOfUpstream.get(upstreamPackage);
    // **`owner` 就是当前正在生成的那个包时，不能写 `@morlay/<自己>/contract`**：
    // 契约文件本身就在那个 contract 面里，从自己面的出口 import 自己是**循环**。
    // 这种情况直接引上游子路径——当前包就是承载者，不违反分层（非承载者才不许直连上游）。
    if (owner !== undefined && owner !== ownerPackage) {
      // **G10：引不动就走不了承载者出口**，直连上游。判据一条：**本包得声明依赖 owner**。
      // 反向依赖（会成环）只是它的特例——`dsh-session` 的契约要用 `ReasoningEffortId`，而它永远不可能
      // 依赖 `dsh-agent`；`dsh-shell` 的 `ToolExecution` 由 `dsh-agent` 承载，两个包互不依赖，同样引不动。
      // 这种情况下契约文件从上游引，就是它该做的事（契约本来就是上游声明的投影）。
      if (!(await dependsOnPackage(repoRootOf(upstreamRoot), ownerPackage, owner))) {
        origins.set(name, {
          ...origin,
          specifier:
            owner === ownerPackage
              ? packageName
              : upstreamPackage + suffixOf(specifier, upstreamPackage),
        });
        continue;
      }
      // **承载者出口「已经有了」才写得过去**：契约面不再转出上游类型，也没人替它补——
      // 「能补」（`can-append`）在这里等于「取不到」，照写就是 TS2724（实测 `RemoteAccessFrame`）。
      // 判据用的是**原名**：承载者要转出的就是那个名字。
      const carrierState = await ensureCarrierExportsType(
        repoRootOf(upstreamRoot),
        owner,
        origin.imported,
      );
      const carrierReady = carrierState === "already";
      if (carrierReady) {
        origins.set(name, { ...origin, specifier: owner + "/contract" });
      } else {
        // **直连上游也得本包声明了那个上游包**：上面那道护栏管的是承载者，这里是它的另一半——
        // 承载者拿不到时写出去的说明符是**上游子路径**（`upstreamPackage + suffixOf(…)`，实测
        // `@deepseek-ai/dsh-attachment/types`），而本包只声明了承载者（`@morlay/dsh-attachment`），
        // 那条子路径在 pnpm 里根本没链接——写出去就是 TS2307。
        //
        // 处置与其他「名字拿不到」同一档：`origins` 里不放它，让该成员退回索引访问形态
        // （`Parameters<X["m"]>`：形态差一点，但永远正确）。**不补承载者出口当类型中转站**——
        // 那条 G11 机制已删（消费方直连上游，门面不当类型中转站）。
        if (await resolvesFromPackage(repoRootOf(upstreamRoot), ownerPackage, upstreamPackage)) {
          origins.set(name, {
            ...origin,
            specifier:
              owner === ownerPackage
                ? packageName
                : upstreamPackage + suffixOf(specifier, upstreamPackage),
          });
        } else {
          origins.delete(name);
        }
      }
      continue;
    }
    // **自投影短路在所有检查之前**：本包投影自己的上游时，那个包通过 `vendor` 路径解析，
    // 与「清不清单」「装没装」都无关（`@deepseek-ai/cordis` 永远不在清单里、
    // `@deepseek-ai/dsh-session` 从不进 `node_modules`——但它们都能解析）。
    if (upstreamPackage === packageName) {
      // **找不到就不写**（不是抛）：走到这里说明那个名字在上游自己的入口里也没声明
      // （`LlmAdapter` 就是这样——它是上游的**基类**，不进任何 exports 入口）。抛会把整轮生成打断，
      // 而正确处置是「该成员退回索引访问形态」：`origins` 里不放它，`renderable` 就会那么做。
      const self = await subpathOfType(upstreamRoot, packageName, origin.imported).catch(() => "");
      if (self !== "") origins.set(name, { ...origin, specifier: self });
      continue;
    }
    // **不在这里判「装没装」**：生成器只做机械转换，产物能不能编译由后续环节兜。
  }
  // **最后一道验证**：解析出来的说明符必须真的导出这个名字。
  //
  // 走到这里说明前面的分支都没证伪它，但 `typeOriginsOf` 给的原始说明符可能只是「那个包」，
  // 而包里真正声明它的入口是 `./types` / `./client`（实测 `LocaleSnapshot` / `ThemeSnapshot` /
  // `Principal` / `RemoteAccessResource` / `TypertResourceKind` 都被写成包根 → TS2305/TS2724）。
  // 判据同端点面那条：**写出去的说明符要验证**，验不过就用 `subpathOfType` 找真入口。
  // **验证按原名**（`origin.imported`）：别名 import 的局部名在那两个上游包里根本不存在。
  for (const name of needed) {
    const origin = origins.get(name);
    if (origin === undefined) continue;
    const specifier = origin.specifier;
    if (!/^@[^/]+\/[^/]+$/u.test(specifier)) continue;
    // **严格判**（`viaWildcard = false`）：要的是「根**真的**导出了它」，不是「也许能从 `export *` 摸到」。
    // 上游根常常 `export * from './client/index.ts'`，宽松判会把「根摸得到」当成「根导出了」，
    // 于是 `LocaleSnapshot` 这类实际住在 `./client` 的名字被写成包根（TS2305）。
    if (await exportsTypeFromSpecifier(upstreamRoot, specifier, origin.imported, false)) {
      // **语义出口优先**：包根只是「具名 type 转出」，而那个转出源在 `exports` 里有具名出口 → 用那个出口
      // （`Principal` → `…/types`）。判据与工具缺陷无关，见 `namedSemanticExportOf` 的注释。
      const semantic = await namedSemanticExportOf(upstreamRoot, specifier, origin.imported);
      if (semantic === undefined) continue;
      // **包根只是「再转出一次」，而转出源在 `exports` 里没有具名键**（空串是这条的哨兵）：
      // 写包根 import 会让消费侧的工具解析不到这个名字（实测 `RemoteAccessResource`：包根
      // `export type { … } from './remote-access.ts'`，而那个文件只有 `./src/*` 通配覆盖）。
      // 处置与「名字上游拿不到」同一档：删掉它，让该成员退回索引访问形态。
      if (semantic === "") {
        origins.delete(name);
        continue;
      }
      // **换完要真验**：那个出口必须真能取到它（三级证据）；取不到就退回包根并报出来。
      if (await exportsTypeFromSpecifier(upstreamRoot, semantic, origin.imported)) {
        origins.set(name, { ...origin, specifier: semantic });
        continue;
      }
      console.log(
        "⚠ 语义出口取不到该名字，退回包根：" +
          name +
          " ← " +
          semantic +
          "（包根：" +
          specifier +
          "）",
      );
      continue;
    }
    const resolved = await subpathOfType(upstreamRoot, specifier, origin.imported).catch(() => "");
    if (resolved !== "" && resolved !== specifier) {
      origins.set(name, { ...origin, specifier: resolved });
      continue;
    }
    // **重找也找不到 → 这个名字上游根本拿不到**（实测 `TypertResourceKind`：上游只有 `types.d.ts` 声明它，
    // `.ts` 侧没有——那是上游自己的不一致）。留着只会写出 TS2724；删掉，让该成员退回索引访问形态。
    origins.delete(name);
  }
  // **兜底：名字在上游那份 import 表里根本没有时**（端点签名来自 typert 产物，不一定是该包源码
  // import 过的类型——`SessionId` 就是这样，实测 4 处 TS2304 全是它），改成在**本仓谁的契约面
  // 已经转出了这个名字**里找出口。分层仍是承载者优先：找得到的都是 `@morlay/<owner>/contract`。
  //
  // **别改成手补产物**（`b9b513a6` 的教训）：那次就是在一个 `@generated` 文件里手写这一行 import
  // 兜住的，下一次重生成立刻把它抹掉、TS2304 回来。**凡是「重生成会丢」的东西，只能落在生成器里**——
  // 手改产物只是把缺陷藏一个周期。
  for (const name of needed) {
    if (origins.has(name) || BUILTIN_TYPES.has(name)) continue;
    // **先在自己这个上游包里找**：名字在包内**本地声明**（没有 import 语句）时，`typeOriginsOf`
    // 的表里根本没有它，于是既不 import 也不报——产物带一个裸名字（TS2304）。
    // 实测 `dsh-client-ui-slots` 的 `SlotInjectionEffect`（`callback: () => SlotInjectionEffect`）、
    // 以及 `Item`（泛型实参 / 数组元素里的名字）——它们都在同一个包里声明。
    // **递归完整**：`typeRefsOf` 本来就走整棵子树（泛型实参、联合/交叉、数组元素、函数类型、
    // 索引访问、条件/映射类型都在内），缺的不是遍历深度，是**这张表只记 import 过的名字**。
    // 走到这一格说明这个名字**不在上游的 import 表里**，没有别名可还原：局部名就是原名。
    const self = await subpathOfType(upstreamRoot, packageName, name).catch(() => "");
    if (self !== "") {
      origins.set(name, { specifier: self, imported: name });
      continue;
    }
    const carrier = await carrierExportingTypeOf(repoRootOf(upstreamRoot), name, ownerPackage);
    if (carrier !== undefined) origins.set(name, { specifier: carrier, imported: name });
  }
  return origins;
}

/** **内建 / 全局类型**：它们没有上游出处，也不该被解析成某个包的出口。 */
const BUILTIN_TYPES = new Set([
  "Promise",
  "AbortSignal",
  "Array",
  "ReadonlyArray",
  "Record",
  "Readonly",
  "Partial",
  "Required",
  "Pick",
  "Omit",
  "Exclude",
  "Extract",
  "NonNullable",
  "ReturnType",
  "Parameters",
  "InstanceType",
  "Object",
  "String",
  "Number",
  "Boolean",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "Date",
  "Error",
  "RegExp",
  "Symbol",
  "Function",
  "JSON",
  "Uint8Array",
  "ArrayBuffer",
  "Iterable",
  "AsyncIterable",
  "Iterator",
  // **运行时/宿主全局类型**：签名里出现它们不代表「有拿不到出处的上游名字」——它们由 lib.dom /
  // @types/node 提供（`upload` 的 `Blob | Uint8Array | ReadableStream<Uint8Array>` 就是这样）。
  "Blob",
  "File",
  "ReadableStream",
  "WritableStream",
  "TransformStream",
  "ReadableStreamDefaultReader",
  "FormData",
  "Headers",
  "Request",
  "Response",
  "BodyInit",
  "RequestInit",
  "ResponseInit",
  "URL",
  "URLSearchParams",
  "AbortController",
  "Event",
  "EventTarget",
  "Element",
  "HTMLElement",
  "NodeJS",
  "Buffer",
  "TextEncoder",
  "TextDecoder",
]);

/**
 * 文件里有没有**对某个类型名的导出声明**（`export type X` / `export interface X` / `export { X }`）。
 *
 * **不能用「文件里出现过这个名字」判**：注释里提一句（`// `[SessionId]``）、或签名里用它（`): Promise<void>`）
 * 都会被当成出口——实测把 `Promise` / `AbortSignal` 解析成了 `@morlay/dsh-agent/contract`。
 * @param text - 契约面文件内容。
 * @param typeName - 类型名。
 * @param viaWildcard - `export * from …` 算不算「有」（**验证**时算，**找转出者**时不算）。
 * @returns 有导出声明则为 true。
 */
export function declaresExportOf(text: string, typeName: string, viaWildcard = false): boolean {
  const word = "\\b" + typeName + "\\b";
  const patterns = [
    // **直接声明**：`export type X =` / `export interface X` / `export class X` / `export const X`…
    // 修饰符列全：`declare` / `abstract` / `default` / `async` 都会出现（漏一个就是一种误判）。
    new RegExp(
      "^export (?:declare )?(?:default )?(?:abstract )?(?:async )?" +
        "(?:type|interface|class|const|let|var|function|enum) " +
        word,
      "mu",
    ),
    // **具名转出**：`export { A, X }` / `export type { A, X } from …` / 内联 `export { type X }`
    // （`[^}]*X[^}]*` 本来就匹配 `type X` 这种内联修饰，这里只是把它写成明确的意图）。
    new RegExp("^export (?:type )?\\{[^}]*" + word + "[^}]*\\}", "mu"),
  ];
  if (patterns.some((pattern) => pattern.test(text))) return true;
  // **通配转出**只在「验证」时算数（`viaWildcard`）：通配无法证伪，所以「找谁转出了它」时不能用
  // （对谁都成立，会挑到第一个承载者、挑错人）。
  //
  // 通配**两种写法都要认**（TS 5 的 `export type *` 是纯类型入口的常见写法，
  // `verbatimModuleSyntax` 下尤其如此）：上游 `@deepseek-ai/dsh-subagent` 的 `src/client.ts:8`
  // 就是 `export type * from './control-types.ts'`，`SubagentAddress` 只能经它取到。
  // 只认 `export *` 会把这种真出口判成「没导出」→ 产物闸对真能取到的名字报红（误报一次，人就开始不信闸）。
  //
  // **`export * as ns from …` 不算**：它导出的是一**个命名空间**（`ns`），不是那个文件里的逐个名字，
  // 所以「入口有没有 X」这个问题的答案仍是「没有」。
  return viaWildcard && /^export (?:type )?\* from/mu.test(text);
}

/**
 * 签名头部声明的**泛型参数名**（`<K extends keyof X, V>` → `K` / `V`）。
 *
 * 它们的引用在 `typeRefs` 里长成普通类型名，但**没有、也不该有说明符**——是这条签名自己声明的。
 * 判据：取签名开头的 `<…>` 段，按顶层逗号切，每段第一个标识符就是参数名。
 * @param signature - 成员的签名文本（可能以 `<K extends …>` 开头）。
 * @returns 泛型参数名集合（没有泛型时为空）。
 */
function genericParamsOf(signature: string | undefined): Set<string> {
  const names = new Set<string>();
  if (signature === undefined) return names;
  const head = /^<([\s\S]*?)>/u.exec(signature);
  if (head === null) return names;
  let depth = 0;
  let current = "";
  const parts: string[] = [];
  for (const char of head[1] ?? "") {
    if ("<{([".includes(char)) depth += 1;
    if (">})]".includes(char)) depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim() !== "") parts.push(current);
  for (const part of parts) {
    const name = /^\s*([A-Za-z_$][\w$]*)/u.exec(part)?.[1];
    if (name !== undefined) names.add(name);
  }
  return names;
}

/**
 * 这份解析结果里**有没有真的声明**那个类型（`class` / `interface` / `type` / `enum`），
 * 而不是只 `import` / 只 `export type { X } from …` 转出它。
 *
 * 用来在「一个键被多个上游包声明」时挑**定义者**（转出者只是把定义者的类型转出来，
 * 取它会让契约文件的 import 绕一层，而且两个包各生成一份同名文件）。
 * @param files - 该上游包的解析结果。
 * @param typeName - 类型名。
 * @returns 真声明则为 true。
 */
function declaresTypeIn(files: readonly ParsedFile[], typeName: string): boolean {
  const pattern = new RegExp(
    "(?:^|\\n)\\s*(?:export\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(?:class|interface|type|enum)\\s+" +
      typeName +
      "\\b",
    "u",
  );
  return files.some((file) => pattern.test(file.source));
}

/**
 * 投影成员该在哪**哪些文件**里找那个类：host / client 两侧上游常常**同名两个类**。
 *
 * `@deepseek-ai/dsh-api-workspace-controller` 就是：`src/index.ts` 是宿主控制器，
 * `src/client/index.ts` 是浏览器侧那份（多一个 `model` 成员）。不按侧过滤，`classOf` 撞到哪份算哪份——
 * 实测宿主契约里多出一个 `abstract readonly model: …["model"]`，而宿主类上没有这个成员（TS2339）。
 * @param files - 该包的解析结果。
 * @param service - 一条 `Context` 服务（带 `side`）。
 * @returns 按侧过滤后的文件列表。
 */
function membersSourceOf(
  files: readonly ParsedFile[],
  service: ContextService,
): readonly ParsedFile[] {
  const isClientFile = (file: ParsedFile): boolean => /(?:^|\/)src\/client\//u.test(file.path);
  const filtered = files.filter((file) =>
    service.side === "client" ? isClientFile(file) : !isClientFile(file),
  );
  // 过滤后一个不剩时退回全集（上游可能有把两侧写在同一个文件里的包）——宁可多也不要空。
  return filtered.length === 0 ? files : filtered;
}

/**

/** 上游那个名字在**声明层**的身份。 */
type DeclarationIdentity = "type" | "value" | "unknown";

/**
 * 上游那个名字**只有值、没有类型**吗——判据只有一条：**它有没有类型身份**。
 *
 * 用户的判据（口径）：
 *
 * ```
 * 上游那个名字在 TS 里有没有「类型身份」？
 *   有（class / interface / type 别名 / enum，凡是能出现在类型位置的）
 *       → 抽象类契约。永远不用 InjectionToken，没有例外。
 *   只有值身份（export const X = … 纯 plain-object / 标量 / 函数值，且包里没有同名类型声明）
 *       → InjectionToken。
 * ```
 *
 * 所以这里有三种答案，**没有默认值**：
 * - `type`：能出现在类型位置 → 投影成 `abstract class`；
 * - `value`：只有值 → `InjectionToken<typeof X>`；
 * - `unknown`：两样都没有 → **调用方不许当值令牌**（`unknown` 落值令牌正是上一版把 15 个
 *   class / interface 的面误判成令牌的成因），要进「不可判定」清单报人。
 *
 * **判据用声明表（`parsePackage` 的解析结果），不自己扫目录**：
 * - 单层 `readdir` 漏深路径（`src/client/service.ts` / `src/tool-registration.ts` 那种）；
 * - `parsePackage` 递归整个 `src`、跳过 `__tests__` / `node_modules` / `.d.ts`——
 *   `.d.ts` 一律不参与判断（上游构建残留，只有 `.ts` 算）。
 * @param files - 该上游包的解析结果（`parsePackage`）。
 * @param name - 上游那个名字。
 * @returns 声明身份。
 */
export function upstreamValueOnlyOf(
  files: readonly ParsedFile[],
  name: string,
): DeclarationIdentity {
  const word = "\\b" + name + "\\b";
  // **类型身份**：`class` / `interface` / `type X =` / `enum`，含 `export` / `declare` / `abstract` / `default`
  // 四种修饰。**只认语句开头**（前面是行首或 `{`），避免把 `obj.type X` 这种成员当成声明。
  const typeDecl = new RegExp(
    "(?:^|[\\n{;])\\s*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?" +
      "(?:class|interface|type|enum)\\s+" +
      word,
    "u",
  );
  // **值身份**：`const` / `let` / `var` / `function`。
  const valueDecl = new RegExp(
    "(?:^|[\\n{;])\\s*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:async\\s+)?" +
      "(?:const|let|var|function)\\s+" +
      word,
    "u",
  );
  let hasValue = false;
  for (const file of files) {
    // **类型身份优先且全局**：任何一个文件里有类型声明，它就是类型（`value` 只表示「没有类型」）。
    if (typeDecl.test(file.source)) return "type";
    if (valueDecl.test(file.source)) hasValue = true;
  }
  return hasValue ? "value" : "unknown";
}

/**
 * `Context` 里 `import("./contract/x.ts").X` 型成员：**把这个相对路径解析成真正的包出口**。
 *
 * 为什么不能直接拼：`importPath` 是**相对声明所在文件**的（`src/client/index.ts` 里的
 * `import('./contract/sessions.ts')`）。直接把它接到包名后面会得到
 * `@deepseek-ai/dsh-api-session-controller/contract/sessions.ts` —— 丢了 `client/` 那一段，
 * 而 `exports` 里压根没有 `./contract/*`（TS2307）。
 *
 * 判据：把源码路径 `src/<段>/…` 拿到 `exports` 的**具名键**里做**最长前缀匹配**——
 * `src/client/contract/sessions.ts` → 命中 `"./client"` → 用 `/client`；`src/index.ts` → 命中 `"."` → 包根；
 * 一个具名键都匹配不上才退深路径（由产物闸那条「说明符必须能在 exports 里解析到」兜底）。
 * @param upstreamRoot - 上游根。
 * @param packageName - 上游包名。
 * @param packageDir - 该包目录（绝对路径）。
 * @param declaredIn - 声明所在文件（绝对路径）。
 * @param importPath - 声明里的相对路径（`./contract/sessions.ts`）。
 * @returns 说明符。
 */
export async function specifierOfDeclaredImport(
  upstreamRoot: string,
  packageName: string,
  packageDir: string,
  declaredIn: string,
  importPath: string,
): Promise<string> {
  const naive = packageName + "/" + importPath.replace(/^\.\//u, "");
  const { resolve: resolveOf } = await import("node:path");
  const absolute = resolveOf(dirname(declaredIn), importPath);
  // **声明可能在声明树里**（`parsePackage` 优先读 `target/dts`，`declaredIn` 就落在那个镜像根下）：
  // 目标文件那时不在 `vendor/` 的包目录里，按包目录算相对路径得到 `../…`，会被下面当成「包外」退回
  // 朴素拼法（`…/contract/sessions.ts`，`exports` 里没有这个键）。判据真正要的是「相对包根 `src` 的那一段」
  // ——`exports` 的具名键全按 `src/<段>` 铺，所以镜像根也从同名那一段切。
  const underPackage = relativePathOf(packageDir, absolute);
  const relativePath =
    underPackage !== undefined && !underPackage.startsWith("..")
      ? underPackage
      : (() => {
          const at = absolute.lastIndexOf("/src/");
          return at < 0 ? undefined : "src/" + absolute.slice(at + "/src/".length);
        })();
  if (relativePath === undefined || relativePath.startsWith("..")) return naive;
  const packageJsonText = await readFile(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) return naive;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) return naive;
  // **最长目录前缀匹配**：`"./client": "./src/client/index.ts"` 覆盖 `src/client/` 整枝。
  let best: { readonly key: string; readonly length: number } | undefined;
  for (const [key, value] of Object.entries(exportsTable)) {
    if (typeof value !== "string" || key.includes("*") || key === "./package.json") continue;
    const entryDir = dirname(value.replace(/^\.\//u, ""));
    const length = key === "." ? 0 : entryDir.length;
    const matched =
      key === "." ? true : relativePath === entryDir || relativePath.startsWith(entryDir + "/");
    if (!matched) continue;
    if (best !== undefined && best.length >= length) continue;
    best = { key, length };
  }
  if (best === undefined) return naive;
  return best.key === "." ? packageName : packageName + "/" + best.key.replace(/^\.\//u, "");
}

/**
 * 上游包根入口是不是以 default 形式导出这个类（`export default class X`）。
 *
 * 认两种写法：直接 default 声明（`export default class X`）与具名转出成 default（`export { X as default }`）。
 * 名字只是声明在类上、但入口是 named 转出时不算——那时 named import 才对。
 * @param entry - 上游包事实。
 * @param typeName - 类名。
 * @param upstreamRoot - 上游根。
 * @returns default 导出时为 `true`。
 */
async function declaresDefaultExportAtRoot(
  entry: UpstreamFacts,
  typeName: string,
  upstreamRoot: string,
): Promise<boolean> {
  if (entry.dir === null) return false;
  const packageDir = join(upstreamRoot, entry.dir);
  const packageJsonText = await readFile(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) return false;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  const entryPath: unknown =
    typeof exportsTable === "object" && exportsTable !== null
      ? Reflect.get(exportsTable, ".")
      : undefined;
  if (typeof entryPath !== "string") return false;
  const text = await readFile(join(packageDir, entryPath), "utf8").catch(() => undefined);
  if (text === undefined) return false;
  return (
    new RegExp("^export default (?:abstract )?class " + typeName + "\\b", "mu").test(text) ||
    new RegExp("^export \\{[^}]*\\b" + typeName + "\\b[^}]*as default", "mu").test(text)
  );
}

/**
 * 服务类型（`TimelineStorage` 这种）该从哪个出口 import。
 *
 * 老规矩是「host 侧包根、client 侧 `…/client`」，但那只是**假设**：上游不一定把那个类转出。
 * `dsh-timeline` 的 `TimelineStorage` 只被 `src/index.ts` **import** 进来 `new` 一次，没有 `export`——
 * 写成包根就是 TS2459（「声明了但没 export」）。
 *
 * 判据：**读那个出口文件，看它有没有对这个名字的导出声明**；没有就用 `subpathOfType` 找真入口
 * （可能落到 `src/*` 深路径——那是上游确实没转出，保留并报，不硬凑）。
 * @param entry - 上游包事实。
 * @param service - 一条 `Context` 服务。
 * @param upstreamRoot - 上游根。
 * @returns 说明符；验证通过且等价时返回 `undefined`（调用方按老规矩走）。
 */
async function serviceSpecifierOf(
  entry: UpstreamFacts,
  service: ContextService,
  upstreamRoot: string,
): Promise<string | undefined> {
  // `import(...)` 型的老规矩本来就跟着声明走，不经这里判。
  if (service.importPath !== undefined || entry.dir === null) return undefined;
  const naive = service.side === "client" ? entry.name + "/client" : entry.name;
  const packageDir = join(upstreamRoot, entry.dir);
  const packageJsonText = await readFile(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) return undefined;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) return undefined;
  const key = service.side === "client" ? "./client" : ".";
  const entryPath: unknown = Reflect.get(exportsTable, key);
  if (typeof entryPath !== "string") return undefined;
  const entryText = await readFile(join(packageDir, entryPath), "utf8").catch(() => undefined);
  if (entryText === undefined) return undefined;
  if (declaresExportOf(entryText, service.typeName)) return undefined;
  const resolved = await subpathOfType(upstreamRoot, entry.name, service.typeName);
  return resolved === "" || resolved === naive ? undefined : resolved;
}

/**
 * 品牌模块里的类型名 → **语义入口**的分组（`…/types` 或包根）。
 *
 * 为什么不能直接写 `export * from "<pkg>/src/brand.ts"`：那是**面外深路径**，`just audit` 判
 * 「跨面 re-export」（把包根的符号冒名成 `src/contract/` 的东西）。而这些品牌类型上游**已经从
 * 语义入口转出了**（`dsh-jobs` 的 `index.ts` 与 `types.ts` 都 `export { JobId } from './brand.ts'`），
 * 按 `subpathOfType` 的同一套规则找入口即可——拿得到语义入口就写语义入口。
 *
 * 有一个只能走 `src/*` 深路径就整体返回 `undefined`（调用方退回老写法：深路径的债交 `just audit`
 * 显形，不在这里藏）。
 * @param entry - 上游包事实。
 * @param upstreamRoot - 上游根。
 * @returns 分组；解析不出时 `undefined`。
 */
async function brandReexportsOf(
  entry: UpstreamFacts,
  upstreamRoot: string,
): Promise<{ readonly specifier: string; readonly names: readonly string[] }[] | undefined> {
  if (entry.dir === null || entry.brandModulePath === null) return undefined;
  const brandText = await readFile(
    join(upstreamRoot, entry.dir, entry.brandModulePath),
    "utf8",
  ).catch(() => undefined);
  if (brandText === undefined) return undefined;
  // 品牌模块导出的**类型**名（值是铸造器，走 `brandCastFunctions`）。
  const names = [...brandText.matchAll(/export (?:type|interface) ([A-Z][A-Za-z0-9_$]*)/gu)]
    .map((match) => match[1])
    .filter((name): name is string => name !== undefined);
  if (names.length === 0) return undefined;
  const groups = new Map<string, string[]>();
  for (const name of names) {
    const specifier = await subpathOfType(upstreamRoot, entry.name, name);
    if (specifier === "" || /\/src\//u.test(specifier)) return undefined;
    const list = groups.get(specifier) ?? [];
    list.push(name);
    groups.set(specifier, list);
  }
  return [...groups.entries()].map(([specifier, list]) => ({ specifier, names: list }));
}

/**
 * 本包 `src/contract/_internal/` 里**已经自声明**的品牌名（类型或值）——这些名字由手写物接管，
 * 生成物不再重复转出（理由见 `renderBrand` 的 `takenOver`）。
 *
 * 判据是「**声明了**它」（`declaresExportOf`）：`_internal/index.ts` 的 `export *` 不算（它只是转出，
 * 真正声明它的文件会被扫到），显式 `export { X }` 算。
 * @param repoRoot - 仓库根。
 * @param layerDir - 本仓包目录。
 * @param names - 待判的品牌名（品牌类型名与铸造器名一起判：它们同名）。
 * @returns 接管的品牌名与声明它的文件（相对 `src/contract/`，按名字排序）。
 */
export async function brandTakeoversOf(
  repoRoot: string,
  layerDir: string,
  names: readonly string[],
): Promise<{ readonly name: string; readonly file: string }[]> {
  if (names.length === 0) return [];
  const dir = join(repoRoot, layerDir, "src", "contract", "_internal");
  // **`index.ts` 排最后**：手写契约的导出声明在各自的文件里，索引只兜底。
  const files = (await readdir(dir).catch(() => [] as string[]))
    .filter((name) => name.endsWith(".ts"))
    .sort((left, right) =>
      left === "index.ts" ? 1 : right === "index.ts" ? -1 : left.localeCompare(right),
    );
  const texts = await Promise.all(
    files.map(async (name) => ({
      name,
      text: await readFile(join(dir, name), "utf8").catch(() => ""),
    })),
  );
  const taken: { name: string; file: string }[] = [];
  for (const name of [...new Set(names)].sort()) {
    const hit = texts.find((each) => declaresExportOf(each.text, name));
    if (hit !== undefined) taken.push({ name, file: "_internal/" + hit.name });
  }
  return taken;
}

/**
 * 本仓哪个包的契约面**已经转出了**某个类型名（返回那个面的说明符）。
 *
 * 用在「上游那份 import 表里没这个类型」的兜底上：这时没有上游包名可查 `DOMAINS`，
 * 但那个类型很可能已经在某个承载者的契约面上（`SessionId` 在 `@morlay/dsh-session/contract`）。
 * @param repoRoot - 仓库根。
 * @param typeName - 类型名。
 * @param ownerPackage - 当前生成的本仓包（跳它自己，避免自引成环）。
 * @returns 说明符（`@morlay/<owner>/contract`）；没人转出时 `undefined`。
 */
export async function carrierExportingTypeOf(
  repoRoot: string,
  typeName: string,
  ownerPackage: string,
): Promise<string | undefined> {
  // **只认「本包已经声明依赖」的承载者**：`@morlay/<owner>/contract` 写出去要能解析到，
  // 没声明就是 TS2307（实测 `ToolCallId` 被解析成 `@morlay/dsh-conversation/contract`，
  // 而 `dsh-permission` 根本没依赖 `dsh-conversation`）。同一个名字可能几个包都转出。
  // 没声明的候选**不再兜底**（原先排在后面照挑）：那正是 G10 的另一半——引不动就别假装能引。
  // 判环（`dsh-conversation` 依赖 `dsh-session`，会话域的契约不能反过来从对话域引类型）是它的特例。
  const declared = await declaredMorlayPackagesOf(repoRoot, ownerPackage);
  const candidates = [...new Set(DOMAINS.map((entry) => entry.owner))].filter(
    (owner) => owner !== ownerPackage && declared.has(owner),
  );
  for (const owner of candidates) {
    const layerDir = await layerDirOf(repoRoot, owner);
    if (layerDir === undefined) continue;
    const dir = join(repoRoot, layerDir, "src", "contract");
    // **判据与 G11 的 `carrierDeclaresType` 同一份**：那里已修过「只扫顶层 + 看不见 `_internal/`」
    // 的老毛病，这里曾经漏了同一修——`SessionId` 只由 `_internal/session-identity.contract.ts`
    // 转出，于是端点面写出来的签名里有 `SessionId`、import 表里没有它（TS2304，实测 `commands`）。
    if (await carrierDeclaresType(dir, typeName)) return owner + "/contract";
  }
  return undefined;
}

/**
 * 说明符 → 上游入口文件（相对包目录）。**精确键 → 通配键 → 深路径直读**。
 *
 * 三级都要认，否则「`./src/x.ts` 这种深路径说明符」会被判成「没有入口」而放过——
 * 那正是「产物引用了上游拿不到的名字」这条判据之前的假阴性来源（实测 163 处）。
 * @param packageDir - 上游包目录（绝对路径）。
 * @param exportsTable - 该包 `package.json` 的 `exports`。
 * @param subpath - 说明符去掉包名后的子路径（`""` = 包根）。
 * @returns 入口文件（相对包目录）；解析不出时 `undefined`。
 */
async function entryFileOf(
  packageDir: string,
  exportsTable: object,
  subpath: string,
): Promise<string | undefined> {
  const key = subpath === "" ? "." : "./" + subpath;
  const direct: unknown = Reflect.get(exportsTable, key);
  // **`.tsx` 也算**：owner props 有声明在 `.tsx` 里的（`MarkdownDelegateFenceInfo` 在
  // `ui-primitives/src/client/markdown/MarkdownDelegate.tsx`），`./src/*` 通配指向它就是那个文件。
  if (typeof direct === "string") return /\.tsx?$/u.test(direct) ? direct : undefined;
  // **通配键**（`"./src/*": "./src/*"`）：把说明符的子路径代进模板。
  for (const [pattern, value] of Object.entries(exportsTable)) {
    if (typeof value !== "string" || !pattern.includes("*")) continue;
    const [head = "", tail = ""] = pattern.split("*");
    if (!key.startsWith(head) || !key.endsWith(tail)) continue;
    const middle = key.slice(head.length, key.length - tail.length);
    const resolved = value.replace("*", middle);
    if (/\.tsx?$/u.test(resolved)) return resolved;
  }
  // **深路径直读**：`exports` 没写这条、但文件真的在（上游允许 `./src/*` 之外的直连时才会走到）。
  if (/\.tsx?$/u.test(subpath)) {
    const text = await readFile(join(packageDir, subpath), "utf8").catch(() => undefined);
    if (text !== undefined) return subpath;
  }
  return undefined;
}

/**
 * 包根只是「具名 type 转出」，而那个转出源在 `exports` 里有**具名语义出口** → 返回那个出口。
 *
 * 判据不是「绕开哪个工具的缺陷」，而是**语义出口优先**：`@deepseek-ai/dsh-typert-protocol` 的
 * `./types` 是上游**公开的语义出口**（`package.json` 里写着 `"./types": "./src/types.ts"`），
 * 而 `Principal` / `TypertResourceKind` 就住在 `src/types.ts`。写包根只是「文本上包根转出了它」，
 * 并不是它真正的家——同一个包里 `TypertResourceMap` 这类**入口自己声明**的名字，包根就是它的家。
 *
 * 所以：**包根具名 type 转出 + 转出源对应一个具名出口 ⇒ 用那个出口**；`export *` 通配、入口自己声明的一律不动。
 * 工具侧的缺陷（oxlint 看不见具名转出里的别名）另记债 `20261210`——那条债与本判据无关，
 * 工具修好之后这 3 个名字**也不回包根**。
 *
 * **残差是这条判据的正例，不是它的漏洞**：`RemoteAccessResource` 的转出源是 `./remote-access.ts`，
 * 而那个文件在上游 `exports` 里**没有具名键**（只有 `"./src/*"` 通配覆盖）——本函数因此**正确地返回
 * `undefined`**（取不到合适的语义出口就不换，宁可留在包根）。上游补上 `"./remote-access"` 之后它会
 * 自动换过去，不需要人回来改代码。**不许**为了把那条 lint 压绿而放宽成「无具名键就退通配深路径」：
 * 那会把产物绑在上游的文件路径上，而通配路径产物闸又抓不到。
 * @param upstreamRoot - 上游根。
 * @param specifier - 当前说明符（只有**包根**才处理）。
 * @param typeName - 类型名。
 * @returns 语义出口说明符（`…/types`）；不适用时 `undefined`。
 */
export async function namedSemanticExportOf(
  upstreamRoot: string,
  specifier: string,
  typeName: string,
): Promise<string | undefined> {
  const packageName = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
  // **只处理包根**：具名出口已经是具名出口，再换就是瞎换。
  if (specifier !== packageName) return undefined;
  const manifest = await readManifest(repoRootOf(upstreamRoot));
  const dir = manifest[packageName]?.dir;
  if (typeof dir !== "string") return undefined;
  const packageDir = join(upstreamRoot, dir);
  const packageJsonText = await readFile(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) return undefined;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) return undefined;
  const rootEntry = await entryFileOf(packageDir, exportsTable, "");
  if (rootEntry === undefined) return undefined;
  const rootText = await readFile(join(packageDir, rootEntry), "utf8").catch(() => undefined);
  if (rootText === undefined) return undefined;
  const word = new RegExp("\\b" + typeName + "\\b", "u");
  for (const match of rootText.matchAll(/export type \{([^}]*)\}\s*from\s*["']([^"']+)["']/gu)) {
    if (!word.test(match[1] ?? "")) continue;
    const source = match[2];
    if (source === undefined || !source.startsWith(".")) continue;
    // 局部取 `normalize`（外层 `exportsTypeThroughChain` 里同名局部量已在用，避免 `no-shadow`）。
    const { normalize: normalizePath } = await import("node:path");
    const target = normalizePath(join(dirname(rootEntry), source));
    for (const [key, value] of Object.entries(exportsTable)) {
      // **具名出口**：`*` 通配与包根本身都不算（通配不是「语义出口」，包根是起点）。
      if (key.includes("*") || key === "." || key === "./package.json") continue;
      if (typeof value !== "string") continue;
      if (normalizePath(value) !== target) continue;
      return packageName + "/" + key.replace(/^\.\//u, "");
    }
    // **命中转出、但那个文件在 `exports` 里没有具名键**：返回空串（「只是转出」的哨兵）。
    // 调用方据此让该成员退回索引访问形态——写包根的 import 在消费侧解析不到这个名字。
    return "";
  }
  return undefined;
}

/**
 * 某个说明符指向的入口**有没有导出**这个名字。
 *
 * 与 `exportsTypeThroughChain` 的分工：那个用来「探哪个入口有它」，这个用来「**验证**一个具体
 * 说明符真的有它」——typert 产物给的 import 表可能记错（`dsh-cua` 把 `CuaApplicationId` 记到包根，
 * 而包根只是 `import` 了它）。
 * @param upstreamRoot - 上游根。
 * @param specifier - 说明符（`@deepseek-ai/dsh-cua` / `…/types`）。
 * @param typeName - 类型名。
 * @returns 真有则 true；读不到包或入口时也 true（交给编译期，不在这里误报）。
 */
async function exportsTypeFromSpecifier(
  upstreamRoot: string,
  specifier: string,
  typeName: string,
  viaWildcard = true,
): Promise<boolean> {
  const packageName = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
  const subpath = specifier.slice(packageName.length).replace(/^\//u, "");
  const manifest = await readManifest(repoRootOf(upstreamRoot));
  const dir = manifest[packageName]?.dir;
  // **不在清单里的（外部 npm 包，`@deepseek-ai/cordis` 这种）**：从 hoist 后的 `node_modules` 读它的
  // package.json。读不到就放过（交给编译期）——但读到了就要真验，否则「上游没导出这个名字」会写成 TS2305
  // （实测 `@deepseek-ai/cordis` 的 `ClientContext`：那个包里它是别的包的类）。
  const packageDir =
    typeof dir === "string"
      ? join(upstreamRoot, dir)
      : join(repoRootOf(upstreamRoot), "node_modules", packageName);
  const packageJsonText = await readFile(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) return true;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) return true;
  // **说明符自己带 `*` 的不验**（它不是具体入口）。
  if (subpath.includes("*")) return true;
  const entryFile = await entryFileOf(packageDir, exportsTable, subpath);
  // 读不到入口 → 放过（交给编译期）：`exports` 里没有这条、也没有匹配它的通配时，
  // 说明这不是我们能判的说明符形态，误报比漏报更贵。
  if (entryFile === undefined) return true;
  const entryText = await readFile(join(packageDir, entryFile), "utf8").catch(() => undefined);
  if (entryText === undefined) return true;
  return declaresExportOf(entryText, typeName, viaWildcard);
}

/**
 * **产物闸（第二道）**：生成物里每个上游**说明符**都必须能在那个包的 `exports` 里解析到。
 *
 * 与「名字真 export」是**两道不同的门**：那道查「该说明符有没有这个名字」（TS2305/TS2724），
 * 这道查「该说明符本身解析得到吗」（TS2307）。后者**前一道抓不到**——说明符都解析不到时，
 * 名字校验只会得到「读不到入口 → 放过」。
 *
 * 实测来源：`Context` 的 `import("./contract/sessions.ts")` 型成员，路径是相对**声明所在文件**的，
 * 直接拼包名会得到 `…/contract/sessions.ts`（丢了 `client/` 段，`exports` 里没有 `./contract/*`）。
 * @param files - 本次要写的产物。
 * @param upstreamRoot - 上游根。
 * @returns 「文件 → 说明符」；全绿时为空。
 */
export async function unresolvableUpstreamSpecifiersOf(
  files: readonly ArtifactFile[],
  upstreamRoot: string,
): Promise<readonly string[]> {
  const manifest = await readManifest(repoRootOf(upstreamRoot));
  const problems: string[] = [];
  const cache = new Map<string, boolean>();
  for (const file of files) {
    for (const match of file.text.matchAll(/from\s*"(@deepseek-ai\/[^"]+)"/gu)) {
      const specifier = match[1];
      if (specifier === undefined) continue;
      let ok = cache.get(specifier);
      if (ok === undefined) {
        ok = await specifierResolvable(upstreamRoot, manifest, specifier);
        cache.set(specifier, ok);
      }
      if (!ok) problems.push(file.path + ": " + specifier);
    }
  }
  return [...new Set(problems)].sort();
}

/**
 * 一个上游说明符能不能在那个包的 `exports` 里解析到（含 `./src/*` 这类通配）。
 * @param upstreamRoot - 上游根。
 * @param manifest - 清单表。
 * @param specifier - 说明符。
 * @returns 可解析（或**无法判定**：包不在清单、读不到 package.json）则 true。
 */
async function specifierResolvable(
  upstreamRoot: string,
  manifest: Readonly<Record<string, { readonly dir?: unknown }>>,
  specifier: string,
): Promise<boolean> {
  const packageName = /^(@[^/]+\/[^/]+)/u.exec(specifier)?.[1] ?? specifier;
  const subpath = specifier.slice(packageName.length).replace(/^\//u, "");
  const dir = manifest[packageName]?.dir;
  // 清单里没有 → 外部 npm 包（`@deepseek-ai/cordis` 这类），不是我们能判的。
  if (typeof dir !== "string") return true;
  const packageDir = join(upstreamRoot, dir);
  const packageJsonText = await readFile(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) return true;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) return true;
  return (await entryFileOf(packageDir, exportsTable, subpath)) !== undefined;
}

/**
 * **产物闸**：生成物里每条 `import type { X } from "<上游>"`，该说明符上必须真的导出 `X`。
 *
 * 为什么需要：写出去一个上游拿不到的名字 = 产物 TS2305/TS2724，而**报错位置在产物里、离根因很远**
 * （`SessionId` 那次就是靠产物报错才发现，那时根因在上游 typert 产物缺 import）。这条把它变成
 * **生成期就红**。
 *
 * 判据用**源码文本 + 三级证据**（入口直接声明 / 具名 type 转出链 / `export *` 通配），**不用类型检查器**：
 * oxlint 的类型感知在「包根具名转出 + 类型别名」上会漏（实测 `@deepseek-ai/dsh-typert-protocol` 的
 * `Principal` / `PeerId` 等全取不到，而 `tsc` 取得到，见债 `20261210`）。拿检查器当判据会让这条检查
 * 跟着它的缺陷一起漂。
 * @param files - 本次要写的产物。
 * @param upstreamRoot - 上游根。
 * @returns 「文件 → 名字 → 说明符」（排序）；全绿时为空。
 */
export async function unresolvableUpstreamImportsOf(
  files: readonly ArtifactFile[],
  upstreamRoot: string,
): Promise<readonly string[]> {
  const problems: string[] = [];
  for (const file of files) {
    for (const match of file.text.matchAll(
      /import type \{([^}]*)\}\s*from\s*"(@deepseek-ai\/[^"]+)"/gu,
    )) {
      const specifier = match[2];
      if (specifier === undefined) continue;
      for (const raw of (match[1] ?? "").split(",")) {
        const name = (raw.trim().split(/\s+as\s+/u)[0] ?? "").trim();
        if (name === "") continue;
        // `viaWildcard = true`：`export * from './x.ts'` 算数（那是合法转出，只是证据弱一级）。
        if (await exportsTypeFromSpecifier(upstreamRoot, specifier, name)) continue;
        problems.push(file.path + ": " + name + " ← " + specifier);
      }
    }
  }
  return problems.sort();
}

/**
 * 本仓包**声明了哪些 `@morlay/*` 依赖**（三个字段都算）。
 *
 * 用在「同一个类型名几个承载者都转出」时挑一个能解析到的：写出去的解释符必须是本包已经
 * 声明依赖的包，否则产物 import 就是 TS2307。
 * @param repoRoot - 仓库根。
 * @param ownerPackage - 本仓包名。
 * @returns 包名集合。
 */
async function declaredMorlayPackagesOf(
  repoRoot: string,
  ownerPackage: string,
): Promise<Set<string>> {
  const names = new Set<string>();
  const layerDir = await layerDirOf(repoRoot, ownerPackage);
  if (layerDir === undefined) return names;
  const text = await readFile(join(repoRoot, layerDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (text === undefined) return names;
  const parsed: unknown = JSON.parse(text);
  for (const field of ["dependencies", "peerDependencies", "devDependencies"]) {
    const table: unknown =
      typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, field) : undefined;
    if (typeof table !== "object" || table === null) continue;
    for (const name of Object.keys(table)) if (name.startsWith("@morlay/")) names.add(name);
  }
  return names;
}

/**
 * 一个上游类型在它那个包里的**最佳子路径出口**。
 *
 * 试的顺序：`/types` → `/view` → `/brand` → 包根。找的是「哪个 `src/*.ts` 声明了它」，
 * 再看那个文件对应哪个导出入口；对不上时退回包根（不猜自定义子路径）。
 * @param upstreamRoot - 上游根。
 * @param packageName - 上游包名。
 * @param typeName - 类型名。
 * @returns 说明符（`@deepseek-ai/x/types` 这类）。
 */
/**
 * 一个上游类型在它那个包里的**真实导出入口**。**按 `exports` 逐个试，不许退回 `types` 蒙。**
 *
 * 之前只试 `types` / `view` / `brand` 三个硬编码候选，两个后果：
 * ① 自定义子路径（`model-selection-settings` 这种）必错；
 * ② `dsh-jobs` 的 `exports` 里根本没有 `./brand`（只有 `./types` / `./view` / `./src/*`），
 *    于是错写成 `@deepseek-ai/dsh-jobs/brand`——那个说明符解析不到。正确是走 wildcard：
 *    `@deepseek-ai/dsh-jobs/src/brand.ts`。
 * @param upstreamRoot - 上游根。
 * @param packageName - 上游包名。
 * @param typeName - 类型名。
 * @returns 说明符；找不到时抛错。
 * @throws 该包的 `exports` 里没有一个入口声明了这个类型——产物会 TS2305，必须当场响。
 */
/**
 * 一个入口文件的**导出闭包**里有没有某个类型（含多层 re-export）。
 *
 * 为什么需要：`./client` 指向 `src/client/index.ts`，那里**没有直接声明** `WorkspaceSource`，
 * 只是 `export type { WorkspaceSource } from "./service.ts"`。只在入口文件里找就会漏掉它，
 * 落到 `./src/*` 写出 `.../src/client/service.ts` 这种深路径（实测 24 处）。
 */
async function exportsTypeThroughChain(
  packageDir: string,
  entryPath: string,
  typeName: string,
): Promise<boolean> {
  const { readFile: readFileOf } = await import("node:fs/promises");
  const { dirname: dirOf, join: joinPath, normalize } = await import("node:path");
  const seen = new Set<string>();
  const wordPattern = new RegExp("\\b" + typeName + "\\b", "u");
  const walk = async (relative: string): Promise<boolean> => {
    if (seen.has(relative)) return false;
    seen.add(relative);
    const text = await readFileOf(joinPath(packageDir, relative), "utf8").catch(() => undefined);
    if (text === undefined) return false;
    // **必须带 `export`**：`import { type SidebarRightController } from './service.ts'` 里的
    // `type SidebarRightController` 会让这条链检查误判「入口导出了它」，于是 `./client` 抢走了
    // 本该落到 `src/client/service.ts` 的深路径（实测 TS2459：声明了但没导出）。
    if (
      new RegExp(
        "(?:^|\\n)\\s*export\\s+(?:declare\\s+)?(?:default\\s+)?(?:interface|type|class|enum)\\s+" +
          typeName +
          "(?:[ <{=]|$)",
        "mu",
      ).test(text)
    ) {
      return true;
    }
    // **单双引号都要认**：上游源码普遍用单引号（`from './service.ts'`），只匹配双引号会一条都不命中。
    for (const match of text.matchAll(/export (?:type )?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gu)) {
      if (!wordPattern.test(match[1] ?? "")) continue;
      const target = match[2] ?? "";
      if (!target.startsWith(".")) continue;
      const resolved = normalize(joinPath(dirOf(relative), target)).replace(/^\.\//u, "");
      if (await walk(resolved)) return true;
    }
    for (const match of text.matchAll(/export \* from\s*['"]([^'"]+)['"]/gu)) {
      const target = match[1] ?? "";
      if (!target.startsWith(".")) continue;
      const resolved = normalize(joinPath(dirOf(relative), target)).replace(/^\.\//u, "");
      if (await walk(resolved)) return true;
    }
    return false;
  };
  return walk(entryPath.replace(/^\.\//u, ""));
}

// **判据：以 `.ts` 为准，`.d.ts` 不参与**（vendor 里每个模块都有同名 `.d.ts` 构建产物，两者内容会不一致）。
//
// 依据：本仓 `moduleResolution: nodenext`，包的 `exports` 指谁谁就是真相——`@deepseek-ai/dsh-typert-protocol`
// 的 `exports["."]` 是 `./src/index.ts`，所以 TS 解析的就是那份 `.ts`。实测：给 `RemoteAccessResource`
// 写 `from "…/dsh-typert-protocol"` 时 TS 报 TS2305（那份 `.ts` 的转出表里没有它，只有 `.d.ts` 有）——
// **`.d.ts` 救不了任何东西**，它是上游构建留下的陈旧副本，`skipLibCheck` 也不改变这一点。
//
// 所以读源码时一律**排除 `.d.ts`**（`findTypeInWildcard` 已排除；新增读取点也要照做）。
// 反过来说：`.ts` 里没有的名字就是**上游没给**——正确的处置是让该成员退回索引访问形态，不是去 `.d.ts` 里捞。
async function subpathOfType(
  upstreamRoot: string,
  packageName: string,
  typeName: string,
): Promise<string> {
  // **只处理「看起来像类型名」的标识符**：
  // - 小写开头 → 函数名或值（`observeJobOutput` 来自 `ReturnType<typeof observeJobOutput>`）；
  // - **全大写**（`JOB_ERROR_CODES`）→ 常量，不是类型。
  // 两者都别去 exports 里找——找不到会误报「上游没导出它」。
  if (!/^[A-Z][A-Za-z0-9_]*$/u.test(typeName)) return "";
  if (/^[A-Z0-9_]+$/u.test(typeName) && typeName.length > 1) return "";
  // **先排除「值是常量」的情形**：`export const ProviderConfig = z.object({…})` 是 zod schema（值），
  // 不是类型。签名里出现它的地方是 `typeof ProviderConfig` 这类用法，抽成类型名就错了。
  // 判据很粗但够用：该包任意 `src/**/*.ts` 里出现 `export const <名字>` 或 `export declare const <名字>`。
  const valuePattern = new RegExp("export (?:declare )?const " + typeName + "[ :<=]", "u");
  const manifestForValue = await readManifest(join(upstreamRoot, "..", ".."));
  const valueDir = manifestForValue[packageName]?.dir;
  if (typeof valueDir === "string") {
    const { readdir: readdirOf, readFile: readFileOfValue } = await import("node:fs/promises");
    const sourceRoot = join(upstreamRoot, valueDir, "src");
    for (const name of await readdirOf(sourceRoot).catch(() => [] as string[])) {
      if (!name.endsWith(".ts") || name.endsWith(".d.ts")) continue;
      const text = await readFileOfValue(join(sourceRoot, name), "utf8").catch(() => "");
      if (valuePattern.test(text)) return "";
    }
  }
  const { readFile: readFileOf } = await import("node:fs/promises");
  const manifest = await readManifest(join(upstreamRoot, "..", ".."));
  const dir = manifest[packageName]?.dir;
  if (typeof dir !== "string") {
    throw new Error(
      packageName + ": 清单里没有它的目录，无法定位类型 " + typeName + " 的导出入口。",
    );
  }
  const packageDir = join(upstreamRoot, dir);
  const packageJsonText = await readFileOf(join(packageDir, "package.json"), "utf8").catch(
    () => undefined,
  );
  if (packageJsonText === undefined) {
    throw new Error(packageName + ": 读不到 package.json，无法定位 " + typeName + " 的导出入口。");
  }
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) {
    throw new Error(
      packageName + ": package.json 没有 exports，无法定位 " + typeName + " 的导出入口。",
    );
  }
  // **三种声明形态都要认**：
  // - `interface X` / `type X =` / `class X`（直接定义）；
  // - **`export { X }`**（本地再导出）——`dsh-llm/src/error.ts` 是 `import { HarnessError } from '@deepseek-ai/dsh-error'`
  //   加 `export { HarnessError }`，只认前三种会误报「dsh-llm 没导出 HarnessError」。
  const pattern = new RegExp(
    [
      // **必须带 `export`**：`declares locally, but not exported` 的文件不能当选（TS2459）。
      // 实测 `dsh-client-ui-settings/src/client/config-form.ts` 里 `SettingsDescribeFace` 只声明不导出、
      // `dsh-client-ui-renderer/src/client/registry.ts` 的 `SlotInjectionEffect` 同理。
      // **结尾允许换行**：`export interface X` 后面常常直接换行（只匹配 `[ <{=]` 会漏）。
      "(?:^|\\n)\\s*export\\s+(?:declare\\s+)?(?:default\\s+)?(?:interface|type|class|enum)\\s+" +
        typeName +
        "(?:[ <{=]|$)",
      "export \\{[^}]*\\b" + typeName + "\\b[^}]*\\}",
    ].join("|"),
    "gmu",
  );
  // **按 exports 的键逐个试**（包根 `.` 与 `./package.json` 跳过：包根拖宿主实现）。
  // **先试具体入口（`./types` / `./view`），再试 wildcard（`./src/*`）**：
  // 两者都能解析，但 `./types` 是上游**有意提供**的语义出口，`./src/types.ts` 只是内部路径的透出。
  // 排序上 `./src/*` < `./types`，不分组就会优先选到前者（实测产物写成了 `/src/types.ts`）。
  const exportKeys = Object.keys(exportsTable).sort((left, right) => {
    // **排序三级**：具体入口（0）→ wildcard（1）→ **typert 产物**（2）。
    // `./typert` 指向 `./lib/typert.host.ts`，那里**引用了**类型名但不是定义它的地方；
    // 选它会写出 `@deepseek-ai/dsh-commands/typert` 而那边没有目标类型（实测 C3 41 处 TS2305）。
    const rank = (key: string): number => {
      if (key.includes("*")) return 1;
      const target: unknown = Reflect.get(exportsTable, key);
      const path = typeof target === "string" ? target : "";
      // `./lib/**` 是 typert 产物；`./src/**` 才是源码。
      if (path.includes("/lib/")) return 2;
      return 0;
    };
    return rank(left) - rank(right) || left.localeCompare(right);
  });
  // **包根（`.`）排最后**：它也在 `Object.keys(exports)` 里，而 `"."` 按字典序排在最前——
  // 于是「包根」抢在所有语义子路径之前被命中（它的转出块里有名字就算命中）。
  // 实测代价：`dsh-typert-protocol` 的 `Typert*Registry` / `TypertSchema` / `Principal` 本该走 `/types`
  // （那里**直接声明**），却被包根的 `export type { … } from './types.ts'` 抢走，而 TS 解析到包根
  // 又说没有这个成员（TS2305/TS2724）。**包根是兜底，不是首选。**
  // **包根（`.`）也要试**：有些上游包只有包根一个入口（`dsh-agent-loop` 的 exports
  // 只有 `.` 与 `./locale/*`），跳过它就必然找不到任何类型。
  // 优先级仍放在最后——能走语义子路径就不走包根（包根会拖宿主实现）。
  // **两层，顺序不能颠倒**：
  //
  // ```
  // 外层：入口的 **rank**（语义入口 → wildcard → typert 产物 → 包根）
  // 内层：同一个入口里的 **证据强度**（自己声明 > 转出链）
  // ```
  //
  // 证据分级是**入口内部**的判据，不是**入口之间**的判据。曾经把两层写反（先全局「自己声明」、
  // 再全局「转出链」），后果是**好入口被坏入口抢走**：`dsh-shell` 的 `./types` 只做转出（第一轮跳过），
  // 而 `./src/*` 里的 `src/types.ts` 自己声明了它（第一轮命中）——语义入口 `/types` 就这么被 `src/types.ts`
  // 挤掉了（实测 6 个文件：dsh-shell / dsh-tools / dsh-cua / dsh-client-ui-commands）。
  //
  // 反过来的那个理由仍然成立（所以内层保留两档）：`dsh-typert-protocol` 的包根有一大块
  // `export type { … } from './types.ts'`，链检查说「根有它」而 TS 说没有——同一入口内，
  // **自己声明**比**转出链**证据强。
  for (const key of [...exportKeys.filter((entryKey) => entryKey !== "."), "."]) {
    for (const allowChain of [false, true]) {
      if (key === "./package.json") continue;
      const target: unknown = Reflect.get(exportsTable, key);
      const targetPath = typeof target === "string" ? target : undefined;
      if (targetPath === undefined) continue;
      // **wildcard 入口**（`./src/*`）：在里面找声明了该类型的文件。
      if (key.includes("*")) {
        const found = await findTypeInWildcard(packageDir, targetPath, pattern);
        if (found !== undefined) return packageName + "/" + found;
        continue;
      }
      const text = await readFileOf(join(packageDir, targetPath), "utf8").catch(() => undefined);
      if (text === undefined) continue;
      // **只认 `pattern`**（interface / type / class / `export { X }` 四种形态）。
      // 不要用 `text.includes(typeName)` 兜底：那会把 `export const OAuthSchema`（值）也算成
      // 「这个入口声明了它」，于是产物写出一个指向值的 import——它不能当类型用（实测 `dsh-mcp-client`）。
      pattern.lastIndex = 0;
      if (pattern.test(text)) {
        // **包根的 key 是 `.`**：拼成 `@deepseek-ai/x/.` 解析不到（实测 18 处 C1）。
        if (key === ".") return packageName;
        return packageName + "/" + key.replace(/^\.\//u, "");
      }
      if (!allowChain) continue;
      // **C7：入口文件只是转出它时，要跟进转出链**。
      // `./client` 指向 `src/client/index.ts`，那里没有直接声明 `WorkspaceSource`——
      // 它写的是 `export type { WorkspaceSource } from './service.ts'`。不跟进就会落到
      // `./src/*` 写出 `.../src/client/service.ts` 这种深路径（实测 24 处）。
      if (await exportsTypeThroughChain(packageDir, targetPath, typeName)) {
        if (key === ".") return packageName;
        return packageName + "/" + key.replace(/^\.\//u, "");
      }
    }
  }
  throw new Error(
    packageName +
      ": 它的 exports 里没有一个入口声明了 " +
      typeName +
      "。产物会 TS2305——要么那个类型确实不对外（换一种契约形状），要么上游 exports 要补一条。",
  );
}

/**
 * 在一个 wildcard 导出入口里找声明了某类型的文件。
 * @param packageDir - 包目录。
 * @param targetPath - wildcard 的目标模板（`./src/*`）。
 * @param pattern - 判定声明形态的正则。
 * @returns 包内相对路径（`src/brand.ts`）；找不到时 `undefined`。
 */
async function findTypeInWildcard(
  packageDir: string,
  targetPath: string,
  pattern: RegExp,
): Promise<string | undefined> {
  const { readdir: readdirOf, readFile: readFileOf } = await import("node:fs/promises");
  const root = targetPath.slice(0, targetPath.indexOf("*")).replace(/^\.\//u, "");
  const walk = async (relative: string): Promise<string | undefined> => {
    for (const item of await readdirOf(join(packageDir, relative), { withFileTypes: true }).catch(
      () => [],
    )) {
      const rel = relative + item.name;
      if (item.isDirectory()) {
        const nested = await walk(rel + "/");
        if (nested !== undefined) return nested;
        continue;
      }
      if (!item.name.endsWith(".ts") || item.name.endsWith(".d.ts")) continue;
      const text = await readFileOf(join(packageDir, rel), "utf8").catch(() => "");
      if (pattern.test(text)) return rel;
    }
    return undefined;
  };
  return walk(root);
} /**
 * events 签名里的类型 → import 说明符。
 *
 * 与 `typeOriginsOf` 的差别只有一处：**本包内的相对说明符换成包名**。
 *
 * `typeOriginsOf` 读的是上游源码里的 import 语句，那里写的是**上游内部的相对路径**
 * （`core/session/src/index.ts` 里 `Session` 是 `from "./types.ts"`）。而生成物是从本仓包看过去的，
 * 那个相对路径在生成物的目录里不存在（实测 `import type { Session } from "./index.ts"` → TS2307）。
 * 所以：相对说明符 → `@deepseek-ai/<本包>`（包根出口）。
 *
 * @param files - 该包的解析结果。
 * @param packageName - 本包名（上游包名）。
 * @returns 局部名 → 出处（说明符 + 那里的导出名；别名 import 的还原与契约面同一套）。
 */
async function eventTypeOriginsOf(
  files: readonly ParsedFile[],
  packageName: string,
  ownerPackage: string | undefined,
  upstreamRoot: string,
): Promise<Map<string, ImportOrigin>> {
  const origins = typeOriginsOf(files, packageName);
  const ownerOfUpstream = new Map<string, string>();
  for (const entry of DOMAINS) ownerOfUpstream.set(entry.upstream, entry.owner);
  for (const [name, origin] of origins) {
    if (origin.specifier.startsWith("./") || origin.specifier.startsWith("../")) {
      origins.set(name, { ...origin, specifier: packageName });
      continue;
    }
    // **承载者优先**（与 `signatureSpecifiersOf` 同一条红线）：
    // `@deepseek-ai/dsh-session` 在本仓有 `@morlay/dsh-session` 承载，别的包不许直连上游那一面。
    const upstreamPackage = /^(@[^/]+\/[^/]+)/u.exec(origin.specifier)?.[1] ?? origin.specifier;
    const owner = ownerOfUpstream.get(upstreamPackage);
    if (owner === undefined || owner === ownerPackage) continue;
    // **G10：承载者出口只在「本包引得到它」时才有意义**（与 `signatureSpecifiersOf` 同一条判据）：
    // 本包没声明依赖 owner 就直连上游。框架层（`@morlay/zephyr*`）不引上层包这条红线也落在同一格里——
    // 实测 `@morlay/zephyr-ui` 的 `sidebar-right/drop-outside` 载荷里的 `SessionId` 被写成了
    // `@morlay/dsh-session/contract`，`just audit` 的层方向与「用了但没声明」同时红。
    if (
      ownerPackage === undefined ||
      !(await dependsOnPackage(repoRootOf(upstreamRoot), ownerPackage, owner))
    ) {
      continue;
    }
    // **承载者出口里真有这个名字才换过去**（与 `signatureSpecifiersOf` 同一条判据）：
    // 承载者的契约面只投影服务面、不转出上游类型，没转出的名字写 `…/contract` 就是 TS2305/TS2724。
    // 实测 `UserMessage`：定义在 `dsh-llm`，`dsh-session` 只是重转出它，`@morlay/dsh-session/contract`
    // 里没有——这种名字保留上游说明符（事件载荷没有「退回索引访问」那条退路，写错就是编译错）。
    // 判据用的是**原名**：承载者要转出的就是那个名字。
    const carrierReady =
      (await ensureCarrierExportsType(repoRootOf(upstreamRoot), owner, origin.imported)) ===
      "already";
    if (carrierReady) origins.set(name, { ...origin, specifier: owner + "/contract" });
  }
  // **事件载荷里的类型名同样要验证说明符**（与契约签名同一条判据，但有一处处置不同：见下面哨兵那一格）。
  // 事件参数是**文本**（不是 AST 引用），落到包根而真身在 `./client` 的例子实测有：
  // `LocaleSnapshot`（`dsh-client-locale` 的 `src/client/index.ts`）、`ThemeSnapshot`（同理）。
  for (const [name, origin] of origins) {
    const specifier = origin.specifier;
    if (!/^@[^/]+\/[^/]+$/u.test(specifier)) continue;
    if (await exportsTypeFromSpecifier(upstreamRoot, specifier, origin.imported, false)) {
      // **语义出口优先**：包根只是「具名 type 转出」，而那个转出源在 `exports` 里有具名出口 → 用那个出口
      // （`Principal` → `…/types`）。判据与工具缺陷无关，见 `namedSemanticExportOf` 的注释。
      const semantic = await namedSemanticExportOf(upstreamRoot, specifier, origin.imported);
      if (semantic === undefined) continue;
      // **包根只是「再转出一次」，而转出源在 `exports` 里没有具名键**（空串是这条的哨兵）。
      // 契约成员那边据此删掉名字、退回 `X["m"]` 索引访问形态；**事件载荷没有那条退路**——
      // 名字写不出去就是 TS2304。而包根那句 `export type { X } from './events.ts'` 对 TS 是**真出口**，
      // 解析不到的只是工具（债 `20261210`）。所以这里**留包根**。
      // 实测：`dsh-storage-domain` 的 `DomainChanged`、`dsh-fs` 的 `FsTarget` 都走这一支。
      if (semantic === "") continue;
      // **换完要真验**：那个出口必须真能取到它（三级证据）；取不到就退回包根并报出来。
      if (await exportsTypeFromSpecifier(upstreamRoot, semantic, origin.imported)) {
        origins.set(name, { ...origin, specifier: semantic });
        continue;
      }
      console.log(
        "⚠ 语义出口取不到该名字，退回包根：" +
          name +
          " ← " +
          semantic +
          "（包根：" +
          specifier +
          "）",
      );
      continue;
    }
    const resolved = await subpathOfType(upstreamRoot, specifier, origin.imported).catch(() => "");
    if (resolved !== "" && resolved !== specifier) {
      origins.set(name, { ...origin, specifier: resolved });
      continue;
    }
    // **重找也找不到 → 这个名字上游根本拿不到**（实测 `TypertResourceKind`：上游只有 `types.d.ts` 声明它，
    // `.ts` 侧没有——那是上游自己的不一致）。留着只会写出 TS2724；删掉，让该成员退回索引访问形态。
    origins.delete(name);
  }
  return origins;
}
/**
 * 一个模块路径的**去扩展名主干**（`.ts` / `.d.ts` / `.tsx` 都剥掉）。
 *
 * 为什么要它：同一个模块在两个地方两种写法——`Context` 声明里是 `import("./x.ts")`（源码后缀），
 * 而解析池是从**声明树**（`target/dts`，全 `.d.ts`）读的。按扩展名逐字比永远对不上。
 * @param path - 文件绝对路径。
 * @returns 去掉扩展名的路径。
 */
function moduleStemOf(path: string): string {
  return path.replace(/\.d\.ts$/u, "").replace(/\.[cm]?tsx?$/u, "");
}

/**
 * `import("<路径>").X` 型的成员面：**相对声明所在文件**解析路径，落在包内就投影那个模块。
 *
 * 上游有 9 个 `Context` 成员是这种形态（`sessions: import('./contract/sessions.ts').ISessions`、
 * `inputTriggers: import("./contract.ts").InputTriggerServiceContract`）。
 * `./contract.ts` 是相对**声明所在文件**的，不是相对包根——按包根拼会找不到。
 *
 * **为什么先在解析池里找**：池读的是声明树（`target/dts/vendor/…/`，文件全是 `.d.ts`），而声明里的
 * `import("./x.ts")` 写的是源码后缀；拿路径去磁盘上读既落在 `vendor/` 之外（被「落在包外」挡掉），
 * 后缀也对不上——两条都落在空结果上，于是**整面客户端契约静默变成空令牌**（实测 9 份：
 * `sessions` / `workspaces` / `uiSession` / `uiConversation` / `conversation` / `fileActions` /
 * `inputTriggers` / `layout` / `uiResponsive`，其中 `ISessions` 上游有 15 个成员）。
 * @param packageDir - 该上游包的目录（绝对路径）。
 * @param parsed - 该包的解析结果（**同一棵树**：声明树存在时就是声明树）。
 * @param declaredIn - 声明所在文件（绝对路径）。
 * @param importPath - `import("<路径>")` 的说明符。
 * @param typeName - 类型名。
 * @returns 成员列表；路径解析不出来或落在包外时为空。
 */
async function importMembersOf(
  packageDir: string,
  parsed: readonly ParsedFile[],
  declaredIn: string | undefined,
  importPath: string,
  typeName: string,
): Promise<readonly ContractMember[]> {
  if (!importPath.startsWith("./") && !importPath.startsWith("../")) return [];
  const { resolve: resolvePath, dirname: dirOf } = await import("node:path");
  const { readFile: readFileOf } = await import("node:fs/promises");
  // **基准是声明所在文件**，不是包根：`sessions: import("./contract/sessions.ts")` 里的 `./`
  // 指 `src/client/index.ts` 那一层。按包根拼会找不到（实测过）。
  const base = declaredIn === undefined ? packageDir : dirOf(declaredIn);
  const target = resolvePath(base, importPath);
  // ① 池里同模块那一份（后缀按主干比）。
  const stem = moduleStemOf(target);
  const inPool = parsed.filter((file) => moduleStemOf(file.path) === stem);
  if (inPool.length > 0) {
    const members = membersOf(inPool, typeName);
    if (members.length > 0) return members;
  }
  // ② 那个模块只转出、类型本体在别的文件（桶文件）→ 退回整包池。
  const fromPackage = membersOf(parsed, typeName);
  if (fromPackage.length > 0) return fromPackage;
  // ③ 池外（`src` 之外的模块）→ 读盘。`vendor/` 与声明树两个根都要认，后缀两种都试。
  const roots = [
    resolvePath(packageDir),
    resolvePath(
      packageDir.replace(/\/vendor\/deepseek-harness\//u, "/target/dts/vendor/deepseek-harness/"),
    ),
  ];
  if (!roots.some((root) => target.startsWith(root))) return [];
  for (const path of [target, target.replace(/\.ts$/u, ".d.ts")]) {
    const text = await readFileOf(path, "utf8").catch(() => undefined);
    if (text === undefined) continue;
    // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
    return membersOf([parseSync(path, text)], typeName);
  }
  return [];
}

/**
 * 上游包名 → 短名（`@deepseek-ai/dsh-agent` → `agent`）。
 *
 * 用于 `events.<短名>.ts`：文件名要能一眼看出「这组事件来自哪个上游包」。
 * @param name - 上游包名。
 * @returns 短名。
 */
function shortNameOf(name: string): string {
  return name.replace("@deepseek-ai/", "").replace(/^dsh-/u, "");
}

/**
 * 契约符号名：`Context` 键的 PascalCase，client 侧加 `Client`。
 *
 * **没有覆盖表**：键就是令牌身份，而类型名上游改过多次（`typert` → `TypertRegistryContract`
 * 这种还自带 `Contract` 后缀）。两侧同键各一份契约、符号名会撞，所以 client 侧加 `Client`
 * （与文件名的 `.contract.client.ts` 同一个判据）。
 * @param key - `Context` 键。
 * @param side - 哪一侧的契约。
 * @returns 类名。
 */
function contractNameOf(key: string, side: "host" | "client"): string {
  const base = contractClassOf(key);
  return side === "client" ? base + "Client" : base;
}

/**
 * 契约形态：`contractShapes` 覆盖优先，缺省 `project`（我们替它实现这个面）。
 * @param entry - 分域条目（可能没有声明）。
 * @param key - `Context` 键。
 * @returns 形态。
 */
function shapeOf(entry: DomainEntry | undefined, key: string): "project" | "wrap" {
  return entry?.contractShapes?.[key] ?? "project";
}

/**
 * `wrap` 那一支的包装字段名：`wrappedFields` 覆盖优先，缺省按上游类型名推 camelCase。
 * @param entry - 分域条目。
 * @param key - `Context` 键。
 * @param typeName - 上游类型名（`ClientTerminals`）。
 * @returns 字段名。
 */
function wrappedFieldOf(entry: DomainEntry | undefined, key: string, typeName: string): string {
  const override = entry?.wrappedFields?.[key];
  if (override !== undefined) return override;
  // 首字母小写，**不拆词**：拆词规则在 `kebabOf` 里（给文件名用），这里是驼峰。
  return typeName.charAt(0).toLowerCase() + typeName.slice(1);
}
/**
 * brand 文件的名字（上游包名去 scope 与前缀 + `.brand.ts`）。
 * @param facts - 上游包事实。
 * @returns 文件名。
 */
function brandFileNameOf(facts: UpstreamFacts): string {
  const short = facts.name.replace("@deepseek-ai/", "").replace(/^dsh-/u, "");
  return short + ".brand.ts";
}
/**
 * 位置定义文件的名字（`@deepseek-ai/dsh-client-ui-chat` → `dsh-client-ui-chat.slots.ts`）。
 *
 * **不去 `dsh-` 前缀**：与契约/端点面那套 `{短名}` 不同，位置定义文件名要一眼看出上游包是哪个
 * （`dsh-client-ui-sidebar` 与假设的 `client-ui-sidebar` 不能混）。
 * @param upstream - 上游包名。
 * @returns 文件名。
 */
function slotFileNameOf(upstream: string): string {
  return upstream.replace(/^@deepseek-ai\//u, "") + ".slots.ts";
}

/**
 * 位置定义的落地目录（相对承载包根）：**承载包根下 `src/ui/slots/`**，所有承载包同一个落点。
 *
 * `src/client/slots/` 是机制（`SlotPosition` / `@Slot` 等手写类型面），生成物不进那里；
 * 承载包原有的 UI 出口（agent 包的 `./ui`、`zephyr-ui` 的 `./client`）负责把它转出去。
 */
const SLOT_DIR = "src/ui/slots";

/** 已由转换产物接管的上游包（上游 apply 不再运行：它们的字典要由机制自动注册）。 */
const CONVERTED_UPSTREAMS: ReadonlySet<string> = new Set([
  "@deepseek-ai/dsh-client-ui-context-menu",
  "@deepseek-ai/dsh-client-ui-file-drag",
  "@deepseek-ai/dsh-client-ui-sidebar-right",
]);

/**
 * 上游根 → 仓库根（`vendor/deepseek-harness` 往上两级）。
 * @param upstreamRoot - 上游根。
 * @returns 仓库根。
 */
function repoRootOf(upstreamRoot: string): string {
  return join(upstreamRoot, "..", "..");
}

/**
 * 从 `@scope/pkg/sub/path` 里剥出 `/sub/path`（`@scope/pkg` 本身给空串）。
 * @param specifier - 完整说明符。
 * @param upstreamPackage - 上游包名。
 * @returns 子路径（含前导 `/`）或空串。
 */
function suffixOf(specifier: string, upstreamPackage: string): string {
  return specifier.startsWith(upstreamPackage) ? specifier.slice(upstreamPackage.length) : "";
}

/**
 * **G11**：确保承载者的 contract 面转出了那个类型。
 *
 * 分两种：
 * - 承载者的 contract 是**生成物**（有 `@generated` 头注）→ 往 `src/contract/index.ts` 追加
 *   `export type { T } from "<承载者包名>"`；
 * - 承载者的 contract 是**手写物** → 打警告「等 M 阶段」，**不阻塞**（那个包迁移后自动变第一种）。
 * @param repoRoot - 仓库根。
 * @param ownerPackage - 承载者包名。
 * @param typeName - 类型名。
 */

/**
 * 承载者要补的那个名字，**上游出处**是哪个说明符（`export type { X } from "<这里>"` 的右边）。
 *
 * 承载者可能接多个上游包（`dsh-agent` 接 12 个），逐个试 `subpathOfType`，第一个找得到的就是它。
 * 找不出就返回 `undefined`——**不补**（补一行解析不到的 `export type` 只是把 TS2305 挪个地方）。
 * @param carrier - 承载者包名（`@morlay/zephyr-app`）。
 * @param typeName - 要补的类型名。
 * @param upstreamRoot - 上游根。
 * @returns 上游说明符；找不到时 `undefined`。
 */
async function upstreamSpecifierOf(
  carrier: string,
  typeName: string,
  upstreamRoot: string,
): Promise<string | undefined> {
  const found: string[] = [];
  for (const entry of DOMAINS) {
    if (entry.owner !== carrier) continue;
    const specifier = await subpathOfType(upstreamRoot, entry.upstream, typeName).catch(() => "");
    if (specifier !== "") found.push(specifier);
  }
  // **多于一个上游都有这个名字 → 不猜。**
  // 同名不同义在上游很常见：`RemoteStream` 在 `dsh-api-gateway/client` 是单参数、
  // 在别处是双参数——挑错一个就把调用方签名的类型参数个数弄错（实测 TS2314）。
  // 只补**唯一出处**的名字；多义的留给「该成员退回索引访问」那条路（TS 自己从上游类型里取）。
  return found.length === 1 ? found[0] : undefined;
}

/**
 * 值令牌里那个上游名字该从哪个说明符取。
 *
 * **值令牌不是例外**：它和契约成员走同一套三步（`signatureSpecifiersOf` 那三步的简化版）：
 *
 * ```
 * ① 承载者出口（本仓有 owner 且不成环、出口拿得到）→ @morlay/<owner>/contract
 * ② 上游语义入口（subpathOfType：包根 / types / client …，最后才是 src/*）
 * ③ 兜底包根
 * ```
 *
 * 三个角色**各判各的**：① 判「谁承载」，② 判「哪个入口转出了它」，③ 只在都拿不到时用。
 * 混用会重演 `declaresExportOf` 那次的坑（同一个函数既验证又找转出者）。
 * @param entry - 上游包事实。
 * @param typeName - 上游那个名字。
 * @param upstreamRoot - 上游根。
 * @param ownerPackage - 当前正在生成的本仓包。
 * @param carrierAdditions - G11 待补的承载者出口（全轮之后再写）。
 * @returns 说明符。
 */
async function valueTokenSpecifierOf(
  entry: UpstreamFacts,
  typeName: string,
  upstreamRoot: string,
  ownerPackage: string,
  carrierAdditions: { owner: string; typeName: string; from: string }[],
): Promise<string> {
  if (!/^[A-Z]/u.test(typeName)) return entry.name;
  const repoRoot = repoRootOf(upstreamRoot);
  const carrier = new Map(DOMAINS.map((item) => [item.upstream, item.owner])).get(entry.name);
  if (carrier !== undefined && carrier !== ownerPackage) {
    // 与契约成员同一条（G10）：本包得声明依赖承载者，否则写出去的解释符解析不到。
    if (await dependsOnPackage(repoRoot, ownerPackage, carrier)) {
      const state = await ensureCarrierExportsType(repoRoot, carrier, typeName);
      if (state === "already") return carrier + "/contract";
      if (state === "can-append") {
        carrierAdditions.push({ owner: carrier, typeName, from: entry.name });
        return carrier + "/contract";
      }
    }
  }
  const resolved = await subpathOfType(upstreamRoot, entry.name, typeName).catch(() => "");
  return resolved === "" ? entry.name : resolved;
}

/**
 * 承载者的契约面里**有没有转出这个名字**——`index.ts`、`index.ts` 的同层模块、以及 `_internal/`。
 *
 * 为什么必须扫 `_internal/`：那里是手写契约唯一的家，而 `readdir` **不递归**。只扫一层会把
 * 「经 `_internal/index.ts` 的 `export *` 转出」误判成「没有」，于是 G11 给一个品牌补出**第二个 home**
 * （实测 `dsh-session` 的 `SessionId`：`_internal/session-identity.contract.ts` 已经在转出它）。
 * 补上去**不会报错**（显式转出遮蔽 star 转出，无 TS2308）——正因为不会红，才更要在这一端挡住：
 * 一个品牌两个出处，改它的人得先搞清改哪个。
 * @param contractDir - 承载者 `src/contract/` 的绝对路径。
 * @param typeName - 类型名。
 * @returns 有导出声明则为 true。
 */
async function carrierDeclaresType(contractDir: string, typeName: string): Promise<boolean> {
  const indexText = await readFile(join(contractDir, "index.ts"), "utf8").catch(() => undefined);
  if (indexText === undefined) return false;
  if (declaresExportOf(indexText, typeName)) return true;
  // **只被命名空间转出的文件不算出口**（形如 `export * as SessionEvents from "./session.events.ts"`）：
  // 那个文件里的名字只从 `SessionEvents.SessionEvent` 摸得到，**顶层没有这个成员**。
  // 判据落在「那个文件是不是**只以命名空间形态**出现」：同一份声明既 `export *` 又 `export * as` 时
  // （少见但合法）仍算转出——顶层那个 `export *` 才是答案。
  const internalIndexText = await readFile(
    join(contractDir, "_internal", "index.ts"),
    "utf8",
  ).catch(() => "");
  const namespaceOnly = new Set([
    ...namespaceOnlyFilesOf(indexText),
    ...namespaceOnlyFilesOf(internalIndexText),
  ]);
  // **`_internal/index.ts` 也是转出点**：手写契约的转出清单常写在那里（`dsh-session` 的 `Session`、
  // `dsh-session-persistence` 的整套词汇）。原先这个循环跳过一切 `index.ts`，于是「经 `_internal/index.ts`
  // 的 `export *`/`export type` 转出」又被判成「没转出」——本函数头注里说的那个误判，只修了 `readdir`
  // 不递归那一半，漏了这一半。顶层 `index.ts` 上面已经单独判过（这里再判一次无害）。
  for (const dir of [contractDir, join(contractDir, "_internal")]) {
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      if (!name.endsWith(".ts")) continue;
      // 命名空间转出的那份：它的名字不上顶层（见上面 `namespaceOnly`）。
      if (namespaceOnly.has(name)) continue;
      const text = await readFile(join(dir, name), "utf8").catch(() => "");
      if (declaresExportOf(text, typeName)) return true;
    }
  }
  return false;
}

/**
 * 一份 `index.ts` 里**只以命名空间形态转出**的文件名（相对它自己的 `./x.ts`）。
 *
 * `export * as Ns from "./x.events.ts"` 把 `x.events.ts` 的全部导出收进**一个命名空间** `Ns`：
 * 顶层拿不到 `x.events.ts` 里的任何名字。所以「承载者出口有没有 `SessionEvent`」的答案是**没有**
 * （实测：`@morlay/dsh-session/contract` 只有 `SessionEvents.SessionEvent`，而契约照写顶层 import 就是 TS2724）。
 *
 * 同一份声明既 `export *` 又 `export * as`（少见但合法）时**不算**「只命名空间转出」——顶层那个才算数。
 * @param indexText - 那一面的 `index.ts` 全文（空串 = 没有这一层）。
 * @returns 文件名集合（`session.events.ts`）。
 */
function namespaceOnlyFilesOf(indexText: string): Set<string> {
  const topLevel = new Set<string>();
  const namespaced = new Set<string>();
  for (const match of indexText.matchAll(/export\s+\*\s+as\s+[\w$]+\s+from\s*["']([^"']+)["']/gu)) {
    const specifier = match[1];
    if (specifier !== undefined) namespaced.add(specifier.replace(/^\.\//u, ""));
  }
  // 顶层形态：`export * from` / `export type * from` / `export { A, B } from`（`export * as …` 不匹配：
  // 它在 `*` 之后是 ` as `，不是 `from`）。
  for (const match of indexText.matchAll(
    /export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*from\s*["']([^"']+)["']/gu,
  )) {
    const specifier = match[1];
    if (specifier !== undefined) topLevel.add(specifier.replace(/^\.\//u, ""));
  }
  return new Set([...namespaced].filter((name) => !topLevel.has(name)));
}

/** 承载者出口的检查结果（`ensureCarrierExportsType`）。 */
type CarrierExports = "already" | "can-append" | "cannot";

async function ensureCarrierExportsType(
  repoRoot: string,
  ownerPackage: string,
  typeName: string,
): Promise<CarrierExports> {
  const { readFile: readFileOf } = await import("node:fs/promises");
  const shortName = ownerPackage.replace(/^@[^/]+\//u, "");
  for (const layer of ["agent", "agent-ex", "zephyr"]) {
    const contractDir = join(repoRoot, "packages", layer, shortName, "src", "contract");
    const indexPath = join(contractDir, "index.ts");
    const indexText = await readFileOf(indexPath, "utf8").catch(() => undefined);
    if (indexText === undefined) continue;
    // **判「有没有导出声明」，不判「有没有出现过」**：
    // - 词边界（`includes("RemoteResult")` 会被 `RemoteResultWire` 命中）——上一轮修过；
    // - **出现 ≠ 导出**（本轮修的）：契约文件里 `import type { SandboxMode } from …` 是**用**它，
    //   不是**转出**它。按出现判会误以为「承载者已经转出了」，消费方写 `@morlay/<owner>/contract`
    //   就拿到 error type（实测 `dsh-ptc` 的 `SandboxMode`）。
    if (await carrierDeclaresType(contractDir, typeName)) return "already";
    // **手写承载者补不了 `export type`**（那是它 M 阶段的事）→ 调用方直连上游。
    if (!indexText.includes("@generated by @local/contract-generator")) return "cannot";
    // **只报「可以补」，不在这里补**：承载者自己的重生成会把 `index.ts` 整个重建，
    // 写在这里的补全行会被**下一次重生成丢掉**（实测 `dsh-sandbox` 的 `SandboxMode` 反复闪没）。
    // 补的动作放到全轮跑完之后（`applyCarrierAdditions`）。
    return "can-append";
  }
  // 承载者在 packages/ 下找不到 → 也拿不到出口。
  return "cannot";
}

/**
 * 一条「清单里有、本仓包没声明依赖」的记录（G9 闸的收集项）。
 *
 * 不是错误本身：它是**要人补 `package.json`** 的事实。生成器攒全一轮再一次性报，
 * 因为一次只报一个包时，人只能一个一个补、一个一个重跑。
 */

/**
 * 本仓包 `fromPackage` 里**解析得到** `toPackage` 吗——判据是解析面，不是 `dependencies` 里有没有写。
 *
 * 为什么不能只看 `dependencies`：写出去的说明符能不能编译，由**模块解析**决定，而解析面比 `dependencies` 宽：
 *
 * ```
 * ① 包自己的 node_modules（pnpm 只链**直接依赖**，但 peer 与传递链接也在里面）；
 * ② 仓库根 node_modules（hoist）；
 * ③ 根 `tsconfig.json` 的 `paths`（`@deepseek-ai/dsh-sandbox` 只有这一条：它由 `dsh-permission` 的推断类型
 *    需要而显式指回仓库里唯一那份源码）。
 * ```
 *
 * 实测两边的差别：`@deepseek-ai/dsh-sandbox` 在 `dsh-ptc` 里**没声明、也没链**，但 `paths` 兜住了（可写）；
 * 而 `@deepseek-ai/dsh-attachment/types` 在 `dsh-conversation` 里三条都不成立（写了就是 TS2307）。
 * @param repoRoot - 仓库根。
 * @param fromPackage - 发起方（本仓包名）。
 * @param toPackage - 要引的上游包名。
 * @returns 解析得到则为 true。
 */
async function resolvesFromPackage(
  repoRoot: string,
  fromPackage: string,
  toPackage: string,
): Promise<boolean> {
  const { access } = await import("node:fs/promises");
  const exists = async (path: string): Promise<boolean> =>
    access(path).then(
      () => true,
      () => false,
    );
  const layerDir = await layerDirOf(repoRoot, fromPackage);
  if (
    layerDir !== undefined &&
    (await exists(join(repoRoot, layerDir, "node_modules", toPackage)))
  ) {
    return true;
  }
  if (await exists(join(repoRoot, "node_modules", toPackage))) return true;
  // `paths` 的键就是包名（`"@deepseek-ai/dsh-sandbox": [...]`）：按**键**判，不猜它指向哪。
  const tsconfig = await readFile(join(repoRoot, "tsconfig.json"), "utf8").catch(() => "");
  // 带引号比：`paths` 的键在 JSON 里就是这么写的，裸 `includes` 会被 `…/dsh-sandbox-extra` 命中。
  return tsconfig.includes('"' + toPackage + '"');
}

/**
 * 本仓包 `fromPackage` 有没有声明 `toPackage` 这条依赖。
 *
 * 用途只有一个：**决定 import 说明符写谁**。承载者出口是 `@morlay/<owner>/contract`，
 * 但只有本包真的依赖那个 owner 才引得到（反向依赖、互不依赖都引不到，硬写就是 TS2307）。
 * 它不判完整性——缺依赖是后续环节的事。
 * @param repoRoot - 仓库根。
 * @param fromPackage - 发起方的包名。
 * @param toPackage - 要引的上游包名。
 * @returns 声明了则为 true。
 */
async function dependsOnPackage(
  repoRoot: string,
  fromPackage: string,
  toPackage: string,
): Promise<boolean> {
  const { readFile: readFileOf } = await import("node:fs/promises");
  const shortName = fromPackage.replace(/^@[^/]+\//u, "");
  for (const layer of ["agent", "agent-ex", "zephyr"]) {
    const text = await readFileOf(
      join(repoRoot, "packages", layer, shortName, "package.json"),
      "utf8",
    ).catch(() => undefined);
    if (text === undefined) continue;
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return false;
    for (const field of ["dependencies", "peerDependencies", "devDependencies"]) {
      const table: unknown = Reflect.get(parsed, field);
      if (typeof table !== "object" || table === null) continue;
      if (Reflect.get(table, toPackage) !== undefined) return true;
    }
    return false;
  }
  return false;
}
