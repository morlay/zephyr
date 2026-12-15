// **位置定义渲染**：把上游的位置事实写成可注入的位置类（一个上游包一份文件）。
//
// 产物只依赖两样：上游包（只 `import type` 它的 owner props）与框架层的插槽机制（`@morlay/zephyr-ui/contract`）。
// 不引任何本仓手写契约：位置定义不是契约面，它带运行期装饰器与组件 props 类型。
import type { LocaleNamespaceFact, OwnerDeclaration, SlotFact, SlotFactoryFact } from "./slots.ts";

/** 一份产物的输入。 */
export interface SlotDefinitionsInput {
  /** 上游包名。 */
  readonly upstream: string;
  /** 承载它的本仓包名。 */
  readonly owner: string;
  /** 本文件名（同承载包的子位置类同文件时不用 import）。 */
  readonly fileName?: string | undefined;
  /** 同承载包里本次生成的位置键 → 文件名（`children` 引类用；查不到 = 子位置在别的 owner 包，跳过）。 */
  readonly files?: ReadonlyMap<string, string> | undefined;
  /** 它声明的位置。 */
  readonly slots: readonly SlotFact[];
  /** 它声明的工厂位置（`SlotFactoryMap`）。 */
  readonly factories?: readonly SlotFactoryFact[] | undefined;
}

/**
 * owner props 的 import 说明符（出处由读阶段解析）。
 *
 * `/client` 转出它 → 写 `<包>/client`；没转出 → 按声明文件相对包根的路径写
 * （上游 `exports` 有 `./src/*` 通配）。跨包的 owner 用的是**那个包**的说明符。
 * @param declaration - owner 的出处。
 * @returns 说明符。
 */
function ownerSpecifierOf(declaration: OwnerDeclaration): string {
  return declaration.fromClient
    ? `${declaration.upstream}/client`
    : `${declaration.upstream}/${declaration.file}`;
}

/**
 * 位置的类名（`shell.overlay` → `ShellOverlaySlot`）。
 * @param key - 上游键。
 * @returns 类名。
 */
export function classNameOf(key: string): string {
  const parts = key.split(/[^\p{L}\p{N}]+/u).filter((part) => part !== "");
  return `${parts.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`).join("")}Slot`;
}

/**
 * 工厂位置的类名（`contextMenu.button` → `ContextMenuButtonFactory`）。
 * @param key - 工厂键。
 * @returns 类名。
 */
export function factoryClassNameOf(key: string): string {
  return classNameOf(key).replace(/Slot$/u, "Factory");
}

/**
 * 一个位置的 `@Slot` 元数据：键、基数、子位置表（键 → 位置类）。
 *
 * 子位置的类要同一个承载包才引得到（`files`）；跨包的边不写、在头注点名——
 * 框架层的位置（`sidebar` / `root`）的子位置大多属于上层包，引类会反向依赖上层。
 * @param slot - 位置事实。
 * @param children - 本文件写进元数据的子位置键（同承载包）。
 * @returns 装饰器文本（多行时自带换行）。
 */
function decoratorOf(slot: SlotFact, children: readonly string[]): string {
  const inline = slot.inline === true ? ["  inline: true,"] : [];
  const entries =
    slot.entries === undefined || slot.entries.length === 0
      ? []
      : [`  entries: [${slot.entries.map((entry) => JSON.stringify(entry)).join(", ")}],`];
  if (children.length === 0 && inline.length === 0 && entries.length === 0)
    return `@Slot({ key: "${slot.key}", kind: "${slot.kind}", scope: "${slot.scope}" })`;
  return [
    "@Slot({",
    `  key: "${slot.key}",`,
    `  kind: "${slot.kind}",`,
    `  scope: "${slot.scope}",`,
    ...inline,
    ...entries,
    ...(children.length === 0
      ? []
      : [
          "  children: {",
          ...children.map((child) => `    "${child}": ${classNameOf(child)},`),
          "  },",
        ]),
    "})",
  ].join("\n");
}

/**
 * 同一文件里的声明顺序：父的 `@Slot({ children })` 会引子类，类声明不提升——子类必须先声明。
 * 按「子 → 父」的深度优先序排（其余位置保持原顺序）；成环就抛错。
 * @param slots - 本文件的位置事实。
 * @returns 重排后的位置事实。
 */
function declarationOrderOf(slots: readonly SlotFact[]): SlotFact[] {
  const byKey = new Map(slots.map((slot) => [slot.key, slot]));
  const ordered: SlotFact[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (slot: SlotFact): void => {
    if (visited.has(slot.key)) return;
    if (visiting.has(slot.key)) throw new Error(`[slots] children 成环：${slot.key}`);
    visiting.add(slot.key);
    for (const child of slot.children ?? []) {
      const target = byKey.get(child);
      if (target !== undefined) visit(target);
    }
    visiting.delete(slot.key);
    visited.add(slot.key);
    ordered.push(slot);
  };
  for (const slot of slots) visit(slot);
  return ordered;
}

/**
 * 字典命名空间的类名（`contextMenu` → `ContextMenuDictionary`）。
 * @param ns - 命名空间。
 * @returns 类名。
 */
export function localeClassNameOf(ns: string): string {
  const parts = ns.split(/[^\p{L}\p{N}]+/u).filter((part) => part !== "");
  return `${parts.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`).join("")}Dictionary`;
}

