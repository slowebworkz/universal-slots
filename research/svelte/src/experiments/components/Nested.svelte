<!--
  Experiment 7: two compositions. The inner wrapper is the outer one's
  target, and the button is the inner one's.
-->
<script lang="ts">
  import { composeProps } from "../../compose-props.js";
  import AsChild from "./AsChild.svelte";

  type Props = Record<string | symbol, unknown>;

  let { outer, inner, own }: { outer: Props; inner: Props; own: Props } = $props();
</script>

<AsChild provided={outer}>
  {#snippet children(o)}
    <AsChild provided={composeProps(o, inner)}>
      {#snippet children(i)}
        <button {...composeProps(i, own)}>Go</button>
      {/snippet}
    </AsChild>
  {/snippet}
</AsChild>
