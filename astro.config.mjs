import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Repo is named dumiqo.github.io, so Pages serves from the domain root: no `base` needed.
// When the custom domain lands, change `site` to https://dumiqo.dev and nothing else moves.
export default defineConfig({
  site: 'https://dumiqo.github.io',
  // Sitemap is generated from `site`; robots.txt points at the index it emits.
  // Without both, a post is reachable only by the link that was shared.
  integrations: [sitemap()],
  markdown: {
    shikiConfig: { theme: 'github-dark' },
  },
});