/** 一份字典定义产物的输入。 */
export interface LocaleDefinitionsInput {
  /** 上游包名。 */
  readonly upstream: string;
  /** 它声明的字典命名空间。 */
  readonly locales: readonly LocaleNamespaceFact[];
}

/**
 * 渲染一个上游包的字典定义文件（`@LocaleNamespace({ ns })` 的字典类，键域是字面量 union 或具名类型）。
 * @param input - 上游包与字典事实。
 * @returns 源码文本。
 */
export function renderLocaleDefinitions(input: LocaleDefinitionsInput): string {
  const imports = new Map<string, Set<string>>();
  const valueImports = new Map<string, Set<string>>();
  const bodies: string[] = [];
  for (const locale of input.locales) {
    const className = localeClassNameOf(locale.ns);
    let keys: string;
    if (locale.keys !== undefined && locale.keys.length > 0) {
      keys = locale.keys.map((key) => JSON.stringify(key)).join(" | ");
    } else if (locale.typeRef !== undefined) {
      keys = locale.typeRef;
      if (locale.typeDeclaration !== undefined) {
        const specifier = ownerSpecifierOf(locale.typeDeclaration);
        const names = imports.get(specifier) ?? new Set<string>();
        names.add(locale.typeRef);
        imports.set(specifier, names);
      }
    } else {
      // 上游没有在 `LocaleNamespaceMap` 里声明键域（例如 ui-file-drag 只在 apply 里 `locale.register`）：
      // 字典类照生成，键域落 `string`（后续能从字典对象补出字面量键再收窄）。
      keys = "string";
    }
    // 字典数据（上游 `locale.register(ns, <dicts>)` 的表达式）写在装饰器上：字典类自己承载数据，
    // 注册时缺省读它（转换产物的贡献行只 `locale.register(字典类)`）。
    if (locale.dicts !== undefined) {
      for (const [ident, specifier] of Object.entries(locale.dicts.imports ?? {})) {
        if (specifier === "") continue;
        const names = valueImports.get(specifier) ?? new Set<string>();
        names.add(ident);
        valueImports.set(specifier, names);
      }
    }
    bodies.push(
      [
        `/** 字典命名空间 \`${locale.ns}\`。 */`,
        locale.dicts === undefined
          ? `@LocaleNamespace({ ns: "${locale.ns}" })`
          : `@LocaleNamespace({ ns: "${locale.ns}", locales: ${locale.dicts.expr} })`,
        keys === "string"
          ? `export class ${className} extends LocaleDictionary {}`
          : `export class ${className} extends LocaleDictionary<${keys}> {}`,
        "",
      ].join("\n"),
    );
  }
  const lines: string[] = [
    `// @generated by @local/contract-generator from ${input.upstream}`,
    "// do not edit —— 字典命名空间由上游 LocaleNamespaceMap 的声明投影而来，改它请改上游或扩批次",
    "",
    'import { LocaleDictionary, LocaleNamespace } from "@morlay/zephyr-ui/contract";',
  ];
  for (const [specifier, names] of [...imports].sort(([left], [right]) =>
    left.localeCompare(right),
  ))
    lines.push(`import type { ${[...names].sort().join(", ")} } from "${specifier}";`);
  for (const [specifier, names] of [...valueImports].sort(([left], [right]) =>
    left.localeCompare(right),
  ))
    lines.push(`import { ${[...names].sort().join(", ")} } from "${specifier}";`);
  lines.push("");
  lines.push(...bodies);
  return lines.join("\n");
}

