<script lang="ts">
  let {
    variant = 'default',
    pad = true,
    children,
    class: extraClass = '',
    ...rest
  }: {
    variant?: 'default' | 'accent' | 'subtle';
    pad?: boolean;
    children: import('svelte').Snippet;
    class?: string;
    [key: string]: unknown;
  } = $props();

  const variants: Record<string, string> = {
    default: 'glass',
    accent: 'glass border-sky-500/20',
    subtle: 'bg-zinc-900/40 border border-zinc-800/50',
  };
</script>

<div
  class="rounded-xl transition-smooth {variants[variant]} {pad ? 'p-6' : ''} {extraClass}"
  {...rest}
>
  {@render children()}
</div>
