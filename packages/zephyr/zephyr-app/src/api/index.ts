// api-group的公共出口（`@morlay/zephyr-app/api`）：声明层 + 载体契约 + 纯函数。
//
// 浏览器专用的 `apiClient` 与工具链用的 `openApiDocumentOf` 也从这里转出（子路径 `./api/client`、
// `./api/openapi` 直接指向各自的文件）：面只有一份，名字以本文件为准。

// —— 组的路径身份 ——
export { DEFAULT_API_BASE_PATH, apiGroupRefOf, apiPathOf, endpointPathOf } from "./api-group.ts";
export type { ApiGroupRef } from "./api-group.ts";

// —— 元数据（声明层产出，载体 / openapi / client 读它）——
export type {
  ApiBodyKind,
  ApiBodyMeta,
  ApiCallbackMeta,
  ApiExternalDocs,
  ApiGroupMeta,
  ApiHeaderMeta,
  ApiInfo,
  ApiMiddlewareMeta,
  ApiParamMeta,
  ApiRouteMeta,
  ApiSchema,
  ApiSecurity,
  ApiServer,
  ApiTag,
  ApiWebhookMeta,
  ErrorLocation,
  HttpMethod,
  ParamLocation,
} from "./api-meta.ts";

// —— 声明面（装饰器与工厂）——
export {
  ApiGroup,
  ApiRoute,
  apiContractOf,
  isApiContract,
  templateVariablesOf,
} from "./api-annotation.ts";
export type {
  ApiCallbackOptions,
  ApiCallbackSender,
  ApiGroupOptions,
  ApiRouteDecorator,
  ApiRouteOptions,
  ApiWebhookOptions,
  CallbackSendersOf,
  InputDecls,
} from "./api-annotation.ts";
export { ApiMiddleware, apiMiddlewareOf } from "./middleware.ts";
export type { ApiMiddlewareOptions } from "./middleware.ts";
export { Param, paramMetaOf, paramSerializationOf } from "./param.ts";
export type { ParamDecl, ParamFactory, ParamOptions } from "./param.ts";
export {
  Content,
  HeaderDecl,
  bodyMetaOf,
  isOutputFull,
  outputMetaOf,
  responseStatusOf,
} from "./content.ts";
export type {
  BodyDecl,
  ContentOptions,
  ContentOptionsInput,
  OutputDecl,
  OutputFull,
} from "./content.ts";
export { noContent, ok, resultKindOf, stream } from "./result.ts";
export type { ApiResult, ApiResultKind, ApiResultOptions } from "./result.ts";
export {
  BadRequest,
  Conflict,
  Forbidden,
  Internal,
  MethodNotAllowed,
  NotFound,
  ServiceUnavailable,
  StatusError,
  Unauthorized,
  Unprocessable,
  UnsupportedMediaType,
  ValidationError,
  assertStatusErrorClasses,
  failureResponse,
  isStatusErrorClass,
  statusErrorDeclarationOf,
  statusErrors,
  statusTextOf,
} from "./status-error.ts";
export type {
  ErrorResponse,
  StatusErrorClass,
  StatusErrorDeclaration,
  StatusErrorDescriptor,
} from "./status-error.ts";
export { readSseFrames, sseResponse } from "./sse.ts";
export type { SseResponseOptions } from "./sse.ts";
export {
  CallbackTargetError,
  OutboundFailed,
  apiWebhooks,
  callbacksOf,
  resolveCallbackTarget,
  sendOutbound,
} from "./outbound.ts";
export type {
  ApiWebhookSender,
  CallbackRequestContext,
  OutboundCallOptions,
  OutboundResult,
} from "./outbound.ts";

// —— 载体契约 ——
export { ApiRouter } from "./api-router.ts";
export type { AttachedRoute, RouteHandler } from "./api-router.ts";

// —— openapi 导出与浏览器 client ——
export { openApiDocumentOf } from "./openapi.ts";
export type { OpenApiDocument } from "./openapi.ts";
export { ResponseError, apiClient } from "./client.ts";
export type { ApiClient, ApiClientCallOptions, ApiClientOptions } from "./client.ts";
