<!-- A component target that spreads what it receives onto its root. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { children, ...rest }: { children?: Snippet; [key: string]: unknown } = $props();
</script>

<a {...rest}>{@render children?.()}</a>
