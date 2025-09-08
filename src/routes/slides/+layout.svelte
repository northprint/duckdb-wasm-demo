<script>
  import "../../app.css";
</script>

<slot />

<style>
  :global(.reveal ul) {
    list-style: none !important;
    margin-left: 1em !important;
  }

  :global(.reveal li) {
    position: relative !important;
    padding-left: 1.5em !important;
    margin-bottom: 0.5em !important;
  }

  :global(.reveal li::before) {
    content: "🐥" !important;
    position: absolute !important;
    left: 0 !important;
    top: 0 !important;
  }
</style>
