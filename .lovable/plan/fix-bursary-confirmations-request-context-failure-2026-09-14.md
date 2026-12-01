# Fix Bursary confirmations request-context failure

## Changes
- Carry the signed-in session token directly into Bursary actions without a server-side middleware handoff.
- Validate that token inside each Bursary action before reading or changing funding data.
- Preserve existing university/funder scoping, retries, and real error messages.
- Verify the page repeatedly while signed in and confirm the latest build is healthy.

## Technical details
The current server middleware performs an asynchronous session check before handing control to the Bursary action. In the preview runtime, that handoff can lose the active request context and throw `No Start context found in AsyncLocalStorage`. The fix removes that handoff only for Bursary actions and authenticates from the token already carried in the action context.
