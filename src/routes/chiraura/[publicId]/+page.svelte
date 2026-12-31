<script lang="ts">
  import Post from "#lib/chiraura/Post.svelte";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>chiraura</title>
</svelte:head>

<main>
  <p class="back"><a href="/chiraura">← chiraura</a></p>
  <Post post={data.post} linkTime={false} />
</main>

<style>
  .back {
    font-size: 0.875rem;
  }

  main {
    max-width: 40rem;
  }
</style>
