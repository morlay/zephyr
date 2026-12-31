// 设置页「插件」分节的「连接器」分组：本部署的 MCP 服务器（`mcpManager` 里的注册项 + `mcp` 命名空间的
// 自定义服务器），可新增 / 编辑 / 开关 / 删除。
//
// 数据：列表来自 `remote.mcpManager.watch`（`registered` 与 `configured` 两类都在里面），写入走设置面的
// `configForms.get("mcp")`（`servers` 字典），token 凭据走 `remote:credentials` 的 `set`。本文件不写死任何
// 服务器名（agent_browser / agent_desktop 是装配行注册进管理器的，和自定义服务器在同一张列表里）。
import { useCallback, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { inject, Injectable, Logger, type OnDispose, type OnInit } from "@morlay/zephyr";
import {
  ConfigForms,
  LocaleDictionary,
  LocaleNamespace,
  LocaleRegistrar,
} from "@morlay/zephyr-ui/contract";
import { RemoteGroupFaces } from "@morlay/zephyr-app/ui";
import type { PluginsExtraGroup, PluginsExtraGroupEntry } from "@morlay/zephyr-ui/ui";
import { PluginsExtraGroups } from "@morlay/zephyr-ui/ui";
import type { McpManagedServerView } from "@deepseek-ai/dsh-mcp-manager/types";
import { CredentialsEndpoint } from "@morlay/dsh-setting/endpoint";
import { McpManagerEndpoint } from "@morlay/dsh-agent/endpoint";
import { Button, Row, Stack, Text } from "@morlay/zephyr-ui";
import { addStyle, formStyle, inputStyle, pushStyle, textareaStyle } from "./connectors.css.ts";

/** 字典命名空间（连接器分组的文案）。 */
export const CONNECTORS_NS = "agent.connectors";

const DICTS = {
  zh: {
    group: "连接器",
    add: "添加 MCP 服务器",
    name: "名称",
    transport: "传输方式",
    command: "命令",
    args: "参数（每行一个）",
    env: "环境变量（每行 KEY=VALUE）",
    cwd: "工作目录",
    url: "URL",
    auth: "认证",
    authNone: "无",
    authToken: "令牌",
    authOAuth: "OAuth",
    token: "令牌（留空保持已存的）",
    clientId: "客户端 ID",
    scope: "Scope",
    headers: "请求头（每行 KEY=VALUE）",
    enabled: "启用",
    save: "保存",
    discard: "放弃修改",
    remove: "删除",
    readonly: "由本部署装配的行注册（只读）",
    readonlyMissing: "没有这个 MCP 服务器",
    invalidName: "名称不能为空（字母、数字、下划线、连字符）",
    invalidUrl: "URL 必须是 http(s) 地址",
    tokenMissing: "令牌不能为空",
    oauthName: "OAuth 服务器的名称只能是小写字母、数字与连字符",
    newTitle: "新增 MCP 服务器",
  },
  en: {
    group: "Connectors",
    add: "Add MCP server",
    name: "Name",
    transport: "Transport",
    command: "Command",
    args: "Arguments (one per line)",
    env: "Environment (KEY=VALUE per line)",
    cwd: "Working directory",
    url: "URL",
    auth: "Authentication",
    authNone: "None",
    authToken: "Token",
    authOAuth: "OAuth",
    token: "Token (leave blank to keep the stored one)",
    clientId: "Client ID",
    scope: "Scope",
    headers: "Headers (KEY=VALUE per line)",
    enabled: "Enabled",
    save: "Save",
    discard: "Discard",
    remove: "Remove",
    readonly: "Registered by a row of this deployment (read-only)",
    readonlyMissing: "No such MCP server",
    invalidName: "Name is required (letters, digits, underscore, hyphen)",
    invalidUrl: "URL must be an http(s) address",
    tokenMissing: "Token is required",
    oauthName: "An OAuth server name allows lowercase letters, digits and hyphens only",
    newTitle: "Add MCP server",
  },
} as const;

type ConnectorsKey = keyof typeof DICTS.zh;

@LocaleNamespace({ ns: CONNECTORS_NS, locales: DICTS })
export class ConnectorsDictionary extends LocaleDictionary<ConnectorsKey> {}

/** 新增表单的伪条目 id（`+` 动作选中它）。 */
export const NEW_CONNECTOR = "__new__";

/** 一个服务器在 `mcp` 命名空间里的形状（`servers` 字典的一项）。 */
interface McpServerValue {
  readonly serverName?: string;
  readonly transport?: "stdio" | "streamable-http";
  readonly command?: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly url?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly oauth?: Readonly<Record<string, unknown>>;
  readonly enabled?: boolean;
}

/** `mcp` 命名空间读到的值：`servers` 字典。 */
interface McpServersValue {
  readonly servers?: Record<string, McpServerValue>;
}

/** 设置表单的面（`configForms.get("mcp")` 的产物：只取本文件用到的三样）。 */
interface McpFormFace {
  getSnapshot(): McpFormSnapshot;
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<boolean>;
}

/** 表单快照（只取本文件用到的字段）。 */
interface McpFormSnapshot {
  readonly status: string;
  readonly writable: boolean;
  readonly value: McpServersValue | undefined;
}

/** `mcpManager` 组面里本文件要的那一格（`watch` 流）。 */
interface McpWatchFace {
  watch(signal: AbortSignal): AsyncIterable<McpManagedServerView[]>;
}

/**
 * 组面窄化：`watch` 是函数才算这一型面。
 * @param value - 读口给的方法表。
 * @returns 是这一面则为 `true`。
 */
function isMcpWatchFace(value: unknown): value is McpWatchFace {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "watch") === "function"
  );
}

