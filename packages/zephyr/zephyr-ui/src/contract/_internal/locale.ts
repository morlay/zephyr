// 契约归属：本仓自造 —— 上游的字典命名空间靠 `declare module` 合并、`t` 的键域是 `string`；
// 这里用字典类做令牌（与位置类同一条模型）：`@LocaleNamespace({ ns })` 声明命名空间，`LocaleRegistrar` 代理上游 `locale`。
import type { CommonKeyOf } from "@deepseek-ai/dsh-client-ui-slots/client";
import { Injectable, serviceNameOf } from "@morlay/zephyr";
import { propertyOf } from "./shape.ts";

/** 字典数据（locale → 键 → 文案）。 */
export type LocaleDictData = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** 一个字典命名空间的声明。 */
export interface LocaleMeta {
  /** 命名空间名（与上游 `LocaleNamespaceMap` 的键一致）。 */
  readonly ns: string;
  /** 字典数据（上游 `locale.register(ns, <dicts>)` 的那份）：注册时缺省用它。 */
  readonly locales?: LocaleDictData | undefined;
}

/** 字典命名空间声明的元数据键。 */
export const kLocaleMeta = Symbol.for("zephyr.locale-meta");

/** 一个字典命名空间（键域由生成物写在泛型实参上：`extends LocaleDictionary<\"failed\" | \"back\">`）。 */
export abstract class LocaleDictionary<Keys extends string = string> {
  declare readonly keys: Keys;

  /**
   * 把字典键翻成当前语言的文案（装配提供的字典实例实现；行里 `inject(字典类).t` 或 `this.dictionary.t`）。
   *
   * 方法形态（不是属性）：方法参数双变，`LocaleDictionary<"a" | "b">` 才能赋给 `LocaleDictionary<string>`
   * （类令牌约束与装配覆盖检查按这个看）；生成物里的字典类因此可以是具体类。
   * @param _key - 字典键（含共享 `common` 词表）。
   * @param _params - 模板参数。
   * @returns 当前语言的文案。
   */
  t(_key: Keys | CommonKeyOf, _params?: Record<string, unknown>): string {
    throw new Error(`[locale] ${this.constructor.name}.t 未由装配提供`);
  }
}

/** 任意字典类（无参构造：生成物里的字典类与 abstract 子类都满足）。 */
export type LocaleDictionaryClass = abstract new () => LocaleDictionary;

/** 从字典类取键域。 */
export type LocaleKeysOfDictionary<D extends LocaleDictionaryClass> =
  D extends abstract new () => LocaleDictionary<infer Keys> ? Keys : string;

/**
 * 一个字典类的 `t`（键域是它的键 + 共享 `common` 词表）。
 *
 * `CommonKeyOf` 来自上游：查找链在本命名空间未命中后查 `common`，所以上游组件的 `t` 座位接受它；
 * 不加这一项，我们的 `t` 就不能交给上游组件（参数逆变：上游 `t` 期望能接受 `common` 键）。
 */
export type TranslateOfDictionary<D extends LocaleDictionaryClass> = (
  key: LocaleKeysOfDictionary<D> | CommonKeyOf,
  params?: Record<string, unknown>,
) => string;

/** 一个字典类的字典对象（locale → 键 → 文案）。 */
export type LocaleDictsOfDictionary<D extends LocaleDictionaryClass> = Partial<
  Record<string, Partial<Record<LocaleKeysOfDictionary<D>, string>>>
>;

/**
 * 声明「这个类是一个字典命名空间」。
 * @param meta - 命名空间名。
 * @returns 类装饰器。
 */
export function LocaleNamespace(meta: LocaleMeta): (target: LocaleDictionaryClass) => void {
  return (target) => {
    Reflect.set(target, kLocaleMeta, meta);
    // 字典类同时是**令牌**（`inject(字典类)` 得字典实例）；名字用派生名。
    const rawName = propertyOf(target, "name");
    const className = typeof rawName === "string" ? rawName : "";
    Reflect.set(target, Symbol.for("morlay.zephyr.token-meta"), {
      token: target,
      name: serviceNameOf(className),
      label: className,
      multi: false,
    });
  };
}

