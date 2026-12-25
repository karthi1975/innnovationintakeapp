# Send and Reply when the answer is lost (S43)

Part of S28 (Send) and S29 (Reply), decision D-101. Written from the code on 2026-12-25.

**Today.** `SubmissionForm.send()` makes both steps (`submit`, `respondInfo`). When the answer is lost the page says "We could not reach the server.". A second press sends the old version and says "Someone else changed this request.", which is untrue.

**Reused as it is.** `components/reviewer/ReadAgainProvider.tsx` (write gate), `answerLost.ts` (`isAnswerLost`, `readFresh`, `useReadAgain`), `LostNotice.tsx`, `WriteBlocked`, `WriteOffline`, and `pages/Workspace/useSaveAfterDoubt.ts` (always `catchUp(0)` when the doubt ends, `retry()` only if something was held).

**To build**

1. Move `send()` out of `SubmissionForm.tsx` into `components/submission/useSend.ts` (the file is over 300 lines).
2. Wrap the form and the reply page in `ReadAgainProvider` with the keys of this request and of the person's own list.
3. In the catch of `send()`: `isAnswerLost(error)` shows `LostNotice` with `what="sent"`: "We could not tell whether it was sent." Offline: "You are offline, so nothing was sent."
4. Reload. The request was sent (it left draft, or left "more information"): go to the Sent page; for a reply, keep who asked from before the read. Not sent: stay, the text is kept, and Send works again. The read failed: the notice stays, and Reload can be pressed again.
5. "Someone else changed this request." only when that is true.

**Tests.** `test/lostWrite.ts` on the `/transitions` call, for Send and for Reply: taken, not taken, read failed, offline, pressed twice.

**Two forms on the reply page (S26).** `useAutosave({ viewId: 'round1', viewIdOf: (id) => (id === 'info.response' || isFollowUpId(id) ? 'infoResponse' : undefined), readCurrent, ... })`.
