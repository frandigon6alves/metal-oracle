/**
 * Prints, or adds, the Claude Desktop entry for this server.
 *   pnpm --filter @metal-oracle/mcp claude-desktop            print the entry
 *   pnpm --filter @metal-oracle/mcp claude-desktop --install  add it to Claude Desktop's config
 *
 * Keys stay in the repository's .env: the entry only points node at it, so no secret is copied.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const entry = {
  // Absolute paths: Claude Desktop does not start servers from a shell, so PATH and the cwd are unknown.
  command: process.execPath,
  args: [`--env-file-if-exists=${join(root, '.env')}`, join(root, 'packages/mcp/src/server.ts')],
};

const configPath =
  process.platform === 'win32'
    ? join(process.env.APPDATA ?? '', 'Claude', 'claude_desktop_config.json')
    : join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');

if (!process.argv.includes('--install')) {
  console.log(JSON.stringify({ mcpServers: { 'metal-oracle': entry } }, null, 2));
  console.error(`\nAdd this to ${configPath}, or run again with --install.`);
  process.exit(0);
}

let config: { mcpServers?: Record<string, unknown> } = {};
if (existsSync(configPath)) {
  config = JSON.parse(readFileSync(configPath, 'utf8'));
  copyFileSync(configPath, `${configPath}.bak`);
  console.error(`Backup: ${configPath}.bak`);
} else {
  mkdirSync(dirname(configPath), { recursive: true });
}
config.mcpServers = { ...config.mcpServers, 'metal-oracle': entry };
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
console.error(`Added metal-oracle to ${configPath}. Restart Claude Desktop to load it.`);
