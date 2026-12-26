/** Waits before a save is tried again; `wake` ends the wait at once (the connection came back, the person signed in again, or pressed Send). */
export const retryWait = (ms: number, wake: { current: (() => void) | null }): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(t);
      wake.current = null;
      resolve();
    };
    const t = setTimeout(done, ms);
    wake.current = done;
  });