/**
 * 渲染字典定义目录的 `index.ts`（barrel）。
 * @param files - 目录里的生成文件名（`*.locales.ts`）。
 * @returns 源码文本。
 */
export function renderLocaleIndex(
  files: readonly string[],
  dictionaries: readonly { readonly file: string; readonly className: string }[] = [],
): string {
  const lines = [
    "// @generated by @local/contract-generator",
    "// do not edit —— 字典定义的 barrel：按上游包分文件，改它请改上游或扩批次",
    "",
    ...[...files].sort().map((file) => `export * from "./${file}";`),
  ];
  if (dictionaries.length > 0) {
    lines.push("");
    for (const entry of [...dictionaries].sort((left, right) =>
      left.file.localeCompare(right.file),
    ))
      lines.push(`import { ${entry.className} } from "./${entry.file}";`);
    lines.push("");
    lines.push(
      "/** 本包生成的字典类清单：机制启动时按清单自动注册（字典数据在装饰器的 `locales` 上）。 */",
    );
    lines.push(
      `export const localeDictionaries = [${dictionaries
        .map((entry) => entry.className)
        .sort()
        .join(", ")}];`,
    );
  }
  return lines.join("\n");
}

/**
 * 条目身份的常量键（`context-menu` → `contextMenu`）。
 * @param value - 上游注册点的 id / key。
 * @returns 合法的对象键。
 */
