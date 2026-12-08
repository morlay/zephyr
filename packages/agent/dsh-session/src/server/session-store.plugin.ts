// 上游 `SessionStore` 的**实现类**（cordis Service）：装配面要自己 `new` 它时从这里取。
//
// 它住在 `@deepseek-ai/dsh-session-store`（`@deepseek-ai/dsh-session` 只是定义包，自己写着「provides no service」）。
// 契约面已经有同键端口 `Sessions`（`@Injectable()` 抽象类），所以这里带 `Plugin` 后缀。
export { default as SessionStorePlugin } from "@deepseek-ai/dsh-session-store";
