// 按**会话**收口：一份模式定义落成这个会话的工具面与几个抑制面。
//
// `apply` 落到这个 agent 身上四件事：工具面（`agent.ctx.tools.restrict`）、`tool:<工具名>` 说明 section、
// 执行层 guard（技能面），以及官方几条注入面（行级的 `agent/pre-step` 上按 agent 查表丢）。
// PTC 出现时（装配里有 PTC 执行器的专属 section）再把 `tools:sdk` 换成稳定骨架——判据是运行时事实。
import type { Agent, ToolDefinition } from "@morlay/dsh-agent/contract";
import {
  PERSONA_PREFIX_SECTION,
  PERSONA_SUFFIX_SECTION,
  ToolRegistrations,
} from "@morlay/dsh-agent/contract";
import type { MessageSource, UserMessage } from "@morlay/dsh-agent/contract";
import { Skills } from "@morlay/dsh-skill/contract";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { ContextAssembler } from "@morlay/session-mode/contract";
import {
  SessionScope,
  type ScopedToolEntry,
  type SessionScopeAccount,
  type SessionScopeDefinition,
} from "@morlay/session-mode/contract";
import {
  AgentPreStep,
  SystemPromptAssemble,
  type PreStepDecision,
  sourceKindOf,
} from "./events.ts";
import { groupRef } from "@morlay/session-mode/contract";
import {
  PTC_ONLY_SECTION,
  deniedByList,
  groupLookupOf,
  groupsOf,
  isProtectedTool,
} from "./guidance/tool-groups.ts";
import { perAgentAccount } from "./per-agent.ts";
import { agentScopeOf, type AgentScope } from "./agent-scope.ts";
import {
  allDefinitionsOf,
  describeEntryOf,
  describeToolDefinition,
  type DescribeEntry,
} from "./ptc-describe.ts";
import { ptcSections } from "./ptc-sdk.ts";
import { RULES_SECTION } from "./reminder.ts";

// 单个工具的说明 section 名前缀：`tool:<工具名>`（`tools:` 那类是聚合块，不归收口管）。
const TOOL_SECTION_PREFIX = "tool:";

// 聚合块前缀：`tools:` 的 section（`tools:sdk` / `tools:ptc-only`）是工具声明的载体，不是说明段。
const TOOLS_SECTION_PREFIX = "tools:";

// 模式注入面：persona 两节与覆盖规则声明——本仓写的配置 / 规则文本，不是工具说明段。
// 判据不作用于它们：按段文本去猜它在点名哪个工具，会把写着「subagent 提示词」的 persona 整节删掉。
const MODE_SECTIONS: ReadonlySet<string> = new Set([
  PERSONA_PREFIX_SECTION,
  PERSONA_SUFFIX_SECTION,
  RULES_SECTION,
]);

// 一段说明文本是不是提到了某个工具名（按词边界：`read` 不命中 `read_mcp_resource` / `already`）。
function mentionsTool(text: string, name: string): boolean {
  if (!text.includes(name)) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, "u").test(text);
}

// 归"动态快照"的两条平台说明 section（实现检出路径、Web GUI 朝向）。
const RUNTIME_SECTIONS: ReadonlySet<string> = new Set(["harness:source", "app:web-surface"]);

// 加载技能的那个官方工具名。
const SKILL_TOOL_NAME = "skill";

type Denial = "not-allowlisted" | "denylisted";

const SKILL_REFUSAL = (skill: string, mode: string, denial: Denial): string =>
  denial === "denylisted"
    ? `${skill} 被「${mode}」的技能黑名单排除，加载它不会有结果；按当前模式可用的技能完成任务，或让用户切到别的模式。`
    : `${skill} 不在「${mode}」的技能白名单里，加载它不会有结果；按当前模式可用的技能完成任务，或让用户切到别的模式。`;

// 一份**合成**出来的名单面：最终可用 = (白名单留空 ? 全部 : 白名单) − 黑名单。
interface NameGate {
  readonly allow: ReadonlySet<string> | undefined;
  readonly deny: ReadonlySet<string>;
}

