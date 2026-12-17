// `better-session` 的 REST 业务错误：HTTP 状态按语义分四档（400 / 404 / 409 / 422），
// 域码（`SessionStoreFailure` 一族）由构造参数带进来，落在统一错误体的 `errors[0].code` 上。
//
// 为什么分成四个类而不是一个带 `status` 参数：契约的 `errors` 声明读的是**类**（装配期按原型读状态码与描述，
// 不实例化），一个类只能是一个状态码——四档各一个类，文档面才与 wire 面一致。
import { StatusError } from "@morlay/zephyr-app/api";

/** 四档业务错误的共同实现：`failure` 是域码，`message` 给人看。 */
abstract class SessionWireFailure extends StatusError {
  constructor(
    readonly failure: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }

  // 装配期读原型 getter（不实例化）：原型上没有 `failure`，退回类名派生码（与基类同一口径）；
  // 实例上返回构造参数带进来的域码。
  override get code(): string {
    const failure = this.failure;
    return typeof failure === "string" && failure !== "" ? failure : derivedCodeOf(this);
  }
}

// 类名 → SCREAMING_SNAKE（`SessionBadRequest` → `SESSION_BAD_REQUEST`），与基类缺省码同一口径。
function derivedCodeOf(error: unknown): string {
  const constructor: unknown = Reflect.get(Object(error), "constructor");
  const name: string = typeof constructor === "function" ? Reflect.get(constructor, "name") : "";
  return name
    .replace(/([a-z0-9])([A-Z])/gu, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/gu, "$1_$2")
    .toUpperCase();
}

/** 请求参数或查询窗口不合法（400）。 */
export class SessionBadRequest extends SessionWireFailure {
  override get status(): number {
    return 400;
  }

  override get description(): string {
    return "请求参数或窗口不合法";
  }
}

/** 会话或资源不存在（404）。 */
export class SessionNotFound extends SessionWireFailure {
  override get status(): number {
    return 404;
  }

  override get description(): string {
    return "会话或资源不存在";
  }
}

/** 与当前状态冲突（409）：未归档 / 运行中 / seq 已被占用 / 前缀被借。 */
export class SessionConflict extends SessionWireFailure {
  override get status(): number {
    return 409;
  }

  override get description(): string {
    return "与当前状态冲突";
  }
}

/** 其余域失败（422）：坏包 / 取消 / 不可重放 / 库层不兼容。 */
export class SessionUnprocessable extends SessionWireFailure {
  override get status(): number {
    return 422;
  }

  override get description(): string {
    return "会话域失败";
  }
}