/** `credentials` 组面里本文件要的那一格（`set` 写一个凭据引用）。 */
interface CredentialsSetFace {
  set(ref: string, value: string): Promise<unknown>;
}

/**
 * 组面窄化：`set` 是函数才算这一型面。
 * @param value - 读口给的方法表。
 * @returns 是这一面则为 `true`。
 */
function isCredentialsSetFace(value: unknown): value is CredentialsSetFace {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "set") === "function"
  );
}

/** 服务器列表的快照存储（`watch` 流的每条都替换快照，引用稳定给 `useSyncExternalStore`）。 */
class ConnectorsStore {
  private views: readonly McpManagedServerView[] = [];

  private readonly listeners = new Set<() => void>();

  snapshot = (): readonly McpManagedServerView[] => this.views;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  set(views: readonly McpManagedServerView[]): void {
    this.views = views;
    for (const listener of this.listeners) listener();
  }
}

/** 文本 → 每行一个的字符串数组。 */
function linesOf(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** 文本（每行 KEY=VALUE）→ 字典。 */
function recordOf(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of linesOf(text)) {
    const index = line.indexOf("=");
    if (index <= 0) continue;
    out[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return out;
}

/** 字典 → 文本（每行 KEY=VALUE）。 */
function recordText(record: Readonly<Record<string, string>> | undefined): string {
  return Object.entries(record ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

/** 一条服务器的编辑草稿。 */
interface Draft {
  readonly name: string;
  readonly transport: "stdio" | "streamable-http";
  readonly command: string;
  readonly args: string;
  readonly env: string;
  readonly cwd: string;
  readonly url: string;
  readonly headers: string;
  readonly auth: "none" | "token" | "oauth";
  readonly token: string;
  readonly tokenRef: string | undefined;
  readonly clientId: string;
  readonly scope: string;
  readonly enabled: boolean;
}

/** 凭据引用的模板（`Authorization: Bearer ${credential:REF}`）。 */
const BEARER_REF = /^Bearer \$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/u;

/**
 * 一条服务器的凭据引用名（与上游 `credentialRef` 同一规则：`MCP_<NAME>_<FIELD>`）。
 * @param server - 服务器名。
 * @param field - 字段名（如 `TOKEN`）。
 * @returns 凭据引用。
 */
export function credentialRef(server: string, field: string): string {
  return `MCP_${server}_${field}`.toUpperCase().replace(/[^A-Z0-9_]/gu, "_");
}

/** 取对象字段（未知形状的安全读）。 */
function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 一条服务器 → 草稿。
 * @param name - 服务器名。
 * @param entry - 配置（新增时为空）。
 * @returns 草稿。
 */
function draftOf(name: string, entry: McpServerValue | undefined): Draft {
  const headers = entry?.headers ?? {};
  const authorizationKey = Object.keys(headers).find(
    (key) => key.toLowerCase() === "authorization",
  );
  const authorization = authorizationKey === undefined ? "" : (headers[authorizationKey] ?? "");
  const bearer = BEARER_REF.exec(authorization);
  const otherHeaders = Object.fromEntries(
    Object.entries(headers).filter(([key]) => bearer === null || key !== authorizationKey),
  );
  const oauth = entry?.oauth;
  return {
    name,
    transport: entry?.transport ?? "stdio",
    command: entry?.command ?? "",
    args: (entry?.args ?? []).join("\n"),
    env: recordText(entry?.env),
    cwd: entry?.cwd ?? "",
    url: entry?.url ?? "",
    headers: recordText(otherHeaders),
    auth: bearer !== null ? "token" : oauth !== undefined ? "oauth" : "none",
    token: "",
    tokenRef: bearer?.[1],
    clientId: textOf(oauth?.["clientId"]),
    scope: textOf(oauth?.["scope"]),
    enabled: entry?.enabled ?? true,
  };
}

/** 保存的产物：写回 `servers` 的条目与要先写入的凭据（引用 → 值）。 */
interface Saved {
  readonly entry: Record<string, unknown>;
  readonly secrets: readonly { readonly ref: string; readonly value: string }[];
}

/** 表单重写（不保留旧值）的字段（与上游 `FORM_FIELDS` 同口径）。 */
const EDITED_FIELDS = [
  "serverName",
  "transport",
  "url",
  "headers",
  "command",
  "args",
  "env",
  "cwd",
  "enabled",
  "oauth",
] as const;

/**
 * 草稿 → 条目：表单没编辑的字段保留旧值；`oauth` 只重写 `clientId` 与 `scope`（其余如凭据键保留），
 * 并在旧条目没有凭据键时写 `mcp-client/<name>`（与上游 `entryFromDraft` 同口径）。
 * @param draft - 草稿。
 * @param existing - 旧条目（新增时为空）。
 * @returns 条目与要写入的凭据。
 */
function savedOf(draft: Draft, existing: McpServerValue | undefined): Saved {
  const kept = Object.fromEntries(
    Object.entries(existing ?? {}).filter(
      ([key]) => !(EDITED_FIELDS as readonly string[]).includes(key),
    ),
  );
  const secrets: { readonly ref: string; readonly value: string }[] = [];
  if (draft.transport === "stdio") {
    const cwd = draft.cwd.trim();
    return {
      entry: {
        ...kept,
        serverName: draft.name,
        transport: "stdio",
        command: draft.command,
        args: linesOf(draft.args),
        env: recordOf(draft.env),
        enabled: draft.enabled,
        ...(cwd === "" ? {} : { cwd }),
      },
      secrets,
    };
  }
  const headers = recordOf(draft.headers);
  if (draft.auth === "token") {
    const ref = draft.tokenRef ?? credentialRef(draft.name, "TOKEN");
    if (draft.token !== "") secrets.push({ ref, value: draft.token });
    headers["Authorization"] = "Bearer ${credential:" + ref + "}";
  }
  if (draft.auth !== "oauth") {
    return {
      entry: {
        ...kept,
        serverName: draft.name,
        transport: "streamable-http",
        url: draft.url,
        headers,
        enabled: draft.enabled,
      },
      secrets,
    };
  }
  const previous = existing?.oauth ?? {};
  const oauth: Record<string, unknown> = { ...previous };
  if (oauth["credentialKey"] === undefined) oauth["credentialKey"] = `mcp-client/${draft.name}`;
  if (draft.clientId.trim() !== "") oauth["clientId"] = draft.clientId.trim();
  else delete oauth["clientId"];
  if (draft.scope.trim() !== "") oauth["scope"] = draft.scope.trim();
  else delete oauth["scope"];
  return {
    entry: {
      ...kept,
      serverName: draft.name,
      transport: "streamable-http",
      url: draft.url,
      headers,
      oauth,
      enabled: draft.enabled,
    },
    secrets,
  };
}

/** 名称合法吗（MCP 的 `serverName` 规则：`[A-Za-z0-9_-]{1,32}`）。 */
function validName(name: string): boolean {
  return /^[A-Za-z0-9_-]{1,32}$/u.test(name);
}

/** 名称能当 OAuth 授权凭据键的一段吗（`mcp-client/<name>` 只收 `[a-z][a-z0-9-]*`）。 */
function validOAuthName(name: string): boolean {
  return /^[a-z][a-z0-9-]*$/u.test(name);
}

/** URL 合法吗（http/https）。 */
function validUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** 详情组件的 props。 */
interface ConnectorDetailProps {
  readonly entryId: string;
  readonly form: McpFormFace;
  readonly views: readonly McpManagedServerView[];
  readonly t: (key: ConnectorsKey) => string;
  /** 写一个凭据引用（`remote:credentials` 的 `set`）；装配里没有凭据面时为 `undefined`。 */
  readonly writeSecret: ((ref: string, value: string) => Promise<unknown>) | undefined;
}

/**
 * 一条服务器的详情：配置型（`mcp` 命名空间里）可编辑 / 删除，注册型（装配行注册的）只读。
 * @param props - 服务器 id、设置表单、当前运行视图、字典与凭据写入口。
 * @returns 渲染结果。
 */
function ConnectorDetail({
  entryId,
  form,
  views,
  t,
  writeSecret,
}: ConnectorDetailProps): ReactNode {
  const snapshot = useSyncExternalStore(
    useCallback((listener: () => void) => form.subscribe(listener), [form]),
    () => form.getSnapshot(),
  );
  const servers = snapshot.value?.servers ?? {};
  const editing = entryId === NEW_CONNECTOR;
  const existing = editing ? undefined : servers[entryId];
  const [draft, setDraft] = useState<Draft>(() => draftOf(editing ? "" : entryId, existing));
  const [error, setError] = useState<string | undefined>(undefined);
  const view = views.find((item) => item.name === entryId);
  const writable = snapshot.status === "ready" && snapshot.writable;
  if (!editing && existing === undefined) {
    return (
      <Stack as="section" gap={12} data-role="connector-detail" data-connector={entryId}>
        <Text as="h4" size="lg" weight="medium">
          {entryId}
        </Text>
        {view === undefined ? (
          <Text as="p" size="md" tone="tertiary" data-role="connector-missing">
            {t("readonlyMissing")}
          </Text>
        ) : (
          <Text as="p" size="md" tone="tertiary" data-role="connector-readonly">
            {t("readonly")}（{view.status.state}）
          </Text>
        )}
      </Stack>
    );
  }
  const text = (key: keyof Draft, value: string): void => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };
  const problems = (): ConnectorsKey | undefined => {
    if (!validName(draft.name)) return "invalidName";
    if (draft.transport === "streamable-http") {
      if (!validUrl(draft.url)) return "invalidUrl";
      if (draft.auth === "token" && draft.token === "" && draft.tokenRef === undefined)
        return "tokenMissing";
      if (
        draft.auth === "oauth" &&
        existing?.oauth?.["credentialKey"] === undefined &&
        !validOAuthName(draft.name)
      ) {
        return "oauthName";
      }
    }
    return undefined;
  };
  const save = (): void => {
    const problem = problems();
    if (problem !== undefined) {
      setError(t(problem));
      return;
    }
    setError(undefined);
    const saved = savedOf(draft, existing);
    const write = async (): Promise<void> => {
      for (const secret of saved.secrets) await writeSecret?.(secret.ref, secret.value);
      await form.set("servers", { ...servers, [draft.name]: saved.entry });
    };
    void write();
  };
  const remove = (): void => {
    if (editing) return;
    const next = { ...servers };
    delete next[draft.name];
    void form.set("servers", next);
  };
  return (
    <Stack as="section" gap={12} data-role="connector-detail" data-connector={entryId}>
      <Text as="h4" size="lg" weight="medium">
        {editing ? t("newTitle") : draft.name}
      </Text>
      <Stack gap={10} className={formStyle}>
        <Stack as="label" gap={4}>
          <Text size="sm" tone="secondary">
            {t("name")}
          </Text>
          <input
            className={inputStyle}
            value={draft.name}
            readOnly={!editing}
            data-role="connector-name"
            onChange={(event) => {
              text("name", event.currentTarget.value);
            }}
          />
        </Stack>
        <Stack as="label" gap={4}>
          <Text size="sm" tone="secondary">
            {t("transport")}
          </Text>
          <select
            className={inputStyle}
            value={draft.transport}
            data-role="connector-transport"
            onChange={(event) => {
              const next =
                event.currentTarget.value === "streamable-http" ? "streamable-http" : "stdio";
              setDraft((previous) => ({ ...previous, transport: next }));
            }}
          >
            <option value="stdio">stdio</option>
            <option value="streamable-http">streamable-http</option>
          </select>
        </Stack>
        {draft.transport === "stdio" ? (
          <>
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("command")}
              </Text>
              <input
                className={inputStyle}
                value={draft.command}
                data-role="connector-command"
                onChange={(event) => {
                  text("command", event.currentTarget.value);
                }}
              />
            </Stack>
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("args")}
              </Text>
              <textarea
                className={textareaStyle}
                value={draft.args}
                data-role="connector-args"
                onChange={(event) => {
                  text("args", event.currentTarget.value);
                }}
              />
            </Stack>
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("env")}
              </Text>
              <textarea
                className={textareaStyle}
                value={draft.env}
                data-role="connector-env"
                onChange={(event) => {
                  text("env", event.currentTarget.value);
                }}
              />
            </Stack>
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("cwd")}
              </Text>
              <input
                className={inputStyle}
                value={draft.cwd}
                data-role="connector-cwd"
                onChange={(event) => {
                  text("cwd", event.currentTarget.value);
                }}
              />
            </Stack>
          </>
        ) : (
          <>
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("url")}
              </Text>
              <input
                className={inputStyle}
                value={draft.url}
                data-role="connector-url"
                onChange={(event) => {
                  text("url", event.currentTarget.value);
                }}
              />
            </Stack>
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("auth")}
              </Text>
              <select
                className={inputStyle}
                value={draft.auth}
                data-role="connector-auth"
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const next = value === "token" || value === "oauth" ? value : "none";
                  setDraft((previous) => ({ ...previous, auth: next }));
                }}
              >
                <option value="none">{t("authNone")}</option>
                <option value="token">{t("authToken")}</option>
                <option value="oauth">{t("authOAuth")}</option>
              </select>
            </Stack>
            {draft.auth === "token" ? (
              <Stack as="label" gap={4}>
                <Text size="sm" tone="secondary">
                  {t("token")}
                </Text>
                <input
                  className={inputStyle}
                  type="password"
                  value={draft.token}
                  data-role="connector-token"
                  onChange={(event) => {
                    text("token", event.currentTarget.value);
                  }}
                />
              </Stack>
            ) : null}
            {draft.auth === "oauth" ? (
              <>
                <Stack as="label" gap={4}>
                  <Text size="sm" tone="secondary">
                    {t("clientId")}
                  </Text>
                  <input
                    className={inputStyle}
                    value={draft.clientId}
                    data-role="connector-client-id"
                    onChange={(event) => {
                      text("clientId", event.currentTarget.value);
                    }}
                  />
                </Stack>
                <Stack as="label" gap={4}>
                  <Text size="sm" tone="secondary">
                    {t("scope")}
                  </Text>
                  <input
                    className={inputStyle}
                    value={draft.scope}
                    data-role="connector-scope"
                    onChange={(event) => {
                      text("scope", event.currentTarget.value);
                    }}
                  />
                </Stack>
              </>
            ) : null}
            <Stack as="label" gap={4}>
              <Text size="sm" tone="secondary">
                {t("headers")}
              </Text>
              <textarea
                className={textareaStyle}
                value={draft.headers}
                data-role="connector-headers"
                onChange={(event) => {
                  text("headers", event.currentTarget.value);
                }}
              />
            </Stack>
          </>
        )}
        <Row as="label" gap={6} align="center">
          <input
            type="checkbox"
            checked={draft.enabled}
            data-role="connector-enabled"
            onChange={(event) => {
              const next = event.currentTarget.checked;
              setDraft((previous) => ({ ...previous, enabled: next }));
            }}
          />
          <Text size="md">{t("enabled")}</Text>
        </Row>
        {error === undefined ? null : (
          <Text as="p" size="sm" tone="danger" role="alert" data-role="connector-error">
            {error}
          </Text>
        )}
        <Row gap={8} align="center">
          <Button
            variant="primary"
            data-action="connector-save"
            disabled={!writable}
            onClick={save}
          >
            {t("save")}
          </Button>
          <Button
            variant="outline"
            data-action="connector-discard"
            onClick={() => {
              setDraft(draftOf(editing ? "" : entryId, existing));
              setError(undefined);
            }}
          >
            {t("discard")}
          </Button>
          {editing ? null : (
            <Button
              variant="outline"
              tone="danger"
              className={pushStyle}
              data-action="connector-remove"
              disabled={!writable}
              onClick={remove}
            >
              {t("remove")}
            </Button>
          )}
        </Row>
      </Stack>
    </Stack>
  );
}

