// `JobsClient` 的组面就位：`job` 那一组没挂上时装配期就是统一错误面（`RemoteGroupNotReadyError`）。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  ClientConnectionDefault,
  provideClientConnection,
  provideClientRemote,
  provideClientRemoteGroups,
  RemoteGroupNotReadyError,
} from "@morlay/zephyr-app/ui";
import { JobsClient } from "../jobs-client.service.ts";

describe("JobsClient 的组面就位", { timeout: 15_000 }, () => {
  test("缺 JobEndpointClient 行：装配期抛 RemoteGroupNotReadyError（带 remote.job），不静默读到空面", async () => {
    const failure: unknown = await bootstrapApplication({
      providers: [
        ...provideClientConnection(
          configure(ClientConnectionDefault, { origin: "http://127.0.0.1:1" }),
        ),
        ...provideClientRemote(),
        ...provideClientRemoteGroups(),
        // 不装 `JobEndpointClient`：`remote.job` 那一组永远不就位。
        JobsClient,
      ],
      timeoutMs: 10_000,
    }).catch((error: unknown) => error);
    if (!(failure instanceof RemoteGroupNotReadyError)) {
      throw new Error(`必须抛 RemoteGroupNotReadyError，实际：${String(failure)}`);
    }
    expect(failure.group).toBe("job");
    expect(String(failure)).toMatch(/remote\.job/u);
  });
});
