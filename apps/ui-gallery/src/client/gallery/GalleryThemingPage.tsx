// 主题页（`/theming`）：主题的工具面就是一页文档——外观（主题偏好 / 平台档）、字体（字号 / 字体）、
// token 覆盖层三节；左侧导航与右侧 TOC 由文档站壳给，这里只管主题表单。
//
// 全部经现成的 `ThemeClient` 服务：座位行用 `inject(ThemeClient)` 拿到实例，经 props 传给 React 组件
// （与设置页壳 / 布局行同一条路，不自造全局、不读 Context）。写完之后由布局行的 `ThemePresenter`
// 投影 `body[data-ds-dark-theme]` 与 `html.style.colorScheme`，页面只读 DOM 核对（`gallery-theming-dom`）。
//
// token 目录来自 `@morlay/zephyr-ui/theme` 的 `THEME_TOKENS`（our design system 手写在 zephyr-ui 的 `src/theme/`；
// 目录与默认值从契约树与值树派生，不由上游 `--dsw-*` 目录给）；覆盖层写的是 our 变量名（`--zui-…`，body inline style
// 覆盖主题规则）；字号范围与角色来自 gallery 的 `theme.ts`（`FONT_ROLES` / `FONT_SIZE_SPECS`）。
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Input, SegmentedControl, Stack, Switch, Text } from "@morlay/zephyr-ui";
import { THEME_TOKENS } from "@morlay/zephyr-ui/theme";
import {
  FONT_ROLES,
  FONT_SIZE_SPECS,
  domSummaryOf,
  type FontRole,
  type ThemeTokenOverrides,
} from "./theme.ts";
import {
  GALLERY_PREFERENCE_OPTIONS,
  GalleryShell,
  useGalleryPlatform,
  useGalleryTheme,
  type GalleryPageProps,
  type GalleryTocItem,
} from "./GalleryShell.tsx";
import {
  detailHeaderStyle,
  leadStyle,
  pageTitleStyle,
  preferenceCompactStyle,
  sectionStyle,
  sectionTitleStyle,
} from "./gallery.css.ts";
import {
  blockStyle,
  errorStyle,
  fieldStyle,
  formColumnStyle,
  headStyle,
  inlineControlStyle,
  labelStyle,
  pairStyle,
  shortFieldStyle,
  statusStyle,
  themingStyle,
  tokenDefaultStyle,
  tokenListStyle,
  tokenMetaStyle,
  tokenNameStyle,
  tokenRowStyle,
} from "./theming/theming.css.ts";

/** 覆盖层的 identity（`overrideTokens(source, …)` 的 `source`：同 source 再调整体替换旧层）。 */
export const GALLERY_OVERRIDE_SOURCE = "ui-gallery";

/** 一个 token 的编辑草稿（light / dark 一对）。 */
interface TokenDraft {
  readonly light: string;
  readonly dark: string;
}

/** token 名 → 编辑草稿。 */
type TokenDrafts = Readonly<Record<string, TokenDraft>>;

/**
 * 错误对象 → 可读消息。
 * @param error - 抛出来的值。
 * @returns 消息文本。
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 一个 token 的编辑是否进入覆盖层：浅 / 深必须成对填（`ThemeClient.overrideTokens` 收的是 `{ light, dark }` 对，
 * 只填一侧会让另一套配色不可读）。
 * @param draft - 草稿。
 * @returns 覆盖值；还没填齐时 `undefined`。
 */
function overrideOfDraft(
  draft: TokenDraft,
): { readonly light: string; readonly dark: string } | undefined {
  const light = draft.light.trim();
  const dark = draft.dark.trim();
  if (light === "" || dark === "") return undefined;
  return { light, dark };
}

/** 这一页的分节（右侧 TOC 由它生成：锚点是下面三个 `<section id>`）。 */
const TOC: readonly GalleryTocItem[] = [
  { id: "appearance", title: "外观" },
  { id: "typography", title: "字体" },
  { id: "tokens", title: "token 覆盖层" },
];

/**
 * 画主题页（外观 / 字体 / token 覆盖层三节）。
 * @param props - 主题服务与路由行的对外面。
 * @returns 整页。
 */
