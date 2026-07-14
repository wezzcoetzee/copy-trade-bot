declare module "swagger-ui-react" {
  import type { FC } from "react";

  interface SwaggerUIProps {
    spec?: Record<string, unknown>;
    url?: string;
    layout?: string;
    docExpansion?: "list" | "full" | "none";
    defaultModelsExpandDepth?: number;
    defaultModelExpandDepth?: number;
    displayOperationId?: boolean;
    filter?: boolean | string;
    tryItOutEnabled?: boolean;
  }

  const SwaggerUI: FC<SwaggerUIProps>;
  export default SwaggerUI;
}
