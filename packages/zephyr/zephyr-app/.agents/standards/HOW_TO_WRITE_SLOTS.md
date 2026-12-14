# 槽贡献行：登记即回滚

面向往别人的注册表里写东西的行。写法总则见[装配：怎么写](../../../zephyr/.agents/standards/HOW_TO_WRITE.md)；槽与渲染面的机制见
[Slots 与上游渲染器的接缝契约](../designs/20261126-Slots与上游渲染器的接缝契约.md)。

## 必须经 `own()`

**凡是往别人的注册表里写，都必须经 `own()`。**

```ts
@Slot({ register: [{ at: "root", component: Panel }] })
export class PanelContribution extends SlotContribution {
  private readonly tabs = inject(SidebarRightTabs);

  override onInit(): void {
    super.onInit(); // 基类：应用 `@Slot` 声明，并把它自己接住
    this.own(this.tabs.register(guide())); // 别人注册表里的登记：同样 own 住
  }
}
```

- **为什么**：一行会**卸载后重挂**（`bootstrapApplication` 每行一个 fiber；per-agent 装配、开发期换树都走同一条路）。行自己 provide 的服务随 fiber 消失，
  **注册进别人注册表的东西不会**——不 own 就活过自己的 fiber，下一行再注册一次就抛 `already registered`。
- `own()` 收的是**撤销函数**（一般就是注册表 `register` 的返回值）；`onDispose` 时**逆序**跑（后登记的先撤），且只跑一次（重复 `onDispose` 幂等）。
  同一个 disposer 传两次**不去重**——调用方自己负责。
- **子类 override `onDispose` 必须 `super.onDispose()`**：不然基类 own 住的那批静默不回滚，症状还是 `already registered`。
- `@Slot` 声明里的贡献（`root` / `scope` / `register` / `registerFactory`）由基类自己 own，不用手写。
- **`locale` 面同样可撤销**：`installLocale` 返回撤销函数（`own()` 记账），所以同一行重挂不会再撞 boot-once；「第二条 locale 行」仍然抛（同一时刻只装一套字典）。

## 判据

`zephyr-app/src/ui/__tests__/slot-own.spec.dom.ts`：挂载后有、卸载后干净、`own()` 逆序且幂等。
