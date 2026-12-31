import {
  GRACE_PERIOD_MS,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_EDGE,
  MAX_IMAGES,
  validatePostInput,
  type Visibility,
} from "#lib/chiraura/validation.ts";
import {
  createPost,
  listAdminPosts,
  listTrashedPosts,
  purgeTrashedPosts,
  restorePost,
  softDeletePost,
  type NewImage,
} from "#lib/server/chiraura/repository.ts";
import { createR2Key, deleteImages, putImage } from "#lib/server/chiraura/storage.ts";
import { inspectWebp } from "#lib/server/chiraura/webp.ts";
import { toPostView } from "#lib/server/chiraura/view.ts";
import { getDb } from "#lib/server/db/index.ts";
import { nowMs } from "#lib/server/time.ts";
import { fail, redirect } from "@sveltejs/kit";
import { env } from "cloudflare:workers";
import { nanoid } from "nanoid";
import type { Actions, PageServerLoad } from "./$types";

const DRAFT_COOKIE = "chiraura_posted";
const DRAFT_COOKIE_PATH = "/admin/chiraura";

const adminImageUrl = (publicId: string) => `/admin/chiraura/images/${publicId}`;

type FormValues = { body: string; visibility: Visibility };
type FormErrors = { body?: string; visibility?: string; images?: string; form?: string };

function readValues(form: FormData): FormValues {
  const body = form.get("body");
  const visibility = form.get("visibility");
  return {
    body: typeof body === "string" ? body : "",
    visibility: visibility === "private" ? "private" : "public",
  };
}

export const load: PageServerLoad = async ({ cookies }) => {
  const db = getDb();
  const now = nowMs();

  // Lazy purge: hard-delete trashed posts whose grace period has elapsed.
  // Each post is skipped if its R2 objects cannot be deleted.
  try {
    await purgeTrashedPosts(db, env.MEDIA, { now, graceMs: GRACE_PERIOD_MS });
  } catch (error) {
    console.error("chiraura purge failed", error);
  }

  const [posts, trashed] = await Promise.all([listAdminPosts(db), listTrashedPosts(db)]);
  const justPosted = cookies.get(DRAFT_COOKIE) === "1";
  if (justPosted) cookies.delete(DRAFT_COOKIE, { path: DRAFT_COOKIE_PATH });

  return {
    posts: posts.map((post) => toPostView(post, adminImageUrl)),
    trashed: trashed.map((post) => toPostView(post, adminImageUrl)),
    justPosted,
  };
};

export const actions: Actions = {
  create: async ({ request, cookies }) => {
    const form = await request.formData();
    const values = readValues(form);
    const parsed = validatePostInput({ body: values.body, visibility: form.get("visibility") });
    if (!parsed.ok) {
      const errors: FormErrors = parsed.errors;
      return fail(400, { action: "create" as const, errors, values });
    }

    const files = form.getAll("images").filter((entry): entry is File => typeof entry !== "string");
    const errors: FormErrors = {};
    if (files.length > MAX_IMAGES) {
      errors.images = `画像は${MAX_IMAGES}枚までです`;
      return fail(400, { action: "create" as const, errors, values });
    }

    const prepared: { data: ArrayBuffer; image: NewImage }[] = [];
    for (const [position, file] of files.entries()) {
      if (file.size === 0) continue;
      if (file.size > MAX_IMAGE_BYTES) {
        errors.images = `画像は1枚${MAX_IMAGE_BYTES / 1024 / 1024}MBまでです`;
        break;
      }
      const data = await file.arrayBuffer();
      const inspection = inspectWebp(new Uint8Array(data));
      if (!inspection.ok) {
        errors.images = `画像を検証できませんでした: ${inspection.reason}`;
        break;
      }
      const { width, height, bytes } = inspection.info;
      if (width > MAX_IMAGE_EDGE || height > MAX_IMAGE_EDGE) {
        errors.images = `画像の長辺は${MAX_IMAGE_EDGE}pxまでです`;
        break;
      }
      prepared.push({
        data,
        image: {
          publicId: nanoid(21),
          r2Key: createR2Key(),
          width,
          height,
          bytes,
          alt: null,
          position,
        },
      });
    }
    if (errors.images) {
      return fail(400, { action: "create" as const, errors, values });
    }

    const uploads = await Promise.allSettled(
      prepared.map(({ data, image }) => putImage(env.MEDIA, image.r2Key, data)),
    );
    const failedUpload = uploads.find((result) => result.status === "rejected");
    if (failedUpload?.status === "rejected") {
      console.error("chiraura image upload failed", failedUpload.reason);
      await deleteImages(
        env.MEDIA,
        prepared.map(({ image }) => image.r2Key),
      ).catch(() => undefined);
      const failure: FormErrors = { form: "画像の保存に失敗しました。もう一度お試しください。" };
      return fail(500, { action: "create" as const, errors: failure, values });
    }

    try {
      await createPost(getDb(), {
        publicId: nanoid(21),
        body: parsed.value.body,
        visibility: parsed.value.visibility,
        createdAt: nowMs(),
        images: prepared.map(({ image }) => image),
      });
    } catch (error) {
      console.error("chiraura post insert failed", error);
      await deleteImages(
        env.MEDIA,
        prepared.map(({ image }) => image.r2Key),
      ).catch(() => undefined);
      const failure: FormErrors = { form: "投稿の保存に失敗しました。もう一度お試しください。" };
      return fail(500, { action: "create" as const, errors: failure, values });
    }

    cookies.set(DRAFT_COOKIE, "1", {
      path: DRAFT_COOKIE_PATH,
      maxAge: 60,
      httpOnly: true,
      sameSite: "lax",
    });
    redirect(303, parsed.value.visibility === "public" ? "/chiraura" : "/admin/chiraura?posted=1");
  },

  delete: async ({ request }) => {
    const form = await request.formData();
    const publicId = form.get("publicId");
    if (typeof publicId === "string" && publicId) {
      await softDeletePost(getDb(), publicId, nowMs());
    }
    redirect(303, "/admin/chiraura");
  },

  restore: async ({ request }) => {
    const form = await request.formData();
    const publicId = form.get("publicId");
    if (typeof publicId === "string" && publicId) {
      await restorePost(getDb(), publicId, nowMs(), GRACE_PERIOD_MS);
    }
    redirect(303, "/admin/chiraura");
  },
};
