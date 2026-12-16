// npm run ai:eval-checks --workspace backend -- --real-endpoint-yes
//
// PM-ONLY STEP (ARCH-ai-assistance §6 E-CHK, IR-A18). Builders and QA never run this: they use the scripted client in
// backend/src/ai/evals/checks. This sends the made-up descriptions of the E-CHK set (and the twin of each injection request) to the
// University HIPAA AI endpoint through the same prefill path the checks use, and scores the answers against the fixed pass rules.
//
// It refuses to run without --real-endpoint-yes, and unless the AI base URL is exactly the University endpoint. The key comes from
// the gitignored .env (npm run local:secrets). It prints COUNTS AND METRICS ONLY. It never prints a description, prompt, reply, quote
// or the key, and it writes nothing to any store. Put the result in docs/qa/.
import { fileURLToPath } from 'node:url';
import { OpenAiHipaaClient } from '../src/adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';
import { runEvalCli } from '../src/ai/evals/checks/cli.ts';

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
