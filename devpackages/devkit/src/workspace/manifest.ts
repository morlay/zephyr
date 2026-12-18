// 清单面：`package.json` 的解释只有这一处。发布（`release/publish.ts`）、验收（`release/acceptance.ts`）、
// 审计（`audit/package-audit.ts` / `audit/repository-fields.ts`）、构建（`build/package-exports.ts` /
// `build/repository.ts`）都从这里读发布集合成员、开发态与发布态出口表、`private` 分档。
//
// 判据 `publishConfig.exports` 覆盖顶层 `exports` 的键也只有这里一份实现（{@link missingPublishedExports}）：
// 审计与验收/发布守门都读它，口径不会两处漂。
import {
  isRecord,
  propertyOf,
  recordOfOrUndefined,
  stringListOf,
  stringOf,
  stringRecordOf,
} from "../shape.ts";

/** 一个出口目标：`types` 与 `default` 都是包内相对路径。 */
export interface ExportTarget {
  readonly types?: string;
  readonly default?: string;
}

/** `exports` 的一份映射：字符串（单一条件）或带 `types` / `default` 的对象。 */
export type ExportsMap = Readonly<Record<string, string | ExportTarget>>;

/** `dsh` 字段里清单面读到的两格（bundle 的行声明与浏览器半的平台）。 */
export interface DshManifestFields {
  readonly bundle?: { readonly patch?: string };
  readonly client?: { readonly platform?: string };
}

/** 一个包清单的读取面（`package.json` 是外部形状：字段在这里一次读清）。 */
export interface PackageManifest {
  readonly name: string | undefined;
  readonly version: string | undefined;
  /** `private` 分档：`private: true` 不进发布集合，也不写发布态字段（`publishConfig` / `engines.dsh` / `repository`）。 */
  readonly isPrivate: boolean;
  /** 发布集合成员（根术语表「发布集合」）：非 private 的发布包。 */
  readonly releaseMember: boolean;
  /** 开发态出口表：顶层 `exports`（源码直连）。 */
  readonly devExports: ExportsMap | undefined;
  /** 发布态出口表：`publishConfig.exports`（整体替换顶层 `exports`）。 */
  readonly publishedExports: ExportsMap | undefined;
  /** 清单里有没有 `publishConfig` 这一段（判据 7：private 包不该带）。 */
  readonly hasPublishConfig: boolean;
  /** `engines.dsh` 的兼容范围（上游装配读它）。 */
  readonly enginesDsh: string | undefined;
  readonly dsh: DshManifestFields | undefined;
  readonly files: readonly string[] | undefined;
  readonly dependencies: Readonly<Record<string, string>>;
  readonly peerDependencies: Readonly<Record<string, string>>;
  readonly optionalDependencies: Readonly<Record<string, string>>;
}

/**
 * 一张 `exports` 表：值不是字符串或表就跳过（判据只读 `types` / `default` 两个条件）。
 * @param value - 读到的值。
 * @returns 表，或 `undefined`。
 */
function exportsMapOf(value: unknown): ExportsMap | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string | ExportTarget> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") {
      out[key] = item;
      continue;
    }
    if (!isRecord(item)) continue;
    const types = stringOf(item, "types");
    const fallback = stringOf(item, "default");
    out[key] = {
      ...(types === undefined ? {} : { types }),
      ...(fallback === undefined ? {} : { default: fallback }),
    };
  }
  return out;
}

/**
 * `dsh` 字段 → 清单面读到的两格（bundle 的 patch 与 client 的 platform）。
 * @param value - 读到的值。
 * @returns 两格；没有 `dsh` 段时 `undefined`。
 */
function dshFieldsOf(value: unknown): DshManifestFields | undefined {
  const dsh = recordOfOrUndefined(value);
  if (dsh === undefined) return undefined;
  const bundle = recordOfOrUndefined(propertyOf(dsh, "bundle"));
  const client = recordOfOrUndefined(propertyOf(dsh, "client"));
  const patch = stringOf(bundle, "patch");
  const platform = stringOf(client, "platform");
  return {
    ...(bundle === undefined ? {} : { bundle: patch === undefined ? {} : { patch } }),
    ...(client === undefined ? {} : { client: platform === undefined ? {} : { platform } }),
  };
}

/**
 * 读一个包的清单面。
 * @param source - `package.json` 的内容（外部形状，字段逐个判）。
 * @returns 清单面。
 */
export function manifestFacadeOf(source: Record<string, unknown>): PackageManifest {
  const isPrivate = source["private"] === true;
  return {
    name: stringOf(source, "name"),
    version: stringOf(source, "version"),
    isPrivate,
    releaseMember: !isPrivate,
    devExports: exportsMapOf(propertyOf(source, "exports")),
    publishedExports: exportsMapOf(propertyOf(propertyOf(source, "publishConfig"), "exports")),
    hasPublishConfig: recordOfOrUndefined(propertyOf(source, "publishConfig")) !== undefined,
    enginesDsh: stringOf(propertyOf(source, "engines"), "dsh"),
    dsh: dshFieldsOf(propertyOf(source, "dsh")),
    files: stringListOf(source, "files"),
    dependencies: stringRecordOf(propertyOf(source, "dependencies")),
    peerDependencies: stringRecordOf(propertyOf(source, "peerDependencies")),
    optionalDependencies: stringRecordOf(propertyOf(source, "optionalDependencies")),
  };
}

/**
 * `publishConfig.exports` 漏掉的顶层出口键（按顶层键序）：它是**整体替换**，漏一个就是发布包少一个面。
 *
 * private 包不判（不进 registry，不写 `publishConfig`）；发布包缺整套 `publishConfig.exports` 时顶层键全算漏。
 * @param manifest - 清单面。
 * @returns 漏掉的键；空数组即通过。
 */
export function missingPublishedExports(manifest: PackageManifest): readonly string[] {
  if (manifest.isPrivate) return [];
  const published = manifest.publishedExports ?? {};
  return Object.keys(manifest.devExports ?? {}).filter((key) => !(key in published));
}
