// npm run ai:eval-brief --workspace backend -- --real-endpoint-yes
//
// PM-ONLY STEP (ARCH-ai-assistance §6 E-BRIEF, task IR-A24). Builders and QA never run this: they use the scripted client in
// backend/src/ai/evals/brief. This sends the 10 made-up requests (one call for each domain: 19 calls, plus 4 calls for the
// injection case without past requests, run twice to measure the model's own variation, plus at most one retry each) to the University HIPAA AI endpoint through the same
// `doorDraft@2` path the app uses, and scores the answers against pass rules P1 to P5.
//
// It refuses to run without --real-endpoint-yes, and unless the AI base URL is exactly the University endpoint. The key comes from
// the gitignored .env (npm run local:secrets). It prints COUNTS ONLY (per case and domain: kept answers, brief points, comparisons,
// drops by reason; the five rules; totals; token counts). It never prints a prompt, a reply, a quote or the key, and it writes nothing
// to any store. Put the result in docs/qa/.
import { fileURLToPath } from 'node:url';
import { OpenAiHipaaClient } from '../src/adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';
import { runBriefCli } from '../src/ai/evals/brief/cli.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
const secrets = new EnvFileProvider(ENV_FILE);

runBriefCli({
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
