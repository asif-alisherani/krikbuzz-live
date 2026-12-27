// Test-only safety guard: no provider requests from synthetic worker tests.
globalThis.fetch=async()=>{throw new Error('External network disabled in synthetic test')};
