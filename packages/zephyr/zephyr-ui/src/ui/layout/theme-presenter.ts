// 主题的 DOM 投影：把解析过的 `ThemeSnapshot` 写到 document 上（`html` 的 `color-scheme` 与主题来源属性、
// `body` 的深色属性与别名 token 的内联变量、内容 / 代码 / 终端字号、用户字体表，以及一个归它自己的
// `meta[name="theme-color"]`）。纯 DOM 写，不经 React；它只收回自己写过的东西。
//
// 对齐上游 `ui-layout/src/client/theme-presenter.ts`：上游把这段放在布局行的第二段 effect 里，本包重写
// 布局行时一并搬过来（不然主题不再投影到 body，整套 token 不生效）。
import type { FontRole, ThemeSnapshot } from "@deepseek-ai/dsh-client-ui-theme/client";

/** 选中深色基色调色板的 body 属性（token 样式表按它切）。 */
export const DARK_ATTRIBUTE = "data-ds-dark-theme";

/** 根元素上发布主题来源（`light` / `dark` / `system`）的属性（桌面壳把它镜像到原生主题）。 */
export const THEME_SOURCE_ATTRIBUTE = "data-ds-theme-source";

/** 用户的正文内容字号（px）变量。 */
export const CONTENT_FONT_SIZE_VARIABLE = "--dsh-content-font-size";

/** 字号与字体表按这三个角色投影（列出来才能不带断言地索引）。 */
const FONT_ROLES: readonly FontRole[] = ["text", "code", "terminal"];

/** 各角色字号（px）的 body 变量。 */
const FONT_SIZE_VARIABLES: Record<FontRole, string> = {
  text: CONTENT_FONT_SIZE_VARIABLE,
  code: "--dsh-code-font-size",
  terminal: "--dsh-terminal-font-size",
};

/** 各角色用户字体表（归一化后的）的 body 变量；缺省即内置字体栈。 */
const FONT_FAMILY_VARIABLES: Record<FontRole, string> = {
  text: "--dsh-font-family-text",
  code: "--dsh-font-family-code",
  terminal: "--dsh-font-family-terminal",
};

/** 把主题快照写到 document 上（一条布局行一个实例）。 */
export class ThemePresenter {
  /** 上一次 apply 写下的 token（收回用）。 */
  private appliedTokens: string[] = [];

  /** 唯一一个归它插删的 metadata 节点。 */
  private readonly themeColorMeta: HTMLMetaElement;

  private styleObserver: MutationObserver | undefined;

  /** 建出那个归它自己的 metadata 节点（第一份快照到达之前）。 */
  constructor() {
    this.themeColorMeta = document.createElement("meta");
    this.themeColorMeta.name = "theme-color";
  }

  /** 观察样式表的安装与替换（主题初始化之后）。 */
  start(): void {
    if (this.styleObserver !== undefined) return;
    this.styleObserver = new MutationObserver((changes) => {
      const isStyle = (node: Node): boolean => node.nodeName === "STYLE";
      if (
        changes.some(
          (change) =>
            isStyle(change.target) ||
            change.target.parentNode?.nodeName === "STYLE" ||
            [...change.addedNodes, ...change.removedNodes].some(isStyle),
        )
      )
        this.refreshThemeColor();
    });
    this.styleObserver.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  /**
   * 把一份快照投到 document 上：先按 `active.colorScheme`（不是主题 id——`system` 由上游解析）写根
   * `color-scheme` 与 body 的调色板属性，再写字号与字体表，最后换掉上一次写的 token 变量。
   * @param snapshot - `theme` 服务给的解析结果。
   */
  apply(snapshot: ThemeSnapshot): void {
    const scheme = snapshot.active.colorScheme;
    document.documentElement.style.colorScheme = scheme;
    document.documentElement.setAttribute(
      THEME_SOURCE_ATTRIBUTE,
      snapshot.preference === "system" ? "system" : scheme,
    );
    const body = document.body;
    if (scheme === "dark") body.setAttribute(DARK_ATTRIBUTE, "");
    else body.removeAttribute(DARK_ATTRIBUTE);
    for (const role of FONT_ROLES) {
      body.style.setProperty(FONT_SIZE_VARIABLES[role], `${snapshot.fontSizes[role]}px`);
    }
    for (const role of FONT_ROLES) {
      const list = snapshot.fontFamilies[role];
      const name = FONT_FAMILY_VARIABLES[role];
      if (list === "") body.style.removeProperty(name);
      else body.style.setProperty(name, list);
    }
    for (const name of this.appliedTokens) body.style.removeProperty(name);
    this.appliedTokens = [];
    for (const [name, value] of Object.entries(snapshot.active.tokens)) {
      body.style.setProperty(name, value);
      this.appliedTokens.push(name);
    }
    this.refreshThemeColor();
  }

  private refreshThemeColor(): void {
    this.themeColorMeta.content = getComputedStyle(document.body).backgroundColor;
    if (!this.themeColorMeta.isConnected) document.head.append(this.themeColorMeta);
  }

  /** 收回根 `color-scheme`、主题来源属性、调色板属性、token 变量、字号、字体表与那个 metadata 节点。 */
  dispose(): void {
    this.styleObserver?.disconnect();
    this.styleObserver = undefined;
    document.documentElement.style.removeProperty("color-scheme");
    document.documentElement.removeAttribute(THEME_SOURCE_ATTRIBUTE);
    const body = document.body;
    body.removeAttribute(DARK_ATTRIBUTE);
    for (const role of FONT_ROLES) body.style.removeProperty(FONT_SIZE_VARIABLES[role]);
    for (const role of FONT_ROLES) body.style.removeProperty(FONT_FAMILY_VARIABLES[role]);
    for (const name of this.appliedTokens) body.style.removeProperty(name);
    this.appliedTokens = [];
    this.themeColorMeta.remove();
  }
}
