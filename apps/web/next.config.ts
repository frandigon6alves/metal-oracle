import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

// Keys live in the repository's root .env, shared with the terminal script.
const rootEnv = new URL('../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config: NextConfig = {
  // The workspace packages ship TypeScript source.
  transpilePackages: ['@metal-oracle/core', '@metal-oracle/agent'],
  serverExternalPackages: ['@anthropic-ai/sdk'],
  poweredByHeader: false,
  typescript: {
    // Type checking runs through `pnpm typecheck` (TypeScript 7), not inside `next build`.
    ignoreBuildErrors: true,
  },
};

export default config;
