// 全仓判据的检查清单（内核与脚本入口共用）：每条判据把「判到的输入数量、标题行、违规明细」
// 交给 `report.ts` 的骨架打印——`✓` / `✗` 与「判据没跑起来不算通过」只有那一处。
// 判据本体在各自去掉 `-checks` 的模块里；这里只做结果 → `AuditCheck` 的组装。
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { findBindingOwnershipViolations } from "./binding-ownership.ts";
import { scanBusinessStyles } from "./business-styles.ts";
import { formatDeployViolation, scanDeployValues } from "./deploy-values.ts";
import { scanCommentRefs } from "./comment-refs.ts";
import { DOC_RULES, formatViolation, scanDocs, type DocRule } from "./docs-links.ts";
import { scanGlossaryMap } from "../docs/glossary-map.ts";
import { scanDesignContents } from "../docs/contents.ts";
import { scanEndpointFileNames } from "./endpoint-file-names.ts";
import { findHandwrittenFaceViolations } from "./face-is-generated.ts";
import { scanFixtureFiles } from "./fixture-files.ts";
import { findMixedRowViolations, type MixedSource } from "./mixed-row-responsibility.ts";
import { scanPackageDirs } from "./package-dirs.ts";
import { scanPgTests } from "./pg-tests.ts";
import type { AuditCheck } from "./report.ts";
import { scanRepositoryFields } from "./repository-fields.ts";
import { scanRemoteMountClosure } from "./remote-mount-closure.ts";
import { findServerWithoutEndpoint } from "./server-needs-endpoint.ts";
import { scanSqlEscapes } from "./sql-escapes.ts";
import { findValueFaceViolations, type ValueFaceSource } from "./value-face.ts";
import { scanZephyrAppUpstreams } from "./zephyr-app-upstreams.ts";

/** 一条全仓判据：`id` 是内核与单条运行用的键，`run` 给出它的一份或几份 `AuditCheck`。 */
export interface GlobalCheck {
  readonly id: string;
  readonly run: (root: string) => Promise<readonly AuditCheck[]>;
}

/** 规则清单（`DOC_RULES` 的键就是规则名：`Object.keys` 给字符串，这里按声明收成 `DocRule`）。 */
function docRulesOf(rules: Readonly<Record<string, unknown>>): DocRule[] {
  return Object.keys(rules).filter((key: string): key is DocRule => key in rules);
}

/** 文档判据（md 的八条 + 源码注释里的引用两条；warn 档只计数）。 */
async function docsChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, violations: docViolations } = await scanDocs(root);
  const comments = await scanCommentRefs(root);
  const violations = [...docViolations, ...comments.violations];
  const rules = docRulesOf(DOC_RULES);
  const errors = violations.filter((violation) => DOC_RULES[violation.rule].mode === "error");
  const ruleLines = rules.map((rule) => {
    const list = violations.filter((violation) => violation.rule === rule);
    const meta = DOC_RULES[rule];
    const mark = list.length === 0 ? "✓" : meta.mode === "error" ? "✗" : "·";
    return (
      "  " +
      mark +
      " " +
      rule.padEnd(19) +
      String(list.length).padStart(4) +
      " 处 —— " +
      meta.summary +
      (meta.mode === "warn" ? "（warn：只计数，不计退出码）" : "")
    );
  });
  return [
    {
      name: "文档判据",
      heading:
        "文档判据（" + String(files) + " 份 md + " + String(comments.files) + " 份源码注释）",
      scanned: files,
      emptyReason: "一份 md 都没扫到",
      details: errors.map(formatViolation),
      extraBefore: ruleLines,
      passed: errors.length === 0,
    },
  ];
}

