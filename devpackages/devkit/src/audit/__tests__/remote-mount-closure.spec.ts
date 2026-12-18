// 判据：`remote.<组>` 的**读 ↔ 挂**闭合（`remote-mount-closure.ts`）。
//
// 咬的错误有两种，互为反面：
// ① 有人按名字读 `remote.foo`、没人挂 —— 装配期「不在 store 里的依赖」、运行期 `is not mounted yet`；
// ② 有人挂了 `$mount`、没人读也没登记 —— 看起来多余，被「没有消费方」删掉之后立刻报 ①。
//
// 反证都造在这里：判据只差一处就红，红的是**那一处**（不是整条失效）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  findRemoteMountViolations,
  UPSTREAM_MOUNTED,
  type RemoteMountSource,
} from "../remote-mount-closure.ts";

/** 一个声明了组名的契约类。 */
function contract(cls: string, group: string): string {
  return [
    '@RemoteGroup({ name: "' + group + '" })',
    "export class " + cls + " {",
    "  @RemoteMethod() list(): string {",
    '    throw new Error("未实现");',
    "  }",
    "}",
  ].join("\n");
}

/** 一处的挂载（客户端行自己挂自己那一组）。 */
function mountOf(cls: string): string {
  return [
    "export class " + cls + "Client {",
    "  onInit(): void {",
    "    this.remote.$mount(remoteDescriptorsOf(" + cls + "));",
    "  }",
    "}",
  ].join("\n");
}

/** 契约那一面（包内相对路径）。 */
function contractFile(cls: string, group: string): RemoteMountSource {
  return {
    file: "packages/agent/dsh-probe/src/endpoint/" + cls + ".endpoint.ts",
    source: contract(cls, group),
  };
}

/** 挂载点那一面。 */
function mountFile(cls: string): RemoteMountSource {
  return {
    file: "packages/agent/dsh-probe/src/ui/" + cls + ".endpoint.client.ts",
    source: mountOf(cls),
  };
}

/** 一处「按名字读」（上游消费方的写法，最难看出来的那一种）。 */
function readerFile(group: string): RemoteMountSource {
  return {
    file: "packages/agent/dsh-probe/src/ui/reader.ts",
    source: "export const deps = { inject: ['remote." + group + "'] };",
  };
}

/** 契约 + 挂载都齐、`CONSUMERS` 里也有的那一组（`job`）。 */
const MOUNTED_JOB = [contractFile("JobEndpoint", "job"), mountFile("JobEndpoint")];

