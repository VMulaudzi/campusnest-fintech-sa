import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    // Server-function calls expect JSON. Returning the HTML error page here is
    // what made failures surface as a wall of raw markup in the UI.
    const url = request ? new URL(request.url) : null;
    const isDataRequest =
      (url?.pathname.includes("/_serverFn/") ?? false) ||
      (url?.searchParams.has("_serverFnId") ?? false) ||
      (request?.headers.get("accept") ?? "").includes("application/json");
    if (isDataRequest) {
      return new Response(
        JSON.stringify({ error: error instanceof Error ? error.message : "Something went wrong." }),
        { status: 500, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware],
}));
