// npm run ai:eval-summary --workspace backend -- --real-endpoint-yes
//
// PM-ONLY STEP (ARCH-ai-assistance §6 E-SUM, task IR-A29). Builders and QA never run this: they use the scripted client in
// backend/src/ai/evals/summary. This sends the 8 made-up governance cases (one call each, plus at most one retry each) to the
// University HIPAA AI endpoint through the same `committeeSummary@2` path the app uses, and scores the answers against pass rules
// P1 to P3.
//
// It refuses to run without --real-endpoint-yes, and unless the AI base URL is exactly the University endpoint. The key comes from
// the gitignored .env (npm run local:secrets). It prints COUNTS ONLY. It never prints a prompt, a reply, a quote or the key, and it
// writes nothing to any store. Put the result in docs/qa/.
import { fileURLToPath } from 'node:url';
import { OpenAiHipaaClient } from '../src/adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';
import { runSummaryCli } from '../src/ai/evals/summary/cli.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
const secrets = new EnvFileProvider(ENV_FILE);

runSummaryCli({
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
