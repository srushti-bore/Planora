import { statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SRC_ROOT = path.resolve(process.cwd(), 'src');

function isRegularFile(filePath) {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function resolveWithExtensions(candidatePath) {
  const attempts = [
    candidatePath,
    `${candidatePath}.ts`,
    `${candidatePath}.tsx`,
    path.join(candidatePath, 'index.ts'),
    path.join(candidatePath, 'index.tsx'),
  ];
  for (const attempt of attempts) {
    if (isRegularFile(attempt)) {
      return attempt;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = resolveWithExtensions(path.join(SRC_ROOT, specifier.slice(2)));
      if (target) {
        return { shortCircuit: true, url: pathToFileURL(target).href };
      }
    }

    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
      const parentDir = path.dirname(new URL(context.parentURL).pathname);
      const normalizedParentDir =
        process.platform === 'win32' && parentDir.startsWith('/') ? parentDir.slice(1) : parentDir;
      const target = resolveWithExtensions(path.resolve(normalizedParentDir, specifier));
      if (target) {
        return { shortCircuit: true, url: pathToFileURL(target).href };
      }
    }

    return nextResolve(specifier, context);
  },
});
