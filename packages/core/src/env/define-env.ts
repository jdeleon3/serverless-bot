import type { ZodType } from "zod";

export class EnvValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvValidationError";
  }
}

/**
 * Validates worker env bindings/secrets against a zod schema, failing fast with
 * every missing/invalid key listed at once instead of an undefined surfacing
 * deep inside a handler.
 */
export function parseEnv<T>(schema: ZodType<T>, env: unknown): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new EnvValidationError(`Invalid environment: ${issues}`);
  }
  return result.data;
}
