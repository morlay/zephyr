// 「推荐」选项后缀的解析：模型给的选项名可能带 `(推荐)` / `(recommended)` 后缀。
// 显示时去掉后缀并给一个推荐徽标，提交的值也是去掉后缀的那一个——与上游 `ui-user-questions`
// 的 `parseRecommendedLabel` 同一口径（两个页面给同一道题的提交值才一致）。纯函数，不碰 DOM。

// 后缀：半角 / 全角括号包住「推荐」或 `recommended`（大小写不敏感），允许前后空白。
const RECOMMENDED_SUFFIX = /\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/iu;

/** 解析之后的选项名与推荐标记。 */
export interface RecommendedLabel {
  /** 去掉后缀的选项名（也是提交出去的值）。 */
  readonly label: string;
  /** 选项标没标推荐。 */
  readonly recommended: boolean;
}

/**
 * 解析一个选项名：去推荐后缀，并说出它标没标推荐。
 * @param label - 原始选项名。
 * @returns 去掉后缀的选项名与推荐标记。
 */
export function recommendedLabelOf(label: string): RecommendedLabel {
  return RECOMMENDED_SUFFIX.test(label)
    ? { label: label.replace(RECOMMENDED_SUFFIX, ""), recommended: true }
    : { label, recommended: false };
}