function entryKeyOf(value: string): string {
  const parts = value.split(/[^A-Za-z0-9]+/u).filter((part) => part !== "");
  const name = parts
    .map((part, index) =>
      index === 0
        ? part.charAt(0).toLowerCase() + part.slice(1)
        : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join("");
  if (name === "") return "entry";
  return /^[0-9]/u.test(name) ? `e${name}` : name;
}

/**
 * 渲染一个上游包的位置定义文件。
 * @param input - 上游包、承载包与位置事实。
 * @returns 源码文本。
 */
export function renderSlotDefinitions(input: SlotDefinitionsInput): string {
  const used = new Map<string, string>();
  /** 说明符 → 它要取的 owner 类型名。 */
  const imports = new Map<string, Set<string>>();
  /** owner 退回 `object` 的位置键（找不到出处 / 不是可 import 的名字）；头注列出，不静默省略。 */
  const fallbacks: string[] = [];
  /** 跨承载包跳过或本批未生成的子位置；头注点名，不静默省略。 */
  const skippedChildren: string[] = [];
  /** 同承载包、别的文件里的子位置类：说明符 → 类名。 */
  const childImports = new Map<string, Set<string>>();
  const bodies: string[] = [];
  // **只引真用到的基类**：全是 session 位置的文件里，`SlotPosition` 就是一条 no-unused-vars。
  const bases = new Set<string>();
  const importType = (specifier: string, name: string): void => {
    const names = imports.get(specifier) ?? new Set<string>();
    names.add(name);
    imports.set(specifier, names);
  };
  for (const slot of declarationOrderOf(input.slots)) {
    const className = classNameOf(slot.key);
    const previous = used.get(className);
    if (previous !== undefined && previous !== slot.key)
      throw new Error(
        `[slots] ${input.upstream} 里 ${previous} 与 ${slot.key} 撞类名 ${className}`,
      );
    used.set(className, slot.key);
    bases.add("Slot");
    const declaration = slot.ownerDeclaration;
    let ownerType: string | undefined;
    if (slot.ownerInline !== undefined) {
      // 内联 owner：字面量原样写进泛型实参，里面引用的具名类型逐个按出处 import。
      ownerType = slot.ownerInline;
      for (const [name, refDeclaration] of Object.entries(slot.ownerInlineDeclarations ?? {})) {
        importType(ownerSpecifierOf(refDeclaration), name);
      }
    } else if (declaration === undefined || slot.ownerType === undefined) {
      // **只记「上游写了 owner 却拿不到」的**：本就没有 owner 的位置落 `object` 是正常的，不算退回。
      if (slot.ownerType !== undefined) fallbacks.push(slot.key);
    } else {
      ownerType = slot.ownerType;
      importType(ownerSpecifierOf(declaration), slot.ownerType);
    }
    const children: string[] = [];
    for (const child of slot.children ?? []) {
      const file = input.files?.get(child);
      if (file === undefined) {
        skippedChildren.push(`${slot.key} → ${child}`);
        continue;
      }
      children.push(child);
      if (file === input.fileName) continue;
      const specifier = "./" + file;
      const names = childImports.get(specifier) ?? new Set<string>();
      names.add(classNameOf(child));
      childImports.set(specifier, names);
    }
    const base = slot.scope === "root" ? "SlotPosition" : "ScopedSlotPosition";
    bases.add(base);
    // 条目身份同时进类型：位置类带 `Entries` 泛型（`@Seat` 的 entry 据此收窄）。
    const entries = slot.entries ?? [];
    if (entries.length > 0) importType("@morlay/zephyr-ui/contract", "GlobalSeats");
    const entriesParam =
      entries.length === 0
        ? ""
        : `, GlobalSeats, ${entries.map((entry) => JSON.stringify(entry)).join(" | ")}`;
    bodies.push(
      [
        `/** \`${slot.key}\`（${slot.kind} / ${slot.scope}）。 */`,
        decoratorOf(slot, children),
        `export abstract class ${className} extends ${base}<${ownerType ?? "object"}${entriesParam}> {}`,
        "",
      ].join("\n"),
    );
    if (entries.length > 0) {
      const usedKeys = new Set<string>();
      const pairs = entries.map((entry) => {
        let key = entryKeyOf(entry);
        while (usedKeys.has(key)) key = `${key}_`;
        usedKeys.add(key);
        return `  ${key}: ${JSON.stringify(entry)},`;
      });
      const constName = className.replace(/Slot$/u, "") + "Entries";
      bodies.push(
        [
          `/** \`${slot.key}\` 的条目身份（座位 / 工厂座位的 entry 用常量，不写裸 id）。 */`,
          `export const ${constName} = {`,
          ...pairs,
          "} as const;",
          "",
        ].join("\n"),
      );
    }
  }
  for (const factory of input.factories ?? []) {
    const className = factoryClassNameOf(factory.key);
    const previous = used.get(className);
    if (previous !== undefined && previous !== factory.key)
      throw new Error(
        `[slots] ${input.upstream} 里 ${previous} 与 ${factory.key} 撞类名 ${className}`,
      );
    used.set(className, factory.key);
    bases.add("SlotFactory");
    bases.add("SlotFactoryPosition");
    bodies.push(
      [
        `/** \`${factory.key}\`（factory / ${factory.scope}）。 */`,
        `@SlotFactory({ key: "${factory.key}", scope: "${factory.scope}" })`,
        `export abstract class ${className} extends SlotFactoryPosition {}`,
        "",
      ].join("\n"),
    );
  }
  const lines: string[] = [
    `// @generated by @local/contract-generator from ${input.upstream}`,
    "// do not edit —— 位置定义由上游 SlotMap / SlotFactoryMap 的声明投影而来，改它请改上游或扩批次",
  ];
  if (fallbacks.length > 0) lines.push(`// owner 找不到出处 → object：${fallbacks.join("、")}`);
  if (skippedChildren.length > 0)
    lines.push(
      `// children 跳过（子位置在别的 owner 包或本批未生成）：${skippedChildren.join("、")}`,
    );
  lines.push("");
  if (bases.size > 0)
    lines.push(`import { ${[...bases].sort().join(", ")} } from "@morlay/zephyr-ui/contract";`);
  for (const [specifier, names] of [...childImports].sort(([left], [right]) =>
    left.localeCompare(right),
  ))
    lines.push(`import { ${[...names].sort().join(", ")} } from "${specifier}";`);
  for (const [specifier, names] of [...imports].sort(([left], [right]) =>
    left.localeCompare(right),
  ))
    lines.push(`import type { ${[...names].sort().join(", ")} } from "${specifier}";`);
  lines.push("");
  lines.push(...bodies);
  return lines.join("\n");
}

/**
 * 渲染位置定义目录的 `index.ts`（barrel）：按上游包分文件，一条转出。
 * @param files - 目录里的生成文件名（`*.slots.ts`）。
 * @returns 源码文本。
 */
export function renderSlotIndex(files: readonly string[]): string {
  return [
    "// @generated by @local/contract-generator",
    "// do not edit —— 位置定义的 barrel：按上游包分文件，改它请改上游或扩批次",
    "",
    ...[...files].sort().map((file) => `export * from "./${file}";`),
  ].join("\n");
}
