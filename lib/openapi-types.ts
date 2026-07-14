/* eslint-disable @typescript-eslint/no-namespace */
export namespace OpenAPIV3 {
  export interface Document {
    openapi: string;
    info: InfoObject;
    paths: Record<string, PathItemObject>;
    tags?: TagObject[];
  }

  export interface InfoObject {
    title: string;
    version: string;
    description?: string;
  }

  export interface PathItemObject {
    get?: OperationObject;
    post?: OperationObject;
    put?: OperationObject;
    delete?: OperationObject;
    patch?: OperationObject;
  }

  export interface OperationObject {
    tags?: string[];
    summary?: string;
    description?: string;
    parameters?: ParameterObject[];
    requestBody?: RequestBodyObject;
    responses: Record<string, ResponseObject>;
  }

  export interface ParameterObject {
    name: string;
    in: "query" | "path" | "header" | "cookie";
    description?: string;
    required?: boolean;
    schema: SchemaObject;
  }

  export interface RequestBodyObject {
    required?: boolean;
    content: Record<string, MediaTypeObject>;
  }

  export interface ResponseObject {
    description: string;
    content?: Record<string, MediaTypeObject>;
  }

  export interface MediaTypeObject {
    schema: SchemaObject;
  }

  export interface SchemaObject {
    type?: string;
    format?: string;
    properties?: Record<string, SchemaObject>;
    items?: SchemaObject;
    required?: string[];
    enum?: string[];
    example?: unknown;
    nullable?: boolean;
    default?: unknown;
    minimum?: number;
    maximum?: number;
  }

  export interface TagObject {
    name: string;
    description?: string;
  }
}
