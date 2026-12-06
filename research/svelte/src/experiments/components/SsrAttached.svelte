<!-- Experiment 8: attachment composition, rendered on the server. -->
<script lang="ts">
  import { composeAttachment } from "../../compose-attachment.js";
  import AsChild from "./AsChild.svelte";

  const slot = { class: "source", title: "source" };
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    <button class="target" {@attach composeAttachment(props)}>Go</button>
  {/snippet}
</AsChild>
