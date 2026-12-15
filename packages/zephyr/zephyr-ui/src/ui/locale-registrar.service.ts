// 新字典机制的**代理层**：业务只认字典类（生成物），这里翻成上游 `locale` 服务的 `register` / `bind`。
//
// 上游 `LocaleClient` 仍是运行期宿主（dsh 形态的 locale 行提供它）；字典类的键域只是本仓这一侧的类型安全面。
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { localeDictionaries } from "./locales/index.ts";
import {
  LocaleClient,
  LocaleRegistrar,
  localeNamespaceOf,
  type LocaleDictionaryClass,
  type LocaleDictsOfDictionary,
  type TranslateOfDictionary,
} from "@morlay/zephyr-ui/contract";

/** 上游 `locale` 服务的擦除面（命名空间是运行期字符串）。 */
interface LocaleRuntimeFace {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void;
  bind(ns: string): (key: string, params?: Record<string, unknown>) => string;
}

/**
 * 字典类 → 命名空间名（代理层唯一的取名点）。
 * @param dictionary - 字典类。
 * @returns 命名空间名。
 */
function nsOf(dictionary: LocaleDictionaryClass): string {
  const meta = localeNamespaceOf(dictionary);
  if (meta === undefined)
    throw new TypeError(`[locale] ${dictionary.name} 没有 @LocaleNamespace 声明`);
  return meta.ns;
}

/**
 * `LocaleRegistrar` 的实现：把字典类的注册 / 绑定翻成上游 `locale` 服务。
 */
@Injectable()
export class LocaleRegistrarDefault extends LocaleRegistrar implements OnInit {
  private readonly locale: LocaleRuntimeFace = inject(LocaleClient);

  /**
   * 自动注册本包生成物里的全部字典类（`src/ui/locales` 的清单；数据在 `@LocaleNamespace({ locales })` 上）。
   * @param ctx - 行 ctx。
   */
  onInit(ctx: Context): void {
    for (const dictionary of localeDictionaries)
      ctx.effect(() => this.register(dictionary), `locale: ${dictionary.name}`);
  }

  override register<D extends LocaleDictionaryClass>(
    dictionary: D,
    dicts?: LocaleDictsOfDictionary<D>,
  ): () => void {
    // 字典数据的来源：显式传的字典 > 字典类元数据里的 `locales`（生成物写在装饰器上）。
    const meta = localeNamespaceOf(dictionary);
    if (meta === undefined)
      throw new TypeError(`[locale] ${dictionary.name} 没有 @LocaleNamespace 声明`);
    // 把 `Partial` 的字典对象摊平成普通表（上游收 `Record<locale, LocaleDict>`）。
    const plain: Record<string, Record<string, string>> = {};
    for (const source of [dicts, meta.locales]) {
      if (source === undefined) continue;
      for (const [localeId, dict] of Object.entries(source)) {
        if (dict === undefined) continue;
        const flat: Record<string, string> = {};
        for (const [key, text] of Object.entries(dict)) {
          if (typeof text === "string") flat[key] = text;
        }
        plain[localeId] = flat;
      }
      break;
    }
    return this.locale.register(meta.ns, plain);
  }

  override bind<D extends LocaleDictionaryClass>(dictionary: D): TranslateOfDictionary<D> {
    const t = this.locale.bind(nsOf(dictionary));
    return (key, params) => t(key, params);
  }
}
