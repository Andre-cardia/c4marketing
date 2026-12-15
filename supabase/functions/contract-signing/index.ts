import { handle } from './handler.ts';

// The hosted Edge worker can load this entrypoint as an imported module.
Deno.serve((req) => handle(req));
