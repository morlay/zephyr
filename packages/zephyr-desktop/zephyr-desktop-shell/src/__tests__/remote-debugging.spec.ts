import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  activeRemoteDebuggingPortOf,
  applyRemoteDebuggingPort,
  devtoolsActivePortOf,
  relaunchArgsWithRemoteDebuggingOf,
  REMOTE_DEBUGGING_PORT_ENV,
  remoteDebuggingAddressOf,
  remoteDebuggingPortArgOf,
  remoteDebuggingPortOf,
} from "../remote-debugging.ts";

describe("渲染进程远程调试端口", () => {
  test("环境变量名带 ZEPHYR_ 前缀（壳的诊断开关口径）", () => {
    expect(REMOTE_DEBUGGING_PORT_ENV).toBe("ZEPHYR_DESKTOP_REMOTE_DEBUGGING_PORT");
  });

  test("给了合法端口就挂到命令行（0 让 Chromium 自己选）", () => {
    const calls: [string, string | undefined][] = [];
    const applied = applyRemoteDebuggingPort(
      { appendSwitch: (name, value) => calls.push([name, value]) },
      "9333",
    );
    expect(applied).toBe(9333);
    expect(calls).toEqual([["remote-debugging-port", "9333"]]);
  });

  test("0 也挂上去（自动选端口）", () => {
    const calls: [string, string | undefined][] = [];
    applyRemoteDebuggingPort({ appendSwitch: (name, value) => calls.push([name, value]) }, "0");
    expect(calls).toEqual([["remote-debugging-port", "0"]]);
  });

  test("没给 / 空串 / 非法值都不开端口（默认不开）", () => {
    const calls: [string, string | undefined][] = [];
    const appendSwitch = (name: string, value?: string): void => {
      calls.push([name, value]);
    };
    for (const raw of [undefined, "", "abc", "-1", "65536", "9333.5", " 9333 "]) {
      expect(remoteDebuggingPortOf(raw)).toBeUndefined();
      expect(applyRemoteDebuggingPort({ appendSwitch }, raw)).toBeUndefined();
    }
    expect(calls).toEqual([]);
  });
});

describe("远程调试的开关来源（env / 命令行 / 重启）", () => {
  test("argv 里的 --remote-debugging-port 两种写法都认", () => {
    expect(remoteDebuggingPortArgOf(["--remote-debugging-port=9333"])).toBe("9333");
    expect(remoteDebuggingPortArgOf(["--remote-debugging-port", "9333"])).toBe("9333");
    expect(remoteDebuggingPortArgOf(["--no-sandbox"])).toBeUndefined();
  });

  test("命令行已带开关就不再挂 env 的（Chromium 自己认）", () => {
    const calls: [string, string | undefined][] = [];
    const port = activeRemoteDebuggingPortOf(
      { appendSwitch: (name, value) => calls.push([name, value]) },
      "9444",
      ["--remote-debugging-port=0"],
    );
    expect(port).toBe(0);
    expect(calls).toEqual([]);
  });

  test("命令行没带时 env 生效（挂到命令行上）", () => {
    const calls: [string, string | undefined][] = [];
    const port = activeRemoteDebuggingPortOf(
      { appendSwitch: (name, value) => calls.push([name, value]) },
      "9333",
      [],
    );
    expect(port).toBe(9333);
    expect(calls).toEqual([["remote-debugging-port", "9333"]]);
  });

  test("重启参数：加开关 / 去掉开关 / 不重复", () => {
    expect(relaunchArgsWithRemoteDebuggingOf(["app.js", "--no-sandbox"], 0)).toEqual([
      "app.js",
      "--no-sandbox",
      "--remote-debugging-port=0",
    ]);
    expect(relaunchArgsWithRemoteDebuggingOf(["app.js", "--remote-debugging-port=0"], undefined)).toEqual([
      "app.js",
    ]);
    expect(relaunchArgsWithRemoteDebuggingOf(["app.js", "--remote-debugging-port", "9333"], 0)).toEqual([
      "app.js",
      "--remote-debugging-port=0",
    ]);
  });

  test("DevToolsActivePort 的首行是实际端口；地址按端口给出（0 时读文件）", async () => {
    expect(devtoolsActivePortOf("57516\n/devtools/browser/x\n")).toBe(57516);
    expect(devtoolsActivePortOf("")).toBeUndefined();
    expect(devtoolsActivePortOf("abc\n")).toBeUndefined();
    expect(await remoteDebuggingAddressOf("/nonexistent", 9333)).toBe("http://127.0.0.1:9333");
    const dir = await mkdtemp(join(tmpdir(), "zephyr-remote-debugging-"));
    try {
      await writeFile(join(dir, "DevToolsActivePort"), "57516\n/devtools/browser/x\n", "utf8");
      expect(await remoteDebuggingAddressOf(dir, 0)).toBe("http://127.0.0.1:57516");
      expect(await remoteDebuggingAddressOf(join(dir, "missing"), 0)).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