/** 部署值读点：包内不自己算 home（`dshHomePath` / `resolveDshHome` / `homedir` / `DSH_HOME`）。 */
async function deployChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, violations, staleAllows } = await scanDeployValues(root);
  return [
    {
      name: "部署值读点",
      heading:
        "部署值读点（包内不自己算 home：`dshHomePath` / `resolveDshHome` / `homedir` / `DSH_HOME`；判 " +
        String(files) +
        " 个生产文件）",
      scanned: files,
      emptyReason: "一个文件都没判到",
      details: violations.map(formatDeployViolation),
      extraAfter: staleAllows.map(
        (path) => "    " + path + "  允许清单里的这一项已经不再命中：删掉它",
      ),
      passed: violations.length === 0 && staleAllows.length === 0,
    },
  ];
}

/** 业务包不写 SQL：`fragment()` / `raw()` 只许在框架层（基数是跨包的一张全仓表）。 */
async function sqlEscapesChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, violations, staleBaselines } = await scanSqlEscapes(root);
  return [
    {
      name: "业务包不写 SQL",
      heading:
        "业务包不写 SQL（`fragment()` / `raw()` 只许在框架层：判 " +
        String(files) +
        " 个生产文件）",
      scanned: files,
      emptyReason: "一个文件都没判到",
      details: violations.map(
        (violation) =>
          violation.file +
          ":" +
          String(violation.line) +
          "  " +
          violation.what +
          "\n    问题 | " +
          violation.why,
      ),
      extraAfter: staleBaselines.map((stale) => "    " + stale),
      passed: violations.length === 0 && staleBaselines.length === 0,
    },
  ];
}

/** PostgreSQL 契约测试只住在框架层：业务 / 扩展层的测试不写 PG 专属断言（两方言同一份 SQL）。 */
async function pgTestsChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, violations } = await scanPgTests(root);
  const label =
    "PG 测试只在 zephyr-rdb（业务包不写 PG 专属测试：`.pg.spec.` / `TEST_PG_URL` / `createPostgresTestDatabase`；扫 " +
    String(files) +
    " 个测试文件";
  return [
    {
      name: "PG 测试只在 zephyr-rdb",
      heading: label + "）",
      failHeading: label + "，" + String(violations.length) + " 处违规）",
      scanned: files,
      emptyReason: "`packages/**` 下一个测试文件都没扫到",
      details: violations.map(
        (violation) =>
          violation.file +
          (violation.line === undefined ? "" : ":" + String(violation.line)) +
          "  " +
          violation.what +
          "\n  ↳ " +
          violation.advice,
      ),
    },
  ];
}

/** 业务 UI 不写样式：两层业务包只组合 `@morlay/zephyr-ui` 的组件 / 原语，确需布局细节写同目录 `*.css.ts`（our vars）。 */
async function businessStylesChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, violations, staleAllows } = await scanBusinessStyles(root);
  const label =
    "业务 UI 不写样式（`packages/agent/**/src/**` 与 `packages/agent-ex/**/src/**`：无 `*.module.css` / 裸 `*.css`、" +
    "无内联 `style=`、无 `--dsw-*`、`--dsh-*` 只走白名单、`.css.ts` 受管属性走 our vars；扫 " +
    String(files) +
    " 份文件";
  return [
    {
      name: "业务 UI 不写样式",
      heading: label + "）",
      failHeading: label + "，" + String(violations.length) + " 处违规）",
      scanned: files,
      emptyReason: "`packages/agent` 与 `packages/agent-ex` 的 `src` 下一个文件都没扫到",
      details: violations.map(
        (violation) =>
          violation.file +
          ":" +
          String(violation.line) +
          "  （" +
          violation.rule +
          "，" +
          violation.what +
          "）\n  ↳ " +
          violation.advice,
      ),
      extraAfter: staleAllows.map((entry) => "    " + entry),
      passed: violations.length === 0 && staleAllows.length === 0,
    },
  ];
}

/** 目录名 = 包名去 scope（packages 下两层目录的末级目录名）。 */
async function packageDirsChecks(root: string): Promise<readonly AuditCheck[]> {
  const { packages, violations } = await scanPackageDirs(root);
  return [
    {
      name: "目录名一致性",
      heading:
        "目录名 = 包名去 scope（`packages/*/*` 的末级目录；判 " + String(packages) + " 个包）",
      scanned: packages,
      emptyReason: "一个包都没判到",
      details: violations.map(
        (violation) =>
          violation.dir + "\n  ↳ 包名是 " + violation.pkg + "：目录该改名成 " + violation.expected,
      ),
    },
  ];
}

