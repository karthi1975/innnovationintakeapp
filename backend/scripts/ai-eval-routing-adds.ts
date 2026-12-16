// npm run ai:eval-routing-adds --workspace backend                                              (scripted ideal reader: no AI, no network)
// npm run ai:eval-routing-adds --workspace backend -- --real-endpoint-yes                       (PM ONLY: real endpoint, setting default)
// npm run ai:eval-routing-adds --workspace backend -- --real-endpoint-yes --setting alternate   (PM ONLY: the alternate model)
//   add --detail to either run: ids-only detail lines for each case with a wrong add or a missed need
//
// PM-ONLY STEP for the real runs (ARCH-ai-routing-adds §7, task RA-11/RA-13). Builders and QA never run it with the flag: they use the
// scripted client in backend/src/ai/evals/routingAdds. With --real-endpoint-yes this sends the 61 made-up cases (one call each, plus one
// call for each of the 6 injection cases without its injected sentence; at most one retry each) to the University HIPAA AI endpoint
// through the same `routingAdds@1` path the app uses, and scores the answers against pass rules P1 to P7.
//
// Without the flag it runs the scripted ideal reader and sends nothing. With the flag it refuses unless the AI base URL is exactly the
// University endpoint and the key is set (the gitignored .env, npm run local:secrets). It prints COUNTS AND THE P1 TO P7 RESULTS ONLY:
// never a request text, a prompt, a reply, a quote or the key. It writes nothing to any store. Put the result in docs/qa/EVAL-ai-real-runs.md.
import { fileURLToPath } from 'node:url';
import { OpenAiHipaaClient } from '../src/adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';
import { runRoutingAddsCli } from '../src/ai/evals/routingAdds/cli.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
const secrets = new EnvFileProvider(ENV_FILE);

runRoutingAddsCli({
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
