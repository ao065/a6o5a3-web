<script lang="ts">
  import Post from "#lib/chiraura/Post.svelte";
  import {
    BODY_MAX_LENGTH,
    MAX_IMAGES,
    MAX_IMAGE_BYTES,
    MAX_IMAGE_EDGE,
    type Visibility,
  } from "#lib/chiraura/validation.ts";
  import { resolve } from "$app/paths";
  import { onMount, untrack } from "svelte";
  import type { PageProps } from "./$types";

  const DRAFT_KEY = "chiraura:draft:v1";

  let { data, form }: PageProps = $props();

  const initial = untrack(() =>
    form?.action === "create" ? form.values : { body: "", visibility: "public" as Visibility },
  );

  let body = $state(initial.body);
  let visibility = $state<Visibility>(initial.visibility);
  let mounted = $state(false);
  let converting = $state(false);
  let imageError = $state<string | null>(null);
  let converted = $state(false);
  let imagesInput: HTMLInputElement | undefined = $state();
  let formElement: HTMLFormElement | undefined = $state();
  let skipNextDraftWrite = false;

  const errors = $derived(form?.action === "create" ? form.errors : undefined);

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft: unknown = JSON.parse(raw);
      if (typeof draft !== "object" || draft === null) return;
      const { body: savedBody, visibility: savedVisibility } = draft as Record<string, unknown>;
      if (typeof savedBody === "string") body = savedBody;
      if (savedVisibility === "public" || savedVisibility === "private")
        visibility = savedVisibility;
    } catch {
      // ignore broken drafts
    }
  }

  onMount(() => {
    mounted = true;
    try {
      if (data.justPosted) {
        localStorage.removeItem(DRAFT_KEY);
        skipNextDraftWrite = true;
      } else if (form?.action !== "create") loadDraft();
    } catch {
      // localStorage may be unavailable
    }
  });

  $effect(() => {
    if (!mounted) return;
    if (skipNextDraftWrite) {
      skipNextDraftWrite = false;
      return;
    }
    const draft = JSON.stringify({ body, visibility });
    try {
      localStorage.setItem(DRAFT_KEY, draft);
    } catch {
      // ignore quota / privacy mode errors
    }
  });

  function replaceExtension(name: string): string {
    return `${name.replace(/\.[^./\\]+$/, "") || "image"}.webp`;
  }

  async function convertToWebp(file: File): Promise<Blob> {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      throw new Error(`「${file.name}」を読み込めませんでした`);
    }
    try {
      const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvasを初期化できませんでした");
      context.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.8),
      );
      if (!blob) throw new Error("画像を変換できませんでした");
      // Canvas re-encoding strips EXIF. Browsers without WebP encoding support
      // silently return PNG, which the server would reject, so stop here.
      if (blob.type !== "image/webp") {
        throw new Error("このブラウザはWebPへの変換に対応していません");
      }
      if (blob.size > MAX_IMAGE_BYTES) {
        throw new Error(`画像が大きすぎます（${Math.ceil(blob.size / 1024)}KB）`);
      }
      return blob;
    } finally {
      bitmap.close();
    }
  }

  async function handleSubmit(event: SubmitEvent) {
    if (converted) return;
    if (!imagesInput || !imagesInput.files || imagesInput.files.length === 0) return;
    event.preventDefault();
    imageError = null;
    const files = Array.from(imagesInput.files);
    if (files.length > MAX_IMAGES) {
      imageError = `画像は${MAX_IMAGES}枚までです`;
      return;
    }
    converting = true;
    try {
      const transfer = new DataTransfer();
      for (const file of files) {
        const blob = await convertToWebp(file);
        transfer.items.add(new File([blob], replaceExtension(file.name), { type: "image/webp" }));
      }
      imagesInput.files = transfer.files;
      if (!formElement) throw new Error("フォームを送信できませんでした");
      converted = true;
      formElement.requestSubmit();
    } catch (error) {
      converted = false;
      imageError = error instanceof Error ? error.message : "画像を変換できませんでした";
    } finally {
      converting = false;
    }
  }
</script>

<svelte:head>
  <title>chiraura 管理</title>
</svelte:head>

<header>
  <h1>chiraura 管理</h1>
  <p><a href={resolve("/chiraura")}>公開フィード</a></p>
</header>