function gateOfNames(allow: readonly string[], deny: readonly string[]): NameGate | undefined {
  const denied = new Set(deny);
  const allowed = allow.length === 0 ? undefined : new Set(allow);
  if (allowed === undefined && denied.size === 0) return undefined;
  return { allow: allowed, deny: denied };
}

// 判定一个名字：`undefined` = 放行，否则是被拒的原因（黑名单先判，于是 deny 优先）。
// `group` 给出这个工具所属的组 key：名单里的组引用（`group:<key>` / `mcp:<server>`）按它命中。
function denialOf(gate: NameGate, name: string, group?: string): Denial | undefined {
  if (deniedByList([...gate.deny], name, group)) return "denylisted";
  if (gate.allow !== undefined && !gate.allow.has(name)) return "not-allowlisted";
  return undefined;
}

// 按需组：组引用（`group:<key>` / `mcp:<server>`）→ 组内工具名（注册顺序）。
// 只有组内工具数 > 1 或 MCP 的组是按需组；单工具组是常驻组（签名进常驻签名块）。
function onDemandGroupsOf(definitions: readonly ToolDefinition[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const group of groupsOf(definitions).values()) {
    if (group.demand !== "on-demand") continue;
    groups.set(
      groupRef(group.key),
      group.tools.map((tool) => tool.name),
    );
  }
  return groups;
}

