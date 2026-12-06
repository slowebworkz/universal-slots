<!-- Experiment 8: a composed element, rendered on the server and hydrated. -->
<script lang="ts">
  import { composeProps } from "../../compose-props.js";
  import { clicks } from "../ssr-clicks.js";
  import AsChild from "./AsChild.svelte";

  const slot = {
    class: ["source", { on: true }],
    title: "source",
    "data-source": "1",
    style: "color: red",
    onclick: () => clicks.push("source"),
  };
  const own = {
    class: "target",
    title: "target",
    style: { padding: "4px" },
    onclick: () => clicks.push("target"),
  };
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    <button {...composeProps(props, own)}>Go</button>
  {/snippet}
</AsChild>
