// **client 半的三条判据**（逐包）：清单与固定文件成对、不声明转译器注入的运行时、`dsh.client.external`
// 只信显式声明。规范原文见 `devpackages/devkit/.agents/standards/CLIENT_BUILD.md`。
//
// 为什么是 audit 不是用例：三条都读「清单 + 包内文件」，是跨文件的清单面判据；用例只判打包**能做出来**
// （`client-externals.spec.ts`），判不出「这份清单写了却没有文件」这种半成品状态。
//
// 名单的家只有一个：`../build/client-modules.ts`（打包与判据读同一份 baseline / 契约层 / 注入运行时）。
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { isRecord, propertyOf } from "../shape.ts";
import { CLIENT_BASELINE, INLINE_SAFE, INJECTED_RUNTIME } from "../build/client-modules.ts";

/** 浏览器半的固定文件（构建按它认 client 入口，见 `build/compile.ts` 的 `planOf`）。 */
const CLIENT_ENTRY_FILES: readonly string[] = [
  "src/dsh-bundle.client.ts",
  "src/dsh-bundle.client.tsx",
];

/** 依赖区段（四份都判：`optionalDependencies` 里声明同样是声明）。 */
const DEPENDENCY_SECTIONS: readonly string[] = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

/**
 * 允许声明注入运行时的包：`@morlay/dsh-oxc-node` 自己就是 TS 运行时入口，
 * `oxc-transform` 与 `@oxc-project/runtime` 必须同一条版本线。
 */
export const INJECTED_RUNTIME_DECLARABLE: ReadonlySet<string> = new Set(["@morlay/dsh-oxc-node"]);

/** 外置名单里不许出现的形状：通配、正则元字符、首尾空白与空串（「精确 specifier」的反面）。 */
const NOT_EXACT = /[\s*+?^${}()|[\]\\]/u;

/**
 * 包内有没有浏览器半的固定文件。
 * @param cwd - 包目录。
 */
async function hasClientEntryFile(cwd: string): Promise<boolean> {
  const found = await Promise.all(
    CLIENT_ENTRY_FILES.map((file) =>
      stat(join(cwd, file)).then(
        (info) => info.isFile(),
        () => false,
      ),
    ),
  );
  return found.some(Boolean);
}

/**
 * 清单里声明的 `dsh.client` 块；没有或不是表时 `undefined`。
 * @param manifest - 包清单（解析后的对象）。
 */
function clientBlockOf(
  manifest: Readonly<Record<string, unknown>>,
): Record<string, unknown> | undefined {
  const block = propertyOf(propertyOf(manifest, "dsh"), "client");
  return isRecord(block) ? block : undefined;
}

/**
 * 三条判据的违规文案（空 = 绿）。
 * @param input - 包目录、清单与包名。
 * @returns 违规逐条。
 */
export async function clientHalfProblemsOf(input: {
  readonly cwd: string;
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly name: string | undefined;
}): Promise<string[]> {
  const { cwd, manifest, name } = input;
  const problems: string[] = [];
  const client = clientBlockOf(manifest);
  const entryFile = await hasClientEntryFile(cwd);

  // ① 成对：`dsh.client` 说了有 client 行，就得有浏览器半的固定文件；反过来，文件在就得声明。
  if (client !== undefined && !entryFile) {
    problems.push(
      "清单有 `dsh.client`，但包里没有 `src/dsh-bundle.client.ts`：浏览器半的固定文件不在，" +
        "dsh 会按清单去找一份不存在的 client 行（要么补文件，要么删 `dsh.client`）",
    );
  }
  if (client === undefined && entryFile) {
    problems.push(
      "`src/dsh-bundle.client.ts` 在，但清单没有 `dsh.client`：dsh 不认这条 client 行" +
        "（补 `dsh.client` 的 `platform` / `inject`，或删掉那份固定文件）",
    );
  }

  // ② 不声明转译器注入的运行时：它是构建期注入的 helper，产物里内联；声明了就跟着 rolldown 的 oxc 版本线走。
  if (name === undefined || !INJECTED_RUNTIME_DECLARABLE.has(name)) {
    for (const section of DEPENDENCY_SECTIONS) {
      const declared = propertyOf(manifest, section);
      if (!isRecord(declared)) continue;
      for (const runtime of INJECTED_RUNTIME) {
        if (propertyOf(declared, runtime) === undefined) continue;
        problems.push(
          section +
            " 里声明了 `" +
            runtime +
            "`：它是转译器注入的 helper（构建期内联进产物），不是源码的依赖——删掉这一条",
        );
      }
    }
  }

  // ③ external 只信显式声明：精确 specifier、不点名 baseline、不点名会被内联的契约层包。
  const external = propertyOf(client ?? {}, "external");
  if (external !== undefined && !Array.isArray(external)) {
    problems.push("`dsh.client.external` 必须是字符串数组（精确 specifier 一行一个）");
  }
  if (Array.isArray(external)) {
    for (const item of external) {
      const specifier = typeof item === "string" ? item : undefined;
      if (specifier === undefined || specifier.trim() === "") {
        problems.push("`dsh.client.external` 里有空项或非字符串项：写精确 specifier");
        continue;
      }
      if (NOT_EXACT.test(specifier)) {
        problems.push(
          "`dsh.client.external` 的 `" +
            specifier +
            "` 不是精确 specifier（有通配或正则元字符）：外置只认点名的那一条",
        );
        continue;
      }
      if (CLIENT_BASELINE.includes(specifier)) {
        problems.push(
          "`dsh.client.external` 点名了 baseline 已有的 `" +
            specifier +
            "`：baseline 本来就外置，这一条是死声明——删掉",
        );
        continue;
      }
      if (INLINE_SAFE.test(specifier)) {
        problems.push(
          "`dsh.client.external` 点名了契约层的 `" +
            specifier +
            "`：契约层没有模块表条目，判据一律内联（点名无效）——删掉这一条",
        );
      }
    }
  }
  return problems;
}
