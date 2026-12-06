<!-- A component target that does not spread its props onto its root. -->
<script lang="ts">
  let { label = "closed" }: { label?: string; [key: string]: unknown } = $props();
</script>

<a href="/closed">{label}</a>