/** 插件域的追加分组提供者：连接器（MCP 管理器里的服务器 + `mcp` 命名空间的自定义服务器）。 */
@Injectable()
export class ConnectorsExtraGroups extends PluginsExtraGroups implements OnInit, OnDispose {
  private readonly faces = inject(RemoteGroupFaces);

  private readonly configForms: ConfigForms = inject(ConfigForms);

  private readonly locales: LocaleRegistrar = inject(LocaleRegistrar);

  /** 诊断口（可选：没有日志行的装配里静默）。 */
  private readonly logger = inject.optional(Logger);

  private readonly store = new ConnectorsStore();

  /** 条目快照的缓存：`entries()` 必须给稳定引用（每次新建数组会让 `useSyncExternalStore` 无限重渲染）。 */
  private entriesCache:
    | {
        readonly views: readonly McpManagedServerView[];
        readonly entries: readonly PluginsExtraGroupEntry[];
      }
    | undefined;

  /** `mcp` 命名空间的表单（`onInit` 里建：`inject` 的字段在构造期还是占位，不能当场用）。 */
  private form: McpFormFace | undefined;

  /** 凭据写入口（`remote:credentials` 的 `set`）；面没就位时为 `undefined`。 */
  private writeSecret: ((ref: string, value: string) => Promise<unknown>) | undefined;

