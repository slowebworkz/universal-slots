<!--
  A wrapper in Praxis Kit's asChild shape: it hands its resolved props to the
  child snippet, building a new object on every read, and merges nothing.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = Record<string | symbol, unknown>;

  let { provided, children }: { provided: Props; children: Snippet<[Props]> } = $props();
</script>

{@render children({ ...provided })}
