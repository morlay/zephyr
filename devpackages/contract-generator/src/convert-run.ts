// **转换入口**：读上游 client 入口，按位置 / 工厂 / 字典表生成我们的行模块（`*.converted.ts`）。
//
// 这一步只产文本、不接管装配：产物要接到机制行里（替换 `fromCordis` 适配行）是下一步的事。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { contractClassOf } from "./render.ts";
import { kebabOf } from "./render.ts";
import { convertClientEntry, type ConvertedSymbol } from "./convert.ts";
import { readManifest } from "./facts.ts";
import { formatGenerated } from "./format.ts";
import { readSlotFacts } from "./slots.ts";
import { classNameOf, factoryClassNameOf, localeClassNameOf } from "./slot-render.ts";

/** 一次转换运行的参数。 */
export interface ConvertRunOptions {
  /** 上游根目录（`vendor/deepseek-harness`）。 */
  readonly upstreamRoot: string;
  /** 要转换的上游包名（它们的 `src/client/index.ts`）。 */
  readonly upstreams: readonly string[];
  /** 产物输出目录（相对当前目录或绝对路径）。 */
  readonly outDir: string;
  /** 是否写盘（缺省只产文本）。 */
  readonly write: boolean;
}

/** 一份转换产物。 */
export interface ConvertedArtifact {
  /** 输出文件路径（`outDir` 下的 `*.converted.ts`）。 */
  readonly path: string;
  /** 文件全文。 */
  readonly text: string;
}

/** 位置定义文件的名字（与 `generate.ts` 的 `slotFileNameOf` 同一条规则）。 */
function slotFileNameOf(upstream: string): string {
  return upstream.replace(/^@deepseek-ai\//u, "") + ".slots.ts";
}

/** 字典定义文件的名字（位置定义文件名换后缀）。 */
function localeFileNameOf(upstream: string): string {
  return slotFileNameOf(upstream).replace(/\.slots\.ts$/u, ".locales.ts");
}

/**
 * 跑一次转换：读上游事实、建符号表、逐包产文本。
 * @param options - 上游根、包名、输出目录与是否写盘。
 * @returns 产物列表。
 */
export async function runConvert(options: ConvertRunOptions): Promise<ConvertedArtifact[]> {
  const manifest = await readManifest(join(options.upstreamRoot, "..", ".."));
  const slotPackages: Record<string, string | null> = {};
  const installed: Record<string, string | null> = {};
  for (const [name, entry] of Object.entries(manifest)) {
    const dir = typeof entry.dir === "string" ? entry.dir : null;
    slotPackages[name] = dir;
    if (entry.usage === "installed") installed[name] = dir;
  }
  const facts = await readSlotFacts(options.upstreamRoot, slotPackages, installed);
  const positions: Record<string, ConvertedSymbol> = {};
  const factories: Record<string, ConvertedSymbol> = {};
  const dictionaries: Record<string, ConvertedSymbol> = {};
  for (const pkg of facts) {
    for (const slot of pkg.slots)
      positions[slot.key] = {
        className: classNameOf(slot.key),
        specifier: "../slots/" + slotFileNameOf(pkg.upstream),
      };
    for (const factory of pkg.factories)
      factories[factory.key] = {
        className: factoryClassNameOf(factory.key),
        specifier: "../slots/" + slotFileNameOf(pkg.upstream),
      };
    for (const locale of pkg.locales)
      dictionaries[locale.ns] = {
        className: localeClassNameOf(locale.ns),
        specifier: "../locales/" + localeFileNameOf(pkg.upstream),
      };
  }
  // 契约令牌表：manifest 里的 client 服务键 → 契约类名（`inject(契约)` 用）。
  const contracts: Record<string, ConvertedSymbol> = {};
  // `ctx.provide` 的 value 要 satisfies 的上游类型（服务键 → 上游类型名，从该上游包 `/client` 取）。
  const providedTypes: Record<string, ConvertedSymbol> = {};
  for (const [name, entry] of Object.entries(manifest)) {
    const services = entry.contextServices;
    if (typeof services !== "object" || services === null) continue;
    const client = Reflect.get(services, "client");
    if (typeof client !== "object" || client === null) continue;
    for (const [key, typeName] of Object.entries(client)) {
      contracts[key] = {
        className: contractClassOf(key) + "Client",
        specifier: "@morlay/zephyr-ui/contract",
      };
      if (typeof typeName === "string" && typeName !== "")
        providedTypes[key] = { className: typeName, specifier: name + "/client" };
    }
  }
  const artifacts: ConvertedArtifact[] = [];
  for (const upstream of options.upstreams) {
    const dir = slotPackages[upstream];
    if (typeof dir !== "string")
      throw new Error(`[convert] ${upstream} 不在 package-exports.json 里（或没有 dir）`);
    const sourcePath = "src/client/index.ts";
    const source = await readFile(join(options.upstreamRoot, dir, sourcePath), "utf8");
    const className = convertedClassNameOf(manifest, upstream);
    // 行发布的契约（第一条 client 服务）：它的契约生成物提供抽象成员（转发实现）与转发用到的类型。
    const serviceKey = clientServiceKeyOf(manifest, upstream);
    let contractSource: string | undefined;
    if (serviceKey !== undefined) {
      const contractPath = resolve(
        options.outDir,
        "../../contract",
        kebabOf(serviceKey) + ".contract.client.ts",
      );
      contractSource = await readFile(contractPath, "utf8").catch(() => undefined);
      if (contractSource === undefined)
        throw new Error(`[convert] 找不到 ${upstream} 的契约文件：${contractPath}`);
    }
    const out = convertClientEntry({
      upstream,
      source,
      sourcePath,
      className,
      positions,
      factories,
      dictionaries,
      contracts,
      providedTypes,
      ...(contractSource === undefined ? {} : { contractSource }),
      configHelper: { className: "fixedSyncedConfig", specifier: "../synced-ref.ts" },
    });
    const path = join(options.outDir, upstream.replace(/^@deepseek-ai\//u, "") + ".converted.ts");
    const formatted = await formatGenerated(path, out.text);
    artifacts.push({ path, text: formatted });
    if (options.write) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, formatted);
    }
  }
  return artifacts;
}

/**
 * 转换行的类名：manifest 里该包的 client 服务键 → `<契约类名>Converted`（没有服务时按包名推）。
 * @param manifest - 上游清单。
 * @param upstream - 上游包名。
 * @returns 类名。
 */
function convertedClassNameOf(
  manifest: Readonly<Record<string, { readonly contextServices?: unknown }>>,
  upstream: string,
): string {
  const key = clientServiceKeyOf(manifest, upstream);
  // 类名前缀（行为类 / 贡献类分别是 `<前缀>Behavior` / `<前缀>Contribution`）。
  if (key !== undefined) return contractClassOf(key);
  const short = upstream.replace(/^@deepseek-ai\/dsh-/u, "");
  return contractClassOf(short) + "Converted";
}

/**
 * 上游包在 manifest 里的第一个 client 服务键（`contextServices.client` 的第一项）。
 * @param manifest - 上游清单。
 * @param upstream - 上游包名。
 * @returns 服务键，或 `undefined`。
 */
function clientServiceKeyOf(
  manifest: Readonly<Record<string, { readonly contextServices?: unknown }>>,
  upstream: string,
): string | undefined {
  const services = manifest[upstream]?.contextServices;
  if (typeof services !== "object" || services === null) return undefined;
  const client = Reflect.get(services, "client");
  if (typeof client !== "object" || client === null) return undefined;
  const keys = Object.keys(client);
  return keys[0];
}
