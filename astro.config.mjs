import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';

export default defineConfig({
  output: 'server',
  session: false,
  integrations: [react()],
  adapter: cloudflare({
    imageService: 'passthrough',
    prerenderEnvironment: 'workerd',
  }),
});
