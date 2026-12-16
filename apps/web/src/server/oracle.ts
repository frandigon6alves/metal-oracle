import 'server-only';
import { createAnthropic, createOllama, type Provider } from '@metal-oracle/agent';
import { createMusicBrainz, createSetlistFm, type ToolContext } from '@metal-oracle/core';

/**
 * One set of clients per server process: MusicBrainz allows one request per second per client,
 * so every request must share the same queue and cache.
 */
let tools: ToolContext | undefined;
let provider: Provider | undefined;

export function oracleTools(): ToolContext {
  tools ??= {
    musicbrainz: createMusicBrainz({ contact: process.env.MUSICBRAINZ_CONTACT ?? 'https://github.com/frandigon6alves/metal-oracle' }),
    setlistfm: createSetlistFm({ apiKey: process.env.SETLISTFM_API_KEY ?? '' }),
  };
  return tools;
}

export function oracleProvider(): Provider {
  if (provider) return provider;
  if (process.env.MO_PROVIDER === 'anthropic') {
    provider = createAnthropic(process.env.ANTHROPIC_MODEL ? { model: process.env.ANTHROPIC_MODEL } : {});
  } else {
    provider = createOllama({
      ...(process.env.OLLAMA_HOST ? { host: process.env.OLLAMA_HOST } : {}),
      ...(process.env.OLLAMA_MODEL ? { model: process.env.OLLAMA_MODEL } : {}),
    });
  }
  return provider;
}
