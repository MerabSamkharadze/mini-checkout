import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AppError } from "@/server/errors";

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/**
 * Every API route returns either its payload or this envelope. Deliberate
 * failures (`AppError`) carry their own code and status; anything else is a bug
 * and becomes a 500 whose message says nothing about the internals.
 */
export function errorResponse(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));

    // The pages show `message` as it is, so it has to say what to change.
    return NextResponse.json(
      {
        error: {
          code: "validation_failed",
          message: details.map((issue) => issue.message).join(". "),
          details,
        },
      },
      { status: 422 },
    );
  }

  console.error("[api] unhandled error", error);
  return NextResponse.json(
    { error: { code: "internal_error", message: "Something went wrong on our side" } },
    { status: 500 },
  );
}

/** Wraps a route handler so no handler has to repeat the try/catch. */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<NextResponse> | Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function parseJsonBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;

  try {
    raw = await request.json();
  } catch {
    raw = {};
  }

  return schema.parse(raw);
}
