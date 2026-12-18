// 参数工厂：`Param.Path` / `Param.Query(.Optional)` / `Param.Header(.Optional)` / `Param.Cookie(.Optional)`。

import type { z } from "zod";
import type { ApiParamMeta, ParamLocation } from "./api-meta.ts";

/** 参数声明的选项。 */
export interface ParamOptions {
  /** 线上名（缺省 = TS 键）。 */
  readonly name?: string | undefined;
  readonly description?: string | undefined;
  readonly deprecated?: boolean | undefined;
}

/** 一个参数声明。 */
export interface ParamDecl<
  L extends ParamLocation = ParamLocation,
  S extends z.ZodType = z.ZodType,
  R extends boolean = boolean,
> {
  readonly kind: "param";
  readonly location: L;
  readonly schema: S;
  readonly required: R;
  readonly options: ParamOptions;
}

function paramDecl<L extends ParamLocation, S extends z.ZodType, R extends boolean>(
  location: L,
  schema: S,
  required: R,
  options: ParamOptions = {},
): ParamDecl<L, S, R> {
  return { kind: "param", location, schema, required, options };
}

/** 某一参数位置的工厂（`.Optional` 把 required 置为 false）。 */
export interface ParamFactory<L extends ParamLocation> {
  <S extends z.ZodType>(schema: S, options?: ParamOptions): ParamDecl<L, S, true>;
  Optional: <S extends z.ZodType>(schema: S, options?: ParamOptions) => ParamDecl<L, S, false>;
}

function paramFactory<L extends ParamLocation>(location: L): ParamFactory<L> {
  const required = <S extends z.ZodType>(
    schema: S,
    options?: ParamOptions,
  ): ParamDecl<L, S, true> => paramDecl(location, schema, true, options);
  const optional = <S extends z.ZodType>(
    schema: S,
    options?: ParamOptions,
  ): ParamDecl<L, S, false> => paramDecl(location, schema, false, options);
  return Object.assign(required, { Optional: optional });
}

/** 参数工厂：四种位置（`path` 恒为必填）。 */
export const Param = {
  Path: paramFactory("path"),
  Query: paramFactory("query"),
  Header: paramFactory("header"),
  Cookie: paramFactory("cookie"),
};

/**
 * 一个参数声明 → 元数据。
 * @param key - TS 侧字段名。
 * @param decl - 参数声明。
 * @returns 参数元数据（线上名缺省取 key）。
 */
export function paramMetaOf(key: string, decl: ParamDecl): ApiParamMeta {
  const { name, description, deprecated } = decl.options;
  return {
    key,
    name: name ?? key,
    location: decl.location,
    schema: decl.schema,
    required: decl.required,
    ...(description === undefined ? {} : { description }),
    ...(deprecated === undefined ? {} : { deprecated }),
  };
}

/** 参数位置的序列化规则（`style` / `explode`）：载体、client 与 openapi 导出共用这一份。 */
export function paramSerializationOf(param: ApiParamMeta): { style: string; explode: boolean } {
  switch (param.location) {
    case "path":
    case "header":
      return { style: "simple", explode: false };
    case "query":
      return { style: "form", explode: true };
    case "cookie":
      return { style: "form", explode: false };
    default:
      return { style: "simple", explode: false };
  }
}