  private readonly lifetime = new AbortController();

  private disposeDictionary: (() => void) | undefined;

  private t: ((key: ConnectorsKey) => string) | undefined;

  onInit(): void {
    this.form = this.configForms.get<McpServersValue>("mcp");
    this.disposeDictionary = this.locales.register(ConnectorsDictionary);
    const translate = this.locales.bind(ConnectorsDictionary);
    this.t = (key) => translate(key);
    void this.follow();
    void this.bindCredentials();
  }

  onDispose(): void {
    this.lifetime.abort();
    this.disposeDictionary?.();
    this.disposeDictionary = undefined;
  }

  /**
   * 订阅 `remote.mcpManager.watch`：每次推来的服务器列表替换快照。
   *
   * 流打不开（测试替身没这条流、或不做 MCP 的部署）时保持空列表并记一条诊断——这是 `void` 空转的跟随，
   * 抛出去只会变成未捕获错误，把别的测试与宿主日志一起弄脏。
   */
  private async follow(): Promise<void> {
    try {
      const face = await this.faces.require(McpManagerEndpoint, (candidate) =>
        isMcpWatchFace(candidate) ? candidate : undefined,
      );
      for await (const views of face.watch(this.lifetime.signal)) this.store.set(views);
    } catch (error) {
      // 卸载时中止不算错。
      if (this.lifetime.signal.aborted) return;
      this.logger?.warn("[connectors] 服务器列表流不可用（连接器分组保持为空）：%s", String(error));
    }
  }

