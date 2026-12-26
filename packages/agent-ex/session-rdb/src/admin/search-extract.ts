// 事件 → 可检索语义字段的抽取口径。
//
// 与上游 `session-search-sqlite` 的 extract 同一份：只有 `user/message`（用户发的，不是 harness 注入的上下文）、
// `assistant/message`（text → response、reasoning → thinking）、`tool/call`（名字 + 参数）、
// `tool/result`（结果文本与错误的码 / 原因）贡献文本。
//
// 标题不在这里：`session/title` 的**最新一条**才是该会话的当前标题（上游索引里也是这份进 titles 表），
// 由 `search.ts` 单独按「最后一条 session/title 事件」取。
//
// 本实现不设字段开关、不截断长文本（`capabilities().indexedFields` 报的就是这六个字段）。
import { recordView } from "../data/record.ts";
import { cleanText } from "./search-text.ts";

/** 可检索的语义字段（与契约 `SessionSearchField` 同一组取值；`search.ts` 里有类型门盯着）。 */
export type SearchField =
  | "title"
  | "prompt"
  | "response"
  | "thinking"
  | "tool-call"
  | "tool-result";

/** 一条事件抽出的一段可检索文本。 */
export interface ExtractedField {
  readonly field: SearchField;
  readonly text: string;
}

/** 内容块里某一种类型的非空文本（`text` 或 `reasoning`）。 */
function textBlocks(content: unknown, kind: string): string[] {
  if (!Array.isArray(content)) return [];
  const parts: string[] = [];
  for (const block of content) {
    const record = recordView(block);
    if (record?.["type"] !== kind) continue;
    const text = record["text"];
    if (typeof text === "string" && text.trim() !== "") parts.push(text.trim());
  }
  return parts;
}

/** 归一化后非空才收（什么都不剩的字段不进检索面）。 */
function stored(field: SearchField, raw: string): ExtractedField[] {
  const text = cleanText(raw);
  return text === "" ? [] : [{ field, text }];
}

/**
 * 抽出一条事件里的可检索文本。
 * @param type - 事件的 `type` 判别子。
 * @param data - 事件的 `data` 载荷（盘上 JSON 解出来的形状）。
 * @returns 非空的字段文本，按字段顺序；这条事件不贡献文本时是空数组。
 */
export function extractEventFields(type: string, data: unknown): ExtractedField[] {
  const record = recordView(data);
  if (record === undefined) return [];
  switch (type) {
    case "user/message": {
      // 只认用户发的那一条：harness 注入的上下文（`source.kind` 不是 `user`）不算用户的提问。
      const source = recordView(record["source"]);
      if (source?.["kind"] !== "user") return [];
      return stored("prompt", textBlocks(record["content"], "text").join("\n"));
    }
    case "assistant/message": {
      const message = recordView(record["message"]);
      const content = message?.["content"];
      return [
        ...stored("response", textBlocks(content, "text").join("\n")),
        ...stored("thinking", textBlocks(content, "reasoning").join("\n")),
      ];
    }
    case "tool/call": {
      const name = typeof record["name"] === "string" ? record["name"].trim() : "";
      const args = typeof record["arguments"] === "string" ? record["arguments"].trim() : "";
      return stored("tool-call", [name, args].filter(Boolean).join("\n"));
    }
    case "tool/result": {
      const message = recordView(record["message"]);
      const parts = textBlocks(message?.["content"], "text");
      const error = recordView(record["error"]);
      if (error !== undefined) {
        for (const value of [error["code"], error["reason"]]) {
          if (typeof value === "string" && value.trim() !== "") parts.push(value.trim());
        }
      }
      return stored("tool-result", parts.join("\n"));
    }
    default:
      return [];
  }
}
