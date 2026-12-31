<script lang="ts">
  import { resolve } from "$app/paths";
  import Post from "#lib/chiraura/Post.svelte";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>chiraura</title>
  <meta name="description" content="チラシの裏" />
</svelte:head>

<header>
  <h1>chiraura</h1>
  <p>チラシの裏</p>
</header>

<main>
  {#if data.posts.length === 0}
    <p>まだ投稿はありません。</p>
  {/if}

  <ol class="feed">
    {#each data.posts as post (post.publicId)}
      <li>
        <Post {post} />
      </li>
    {/each}
  </ol>

  {#if data.nextCursor}
    <p class="more">
      <a href={resolve(`/chiraura?before=${encodeURIComponent(data.nextCursor)}`)}>もっと見る</a>
    </p>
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
    color: var(--color-muted, #666);
    font-size: 0.875rem;
  }

  .feed {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2rem;
  }

  .more {
    margin-top: 2rem;
  }
</style>