// 技能目录正文里的条目行：`- \`<技能名>\`: <说明>`（官方 `tool-skill` 的渲染形状）。
const CATALOG_LINE = /^- `([^`]+)`: /u;

// 按技能名单收窄一条 `skill-catalog` 正文：删掉被拒技能那几行，`source.entries` 不动
// （官方按那份结构化名单的 digest 判目录要不要重发，改了它会每一步都重发一条目录）。
//
// `entries` 是**上游其它行**写在 source 上的字段（不在本仓的 `MessageSource` 联合里），按宽形状读一次：
// 只取每条的 `name`，读不到就当作没有这份名单。
function catalogNamesOf(source: MessageSource): readonly string[] | undefined {
  if (typeof source !== "object" || source === null || !("entries" in source)) return undefined;
  const entries = source.entries;
  if (!Array.isArray(entries)) return undefined;
  const names: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null || !("name" in entry)) return undefined;
    if (typeof entry.name !== "string") return undefined;
    names.push(entry.name);
  }
  return names;
}

function narrowCatalog(
  message: UserMessage,
  gate: NameGate,
  warn: (line: string) => void,
): UserMessage | undefined {
  const entries = catalogNamesOf(message.source);
  const denied = new Set((entries ?? []).filter((name) => denialOf(gate, name) !== undefined));
  if (denied.size === 0) return undefined;
  const [block, ...rest] = message.content;
  if (block?.type !== "text" || rest.length > 0) {
    warn(
      `skill catalog message is not one text block; denied skills stay listed: ${[...denied].join(", ")}`,
    );
    return undefined;
  }
  const removed = new Set<string>();
  const lines = block.text.split("\n").filter((line) => {
    const match = CATALOG_LINE.exec(line);
    if (match === null) return true;
    const name = match[1] ?? "";
    if (!denied.has(name)) return true;
    removed.add(name);
    return false;
  });
  const missing = [...denied].filter((name) => !removed.has(name));
  if (missing.length > 0) {
    warn(`skill catalog lines not recognized; denied skills stay listed: ${missing.join(", ")}`);
    return undefined;
  }
  return { ...message, content: [{ ...block, text: lines.join("\n") }] };
}

// `skill` 工具调用的技能名：参数形状是官方那一行的 `{ name: string }`。
function skillNameOf(arguments_: unknown): string | undefined {
  if (typeof arguments_ !== "object" || arguments_ === null) return undefined;
  const name = (arguments_ as { readonly name?: unknown }).name;
  return typeof name === "string" && name.length > 0 ? name : undefined;
}

// `describe_tool` 的注册句柄：非 PTC 时注销，判出 PTC 时再装上（只装一次）。
interface DescribeRegistration {
  dispose: (() => void) | undefined;
}

// 一个 agent 当前装着的那一份（行级订阅按它查表）。
interface Applied {
  // 装配期过滤用的名单：按需组放行之后要跟着重算，所以不是只读。
  gate: NameGate | undefined;
  // 这个会话是不是在 PTC 下（`undefined` = 还没判定）：整套 PTC 规则只在 PTC 时生效。
  ptc: boolean | undefined;
  // `describe_tool` 的注册（非 PTC 时不注册）。
  readonly describe: DescribeRegistration;
  // 模式给的那份名单（不含按需组叠加）：放行一组时用它重算 `gate`。
  readonly baseGate: NameGate | undefined;
  readonly skillGate: NameGate | undefined;
  readonly definition: SessionScopeDefinition;
  // 这个会话的 agent 作用域：放行一组时要在同一层重算收窄（不再二次做边界 cast）。
  readonly scope: AgentScope;
  // 收窄的那一份。`known` 会随晚注册**只增不减**地并进来，所以这里存 face 本身，不另存一份快照。
  readonly face: ToolFace;
  readonly dispose: () => void;
}

interface ToolFace {
  // 注册项的快照，**只增不减**：晚注册只有「工具变多」这一种形态，所以晚到的名字并进来就行。
  //
  // 为什么不能用「最新的可见集替换它」：`registrations.getAll(agent)` 是 `visible(scope)` 的结果——
  // **已经被 restrict 收窄过**。替换会让 known 单调变小（restrict 越装越紧），最后 `denyList.filter(known.has)`
  // 与 allow 都被滤空、工具面塌掉（上一版的雪崩就是这么来的）。
  known: readonly string[];
  // 与 `known` 同一份事实的另一个投影（面板目录）：同一时刻一起并，`catalogOf` 直接交它。
  catalog: readonly ScopedToolEntry[];
  // 全量注册项（**只增**）：apply 那一刻的全量 + 晚注册并入的定义；前缀归并要按全量重算分组。
  definitions: readonly ToolDefinition[];
  // 工具名 → 所属组 key（`guidance.section` + 同前缀归并；晚注册后重算）。
  groupOf: ReadonlyMap<string, string>;
  readonly baseDeny: ReadonlySet<string>;
  // 未放行的按需组（组引用 → 工具名）：晚注册后重算（新前缀组会变成按需组）。
  groups: ReadonlyMap<string, readonly string[]>;
  disposeRestriction?: (() => void) | undefined;
}

@Injectable()
export class SessionScopeDefault extends SessionScope implements OnInit {
  readonly assemble$ = new SystemPromptAssemble();

  readonly preStep$ = new AgentPreStep();

  // 注册项的表（不是根注册表的条目）：PTC 根下 `getAll()` 只有 `run_code`，枚举注册项只能读这一行。
  private readonly registrations = inject(ToolRegistrations);

  private readonly channel = inject(ContextAssembler);

  private readonly skill = inject.optional(Skills);

  private readonly applied = new WeakMap<Agent, Applied>();

  private readonly activatedGroups = new WeakMap<Agent, Set<string>>();

  private readonly faces = new WeakMap<Agent, ToolFace>();

  private row: Context | undefined;

  onInit(ctx: Context): void {
    this.row = ctx;
    // 装配期过滤：只认已经 `apply` 过的会话（没装模式那层的部署一律放行）。
    this.assemble$.onWaterfall(async (_assembly, context, next) => {
      const agent = context.agent;
      const applied = agent === undefined ? undefined : this.applied.get(agent);
      if (agent === undefined || applied === undefined) return next();
      const result = await next();
      // PTC 的判据是**运行时事实**：渲染后 `tools:ptc-only` 有正文才算 PTC（PTC 根 `declaredBy` 这一步）。
      // 为什么不用「可见工具里有 `run_code`」判：上游把 `run_code` 列为保留名（`tools` 的 `register` 与
      // `restrict` 都对它抛错），本包再把 `run_code` / `describe_tool` 列进 PROTECTED_TOOLS 从 deny 集里摘掉
      // ——它永远收不掉，两种判据不会分叉；而 section 是「执行器在场」的**唯一**可靠信号
      // （PTC 的 transport 是执行器私有实例，不进注册表）。
      // 判据：渲染后的 sections 里有 `tools:ptc-only`（PTC 根在场时它注册这条，退场是 `retire`）。
      const ptc = result.sections.some(
        (section) => section.name === PTC_ONLY_SECTION && section.retire !== true,
      );
      // 判定落到收口上：非 PTC 时整套 PTC 规则（按需组 / describe_tool / 说明段）不生效。
      this.syncPtc(agent, applied, ptc);
      const sections = result.sections.filter((section) => this.keepSection(section, applied, ptc));
      if (!ptc) return { ...result, sections };
      // 按需组的 `tool:*` section 不进 system（它们随 `describe_tool({ group })` 返回）；
      // 不可见的 section 已由上面的 `keepSection` 滤掉。全量注册项决定哪一组是按需组。
      return { ...result, sections: [...ptcSections(sections, this.registrations.getAll())] };
    });
  }

  account(agent: Agent): SessionScopeAccount {
    const row = this.row;
    if (row === undefined) throw new Error("session-mode: 收口在装配完成前被使用");
    return perAgentAccount(row, agent);
  }

  apply(agent: Agent, definition: SessionScopeDefinition): void {
    const previous = this.applied.get(agent);
    if (previous !== undefined) previous.dispose();
    const gate = gateOfNames(definition.allowTools, definition.denyTools);
    const skillGate = gateOfNames(definition.allowSkills, definition.denySkills);
    const scope = agentScopeOf(agent);
    const account = this.account(agent);
    if (!definition.runtimeContext) {
      account.add(scope.systemPrompt.suppressRuntimeContext());
    }
    // 这一刻的注册项：上一份 restrict 已经在上面的 `previous.dispose()` 里撤掉了、新的还没装，
    // 所以这里读到的是**全量**（`registrations.getAll` 是可见集，收窄会把它变小）。晚注册的工具由
    // `refreshFace` 在 pre-step 上并入（只增不减）。
    const definitions = this.registrations.getAll(agent);
    const known = definitions.map((tool) => tool.name);
    const groupOf = groupLookupOf(definitions);
    const catalog: readonly ScopedToolEntry[] = definitions.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      group: groupOf.get(tool.name),
    }));
    // 按需组默认不可见：设了白名单的模式不做按需（那些模式的意图本来就是"只留这几件"）。
    const groups =
      gate === undefined || gate.allow === undefined
        ? onDemandGroupsOf(definitions)
        : new Map<string, string[]>();
    const activated = this.activatedGroups.get(agent) ?? new Set<string>();
    this.activatedGroups.set(agent, activated);
    const face: ToolFace = {
      known,
      catalog,
      definitions,
      groupOf,
      baseDeny: new Set(definition.denyTools),
      groups,
    };
    this.faces.set(agent, face);
    // 收窄句柄也记在这条账上：换模式 / 行重挂时旧的那份必须被抬起来，否则第二次 `apply` 读到的是
    // **已被上一次收窄过的** `definitions(agent)`，白名单里的名字会凭空消失（上一份 deny 永远留着）。
    account.add(() => {
      face.disposeRestriction?.();
      face.disposeRestriction = undefined;
    });
    // `describe_tool`：PTC 程序里随时取某一组的 d.ts（非 PTC 时由 `syncPtc` 注销——整套 PTC 规则不生效）。
    const describe: DescribeRegistration = { dispose: undefined };
    account.add(() => {
      describe.dispose?.();
      describe.dispose = undefined;
    });
    this.installDescribe(agent, scope, describe);
    this.restrict(scope, gate, face, activated);
    if (skillGate !== undefined) {
      account.add(
        scope.tools.guard((exec) => {
          if (exec.name !== SKILL_TOOL_NAME) return undefined;
          const skillName = skillNameOf(exec.arguments);
          if (skillName === undefined) return undefined;
          const skillDenial = denialOf(skillGate, skillName);
          return skillDenial === undefined
            ? undefined
            : SKILL_REFUSAL(skillName, definition.name, skillDenial);
        }),
      );
    }
    this.channel.setInstructions(agent, definition.instructions);
    // 官方几条注入面（`agent-instructions` / `skill-catalog` / `time-context`）由各自的官方行在**装配投影之外**
    // 往瀑布里 append，只能在瀑布上丢。顺序是判据：那些行随 preset 挂在 `agent.ctx` 上、早于本注册，所以
    // 我们的过滤必须是**最外层**（`prepend`）才看得到它们 append 的那些消息。
    account.add(
      scope.on(
        "agent/pre-step",
        async (_payload: unknown, next: () => Promise<PreStepDecision>) => {
          // 注册项会变（团队工具在成员资格变化之后才注册）：把**晚到的名字并进来**。
          // 上游 `Tools` 契约面没有「注册变化」事件（只有 register / restrict / get / getAll），
          // 这里是每回合唯一的入口，一次 `getAll` 就够。
          this.refreshFace(agent);
          const decision = await next();
          if (decision.kind !== "enter") return decision;
          const current = this.applied.get(agent);
          if (current === undefined) return decision;
          const kept = this.suppress(decision.messages, current);
          return kept === undefined ? decision : { ...decision, messages: kept };
        },
        { prepend: true },
      ),
    );
    // 装配期过滤用的 gate 要**含按需组**：那些组的工具不进目录，它们的说明 section 也不该留在提示词里。
    // `restrict` 那一侧按同一份 `face.groups` 判，两处同源。
    this.applied.set(agent, {
      gate: this.gateWithOnDemand(gate, face, activated),
      // 初值 `undefined`（还没判）：首次 `assemble$` 按运行时事实（`tools:ptc-only` section）修正。
      ptc: undefined,
      describe,
      baseGate: gate,
      skillGate,
      definition,
      scope,
      face,
      dispose: () => account.release(),
    });
  }

  // 在名单之上再叠一层「按需组还没放行」：没放行的组里每一件工具都等价于进黑名单。
  private gateWithOnDemand(
    gate: NameGate | undefined,
    face: ToolFace,
    activated: ReadonlySet<string>,
  ): NameGate | undefined {
    const denied = new Set(gate?.deny ?? []);
    for (const [group, tools] of face.groups) {
      if (activated.has(group)) continue;
      for (const tool of tools) denied.add(tool);
    }
    if (gate?.allow === undefined && denied.size === 0) return undefined;
    return { allow: gate?.allow, deny: denied };
  }

  // `describe_tool` 要的那个快照：每条工具的 name / description / 参数与输出 schema。
  //
  // 读**收窄前**的全集（unscoped ∪ 该 agent 可见层）：按需组的工具默认不在目录里、被收口挡住，
  // 而 describe 正是模型发现它们的手段——判据与源包一致（收口是执行面，describe 是发现面）；
  // agent scope 注册的 MCP 工具也在这份并集里，清单才列得出它那个 server 组。
  // 每次调用现算（不缓存）：工具集随按需组与晚注册变化，缓存会把新组的签名漏掉。
  private describeEntriesOf(agent: Agent): readonly DescribeEntry[] {
    return allDefinitionsOf(this.registrations, agent).map(describeEntryOf);
  }

  // 某个工具的说明 section 正文（`tool:<name>`）：随 describe 一起返回，不占 system。
  private sectionTextOf(agent: Agent, name: string): string | undefined {
    const section = agentScopeOf(agent).systemPrompt.sections?.get(`tool:${name}`);
    return typeof section?.text === "string" ? section.text : undefined;
  }

  knownTools(agent: Agent): readonly string[] {
    const applied = this.applied.get(agent);
    if (applied === undefined) return [];
    const names = this.registrations.getAll(agent).map((tool) => tool.name);
    const gate = applied.gate;
    return gate === undefined
      ? names
      : names.filter((tool) => denialOf(gate, tool, applied.face.groupOf.get(tool)) === undefined);
  }

  catalogOf(agent: Agent): readonly ScopedToolEntry[] {
    return this.faces.get(agent)?.catalog ?? [];
  }

  async skillCatalog(agent: Agent): Promise<readonly ScopedToolEntry[]> {
    const skill = this.skill;
    if (skill === undefined) return [];
    const cwd = (agent.session.header as { cwd?: unknown } | undefined)?.cwd;
    const rows = await skill
      .list({ scope: agent, ...(typeof cwd === "string" ? { cwd } : {}) })
      .catch(() => [] as readonly { name: string; description: string }[]);
    return rows.map((row) => ({ name: row.name, description: row.description }));
  }

  // 一条 section 要不要留在提示词里。
  private keepSection(
    section: { readonly name: string; readonly text?: string | undefined },
    applied: Applied,
    ptc: boolean,
  ): boolean {
    const { name } = section;
    if (!applied.definition.runtimeContext && RUNTIME_SECTIONS.has(name)) return false;
    if (
      applied.definition.dropSections.some((pattern) =>
        pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern,
      )
    ) {
      return false;
    }
    // 下面这些（`tool:*` 过滤、`mcp:` 段、说明段跟随工具可见性）是 PTC 的规则：非 PTC 时上游按可见性自己处理。
    if (!ptc) return true;
    const gate = applied.gate;
    if (gate === undefined) return true;
    // 工具自己的说明 section 与工具目录同源。
    if (name.startsWith(TOOL_SECTION_PREFIX)) {
      const tool = name.slice(TOOL_SECTION_PREFIX.length);
      return denialOf(gate, tool, applied.face.groupOf.get(tool)) === undefined;
    }
    // MCP server 的指令是一条 `mcp:<server>` section：整组工具都不可见时它也不该留着。
    if (name.startsWith("mcp:")) {
      const server = name.slice("mcp:".length);
      return applied.face.known.some(
        (tool) =>
          tool.startsWith(`mcp__${server}__`) &&
          denialOf(gate, tool, applied.face.groupOf.get(tool)) === undefined,
      );
    }
    // 说明段跟着它的工具走：段文本点名的已注册工具一个可见的都没有（例如按需组还没 describe 放行）时，
    // 这一节不进提示词——否则提示词让模型用调不到的工具（`mcp-resource-servers` 在没 describe `mcp:*` 前）。
    // 只有说明段参与：模式注入面（persona / 规则声明）与 `tools:` 聚合块不是工具说明。
    if (MODE_SECTIONS.has(name) || name.startsWith(TOOLS_SECTION_PREFIX)) return true;
    const named = applied.face.known.filter((tool) => mentionsTool(section.text ?? "", tool));
    if (
      named.length > 0 &&
      named.every((tool) => denialOf(gate, tool, applied.face.groupOf.get(tool)) !== undefined)
    ) {
      return false;
    }
    return true;
  }

  // 这个会话是不是 PTC（按需组 / 签名块 / 说明段这些 PTC 规则是否生效）。
  ptcOf(agent: Agent): boolean {
    return this.applied.get(agent)?.ptc ?? false;
  }

  // PTC 判据变了才动收口：非 PTC 时按需组不挡工具、`describe_tool` 注销（整套 PTC 规则不生效）；
  // 判出 PTC 时把按需组与 `describe_tool` 装上。
  private syncPtc(agent: Agent, applied: Applied, ptc: boolean): void {
    if (applied.ptc === ptc) return;
    applied.ptc = ptc;
    const face = this.faces.get(agent);
    if (face === undefined) return;
    const activated = this.activatedGroups.get(agent) ?? new Set<string>();
    if (!ptc) {
      face.groups = new Map();
      applied.gate = applied.baseGate;
      applied.describe.dispose?.();
      applied.describe.dispose = undefined;
      this.restrict(applied.scope, applied.baseGate, face, activated);
      return;
    }
    face.groups =
      applied.baseGate?.allow === undefined
        ? onDemandGroupsOf(face.definitions)
        : new Map<string, string[]>();
    applied.gate = this.gateWithOnDemand(applied.baseGate, face, activated);
    this.installDescribe(agent, applied.scope, applied.describe);
    this.restrict(applied.scope, applied.baseGate, face, activated);
  }

  // 注册 `describe_tool`（只装一次）。
  private installDescribe(agent: Agent, scope: AgentScope, describe: DescribeRegistration): void {
    if (describe.dispose !== undefined) return;
    describe.dispose = scope.tools.register(
      describeToolDefinition({
        entries: () => this.describeEntriesOf(agent),
        sectionOf: (name) => this.sectionTextOf(agent, name),
        onDescribe: (group) => {
          this.activateGroup(agent, group);
        },
      }),
    );
  }

  // `describe_tool` 取到某一组就把它放行：按需组默认被 `gateWithOnDemand` 挡在目录外，
  // 「发现面」放行了而「执行面」没跟上，模型就拿到签名也调不到（`tools.subagent is not a function`）。
  // 本次程序里的绑定表在开跑前已经构造好，放行从下一次 `run_code` 起生效。
  private activateGroup(agent: Agent, group: string): void {
    const applied = this.applied.get(agent);
    const face = this.faces.get(agent);
    const activated = this.activatedGroups.get(agent);
    if (applied === undefined || face === undefined || activated === undefined) return;
    const ref = groupRef(group);
    if (!face.groups.has(ref) || activated.has(ref)) return;
    activated.add(ref);
    applied.gate = this.gateWithOnDemand(applied.baseGate, face, activated);
    this.restrict(applied.scope, applied.baseGate, face, activated);
  }

  /**
   * 把晚注册的工具**并进**这个 agent 的 known / catalog，然后按新的重装收窄。
   *
   * 三条判据（都在实现里体现）：
   * 1. **只做并集**：`present` 里少掉的名字（被 deny 的）不准从 known / catalog 删——删了就回不到
   *    「面板能取消 deny」，而且会让 known 单调变小（雪崩）。
   * 2. 没有新增就**直接返回**：判据是「`added.length === 0`」，不是「两个集合相等」。
   * 3. known 与 catalog 一起并：它们是同一份事实的两个投影（收窄用前者、面板用后者）。
   * @param agent - 这一步的会话。
   */
  private refreshFace(agent: Agent): void {
    const applied = this.applied.get(agent);
    const face = this.faces.get(agent);
    const activated = this.activatedGroups.get(agent);
    if (applied === undefined || face === undefined || activated === undefined) return;
    // 可见集：只会「少」（被 deny）或「多」（晚注册）。这里只认「多」。
    const seen = new Set(face.known);
    const added = this.registrations.getAll(agent).filter((tool) => !seen.has(tool.name));
    if (added.length === 0) return;
    face.known = [...face.known, ...added.map((tool) => tool.name)];
    // 前缀归并要看同前缀的工具数：晚注册之后按全量重算分组与按需组（白名单模式不做按需）。
    face.definitions = [...face.definitions, ...added];
    face.groupOf = groupLookupOf(face.definitions);
    face.groups =
      applied.ptc === true && applied.baseGate?.allow === undefined
        ? onDemandGroupsOf(face.definitions)
        : new Map<string, string[]>();
    face.catalog = face.definitions.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      group: face.groupOf.get(tool.name),
    }));
    this.restrict(applied.scope, applied.baseGate, face, activated);
  }

  // 按当前已放行的组重算工具面：模式白名单与基础黑名单原样，未放行那一组的工具进 deny。
  //
  // **必须经 agent 作用域的 tools 调**：上游 `restrict()` 读的是服务实例自己的 ctx（`scopeOf(this.ctx)`），
  // 行级的 tools 是全局作用域，调用会抛 `requires a scoped context` ——被下面的降级 catch 吞掉之后表现为
  // 「名单写了但工具面没变」。
  private restrict(
    scope: AgentScope,
    gate: NameGate | undefined,
    face: ToolFace,
    activated: ReadonlySet<string>,
  ): void {
    face.disposeRestriction?.();
    face.disposeRestriction = undefined;
    const denied = new Set<string>();
    // 具体工具名与组引用（`group:<key>` / `mcp:<server>`）都按工具所属的组判。
    const baseDeny = [...face.baseDeny];
    for (const tool of face.known) {
      if (deniedByList(baseDeny, tool, face.groupOf.get(tool))) denied.add(tool);
    }
    for (const [group, tools] of face.groups) {
      if (activated.has(group)) continue;
      for (const tool of tools) denied.add(tool);
    }
    for (const tool of denied) {
      if (isProtectedTool(tool)) denied.delete(tool);
    }
    if (gate?.allow === undefined && denied.size === 0) return;
    const known = new Set(face.known);
    const allow =
      gate?.allow === undefined
        ? undefined
        : [...gate.allow, ...[...known].filter((tool) => isProtectedTool(tool))].filter((tool) =>
            known.has(tool),
          );
    const denyList = [...denied].filter((tool) => known.has(tool));
    face.disposeRestriction = this.installRestriction(scope, allow, denyList);
  }

  // `tools.restrict` 只认**全局**工具名；名单里出现 agent 自己注册的名字时降级成"只按全局视图里有的名字"再试。
  private installRestriction(
    scope: AgentScope,
    allow: readonly string[] | undefined,
    deny: readonly string[],
  ): (() => void) | undefined {
    const attempt = (
      nextAllow: readonly string[] | undefined,
      nextDeny: readonly string[],
    ): (() => void) | undefined => {
      if (nextAllow === undefined && nextDeny.length === 0) return undefined;
      try {
        return scope.tools.restrict({
          ...(nextAllow === undefined ? {} : { allow: [...nextAllow] }),
          ...(nextDeny.length === 0 ? {} : { deny: [...nextDeny] }),
        });
      } catch {
        // 收窄是增强，不该让整行装配失败；降级到下一档再试。
        return undefined;
      }
    };
    const first = attempt(allow, deny);
    if (first !== undefined || (allow === undefined && deny.length === 0)) return first;
    const global = new Set(this.registrations.getAll().map((tool) => tool.name));
    return attempt(
      allow === undefined ? undefined : allow.filter((name) => global.has(name)),
      deny.filter((name) => global.has(name)),
    );
  }

  // 官方几条注入面按这份定义过一遍本步的消息表：`undefined` = 一条都不动。
  private suppress(messages: readonly UserMessage[], applied: Applied): UserMessage[] | undefined {
    let changed = false;
    const kept: UserMessage[] = [];
    for (const message of messages) {
      const kind = sourceKindOf(message.source);
      if (kind === "agent-instructions") {
        if (applied.definition.instructions) kept.push(message);
        else changed = true;
        continue;
      }
      if (kind === "skill-catalog") {
        if (!applied.definition.skills) {
          changed = true;
          continue;
        }
        const narrow =
          applied.skillGate === undefined
            ? undefined
            : narrowCatalog(message, applied.skillGate, (line) =>
                this.row?.logger.warn(`session-mode: ${line}`),
              );
        if (narrow === undefined) kept.push(message);
        else {
          changed = true;
          kept.push(narrow);
        }
        continue;
      }
      if (kind === "time-context") {
        if (applied.definition.runtimeContext) kept.push(message);
        else changed = true;
        continue;
      }
      kept.push(message);
    }
    return changed ? kept : undefined;
  }
}
