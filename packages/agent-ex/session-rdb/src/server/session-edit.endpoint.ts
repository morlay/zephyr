// `sessionEdit` 组的宿主实现：把 `rewind` 转发到能力面的写口。
//
// 错误码透传是自动的：写口抛的是 `SessionStoreError`（带 `code`），`asRemoteResult` 把它原样带到 wire 上。
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { asRdbStore } from "@morlay/session-rdb/contract";
import {
  SessionEditEndpoint,
  type SessionRewindRequest,
  type SessionRewindValue,
} from "@morlay/session-rdb/endpoint";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup, asRemoteResult } from "@morlay/zephyr-app/contract";

@RemoteGroup()
@Injectable()
export class SessionEditEndpointDefault extends SessionEditEndpoint {
  private readonly persistence = inject(SessionPersistence);

  override async rewind(request: SessionRewindRequest) {
    return await asRemoteResult(async (): Promise<SessionRewindValue> =>
      await asRdbStore(this.persistence).rewindSession(
        request.sessionId,
        request.atSeq,
        request.restore === undefined ? {} : { restore: request.restore },
      ),
    );
  }
}
