import { beforeEach, describe } from 'vitest';
import { makeWorld, type World } from '../workspace/world.ts';
import { answersAskTests } from './answersAsk.suite.ts';

describe('a reply is only for the question it was written for (in-memory table)', () => {
  let w: World;
  beforeEach(async () => {
    w = await makeWorld();
  });
  answersAskTests(() => w);
});
