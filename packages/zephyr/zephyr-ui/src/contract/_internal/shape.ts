// 外部形状的**读口**：值来自反射（构造面、symbol 键）、上游 `object` 面或别的模块挂上来的元数据时，
// 一律经这里取值并校验——**不许在调用点 `as`**（`typescript/no-unsafe-type-assertion` 为 error）。
//
// 与 `@morlay/zephyr-app/contract` 的 shape 读口同形：UI 机制不再依赖 zephyr-app，所以这一份随机制走。

/** 值是不是可按 key 读的对象（`null` 与函数之外的对象；函数也带属性，这里一并算对象）。 */
export function isObjectLike(value: unknown): value is object {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}

/**
 * 读一个属性／symbol 键（继承链上的也算）。
 * @param holder - 任意值（不是对象时给 `undefined`）。
 * @param key - 属性名或 symbol 键。
 * @returns 读到的值，或 `undefined`。
 */
export function propertyOf(holder: unknown, key: PropertyKey): unknown {
  return isObjectLike(holder) ? Reflect.get(holder, key) : undefined;
}

/**
 * 沿原型链读一个 symbol / 字符串键，返回第一个**带这个键**的对象上的值。
 * @param start - 起点（一般是 `this.constructor` 或视图类）。
 * @param key - 元数据键。
 * @returns 读到的值，或 `undefined`。
 */
export function inheritedPropertyOf(start: unknown, key: PropertyKey): unknown {
  let current: unknown = start;
  while (isObjectLike(current)) {
    if (key in current) return Reflect.get(current, key);
    current = Object.getPrototypeOf(current);
  }
  return undefined;
}

/**
 * 一个类（或任何按类用的值）的名字。
 * @param value - 类或任意值。
 * @returns 类名，或空串。
 */
export function classNameOf(value: unknown): string {
  const name = propertyOf(value, "name");
  return typeof name === "string" ? name : "";
}

/**
 * 一个实例的**构造面**的名字（`instance.constructor.name`）。
 * @param instance - 任意实例。
 * @returns 构造面的类名，或空串。
 */
export function constructorNameOf(instance: unknown): string {
  return classNameOf(propertyOf(instance, "constructor"));
}

/**
 * 把 unknown 收成 `Record<string, unknown>`（读外部形状的**唯一**口）。
 * @param value - 任意值。
 * @returns 是不是可按 key 读的对象。
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * 取一个 `Record<string, unknown>`；不是就抛（带调用方给的信息）。
 * @param value - 任意值。
 * @param what - 出错文案里的"这是什么"。
 * @returns 同一个对象，收成 record。
 * @throws 值不是对象。
 */
export function recordOf(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) throw new TypeError(`${what} 不是对象（拿到 ${typeof value}）`);
  return value;
}

/**
 * 一个值上的函数面：先判 `typeof === "function"`，再包成带类型的调用口。
 * @param holder - 函数所在的对象（调用时的 `this`）。
 * @param key - 属性名。
 * @returns 调用口；该属性不是函数时 `undefined`。
 */
export function callableOf(
  holder: unknown,
  key: PropertyKey,
): ((...args: readonly unknown[]) => unknown) | undefined {
  const target = propertyOf(holder, key);
  if (typeof target !== "function") return undefined;
  return (...args: readonly unknown[]): unknown => Reflect.apply(target, holder, args);
}

/**
 * 一个错误值的可读文案（`Error` 取 `message`，其余 `String(...)`）。
 * @param value - 任意值。
 * @returns 文案。
 */
export function messageOf(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}