  /** 等 `remote:credentials` 就位，拿它的 `set`（token 认证要把输入写成一个凭据引用）；面不在时留空。 */
  private async bindCredentials(): Promise<void> {
    try {
      const face = await this.faces.require(CredentialsEndpoint, (candidate) =>
        isCredentialsSetFace(candidate) ? candidate : undefined,
      );
      this.writeSecret = (ref, value) => face.set(ref, value);
    } catch (error) {
      if (this.lifetime.signal.aborted) return;
      this.logger?.warn("[connectors] 凭据面不可用（令牌认证的保存会失败）：%s", String(error));
    }
  }

  /** @returns 「连接器」分组（条目是管理器当前的服务器列表，详情是编辑器）。 */
  override groups(): readonly PluginsExtraGroup[] {
    const t = (key: ConnectorsKey): string => this.t?.(key) ?? key;
    const form = this.form;
    if (form === undefined) return [];
    return [
      {
        id: "connectors",
        label: t("group"),
        entries: (): readonly PluginsExtraGroupEntry[] => {
          const views = this.store.snapshot();
          if (this.entriesCache?.views !== views) {
            this.entriesCache = {
              views,
              entries: views.map((view) => ({
                id: view.name,
                label: view.name,
                enabled: view.status.state !== "disabled",
              })),
            };
          }
          return this.entriesCache.entries;
        },
        subscribe: this.store.subscribe,
        renderDetail: (entryId) => (
          <ConnectorDetail
            entryId={entryId}
            form={form}
            views={this.store.snapshot()}
            t={t}
            writeSecret={this.writeSecret}
          />
        ),
        renderAction: (onSelect) => (
          <button
            type="button"
            className={addStyle}
            aria-label={t("add")}
            title={t("add")}
            data-role="connector-add"
            onClick={() => {
              onSelect(NEW_CONNECTOR);
            }}
          >
            +
          </button>
        ),
      },
    ];
  }
}
