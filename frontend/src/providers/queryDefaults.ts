/**
 * Mutation defaults of the app's query client. `networkMode: 'always'`: with the browser offline a write is not paused to be sent by itself when
 * the connection returns (the person would learn nothing and a step would go out later without them): it runs at once, and the Axios client
 * refuses it with "You are offline, so nothing was sent." (a write that is sent and not answered says "We could not tell whether it was done.").
 */
export const appMutationDefaults = { networkMode: 'always' } as const;
