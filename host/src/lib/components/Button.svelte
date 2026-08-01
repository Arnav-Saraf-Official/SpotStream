<script lang="ts">
  let { size = 'md', children, class: extraClass = '' } = $props();

  const sizes: Record<string, string> = {
    xs: 'px-2.5 py-1 text-xs',
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };
</script>

<button
  class="btn-ripple glass rounded-lg font-medium text-sky-400 hover:text-sky-300 hover:border-sky-500/30 transition-smooth cursor-pointer {sizes[size]} {extraClass}"
>
  {@render children()}
</button>
