// 模型面的异步提问工具：沿用 `ask_user_question` 名字（原装 `ToolAskUser` 由装配 `without` 剔掉），
// 执行时**立即返回** `{ pending: true, callId, message }`，不等用户（不调上游 `askTimed`：它会派发
// `user-questions/request` 弹层 waterfall 并等 / 被 claim）。
//
// schema 带一个 `timeout` 参数位：上游 `userQuestions` 投影只认「`ask_user_question` + 参数里有 `timeout`
// 键」判 timed（`TIMED_WAIT_PARAMETER`），复用投影与 `answer` 就要带上它——当前不启用。
//
// 两件工具各是一行（`@Tool({…})` 一次声明一件）：两行都 `@AgentScoped()`，注册落在这个 agent 自己的
// 工具层（框架层按行的 scope 绑定 `inject(Tools)`），第二个会话再装同一行不撞名。执行体是行实例的方法，
// 通知中心服务是注入字段——不在 `execute` 里手取服务。
import { inject, Injectable } from "@morlay/zephyr";
import { Tool } from "@morlay/dsh-agent";
import {
  AgentScoped,
  ToolCallId,
  type ParameterPropertySpec,
  type ToolRunContext,
} from "@morlay/dsh-agent/contract";
import {
  NotificationId,
  Notifications,
  type NotificationQuestion,
} from "@morlay/notifications/contract";

/** 模型看到的 pending 文案：告诉它问题已发出、不要等、回答会回来、别当许可。 */
const PENDING_NOTICE =
  "The questions were delivered to the user's notification center and stay answerable there. " +
  "This is pending, not a skipped answer: continue useful independent work, do not ask them again, " +
  "and do not treat this as permission. The user's answer will arrive as a user message in this session; " +
  "if the user sends a new message first, the questions count as skipped.";

const QUESTIONS_PARAMETER = {
  type: "array",
  required: true,
  description:
    "Questions to ask the user (one or more). The user answers them later in the notification center.",
  items: {
    type: "object",
    additionalProperties: true,
    properties: {
      id: {
        type: "string",
        required: true,
        description: "Stable id for this question; echoed in the answer.",
      },
      question: {
        type: "string",
        required: true,
        description: "The specific question to ask the user.",
      },
      header: {
        type: "string",
        description: "Optional short heading for the question, such as 'Confirm' or 'Choose Mode'.",
      },
      options: {
        type: "array",
        description:
          "Optional choices to show the user. If you recommend one, put it first and append '(Recommended)' to that label.",
        items: {
          type: "object",
          additionalProperties: true,
          properties: {
            label: {
              type: "string",
              required: true,
              description: "Short user-facing option label.",
            },
            description: {
              type: "string",
              description: "One sentence explaining the tradeoff or impact.",
            },
          },
        },
      },
      multi_select: {
        type: "boolean",
        description: "Whether the user may select more than one option. Defaults to false.",
      },
    },
  },
} satisfies ParameterPropertySpec;

/** 一道问题的入参（模型给的原始值，校验前）。 */
type QuestionArg = {
  readonly id: string;
  readonly question: string;
  readonly header?: string;
  readonly options?: readonly { readonly label: string; readonly description?: string }[];
  readonly multi_select?: boolean;
};

/** `ask_user_question` 的参数类型（与 `parameters` 声明对齐）。 */
type AskUserArgs = {
  readonly questions: readonly QuestionArg[];
  readonly timeout?: number;
};

/** `close_user_questions` 的参数类型（与 `parameters` 声明对齐）。 */
type CloseUserQuestionsArgs = {
  readonly ids: readonly string[];
};

/**
 * 把工具参数转成通知词汇（校验前先转，校验只看通知词汇）。
 * @param args - 模型给的参数。
 * @returns 通知词汇的问题批。
 */
function questionsOf(args: readonly QuestionArg[]): NotificationQuestion[] {
  return args.map((question) => ({
    id: question.id,
    question: question.question,
    ...(question.header === undefined ? {} : { header: question.header }),
    ...(question.options === undefined
      ? {}
      : {
          options: question.options.map((option) => ({
            label: option.label,
            ...(option.description === undefined ? {} : { description: option.description }),
          })),
        }),
    ...(question.multi_select === undefined ? {} : { multiSelect: question.multi_select }),
  }));
}

/**
 * 校验：至少一题、题 id 在一次调用里唯一。
 * @param questions - 通知词汇的问题批。
 * @throws Error 一题都没有，或题 id 重名。
 */