/** 发布包 `repository` = 根清单 url + 该包相对路径。 */
async function repositoryFieldsChecks(root: string): Promise<readonly AuditCheck[]> {
  const { packages, violations } = await scanRepositoryFields(root);
  return [
    {
      name: "发布包 repository 一致性",
      heading: "发布包 repository = 根清单 url + 该包相对路径（判 " + String(packages) + " 个包）",
      scanned: packages,
      emptyReason: "一个包都没判到",
      details: violations.map(
        (violation) =>
          violation.dir +
          "\n  ↳ 现在是 " +
          JSON.stringify(violation.actual) +
          "，该是 " +
          JSON.stringify(violation.expected),
      ),
    },
  ];
}

/** 测试夹具全部入库（packages 下 `__tests__` 里的 fixtures 目录）。 */
async function fixtureFilesChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, violations } = await scanFixtureFiles(root);
  const ignored = violations.filter((violation) => violation.kind === "ignored");
  const label =
    "测试夹具全部入库（`packages/**/__tests__/**/fixtures/**`：判 " + String(files) + " 个文件";
  return [
    {
      name: "测试夹具全部入库",
      heading: label + "）",
      failHeading:
        label +
        "，" +
        String(ignored.length) +
        " 个被 .gitignore 吞了、" +
        String(violations.length - ignored.length) +
        " 个只是没 add）",
      scanned: files,
      emptyReason: "一个夹具文件都没扫到",
      details: violations.map(
        (violation) =>
          violation.path +
          "\n  ↳ " +
          (violation.rule === null
            ? "只是没 add：`git add` 它（夹具是源文件，不是产物）"
            : "被 .gitignore 吞了（" +
              violation.rule +
              "）：`.gitignore` 的豁免要盖到它（通配，别点某一条会搬家的路径）"),
      ),
    },
  ];
}