describe("`remote.<组>` 的读 ↔ 挂闭合", () => {
  test("① 有人按名字读、没人挂：红（读的组指名道姓，装配期就是「不在 store 里的依赖」）", async () => {
    const report = await findRemoteMountViolations([...MOUNTED_JOB, readerFile("nobodyMountsMe")]);
    // `job` 只挂了、没人读（它在 `CONSUMERS` 里登记过，所以不红）；红的是这一个。
    expect(report.readers).toEqual(["nobodyMountsMe"]);
    expect(report.mounted).toEqual(["job"]);
    expect(report.violations.map((violation) => violation.kind + ":" + violation.group)).toEqual([
      "read-without-mount:nobodyMountsMe",
    ]);
  });

  test("② 挂了没人读、也没登记：红（这就是「看起来多余的转发」被删掉的那条路）", async () => {
    const report = await findRemoteMountViolations([
      contractFile("FooEndpoint", "foo"),
      mountFile("FooEndpoint"),
    ]);
    expect(report.mounted).toEqual(["foo"]);
    expect(report.violations.map((violation) => violation.kind + ":" + violation.group)).toEqual([
      "mount-without-reader:foo",
    ]);
  });

  // 白名单当前为空（`agentTeams` 有了客户端形态之后就撤掉了）：这一条因此只验「有白名单项时被放行、
  // 空白名单时不误报」。往里加一项，这条用例立刻覆盖到「有人读、没人挂我们的契约也绿」。
  test("③ 上游贡献的组不误报：白名单里的组有人读、没人 $mount 我们的契约，照样绿", async () => {
    const upstream = Object.keys(UPSTREAM_MOUNTED);
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      ...upstream.map((group) => readerFile(group)),
    ]);
    expect(report.readers, "白名单里的组都有人在读（否则白名单项是死的）").toEqual(
      [...upstream].sort(),
    );
    expect(report.violations).toEqual([]);
  });

  test("④ 剪枝剪到扫不到任何挂载点：红（判据自己失效，不许静默通过）", async () => {
    const report = await findRemoteMountViolations([readerFile("job")]);
    expect(report.mounted).toEqual([]);
    expect(report.violations.map((violation) => violation.kind)).toContain("dead-judgment");
  });

  test("⑤ 挂载点的契约没有 `@RemoteGroup({ name })`：红（组名推不出来，别当通过）", async () => {
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      {
        file: "packages/agent/dsh-probe/src/ui/nameless.endpoint.client.ts",
        source: mountOf("NamelessEndpoint"),
      },
    ]);
    const unresolved = report.violations.filter(
      (violation) => violation.kind === "unresolved-contract",
    );
    expect(unresolved.map((violation) => violation.file)).toEqual([
      "packages/agent/dsh-probe/src/ui/nameless.endpoint.client.ts",
    ]);
  });

  test("⑥ 三种读法都算：`inject` / `whenNamespace` / `remoteNamespaceOf`", async () => {
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      {
        file: "packages/agent/dsh-probe/src/ui/reader-three-ways.ts",
        source: [
          "export const a = { inject: ['remote.byInjection'] };",
          'export const b = whenNamespace("byWhenNamespace");',
          'export const c = remoteNamespaceOf(remote, "byRemoteNamespaceOf");',
        ].join("\n"),
      },
    ]);
    expect(report.readers).toEqual(["byInjection", "byRemoteNamespaceOf", "byWhenNamespace"]);
    expect(report.violations.map((violation) => violation.kind + ":" + violation.group)).toEqual([
      "read-without-mount:byInjection",
      "read-without-mount:byRemoteNamespaceOf",
      "read-without-mount:byWhenNamespace",
    ]);
  });

  test("⑦ 对象形态的展开同样算挂载点：`$mount({ package, ...remoteDescriptorsOf(X) })`", async () => {
    const report = await findRemoteMountViolations([
      contractFile("JobEndpoint", "job"),
      {
        file: "packages/agent/dsh-probe/src/ui/spread.endpoint.client.ts",
        source: [
          "export class JobEndpointClient {",
          "  onInit(): void {",
          "    this.remote.$mount({",
          '      package: "@morlay/dsh-probe",',
          "      ...remoteDescriptorsOf(JobEndpoint),",
          "    });",
          "  }",
          "}",
        ].join("\n"),
      },
    ]);
    expect(report.mounted).toEqual(["job"]);
    expect(report.violations).toEqual([]);
  });

  test("⑧ 只有 `$mount({})`、或展开的不是 `remoteDescriptorsOf`：不算挂载点（不许放宽成「见到 $mount 就算挂」）", async () => {
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      contractFile("FooEndpoint", "foo"),
      {
        file: "packages/agent/dsh-probe/src/ui/not-a-mount.ts",
        source: [
          "export const empty = () => this.remote.$mount({});",
          "export const other = () =>",
          '  this.remote.$mount({ package: "@morlay/dsh-probe", ...descriptorsOf(FooEndpoint) });',
        ].join("\n"),
      },
    ]);
    expect(report.mounted).toEqual(["job"]);
    expect(report.violations).toEqual([]);
  });

  test("⑨ 客户端形态两种写法都算挂载点：`@RemoteClient()` + extends 契约，以及 `extends remoteClientOf(契约)`", async () => {
    const decoratorForm: RemoteMountSource = {
      file: "packages/agent/dsh-probe/src/ui/DecoratedClient.endpoint.client.ts",
      source: [
        "@RemoteClientDecorator()",
        "export class DecoratedClient extends ProbedEndpoint {}",
      ].join("\n"),
    };
    const mixinForm: RemoteMountSource = {
      file: "packages/agent/dsh-probe/src/ui/MixedClient.endpoint.client.ts",
      source: "export class MixedClient extends remoteClientOf(ProbedEndpoint) {}",
    };
    const report = await findRemoteMountViolations([
      contractFile("ProbedEndpoint", "probed"),
      decoratorForm,
      mixinForm,
    ]);
    // 两组写法都进了 `mounted`；没登记消费者的那两条会红在「挂了没人读」，所以这里只判 `mounted`。
    expect(report.mounted).toEqual(["probed"]);
    expect(report.violations.map((item) => item.kind)).toEqual(["mount-without-reader"]);
  });
});

