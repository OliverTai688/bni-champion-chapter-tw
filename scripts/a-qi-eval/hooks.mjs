// Node module hooks for scripts/a-qi-eval: resolve `@/` to src/, add missing extensions, stub `server-only`,
// and transpile .ts/.tsx with the repo's TypeScript.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const SRC = path.join(process.env.REPO_ROOT, 'src');
function tryFile(base) {
  for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
    const f = base + ext;
    if (existsSync(f) && !f.endsWith('/')) { try { if (ext !== '' || /\.(m?js|ts|tsx|json)$/.test(f)) return f; } catch {} }
  }
  return null;
}
export async function resolve(specifier, context, next) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export{}', shortCircuit: true };
  if (specifier.startsWith('@/')) {
    const f = tryFile(path.join(SRC, specifier.slice(2)));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file://') && fileURLToPath(context.parentURL).startsWith(SRC)) {
    const f = tryFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    // Packages like next/headers are imported without an extension; Node's ESM resolver wants one.
    if (error?.code === 'ERR_MODULE_NOT_FOUND' && !specifier.startsWith('.') && !/\.[cm]?js$/.test(specifier)) return next(specifier + '.js', context);
    throw error;
  }
}

// Transpile the app's TypeScript with the repo's own compiler (type-only imports are dropped).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const ts = createRequire(path.join(process.env.REPO_ROOT, 'package.json'))('typescript');
export async function load(url, context, next) {
  if (url.startsWith('file://') && /\.tsx?$/.test(url)) {
    const file = fileURLToPath(url);
    const out = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    return { format: 'module', source: out.outputText, shortCircuit: true };
  }
  return next(url, context);
}
