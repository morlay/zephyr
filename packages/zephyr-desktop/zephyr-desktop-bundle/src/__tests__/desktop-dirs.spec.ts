import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  appDataHomeOf,
  appRootOf,
  packagedBootstrap,
  sharedUserDataOf,
  USER_DATA_SUBDIR,
  userDataDirOf,
} from "../desktop-dirs.ts";

const DESKTOP_ID = "ai.deepseek.zephyr.custom";

describe("部署值：appData 目录（与 Electron 同口径）", () => {
  test("macOS / Windows / Linux 三种口径", () => {
    expect(appDataHomeOf({}, "darwin", "/Users/x")).toBe("/Users/x/Library/Application Support");
    expect(appDataHomeOf({ APPDATA: "C:/Users/x/AppData/Roaming" }, "win32", "C:/Users/x")).toBe(
      "C:/Users/x/AppData/Roaming",
    );
    expect(appDataHomeOf({}, "win32", "C:/Users/x")).toBe("C:/Users/x/AppData/Roaming");
    expect(appDataHomeOf({ XDG_CONFIG_HOME: "/home/x/.config2" }, "linux", "/home/x")).toBe(
      "/home/x/.config2",
    );
    expect(appDataHomeOf({}, "linux", "/home/x")).toBe("/home/x/.config");
  });
});

describe("部署值：应用根（可读、不哈希）", () => {
  const appDataHome = "/home/x/.config";

  test("打包 / bundle / preview 是 <appData>/<desktop.id>", () => {
    expect(appRootOf({ appDataHome, desktopId: DESKTOP_ID, form: "packaged" })).toBe(
      `/home/x/.config/${DESKTOP_ID}`,
    );
  });

  test("dev 多一段 dev（同一个应用的两个工作区共用它，并行靠显式值）", () => {
    expect(appRootOf({ appDataHome, desktopId: DESKTOP_ID, form: "dev" })).toBe(
      `/home/x/.config/${DESKTOP_ID}/dev`,
    );
  });

  test("目录名里只有应用 id（不哈希工作区路径、不带工作区名）", () => {
    const root = appRootOf({ appDataHome, desktopId: DESKTOP_ID, form: "dev" });
    expect(root.split("/").at(-1)).toBe("dev");
    expect(root).not.toMatch(/[0-9a-f]{8}/u);
  });
});

describe("dev 不与已安装应用共用 userData", () => {
  const appDataHome = "/home/x/.config";
  const packaged = appRootOf({ appDataHome, desktopId: DESKTOP_ID, form: "packaged" });

  test("指到生产包那一份就判为共用（单实例锁会互斥）", () => {
    expect(sharedUserDataOf(userDataDirOf(packaged), packaged)).toBe(userDataDirOf(packaged));
    // 尾斜杠、相对写法都按同一份算。
    expect(sharedUserDataOf(`${userDataDirOf(packaged)}/`, packaged)).toBe(userDataDirOf(packaged));
  });

  test("dev 缺省值不共用；任意别的目录也不共用", () => {
    const devDefault = userDataDirOf(
      appRootOf({ appDataHome, desktopId: DESKTOP_ID, form: "dev" }),
    );
    expect(sharedUserDataOf(devDefault, packaged)).toBeUndefined();
    expect(sharedUserDataOf("/tmp/zephyr-dev-userdata", packaged)).toBeUndefined();
  });
});

describe("部署值：userData", () => {
  test("各形态都是应用根下的 electron/", () => {
    expect(userDataDirOf("/home/x/.config/ai.x/dev")).toBe(
      `/home/x/.config/ai.x/dev/${USER_DATA_SUBDIR}`,
    );
    expect(userDataDirOf("/home/x/.config/ai.x")).toBe(`/home/x/.config/ai.x/${USER_DATA_SUBDIR}`);
  });

  test("不住产物根（runBuild 会整目录删掉 node_modules/.zephyr）", () => {
    const dir = userDataDirOf(
      appRootOf({ appDataHome: "/w/app/.zephyr", desktopId: DESKTOP_ID, form: "dev" }),
    );
    expect(dir.startsWith("/w/app/node_modules")).toBe(false);
  });
});

describe("部署值：打包形态的启动器", () => {
  const source = packagedBootstrap();

  test("显式值优先，缺了才用 <appData>/<desktop.id> 算出来的部署值", () => {
    expect(source).toContain("if (process.env.ZEPHYR_DESKTOP_USER_DATA === undefined)");
    expect(source).toContain('process.env.ZEPHYR_DESKTOP_USER_DATA = join(root, "electron")');
    expect(source).toContain("if (process.env.ZEPHYR_DESKTOP_DATA_DIR === undefined)");
    expect(source).toContain("process.env.ZEPHYR_DESKTOP_DATA_DIR = root");
    // 写法也要递：不递的话壳按缺省说成 workspace，日志与 deployment-line 与实际落点不一致。
    expect(source).toContain('process.env.ZEPHYR_DESKTOP_DATA_DIR_SPEC = "xdg"');
  });

  test("部署值取自 appData 与应用 id（Resources/desktop.json），最后加载壳的入口", () => {
    expect(source).toContain('app.getPath("appData")');
    expect(source).toContain("desktop.json");
    expect(source).toContain("desktop.id");
    expect(source).toContain('await import("./dist/main.mjs")');
  });
});