function validateQuestions(questions: readonly NotificationQuestion[]): void {
  if (questions.length === 0) throw new Error("ask_user_question requires at least one question");
  const ids = new Set<string>();
  for (const question of questions) {
    if (ids.has(question.id)) {
      throw new Error(`question id ${JSON.stringify(question.id)} must be unique within this call`);
    }
    ids.add(question.id);
  }
}

/** `ask_user_question` 的贡献行：每个 agent 一份。 */
@AgentScoped()
@Tool({
  name: "ask_user_question",
  host: "independent",
  description:
    "Ask brief, direct, self-contained questions about missing information, preferences, or decisions. " +
    "Use user-facing terms; assume no knowledge of background work or internal names. " +
    "Questions are delivered asynchronously: this tool returns pending immediately and the user answers " +
    "later in the notification center. Continue useful independent work; the answer arrives as a user message. " +
    "Each question has a stable id; an empty selected with no custom means the user skipped that question.",
  parameters: {
    questions: QUESTIONS_PARAMETER,
    // 这个参数位是上游投影判 timed 的识别位（`TIMED_WAIT_PARAMETER`）：当前不启用。
    timeout: {
      type: "integer",
      description: "Reserved; the asynchronous tool does not wait. Omit it.",
    },
  },
  output: {
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        pending: {
          type: "boolean",
          enum: [true],
          required: true,
          description: "Always true: the questions are pending in the notification center.",
        },
        callId: {
          type: "string",
          required: true,
          description: "Id of this question request; the answer names it.",
        },
        message: {
          type: "string",
          required: true,
          description: "How to continue while the questions stay answerable.",
        },
      },
    },
    render: (_args, value) => [{ type: "text", text: JSON.stringify(value) }],
  },
})
@Injectable()
export class AskUserTool {
  private readonly notifications = inject(Notifications);

  /**
   * 登记一条待答通知并立即返回 pending（不等用户回答）。
   * @param args - 已校验的参数。
   * @param exec - 这次调用的身份、取消信号与所属 agent。
   * @returns pending 载荷（`callId` 是这条通知的身份）。
   */
  async execute(
    args: AskUserArgs,
    exec: ToolRunContext,
  ): Promise<{ readonly pending: true; readonly callId: ToolCallId; readonly message: string }> {
    const questions = questionsOf(args.questions);
    validateQuestions(questions);
    const agent = exec.agent;
    if (agent === undefined) throw new Error("ask_user_question requires a live agent");
    await this.notifications.record(agent.session.id, exec.callId, questions);
    return { pending: true, callId: exec.callId, message: PENDING_NOTICE };
  }
}

/** `close_user_questions` 的贡献行：每个 agent 一份。 */
@AgentScoped()
@Tool({
  name: "close_user_questions",
  host: "independent",
  description:
    "Close pending questions you asked earlier with ask_user_question (the request ids it returned). " +
    "Use it when the answers are no longer needed; the questions stop accepting answers.",
  parameters: {
    ids: {
      type: "array",
      required: true,
      description: "Question request ids (the callId values returned by ask_user_question).",
      items: { type: "string" },
    },
  },
  output: {
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        closed: {
          type: "array",
          required: true,
          description: "The ids that are closed (whether they were pending or already settled).",
          items: { type: "string" },
        },
      },
    },
    render: (_args, value) => [{ type: "text", text: JSON.stringify(value) }],
  },
})
@Injectable()
export class CloseUserQuestionsTool {
  private readonly notifications = inject(Notifications);

  /**
   * 关闭这些提问（模型撤回未答问题）。
   * @param args - 已校验的参数（问题批的 id 是模型给的裸字符串）。
   * @param exec - 这次调用的身份、取消信号与所属 agent。
   * @returns 被关掉的那些 id（原样回给模型）。
   */
  async execute(
    args: CloseUserQuestionsArgs,
    exec: ToolRunContext,
  ): Promise<{ readonly closed: string[] }> {
    const agent = exec.agent;
    if (agent === undefined) throw new Error("close_user_questions requires a live agent");
    const closed: ToolCallId[] = [];
    for (const raw of args.ids) {
      const id = ToolCallId(raw);
      // 提问条目的 `id` 值就是上游 `callId`（同一个字符串）：在这里铸成通知身份品牌。
      await this.notifications.close(NotificationId(raw));
      closed.push(id);
    }
    return { closed };
  }
}
