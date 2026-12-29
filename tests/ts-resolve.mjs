import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Hook ligero para ejecutar pruebas de módulos Expo/TypeScript (imports sin extensión)
 * directamente con el soporte nativo de TypeScript en Node.js sin instalar dependencias extra.
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-zA-Z0-9]+$/.test(specifier) &&
      context.parentURL
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const candidates = [
        resolve(parentDir, `${specifier}.ts`),
        resolve(parentDir, `${specifier}.tsx`),
        resolve(parentDir, specifier, 'index.ts'),
      ];
      for (const candidate of candidates) {
        if (existsSync(candidate)) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
