<!-- Candidate 1 with `class:` and `style:` directives on the target. -->
<script lang="ts">
  import { composeProps } from "../../compose-props.js";
  import AsChild from "./AsChild.svelte";

  type Props = Record<string | symbol, unknown>;

  let {
    slot,
    own,
    active,
    color,
  }: { slot: Props; own: Props; active: boolean; color: string } = $props();
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    <button {...composeProps(props, own)} class:active style:color>Go</button>
  {/snippet}
</AsChild>