/**
 * 值是不是一份字典数据（locale → 键 → 文案）。
 * @param value - 反射读到的值。
 * @returns 是则为 true。
 */
function isLocaleDictData(value: unknown): value is LocaleDictData {
  if (typeof value !== "object" || value === null) return false;
  return Object.values(value).every(
    (dict) =>
      typeof dict === "object" &&
      dict !== null &&
      Object.values(dict).every((text) => typeof text === "string"),
  );
}

/**
 * 读字典类上的命名空间声明。
 * @param target - 字典类。
 * @returns 声明，或 `undefined`（没标 `@LocaleNamespace`）。
 */
export function localeNamespaceOf(target: LocaleDictionaryClass): LocaleMeta | undefined {
  const found: unknown = Reflect.get(target, kLocaleMeta);
  if (typeof found !== "object" || found === null) return undefined;
  const ns: unknown = Reflect.get(found, "ns");
  if (typeof ns !== "string") return undefined;
  const locales: unknown = Reflect.get(found, "locales");
  return { ns, ...(isLocaleDictData(locales) ? { locales } : {}) };
}

/**
 * 字典令牌的装配工厂（`provide` 清单里配给字典类）：`inject(字典类)` 拿到它的 `t`。
 *
 * 懒解析 `ctx.get("locale")`：装配期（构造时）上游 locale 行还没 mount，首次调用时它已就绪。
 * @param dictionary - 字典类。
 * @returns 装配用的 `useFactory`。
 */
export function dictionaryTranslateOf<D extends LocaleDictionaryClass>(
  dictionary: D,
): (ctx: unknown) => unknown {
  const meta = localeNamespaceOf(dictionary);
  if (meta === undefined)
    throw new TypeError(`[locale] ${dictionary.name} 没有 @LocaleNamespace 声明`);
  return (ctx: unknown) => ({
    t: (key: LocaleKeysOfDictionary<D> | CommonKeyOf, params?: Record<string, unknown>) => {
      if (typeof ctx !== "object" || ctx === null)
        throw new TypeError("[locale] 装配 ctx 不是对象（字典令牌的工厂要它来读 locale 服务）");
      const get = propertyOf(ctx, "get");
      if (typeof get !== "function") throw new TypeError("[locale] 装配 ctx 上没有 get");
      const locale: unknown = Reflect.apply(get, ctx, ["locale", false]);
      const bind = propertyOf(locale, "bind");
      if (typeof bind !== "function")
        throw new TypeError("[locale] locale 服务还没就绪（缺 bind）");
      const bound: unknown = Reflect.apply(bind, locale, [meta.ns]);
      if (typeof bound !== "function") throw new TypeError("[locale] locale.bind 没返回函数");
      const text: unknown = Reflect.apply(bound, undefined, [key, params]);
      return typeof text === "string" ? text : String(text);
    },
  });
}

/**
 * 字典注册面：实现是**代理层**（翻成上游 `locale.register` / `locale.bind`）。
 *
 * 业务只认字典类（键域由生成物给）；命名空间名只在代理层取一次。
 */
@Injectable()
export abstract class LocaleRegistrar {
  /**
   * 注册一份字典（命名空间与缺省数据来自字典类）。
   * @param dictionary - 字典类。
   * @param dicts - locale → 键 → 文案；缺省用字典类元数据里的 `locales`。
   * @returns 撤销函数。
   */
  abstract register<D extends LocaleDictionaryClass>(
    dictionary: D,
    dicts?: LocaleDictsOfDictionary<D>,
  ): () => void;

  /**
   * 取一个字典类的翻译函数（键域收窄到它的键）。
   * @param dictionary - 字典类。
   * @returns `t(key, params)`。
   */
  abstract bind<D extends LocaleDictionaryClass>(dictionary: D): TranslateOfDictionary<D>;
}
