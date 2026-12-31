import * as v from "valibot";

export const BODY_MAX_LENGTH = 2000;
export const MAX_IMAGES = 4;
export const MAX_IMAGE_BYTES = 1024 * 1024;
export const MAX_IMAGE_EDGE = 1600;
export const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export const VISIBILITIES = ["public", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Form submissions send CRLF line endings; store and count LF only. */
export const normalizeBody = (raw: string) => raw.replace(/\r\n?/g, "\n");

const bodySchema = v.pipe(
  v.string("本文を入力してください"),
  v.transform(normalizeBody),
  v.check((value) => value.trim().length > 0, "本文を入力してください"),
  v.maxLength(BODY_MAX_LENGTH, `本文は${BODY_MAX_LENGTH}文字以内にしてください`),
);

export const postInputSchema = v.object({
  body: bodySchema,
  visibility: v.optional(v.picklist(VISIBILITIES, "公開設定が不正です"), "public"),
});

export type PostInput = v.InferOutput<typeof postInputSchema>;

export type FieldErrors = Partial<Record<"body" | "visibility", string>>;

export function validatePostInput(input: {
  body: unknown;
  visibility: unknown;
}): { ok: true; value: PostInput } | { ok: false; errors: FieldErrors } {
  const raw = {
    body: typeof input.body === "string" ? input.body : "",
    visibility:
      input.visibility === undefined || input.visibility === null || input.visibility === ""
        ? undefined
        : input.visibility,
  };
  const result = v.safeParse(postInputSchema, raw);
  if (result.success) return { ok: true, value: result.output };

  const errors: FieldErrors = {};
  for (const issue of result.issues) {
    const key = issue.path?.[0]?.key;
    if ((key === "body" || key === "visibility") && !errors[key]) {
      errors[key] = issue.message;
    }
  }
  if (!errors.body && !errors.visibility) errors.body = "入力内容を確認してください";
  return { ok: false, errors };
}
