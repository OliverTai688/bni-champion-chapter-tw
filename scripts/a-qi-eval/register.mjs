// Lets plain Node load the app's TypeScript: `@/` paths, extensionless imports, and a no-op `server-only`.
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.REPO_ROOT ??= path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('./hooks.mjs', import.meta.url);