/** 一处新读口（`RemoteGroupFaces` 读口或 `requireGroupFace` / `groupFaceOf`）的消费方。 */
function newReaderFile(source: string): RemoteMountSource {
  return { file: "packages/agent/dsh-probe/src/ui/new-reader.ts", source };
}

describe("⑩ 新读口（`RemoteGroupFaces` / `requireGroupFace` / `groupFaceOf`）同样算按名字读", () => {
  test("读口方法（require / requireNow / faceOf / when）的契约类实参经 @RemoteGroup 解析成组名", async () => {
    const report = await findRemoteMountViolations([
      contractFile("SessionEndpoint", "session"),
      mountFile("SessionEndpoint"),
      newReaderFile(
        [
          "export async function read(faces: RemoteGroupFaces): Promise<void> {",
          "  await faces.require(SessionEndpoint);",
          "  await faces.requireNow(SessionEndpoint, (face) => face);",
          "  const current = faces.faceOf(SessionEndpoint);",
          "  await faces.when(SessionEndpoint);",
          "  void current;",
          "}",
        ].join("\n"),
      ),
    ]);
    expect(report.readers).toEqual(["session"]);
    expect(report.violations).toEqual([]);
  });

  test("requireGroupFace / groupFaceOf 的第二参（契约类）同样解析成组名", async () => {
    const report = await findRemoteMountViolations([
      contractFile("TerminalEndpoint", "terminal"),
      mountFile("TerminalEndpoint"),
      newReaderFile(
        [
          "export function read(remote: RemoteClient, narrow: (face: unknown) => unknown): unknown {",
          "  const a = groupFaceOf(remote, TerminalEndpoint);",
          "  const b = requireGroupFace(remote, TerminalEndpoint, narrow);",
          "  return [a, b];",
          "}",
        ].join("\n"),
      ),
    ]);
    expect(report.readers).toEqual(["terminal"]);
    expect(report.violations).toEqual([]);
  });

  test('同文件字符串常量作组名：`const SESSION_NAMESPACE = "session"` 被 `faces.when(SESSION_NAMESPACE)` 解析到 session', async () => {
    const report = await findRemoteMountViolations([
      contractFile("SessionEndpoint", "session"),
      mountFile("SessionEndpoint"),
      newReaderFile(
        [
          'const SESSION_NAMESPACE = "session";',
          "export async function read(faces: RemoteGroupFaces): Promise<void> {",
          "  await faces.when(SESSION_NAMESPACE);",
          "  const current = faces.faceOf(SESSION_NAMESPACE);",
          "  void current;",
          "}",
        ].join("\n"),
      ),
    ]);
    expect(report.readers).toEqual(["session"]);
    expect(report.violations).toEqual([]);
  });

  test("字符串字面量作组名也算读：漏挂载仍红", async () => {
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      newReaderFile(
        'export const read = (faces: RemoteGroupFaces) => faces.require("nobodyMountsMe");',
      ),
    ]);
    expect(report.readers).toEqual(["nobodyMountsMe"]);
    expect(report.violations.map((violation) => violation.kind + ":" + violation.group)).toEqual([
      "read-without-mount:nobodyMountsMe",
    ]);
  });

  test("新读法读了一个有契约、没人挂的组：read-without-mount 红（强度不打折）", async () => {
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      contractFile("OrphanEndpoint", "orphanGroup"),
      newReaderFile(
        "export const read = (faces: RemoteGroupFaces) => faces.require(OrphanEndpoint);",
      ),
    ]);
    expect(report.readers).toEqual(["orphanGroup"]);
    expect(report.violations.map((violation) => violation.kind + ":" + violation.group)).toEqual([
      "read-without-mount:orphanGroup",
    ]);
  });

  test("静态解析不出的实参（形参 / 无参 / 别的类同名方法 / CJS require）不算读者（不误报）", async () => {
    const report = await findRemoteMountViolations([
      ...MOUNTED_JOB,
      newReaderFile(
        [
          "export function read(faces, key, namespace, storeOf, remote): unknown {",
          '  const mod = require("electron");',
          "  faces.faceOf(key);",
          "  faces.when(namespace);",
          "  const a = storeOf(key).faceOf(key);",
          "  this.faceOf();",
          "  const b = remote.faceOf(namespace);",
          "  return [mod, a, b];",
          "}",
        ].join("\n"),
      ),
    ]);
    expect(report.readers).toEqual([]);
    expect(report.violations).toEqual([]);
  });
});
