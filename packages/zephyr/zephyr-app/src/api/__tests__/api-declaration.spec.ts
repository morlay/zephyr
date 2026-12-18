// api 声明层的判据：编译期守卫（`@ts-expect-error` 反证）与装配期报错（声明时抛出）。
import { z } from "zod";
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  ApiGroup,
  ApiRoute,
  Content,
  Param,
  apiContractOf,
  ok,
  type ApiResult,
} from "@morlay/zephyr-app/api";

const EchoSchema = z.object({ echo: z.string() });

type Echo = { echo: string };

/** 一份合法契约：元数据读得到，编译期守卫也放行。 */
@ApiGroup("demo", "v1", { summary: "演示组" })
abstract class DemoContract {
  @ApiRoute({
    method: "GET",
    path: "/hello",
    summary: "打招呼",
    input: { name: Param.Query.Optional(z.string()) },
    output: Content.Json(EchoSchema),
  })
  hello(_params: { name?: string }): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "hello" }));
  }
}

/** 声明了 `id`，签名里却没有这个键。 */
@ApiGroup("guard.missing", "v1")
abstract class MissingKeyContract {
  // @ts-expect-error input 键不匹配：声明了 id，签名里没有
  @ApiRoute({
    method: "GET",
    path: "/items",
    input: { id: Param.Query(z.string()) },
    output: Content.Json(EchoSchema),
  })
  read(_params: {}): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "x" }));
  }
}

/** 签名里多了一个没声明的键。 */
@ApiGroup("guard.extra", "v1")
abstract class ExtraKeyContract {
  // @ts-expect-error input 键不匹配：签名多出 extra
  @ApiRoute({
    method: "GET",
    path: "/extra",
    input: {},
    output: Content.Json(EchoSchema),
  })
  read(_params: { extra?: string }): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "x" }));
  }
}

/** 同一个键，类型对不上。 */
@ApiGroup("guard.type", "v1")
abstract class MismatchTypeContract {
  // @ts-expect-error 逐键类型不匹配：声明 number，签名 string
  @ApiRoute({
    method: "GET",
    path: "/items",
    input: { limit: Param.Query.Optional(z.number()) },
    output: Content.Json(EchoSchema),
  })
  read(_params: { limit?: string }): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "x" }));
  }
}

/** 返回类型与 output schema 对不上。 */
@ApiGroup("guard.output", "v1")
abstract class MismatchOutputContract {
  // @ts-expect-error output 不匹配：声明 echo 是 string，返回 number
  @ApiRoute({
    method: "GET",
    path: "/out",
    input: {},
    output: Content.Json(EchoSchema),
  })
  read(_params: {}): Promise<ApiResult<{ echo: number }>> {
    return Promise.resolve(ok({ echo: 1 }));
  }
}

describe("api 声明层：元数据", () => {
  test("合法契约的组、路由与参数进元数据", () => {
    const meta = apiContractOf(DemoContract);
    expect(meta.group).toEqual({ group: "demo", version: "v1" });
    expect(meta.summary).toBe("演示组");
    const [route] = meta.routes;
    expect(route?.operationId).toBe("hello");
    expect(route?.method).toBe("GET");
    expect(route?.path).toBe("/hello");
    expect(
      route?.params.map((param) => `${param.location}:${param.name}:${String(param.required)}`),
    ).toEqual(["query:name:false"]);
    expect(route?.response).toMatchObject({
      kind: "json",
      contentType: "application/json",
      schema: EchoSchema,
    });
  });

  test("没有 @ApiGroup 的类读不出契约", () => {
    class Plain {}
    expect(() => apiContractOf(Plain)).toThrow(/没有 @ApiGroup/);
  });

  test("编译期守卫的反证类照常声明（错误只在类型层）", () => {
    for (const contract of [
      MissingKeyContract,
      ExtraKeyContract,
      MismatchTypeContract,
      MismatchOutputContract,
    ]) {
      expect(apiContractOf(contract).routes).toHaveLength(1);
    }
  });
});

describe("api 声明层：装配期报错", () => {
  test("路径模板变量与 Param.Path 的名字对不上就抛", () => {
    expect(() => {
      @ApiGroup("broken.path", "v1")
      class BrokenPath {
        @ApiRoute({
          method: "GET",
          path: "/items/{id}",
          input: { other: Param.Path(z.string()) },
          output: Content.Json(EchoSchema),
        })
        read(_params: { other: string }): Promise<ApiResult<Echo>> {
          return Promise.resolve(ok({ echo: "x" }));
        }
      }
      return BrokenPath;
    }).toThrow(/路径模板变量/);
  });

  test("同一位置重复参数就抛", () => {
    expect(() => {
      @ApiGroup("broken.param", "v1")
      class DuplicateParam {
        @ApiRoute({
          method: "GET",
          path: "/dup",
          input: {
            a: Param.Query(z.string(), { name: "q" }),
            b: Param.Query(z.string(), { name: "q" }),
          },
          output: Content.Json(EchoSchema),
        })
        read(_params: { a: string; b: string }): Promise<ApiResult<Echo>> {
          return Promise.resolve(ok({ echo: "x" }));
        }
      }
      return DuplicateParam;
    }).toThrow(/声明了两次/);
  });

  test("@ApiGroup 没有任何路由或 webhook 就抛", () => {
    expect(() => {
      @ApiGroup("broken.empty", "v1")
      class NoRoutes {}
      return NoRoutes;
    }).toThrow(/没有声明任何路由/);
  });
});