/** 端点三面的文件名、混合职责、绑定归属、值面三条、server/ 与「面只许生成物」（同一根上的六条）。 */
async function endpointChecks(root: string): Promise<readonly AuditCheck[]> {
  const checks: AuditCheck[] = [];
  const { files, violations } = await scanEndpointFileNames(root);
  checks.push({
    name: "端点三面的文件名",
    heading: "端点三面的文件名 = 组名 + 面后缀（判 " + String(files) + " 份带远程声明的源文件）",
    scanned: files,
    emptyReason: "一份带 `@RemoteGroup` / `@RemoteClient` 的源文件都没扫到",
    details: violations.map((violation) => {
      const reason =
        violation.problem === "unknown-group"
          ? "组名解析不出来：实现类要 `extends` 契约类（`@RemoteGroup({ name })` 只在契约上写一次）"
          : violation.problem === "missing-contract"
            ? "这一组的契约面没落盘：该有 `src/endpoint/" +
              violation.expected +
              "`（手写契约住同面 `src/endpoint/_internal/`）"
            : violation.problem === "misplaced"
              ? (violation.face === "client"
                  ? "浏览器半的客户端行（`onInit` 里 `$mount` 那一份）必须住 `src/ui/`：该放 "
                  : "端点宿主行必须住 `src/server/`：该放 ") + violation.expected
              : "组名是 `" + violation.group + "`：文件该叫 " + violation.expected;
      return (
        violation.file +
        "  （" +
        violation.className +
        "，面 " +
        violation.face +
        "）\n  ↳ " +
        reason
      );
    }),
  });

  const sources = await allSources(root);
  const mixed = await findMixedRowViolations(sources);
  const mixedLabel =
    "装插件与登记端点不混在同一个 onInit（判 " + String(mixed.classes) + " 个有 onInit 的类";
  checks.push({
    name: "混合职责",
    heading: mixedLabel + "）",
    failHeading: mixedLabel + "，" + String(mixed.violations.length) + " 处混写）",
    scanned: mixed.classes,
    emptyReason: "一个有 `onInit` 的类都没扫到",
    details: mixed.violations.map(
      (violation) =>
        violation.file +
        "  （" +
        violation.className +
        "）\n  ↳ 同一个 onInit 里做了两件事：" +
        violation.actions.join(" + ") +
        "\n    装上游插件是**能力**，登记端点描述是**wire 面**：拆成两行（host service 一行、`server/<组>.endpoint.ts` 一行）",
    ),
  });

  const ownership = await findBindingOwnershipViolations(await remoteDeclaringSources(root));
  const ownershipLabel =
    "绑定只在 src/endpoint/ 的契约上声明（判 " + String(ownership.contractBindings) + " 处契约绑定";
  checks.push({
    name: "绑定归属",
    heading: ownershipLabel + "）",
    failHeading: ownershipLabel + "，" + String(ownership.violations.length) + " 处写在契约之外）",
    scanned: ownership.contractBindings,
    emptyReason: "契约面上一处 @RemoteGroup 绑定都没扫到",
    details: ownership.violations.map(
      (violation) =>
        violation.file +
        "  （" +
        violation.member +
        "）\n  ↳ 绑定只该写在 src/endpoint/ 的契约上：入口服务与客户端读的都是那一份；" +
        "\n    写在宿主行 / 适配行上是「写了却没人读」（适配行实例不进 store，入口服务遍历的正是 store）",
    ),
  });

  const valueFace = await findValueFaceViolations(await allValueFaceSources(root));
  const valueFaceLabel =
    "值面三条（client-ui 只住 ui / ui 不引包根 / brand 只住 contract）判 " +
    String(valueFace.files) +
    " 份文件（其中浏览器半 " +
    String(valueFace.browserFiles) +
    " 份";
  checks.push({
    name: "值面三条",
    heading: valueFaceLabel + "）",
    failHeading: valueFaceLabel + "，" + String(valueFace.violations.length) + " 处）",
    scanned: valueFace.files === 0 || valueFace.browserFiles === 0 ? 0 : valueFace.files,
    emptyReason: "源文件 / ui 面文件一个都没扫到",
    details: valueFace.violations.map(
      (violation) =>
        violation.file +
        ":" +
        String(violation.line) +
        "  （" +
        violation.rule +
        "，" +
        violation.specifier +
        "）\n  ↳ " +
        violation.suggestion,
    ),
  });

  const serverWithoutEndpoint = await findServerWithoutEndpoint(root);
  checks.push({
    name: "server/ 只在有 endpoint 面的包里",
    heading: "server/ 只在有 endpoint 面的包里",
    failHeading:
      "server/ 只在有 endpoint 面的包里（" + String(serverWithoutEndpoint.length) + " 处）",
    scanned: undefined,
    details: serverWithoutEndpoint.map(
      (violation) =>
        violation.directory +
        "/\n  ↳ 该包没有 src/endpoint/。server/ 是端点契约的服务端实现那一面，没有端点契约就没有它。" +
        "装配函数（provideXxx）该在包根或它自己那面，不在 server/。",
    ),
  });

  const generatedFace = await findHandwrittenFaceViolations(root);
  const generatedFaceLabel =
    "契约 / 端点面只许生成物（判 " + String(generatedFace.files) + " 份面上文件";
  checks.push({
    name: "契约 / 端点面只许生成物",
    heading: generatedFaceLabel + "）",
    failHeading:
      generatedFaceLabel + "，" + String(generatedFace.violations.length) + " 份手写物住在面上）",
    scanned: generatedFace.files,
    emptyReason: "一份面上文件都没扫到",
    details: generatedFace.violations.map(
      (violation) =>
        violation.file +
        "\n  ↳ 搬进同一面的 `_internal/`，并在 `_internal/index.ts` 头部写清「它为什么不能生成」",
    ),
  });
  return checks;
}

