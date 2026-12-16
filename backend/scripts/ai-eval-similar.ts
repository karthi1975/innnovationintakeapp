// npm run ai:eval-similar --workspace backend                                   (words only: deterministic, no AI, no network)
// npm run ai:eval-similar --workspace backend -- --real --real-endpoint-yes     (PM ONLY: both embedding models)
//
// PM-ONLY STEP for --real (ARCH-ai-assistance §6, C3 E-SIM; IR-A12). Builders and QA never run it: they use the fake embedding client in
// backend/src/ai/evals/similar. With --real this sends the 40 made-up requests of the evaluation set, once per model (text-embedding-3-small,
// then text-embedding-3-large), one call each (plus at most two retries), to the University HIPAA embeddings endpoint.
//
// It refuses to run --real without --real-endpoint-yes, unless the base URL is exactly the University endpoint, and without the key (from
// the gitignored .env, npm run local:secrets). It prints METRICS ONLY (counts, ratios, thresholds, token counts, case ids). It never prints
// request text, a vector or the key, and it writes nothing to any store. Put the result in docs/qa/.
import { fileURLToPath } from 'node:url';
import { OpenAiEmbeddingClient } from '../src/adapters/openai/OpenAiEmbeddingClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';
import { runSimilarCli } from '../src/ai/evals/similar/cli.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
const secrets = new EnvFileProvider(ENV_FILE);

runSimilarCli({
  argv: process.argv.slice(2),
  env: process.env,
  secrets,
  makeClient: (spec, baseUrl) => new OpenAiEmbeddingClient({ secrets, baseUrl, model: spec.model, dimensions: spec.dimensions }),
  print: (line) => console.log(line),
}).then(
  (code) => process.exit(code),
  (error: unknown) => {
    // The name only: never a message.
    console.error(error instanceof Error ? error.name : 'Error');
    process.exit(1);
  },
);