<main>
  <section aria-labelledby="compose-heading">
    <h2 id="compose-heading">投稿</h2>
    {#if data.justPosted}
      <p class="notice" role="status">投稿しました。</p>
    {/if}
    {#if errors?.form}
      <p class="error" role="alert">{errors.form}</p>
    {/if}
    {#if imageError}
      <p class="error" role="alert">{imageError}</p>
    {/if}
    {#if errors?.images}
      <p class="error" role="alert">{errors.images}</p>
    {/if}
    <form
      method="POST"
      action="?/create"
      enctype="multipart/form-data"
      bind:this={formElement}
      onsubmit={handleSubmit}
    >
      <label for="body">本文</label>
      <textarea
        id="body"
        name="body"
        rows="6"
        required
        maxlength={BODY_MAX_LENGTH}
        bind:value={body}
        aria-invalid={errors?.body ? "true" : undefined}
      ></textarea>
      {#if errors?.body}
        <p class="error" role="alert">{errors.body}</p>
      {/if}

      <fieldset>
        <legend>公開設定</legend>
        <label>
          <input type="radio" name="visibility" value="public" bind:group={visibility} /> 公開
        </label>
        <label>
          <input type="radio" name="visibility" value="private" bind:group={visibility} /> 非公開
        </label>
      </fieldset>

      {#if mounted}
        <label for="images">
          画像（任意・最大{MAX_IMAGES}枚、長辺{MAX_IMAGE_EDGE}px、1枚1MBまで）
        </label>
        <input
          id="images"
          bind:this={imagesInput}
          type="file"
          name="images"
          accept="image/*"
          multiple
        />
        <p class="hint">
          ブラウザでWebPに変換し、位置情報などのメタデータを削除してから送信します。
        </p>
      {/if}

      <button type="submit" disabled={converting}>
        {converting ? "画像を変換中…" : "投稿する"}
      </button>
    </form>
  </section>

  <section aria-labelledby="posts-heading">
    <h2 id="posts-heading">投稿一覧</h2>
    {#if data.posts.length === 0}
      <p>投稿はありません。</p>
    {/if}
    <ol class="posts">
      {#each data.posts as post (post.publicId)}
        <li>
          <div class="meta">
            <span class={{ private: post.visibility === "private" }}>
              {post.visibility === "public" ? "公開" : "非公開"}
            </span>
            <time datetime={post.createdAtIso}>{post.createdAt}</time>
            {#if post.visibility === "public"}
              <a href={resolve("/chiraura/[publicId]", { publicId: post.publicId })}>公開ページ</a>
            {/if}
          </div>
          <Post {post} linkTime={false} />
          <form method="POST" action="?/delete">
            <input type="hidden" name="publicId" value={post.publicId} />
            <button type="submit">削除</button>
          </form>
        </li>
      {/each}
    </ol>
  </section>

  {#if data.trashed.length > 0}
    <section aria-labelledby="trash-heading">
      <h2 id="trash-heading">削除済み</h2>
      <p class="hint">
        削除から30日以内なら元に戻せます。過ぎたものは管理画面を開いたときに完全に削除されます。
      </p>
      <ol class="posts">
        {#each data.trashed as post (post.publicId)}
          <li>
            <div class="meta">
              <time datetime={post.createdAtIso}>{post.createdAt}</time>
              {#if post.deletedAt}<span>削除: {post.deletedAt}</span>{/if}
            </div>
            <Post {post} linkTime={false} />
            <form method="POST" action="?/restore">
              <input type="hidden" name="publicId" value={post.publicId} />
              <button type="submit">元に戻す</button>
            </form>
          </li>
        {/each}
      </ol>
    </section>
  {/if}
</main>

<style>
  header {
    margin-bottom: 2rem;
  }

  h1 {
    font-size: 1.25rem;
    margin: 0;
  }

  header p {
    margin: 0.25rem 0 0;
    font-size: 0.875rem;
  }

  main {
    max-width: 44rem;
    display: flex;
    flex-direction: column;
    gap: 2.5rem;
  }

  h2 {
    font-size: 1rem;
    margin: 0 0 0.75rem;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: 36rem;
  }

  textarea {
    font: inherit;
    padding: 0.5rem;
  }

  fieldset {
    border: 0;
    padding: 0;
    display: flex;
    gap: 1rem;
  }

  .error {
    color: var(--color-error, #b00020);
    margin: 0;
  }

  .notice {
    color: var(--color-ok, #1b5e20);
  }

  .hint {
    font-size: 0.75rem;
    color: var(--color-muted, #666);
    margin: 0;
  }

  .posts {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .meta {
    display: flex;
    gap: 0.75rem;
    font-size: 0.75rem;
    color: var(--color-muted, #666);
  }

  .private {
    color: var(--color-error, #b00020);
  }
</style>