/** `remote.<组>` 的读 ↔ 挂闭合（两条判据互为反面；读者多在 vendor 里以字符串出现，只能在根上跑）。 */
async function remoteMountClosureChecks(root: string): Promise<readonly AuditCheck[]> {
  const report = await scanRemoteMountClosure(root);
  const label =
    "remote.<组> 的读 ↔ 挂闭合（判 " +
    String(report.mounted.length) +
    " 个挂载组 / " +
    String(report.readers.length) +
    " 个按名字读的组，扫 " +
    String(report.files) +
    " 份源文件";
  return [
    {
      name: "remote.<组> 的读 ↔ 挂闭合",
      heading: label + "）",
      failHeading: label + "，" + String(report.violations.length) + " 处不闭合）",
      scanned: undefined,
      details: report.violations.map(
        (violation) =>
          (violation.group === "" ? "(无组名)" : "remote." + violation.group) +
          (violation.file === "" ? "" : "  " + violation.file) +
          "\n  ↳ " +
          violation.detail,
      ),
    },
  ];
}

/** zephyr-app 上游包白名单：框架层的运行时包只认识基础设施与 UI 原语，表外的 `@deepseek-ai/*` 即业务泄漏。 */
async function zephyrAppUpstreamChecks(root: string): Promise<readonly AuditCheck[]> {
  const { files, generated, violations } = await scanZephyrAppUpstreams(root);
  const label =
    "zephyr-app 上游包白名单（扫 `packages/zephyr/zephyr-app/src/**`：" +
    String(files) +
    " 份源码，其中 " +
    String(generated) +
    " 份生成物按既有口径豁免";
  return [
    {
      name: "zephyr-app 上游包白名单",
      heading: label + "）",
      failHeading: label + "，" + String(violations.length) + " 处表外引用）",
      scanned: files,
      emptyReason: "`packages/zephyr/zephyr-app/src/` 下一份源码都没扫到",
      details: violations.map(
        (violation) =>
          violation.file +
          ":" +
          String(violation.line) +
          "  （" +
          violation.name +
          "，" +
          (violation.kind === "import" ? "import" : "字符串引用") +
          "）\n  ↳ " +
          violation.advice,
      ),
    },
  ];
}

/** 生成物与源一致：定义权地图与设计目录都由 `just docs` 从 `.agents/` 下的源生成，不一致（或缺失）就红。 */
async function generatedDocsChecks(root: string): Promise<readonly AuditCheck[]> {
  const map = await scanGlossaryMap(root);
  const contents = await scanDesignContents(root);
  return [
    {
      name: "生成物与源一致",
      heading:
        "生成物与源一致（定义权地图 `.agents/GLOSSARY-MAP.md` ← " +
        String(map.sheets) +
        " 份术语表；设计目录 ← " +
        String(contents.contents) +
        " 份 `.agents/CONTENTS.md`）",
      scanned: map.sheets + contents.contents,
      emptyReason: "一份生成物的源都没扫到",
      details: [...map.violations, ...contents.violations],
    },
  ];
}

/** 全仓判据的清单（顺序即报告顺序；`only` 按 `id` 取子集）。 */
export const GLOBAL_CHECKS: readonly GlobalCheck[] = [
  { id: "docs", run: docsChecks },
  { id: "deploy", run: deployChecks },
  { id: "sql-escapes", run: sqlEscapesChecks },
  { id: "pg-tests", run: pgTestsChecks },
  { id: "business-styles", run: businessStylesChecks },
  { id: "package-dirs", run: packageDirsChecks },
  { id: "repository-fields", run: repositoryFieldsChecks },
  { id: "fixture-files", run: fixtureFilesChecks },
  { id: "endpoint-names", run: endpointChecks },
  { id: "remote-mount-closure", run: remoteMountClosureChecks },
  { id: "zephyr-app-upstreams", run: zephyrAppUpstreamChecks },
  { id: "generated-docs", run: generatedDocsChecks },
];

