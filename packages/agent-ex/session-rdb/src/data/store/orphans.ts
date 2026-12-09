// 回收/物化的前置断言：**父的桥接行缺失就拒绝**（那才是前缀真的读不出来）。
//
// 语义背景（`.agents/designs/20261209-会话日志、派生与继承.md` 的「删除：只删会话行，关联表留给整理」）：
// 删除只删会话行，**桥接行与继承行都留着**——所以「父会话行不存在、父的桥接行还在」是**允许的中间态**，
// 子会话照常读得出前缀。真正坏了的是「连父的桥接行都没了」：那时继承行指的前缀读不出来，
// 物化会产出空前缀（静默丢数据）、回收会把子会话还要用的事件行当孤儿删掉——两种都必须 fail loud。
//
// 两处调用：整理里的 `materialize` 步之前、`collectOrphans` 之前（防御绕过整理的路径）。
import { E, type Database } from "@morlay/zephyr-rdb";
import { sessionEvents, sessionInheritance } from "../entities/index.ts";

/**
 * 悬空的继承行（父的桥接行已经一行都没有）。
 * @param rdb - 执行面。
 * @returns `子<-父` 形式的清单（空数组表示没有悬空继承）。
 */
export async function danglingInheritanceChildren(rdb: Database): Promise<string[]> {
  const inheritance = sessionInheritance.table(rdb);
  const links = sessionEvents.table(rdb);
  const children: string[] = [];
  for await (const row of inheritance
    .select({ child: inheritance.f_session_id, parent: inheritance.f_parent_session_id })
    .where(
      E.not(
        E.exists(
          links
            .select({ one: links.f_sequence })
            .where(E.eq(links.f_session_id, inheritance.f_parent_session_id))
            .toFragment(),
        ),
      ),
    )) {
    children.push(row.child + "<-" + row.parent);
  }
  return children;
}

/**
 * 断言：没有悬空继承（父的桥接行都还在）。
 *
 * 错误信息给的是**下一步能做什么**：这条断言目前没有自动修复出口（见
 * `debts/20261209-悬空继承没有修复出口.md`），用户看到红之后必须知道怎么自救。
 * @param rdb - 执行面（事务里也行）。
 * @param stage - 断言所在的步骤名（进错误信息，便于定位是物化还是回收咬的）。
 * @throws 存在悬空继承时抛错（错误里列出子会话、父，以及两条可行的自救路径）。
 */
export async function assertNoDanglingInheritance(
  rdb: Database,
  stage: "materialize" | "collect",
): Promise<void> {
  const dangling = await danglingInheritanceChildren(rdb);
  if (dangling.length === 0) return;
  throw new Error(
    "session-rdb: 拒绝" +
      (stage === "materialize" ? "物化" : "回收") +
      "——有 " +
      String(dangling.length) +
      " 条继承行的父桥接行已缺失（" +
      dangling.slice(0, 10).join(", ") +
      "）：这些子会话的前缀已经读不出来，继续下去只会静默丢数据。下一步：① 删掉这些会话的继承行" +
      "（DELETE FROM t_session_inheritance WHERE f_session_id IN (…))，它们会以现存的前缀继续可读；" +
      "② 或者把这些会话当新会话重新导入。详见 debts/20261209-悬空继承没有修复出口.md",
  );
}
