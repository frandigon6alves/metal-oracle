/**
 * Ask Metal Oracle from the terminal.
 *   pnpm --filter @metal-oracle/agent ask "Brazilian doom metal bands formed after 2015"
 *   pnpm --filter @metal-oracle/agent ask --provider anthropic "..."
 */
import { parseArgs, styleText } from 'node:util';
import { createMusicBrainz, setlistFmOrUnconfigured } from '@metal-oracle/core';
import { runAgent } from './agent.ts';
import { createAnthropic } from './providers/anthropic.ts';
import { createOllama } from './providers/ollama.ts';
import type { Provider } from './types.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    provider: { type: 'string', default: process.env.MO_PROVIDER ?? 'ollama' },
    model: { type: 'string' },
    think: { type: 'boolean', default: false },
    'max-steps': { type: 'string', default: '6' },
  },
});

const question = positionals.join(' ').trim();
if (!question) {
  console.error('Usage: ask [--provider ollama|anthropic] [--model id] [--think] "your question"');
  process.exit(2);
}

const model = values.model;
const provider: Provider =
  values.provider === 'anthropic'
    ? createAnthropic(model ? { model } : {})
    : createOllama({ think: values.think, ...(model ? { model } : {}) });

const tools = {
  musicbrainz: createMusicBrainz({ contact: process.env.MUSICBRAINZ_CONTACT ?? 'https://github.com/frandigon6alves/metal-oracle' }),
  setlistfm: setlistFmOrUnconfigured(process.env.SETLISTFM_API_KEY),
};

const dim = (s: string) => styleText('dim', s);
const ac = new AbortController();
process.on('SIGINT', () => ac.abort());

console.error(dim(`${provider.name} · ${provider.model}`));
for await (const ev of runAgent({ provider, tools, question, maxSteps: Number(values['max-steps']), signal: ac.signal })) {
  switch (ev.type) {
    case 'text':
      process.stdout.write(ev.delta);
      break;
    case 'tool_start':
      console.error(dim(`\n→ ${ev.name} ${JSON.stringify(ev.input)}`));
      break;
    case 'tool_end':
      console.error(dim(`  ${ev.ok ? '✓' : '✗'} ${ev.ms} ms${ev.ok ? '' : ` ${JSON.stringify(ev.result).slice(0, 200)}`}`));
      break;
    case 'grounding':
      console.error(styleText('yellow', `\n↺ answer discarded: ${ev.reason}`));
      break;
    case 'done': {
      const u = ev.usage;
      console.error(
        dim(
          `\n\n${ev.stop} · ${ev.steps} step(s) · ${(ev.ms / 1000).toFixed(1)} s · ` +
            `${u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens} in / ${u.outputTokens} out · $${ev.costUsd.toFixed(4)}`,
        ),
      );
      break;
    }
    case 'error':
      console.error(styleText('red', `\nerror: ${ev.message}`));
      process.exitCode = 1;
      break;
  }
}
