# open-in-app 的三条宿主路由不在 `/api` 前缀下

状态：未销账（长期债）——等上游把这三条路由挪进 `/api/*`（或给出路由前缀配置）；现在靠补丁 `vendor/patches/host/open-in-app/api-prefix.patch`。
位置：补丁 `vendor/patches/host/open-in-app/api-prefix.patch`；本仓装配 `packages/agent/dsh-conversation/src/server/open-in-app.service.ts`。

## 现象

上游 `@deepseek-ai/dsh-host-open-in-app` 在宿主上注册三条 HTTP 路由：`GET /open-in-app/apps`、`GET /open-in-app/icon/<id>`、`POST /open-in-app/open`（常量在 `vendor/deepseek-harness/packages/host/open-in-app/src/shared.ts`，宿主半与浏览器半共用同一份）。本仓的归属约定是 `/api` 下的路径才是「不是页面、不进静态资产与页面判定」的那一档，这三条落在 `/api` 之外。

## 影响

不挪的话要么给 `/open-in-app` 单列一条例外前缀（同一事实两处写），要么它被页面判定 / 静态资产那一档当成普通路径。补丁只改 `shared.ts` 的三条常量，宿主注册与浏览器调用点（都读这份常量）一起跟；本仓的装配行按新前缀。

## 触发条件

`just vendor sync` 改到 `host/open-in-app/src/shared.ts`，或上游调整这三条路由时（`git apply` 失败即信号）。

## 销账条件

上游自己把这三条路由挪到 `/api/*` 下，或给出可配的路径前缀时销账：删补丁与 `vendor/steps/build-adaptation.ts` 那一步；此后 `/api/open-in-app/apps` 由上游注册的那条路由应答、宿主上只有 `/api/open-in-app/*` 这一档地址（旧前缀 `/open-in-app/*` 没有路由接住）。

## 不修的理由

等上游：`vendor/` 只读，路由前缀是上游的常量；本仓能选的是「打补丁挪前缀」或「另列例外前缀」，前者让同一事实只在一处（常量）写。