export function GalleryThemingPage({ theme, router }: GalleryPageProps): ReactNode {
  const { snapshot, refresh } = useGalleryTheme(theme);
  const { platform, setPlatform } = useGalleryPlatform();
  const [filter, setFilter] = useState("");
  const [drafts, setDrafts] = useState<TokenDrafts>({});
  const [sizeDrafts, setSizeDrafts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(FONT_ROLES.map((role) => [role, String(snapshot.fontSizes[role])])),
  );
  const [familyDrafts, setFamilyDrafts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(FONT_ROLES.map((role) => [role, snapshot.fontFamilies[role]])),
  );
  const [domSummary, setDomSummary] = useState(() => domSummaryOf());
  const [error, setError] = useState<string | null>(null);
  const disposerRef = useRef<(() => void) | null>(null);

  // 卸载时撤掉自己叠的覆盖层（HMR / 切页不留残层）。
  useEffect(
    () => () => {
      disposerRef.current?.();
      disposerRef.current = null;
    },
    [],
  );

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (needle === "") return THEME_TOKENS;
    return THEME_TOKENS.filter(
      (token) =>
        token.name.toLowerCase().includes(needle) || token.path.toLowerCase().includes(needle),
    );
  }, [filter]);

  /** 写操作之后：通知全部订阅者重读快照（顶栏同显），并刷新主题投影的 DOM 读数。 */
  const onChanged = (): void => {
    refresh();
    setDomSummary(domSummaryOf());
  };

  /**
   * 把草稿压成覆盖层并实时生效（`overrideTokens` 同 source 再调会整体替换旧层）。
   * @param next - 最新的 token 草稿表。
   */
  const applyOverrides = (next: TokenDrafts): void => {
    const tokens: ThemeTokenOverrides = {};
    for (const token of THEME_TOKENS) {
      const draft = next[token.name];
      if (draft === undefined) continue;
      const pair = overrideOfDraft(draft);
      if (pair === undefined) continue;
      tokens[token.name] = { light: pair.light, dark: pair.dark };
    }
    try {
      if (Object.keys(tokens).length === 0) {
        disposerRef.current?.();
        disposerRef.current = null;
      } else {
        disposerRef.current = theme.overrideTokens(GALLERY_OVERRIDE_SOURCE, tokens);
      }
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    }
    onChanged();
  };

  /**
   * 编辑一个 token 的一个色档。
   * @param name - token 名。
   * @param mode - `light` 或 `dark`。
   * @param value - 输入值。
   */
  const editToken = (name: string, mode: "light" | "dark", value: string): void => {
    const previous = drafts[name] ?? { light: "", dark: "" };
    const next: TokenDrafts = { ...drafts, [name]: { ...previous, [mode]: value } };
    setDrafts(next);
    applyOverrides(next);
  };

  /** 重置覆盖层：撤掉自己那一层并清空草稿。 */
  const resetOverrides = (): void => {
    disposerRef.current?.();
    disposerRef.current = null;
    setDrafts({});
    setError(null);
    onChanged();
  };

  /**
   * 写一个角色的字号（夹到 `FONT_SIZE_SPECS` 的范围内再写）。
   * @param role - 字号角色。
   * @param raw - 输入框里的文本。
   */
  const commitFontSize = (role: FontRole, raw: string): void => {
    const spec = FONT_SIZE_SPECS[role];
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    const px = Math.min(spec.max, Math.max(spec.min, parsed));
    try {
      theme.setFontSize(role, px);
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    }
    onChanged();
  };

  /**
   * 写一个角色的字体表（空串恢复内置栈）。
   * @param role - 字体角色。
   * @param value - 输入值。
   */
  const commitFontFamily = (role: FontRole, value: string): void => {
    try {
      theme.setFontFamily(role, value);
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    }
    onChanged();
  };

  return (
    <GalleryShell theme={theme} router={router} page="theming" toc={TOC} wide>
      <div className={themingStyle} data-role="gallery-theming">
        <header className={detailHeaderStyle}>
          <h1 className={pageTitleStyle}>主题</h1>
          <p className={leadStyle}>
            主题偏好、平台档、字号 / 字体与 token 覆盖层都走 ThemeClient；写入后由布局行的
            ThemePresenter 投影到 document，这一页读的是最新投影。
          </p>
        </header>

        <section id="appearance" className={sectionStyle}>
          <h2 className={sectionTitleStyle}>外观</h2>
          <div className={formColumnStyle} data-role="gallery-theming-form">
            <Stack gap={8}>
              <span className={labelStyle}>主题偏好（ThemeClient.setTheme）</span>
              <SegmentedControl
                className={`${preferenceCompactStyle} ${inlineControlStyle}`}
                label="主题偏好（ThemeClient.setTheme）"
                value={snapshot.preference}
                options={GALLERY_PREFERENCE_OPTIONS}
                onChange={(next) => {
                  theme.setTheme(next);
                  onChanged();
                }}
              />
              <span className={labelStyle}>平台档（html[data-platform=darwin]）</span>
              <Switch
                checked={platform === "darwin"}
                onChange={(next) => {
                  setPlatform(next ? "darwin" : "browser");
                }}
                label="模拟 macOS 平台（html[data-platform=darwin]）"
              />
            </Stack>
            <span className={statusStyle} data-role="gallery-theming-dom">
              DOM 投影：{domSummary}
            </span>
            <Text size="xs" tone="tertiary">
              当前偏好：{snapshot.preference} · 生效主题：{snapshot.active.id}（
              {snapshot.active.colorScheme}）· revision {String(snapshot.revision)}
            </Text>
          </div>
        </section>

        <section id="typography" className={sectionStyle}>
          <h2 className={sectionTitleStyle}>字体</h2>
          <div className={formColumnStyle} data-role="gallery-theming-form">
            <div className={blockStyle}>
              <Text size="sm" weight="medium">
                字号（setFontSize）
              </Text>
              {FONT_ROLES.map((role) => {
                const spec = FONT_SIZE_SPECS[role];
                return (
                  <div key={role} className={fieldStyle}>
                    <span className={labelStyle}>
                      {role}：{spec.min}–{spec.max}px，默认 {spec.default}px（当前
                      {snapshot.fontSizes[role]}px）
                    </span>
                    <Input
                      className={shortFieldStyle}
                      type="number"
                      min={spec.min}
                      max={spec.max}
                      step={1}
                      aria-label={`${role} 字号`}
                      value={sizeDrafts[role] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSizeDrafts({ ...sizeDrafts, [role]: value });
                        commitFontSize(role, value);
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className={blockStyle}>
              <Text size="sm" weight="medium">
                字体（setFontFamily，空串恢复内置栈）
              </Text>
              {FONT_ROLES.map((role) => (
                <div key={role} className={fieldStyle}>
                  <span className={labelStyle}>
                    {role}（当前：
                    {snapshot.fontFamilies[role] === "" ? "内置栈" : snapshot.fontFamilies[role]}）
                  </span>
                  <Input
                    aria-label={`${role} 字体`}
                    placeholder="PingFang SC, sans-serif"
                    value={familyDrafts[role] ?? ""}
                    onChange={(event) => {
                      const value = event.target.value;
                      setFamilyDrafts({ ...familyDrafts, [role]: value });
                      commitFontFamily(role, value);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="tokens" className={sectionStyle}>
          <h2 className={sectionTitleStyle}>token 覆盖层</h2>
          <div className={headStyle}>
            <Text size="sm" weight="medium">
              token 覆盖层（overrideTokens("{GALLERY_OVERRIDE_SOURCE}")）
            </Text>
            <Button variant="ghost" size="sm" onClick={resetOverrides}>
              重置覆盖层
            </Button>
          </div>
          <Text size="xs" tone="tertiary">
            共 {String(THEME_TOKENS.length)} 个 token（our theming 的 token 目录 THEME_TOKENS）；浅
            / 深必须成对填才进覆盖层（覆盖层写的是 our 变量名 --zui-*，body inline style
            覆盖主题规则）。
          </Text>
          <Input
            aria-label="过滤 token"
            placeholder="过滤 token 名或路径…"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
            }}
          />
          {error === null ? null : (
            <span className={errorStyle} data-role="gallery-theming-error">
              {error}
            </span>
          )}
          <div className={tokenListStyle}>
            {filtered.map((token) => {
              const draft = drafts[token.name] ?? { light: "", dark: "" };
              const defaults = token.default;
              const current = snapshot.active.tokens[token.name];
              return (
                <div
                  key={token.name}
                  className={tokenRowStyle}
                  data-role="gallery-token-row"
                  data-token={token.name}
                >
                  <div className={tokenMetaStyle}>
                    <span className={tokenNameStyle}>{token.name}</span>
                    <Text size="xs" tone="tertiary">
                      {token.path}（{token.group} · {token.type}，浅 / 深需成对）
                    </Text>
                    {defaults === undefined ? (
                      <span className={tokenDefaultStyle}>无默认值</span>
                    ) : (
                      <span className={tokenDefaultStyle}>
                        默认 浅：{defaults.light} ｜ 深：{defaults.dark}
                      </span>
                    )}
                    {current === undefined ? null : (
                      <span className={tokenDefaultStyle}>当前生效：{current}</span>
                    )}
                  </div>
                  <div className={pairStyle}>
                    <div className={fieldStyle}>
                      <span className={labelStyle}>light</span>
                      <Input
                        aria-label={`${token.name} light`}
                        placeholder={defaults?.light ?? "CSS 值"}
                        value={draft.light}
                        onChange={(event) => {
                          editToken(token.name, "light", event.target.value);
                        }}
                      />
                    </div>
                    <div className={fieldStyle}>
                      <span className={labelStyle}>dark</span>
                      <Input
                        aria-label={`${token.name} dark`}
                        placeholder={defaults?.dark ?? "CSS 值"}
                        value={draft.dark}
                        onChange={(event) => {
                          editToken(token.name, "dark", event.target.value);
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </GalleryShell>
  );
}
