// 审计报告骨架：`✓` / `✗` / `·` 行的格式、明细缩进与「判据没跑起来不算通过」都只在这里。
// 汇总器（`summarize.ts`）与全仓判据（`global-checks.ts`）经同一个 `AuditReporter` 打印与计数，
// 内核（`kernel.ts`）只决定顺序与最终退出码。

/** 报告的去处（默认 console；内核与用例可注入）。 */
export interface AuditOutput {
  readonly log: (line: string) => void;
  readonly error: (line: string) => void;
}

/** 默认输出：stdout → console.log，stderr → console.error。 */
export const CONSOLE_AUDIT_OUTPUT: AuditOutput = {
  log: (line) => console.log(line),
  error: (line) => console.error(line),
};

/** 明细最多打这么多行（多的截掉，避免一条判据淹掉整份报告）。 */
const DETAIL_LIMIT = 40;

/**
 * 一条全仓判据的结果：判到的输入数量、标题行与违规明细。
 * `scanned === 0` 即「判据没跑起来」——不能当通过。
 */
export interface AuditCheck {
  /** 判据名（空输入失败文案用）。 */
  readonly name: string;
  /** 通过时的标题（`✓ ` 之后那段，含括号与计数）。 */
  readonly heading: string;
  /** 违规时的标题（`✗ ` 之后那段）；缺省与 `heading` 相同。 */
  readonly failHeading?: string;
  /** 判到的输入数量；`0` = 判据没跑起来；`undefined` = 这条判据没有空输入判定。 */
  readonly scanned: number | undefined;
  /** `scanned === 0` 时说明没扫到什么（「一个文件都没判到」）。 */
  readonly emptyReason?: string;
  /** 违规明细（每条一块；多行块逐行缩进四格）。 */
  readonly details: readonly string[];
  /** 明细之前的原样行（如文档判据的规则表）。 */
  readonly extraBefore?: readonly string[];
  /** 明细之后的原样行（如过期基线的提醒，已带缩进）。 */
  readonly extraAfter?: readonly string[];
  /** 判定是否通过；缺省按 `details.length === 0`。 */
  readonly passed?: boolean;
}

/** 一次审计输出的报告器（`failed` 计数与退出码判定都读它）。 */
export interface AuditReporter {
  readonly output: AuditOutput;
  /** 失败处数：汇总器判据的违规处数、空扫描与全仓判据每条记 1。 */
  readonly failed: number;
  log(line: string): void;
  error(line: string): void;
  /** 记失败（`finding` 按处数累加；其它判据按 1 计）。 */
  fail(count?: number): void;
  /** 汇总器的 `✓ / ✗` 判据行（违规明细缩进四格）。 */
  finding(
    label: string,
    bad: readonly string[],
    options?: { readonly hint?: string; readonly total?: number },
  ): void;
  /** 信息行（`·`）：不计失败、不计退出码。 */
  notable(label: string, lines: readonly string[]): void;
  /** 全仓判据的骨架：空输入即失败；`✓` / `✗` 标题行；明细缩进四格。 */
  check(check: AuditCheck): void;
}

/** 一块明细文本 → 每行前加四格的打印行。 */
function indentBlock(text: string): string[] {
  return text.split("\n").map((line) => "    " + line);
}

/**
 * 造一个报告器：输出口可注入（缺省 console），失败计数与报告骨架都收在这里。
 * @param output - 输出口（缺省 `console.log` / `console.error`）。
 * @returns 报告器。
 */
export function createAuditReporter(output: Partial<AuditOutput> = {}): AuditReporter {
  const log = output.log ?? CONSOLE_AUDIT_OUTPUT.log;
  const error = output.error ?? CONSOLE_AUDIT_OUTPUT.error;
  let failed = 0;
  return {
    output: { log, error },
    get failed() {
      return failed;
    },
    log,
    error,
    fail(count = 1) {
      failed += count;
    },
    finding(label, bad, options = {}) {
      if (bad.length === 0) {
        log("✓ " + label);
        return;
      }
      failed += bad.length;
      log("✗ " + label + "：" + String(options.total ?? bad.length) + " 处" + (options.hint ?? ""));
      for (const line of bad.slice(0, DETAIL_LIMIT)) log("    " + line);
    },
    notable(label, lines) {
      if (lines.length === 0) return;
      log("· " + label + "：" + String(lines.length) + " 处");
      for (const line of lines.slice(0, DETAIL_LIMIT)) log("    " + line);
    },
    check(check) {
      if (check.scanned === 0) {
        failed += 1;
        error(
          "✗ " +
            check.name +
            "：" +
            (check.emptyReason ?? "一个都没扫到") +
            "（判据没跑起来，别当通过）",
        );
        return;
      }
      const passed = check.passed ?? check.details.length === 0;
      if (passed) {
        log("✓ " + check.heading);
      } else {
        failed += 1;
        log("✗ " + (check.failHeading ?? check.heading));
      }
      for (const line of check.extraBefore ?? []) log(line);
      if (!passed) {
        for (const block of check.details) for (const line of indentBlock(block)) log(line);
      }
      for (const line of check.extraAfter ?? []) log(line);
    },
  };
}