/** 全仓源码（值面判据的输入：**不限标记**，任何 ui / client 文件都可能是污染点）。 */
async function allValueFaceSources(workspace: string): Promise<ValueFaceSource[]> {
  const found: ValueFaceSource[] = [];
  const groupRoots = join(workspace, "packages");
  for (const layer of await readdir(groupRoots, { withFileTypes: true }).catch(() => [])) {
    if (!layer.isDirectory()) continue;
    const layerDir = join(groupRoots, layer.name);
    for (const pkg of await readdir(layerDir, { withFileTypes: true }).catch(() => [])) {
      if (!pkg.isDirectory()) continue;
      found.push(...(await underAll(workspace, join(layerDir, pkg.name, "src"))));
    }
  }
  return found;
}

/** 递归收全部 `.ts` / `.tsx`（剪 node_modules / __tests__ / __examples__ / dist / target）。 */
async function underAll(workspace: string, dir: string): Promise<ValueFaceSource[]> {
  const found: ValueFaceSource[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", "__tests__", "__examples__", "dist", "target"].includes(entry.name))
        continue;
      found.push(...(await underAll(workspace, path)));
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    found.push({
      file: relative(workspace, path).split("\\").join("/"),
      source: await readFile(path, "utf8"),
    });
  }
  return found;
}

/** 全仓**声明了 @RemoteGroup 的**源码（绑定归属判据的输入；契约文件通常没有 onInit，不能用 `allSources` 那份预筛）。 */
async function remoteDeclaringSources(workspace: string): Promise<MixedSource[]> {
  const found: MixedSource[] = [];
  const groupRoots = join(workspace, "packages");
  for (const layer of await readdir(groupRoots, { withFileTypes: true }).catch(() => [])) {
    if (!layer.isDirectory()) continue;
    const layerDir = join(groupRoots, layer.name);
    for (const pkg of await readdir(layerDir, { withFileTypes: true }).catch(() => [])) {
      if (!pkg.isDirectory()) continue;
      found.push(...(await underWith(workspace, join(layerDir, pkg.name, "src"), "@RemoteGroup")));
    }
  }
  return found;
}

/** 递归收带指定标记的源码（剪 node_modules / __tests__ / __examples__ / dist）。 */
async function underWith(workspace: string, dir: string, marker: string): Promise<MixedSource[]> {
  const found: MixedSource[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === "__tests__" ||
        entry.name === "__examples__" ||
        entry.name === "dist"
      )
        continue;
      found.push(...(await underWith(workspace, path, marker)));
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    const source = await readFile(path, "utf8");
    if (!source.includes(marker)) continue;
    found.push({ file: relative(workspace, path).split("\\").join("/"), source });
  }
  return found;
}

/** 全仓源码（只生产代码：`__tests__` 与 `__examples__` 不参与——测试与示例里装整个应用是正当的；按 `onInit` 预筛）。 */
async function allSources(workspace: string): Promise<MixedSource[]> {
  const found: MixedSource[] = [];
  const groupRoots = join(workspace, "packages");
  for (const layer of await readdir(groupRoots, { withFileTypes: true }).catch(() => [])) {
    if (!layer.isDirectory()) continue;
    const layerDir = join(groupRoots, layer.name);
    for (const pkg of await readdir(layerDir, { withFileTypes: true }).catch(() => [])) {
      if (!pkg.isDirectory()) continue;
      found.push(...(await under(workspace, join(layerDir, pkg.name, "src"))));
    }
  }
  return found;
}

/** 递归收 `.ts` / `.tsx`（剪 `node_modules` / `__tests__` / `__examples__` / `dist`；没有 `onInit` 的不进 AST）。 */
async function under(workspace: string, dir: string): Promise<MixedSource[]> {
  const found: MixedSource[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === "__tests__" ||
        entry.name === "__examples__" ||
        entry.name === "dist"
      )
        continue;
      found.push(...(await under(workspace, path)));
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    const source = await readFile(path, "utf8");
    if (!source.includes("onInit")) continue;
    found.push({ file: relative(workspace, path).split("\\").join("/"), source });
  }
  return found;
}
