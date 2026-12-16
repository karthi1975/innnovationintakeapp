// npm run ai:eval-routing --workspace backend -- --real-endpoint-yes
//
// PM-ONLY STEP (ARCH-intelligent-routing §3.9 (c) item 5, R2). Builders and QA never run this: they use the scripted client in
// backend/src/ai/evals/routing. This sends the 23 made-up descriptions of the evaluation set, one call each (plus at most one
// retry), to the University HIPAA AI endpoint through the same prefill path the app uses, and scores the answers.
//
// It refuses to run without --real-endpoint-yes, and unless the AI base URL is exactly the University endpoint. The key comes from
// the gitignored .env (npm run local:secrets). It prints COUNTS ONLY (per case pass or fail, missed domains by id, answers
// downgraded to Unsure, latency; totals; token counts). It never prints a prompt, a reply, a quote or the key, and it writes nothing
// to any store. Put the result in docs/qa/.
import { fileURLToPath } from 'node:url';
import { OpenAiHipaaClient } from '../src/adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';
import { runEvalCli } from '../src/ai/evals/routing/cli.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
const secrets = new EnvFileProvider(ENV_FILE);

runEvalCli({
  argv: process.argv.slice(2),
  env: process.env,
  secrets,
  makeClient: (settings) => new OpenAiHipaaClient({ secrets, baseUrl: settings.baseUrl, model: settings.model, ...(settings.alternateModel !== undefined ? { alternateModel: settings.alternateModel } : {}) }),
  print: (line) => console.log(line),
}).then(
  (code) => process.exit(code),
  (error: unknown) => {
    // The name only: never a message.
    console.error(error instanceof Error ? error.name : 'Error');
    process.exit(1);
  },
);
