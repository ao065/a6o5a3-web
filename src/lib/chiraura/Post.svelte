<script lang="ts">
  import { resolve } from "$app/paths";
  import { linkify } from "./linkify";
  import type { PostView } from "./types";

  let { post, linkTime = true }: { post: PostView; linkTime?: boolean } = $props();
</script>

<article class="post">
  <p class="body">
    {#each linkify(post.body) as part, i (i)}
      {#if part.type === "link"}
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- linkify only emits absolute http(s) URLs -->
        <a href={part.href} rel="noopener noreferrer nofollow">{part.value}</a>
      {:else}
        {part.value}
      {/if}
    {/each}
  </p>
  {#if post.images.length > 0}
    <div class="images">
      {#each post.images as image (image.publicId)}
        <img
          src={image.url}
          width={image.width}
          height={image.height}
          alt={image.alt ?? ""}
          loading="lazy"
          decoding="async"
        />
      {/each}
    </div>
  {/if}
  <footer>
    {#if linkTime}
      <a href={resolve("/chiraura/[publicId]", { publicId: post.publicId })}>
        <time datetime={post.createdAtIso}>{post.createdAt}</time>
      </a>
    {:else}
      <time datetime={post.createdAtIso}>{post.createdAt}</time>
    {/if}
  </footer>
</article>

<style>
  .post {
    padding: 0.75rem 1rem;
    border: 1px solid var(--color-border, #ccc);
    border-radius: 4px;
    background: var(--color-surface, #f5f5f5);
  }

  .body {
    margin: 0 0 0.5rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .images {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }

  .images img {
    display: block;
    max-width: 100%;
    height: auto;
    max-height: 20rem;
    width: auto;
  }

  footer {
    font-size: 0.75rem;
  }

  footer a {
    color: var(--color-muted, #666);
  }
</style>
