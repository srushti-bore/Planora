import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettierConfig from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';

function banLayers(layers) {
  return layers.map((layer) => ({
    group: [`@/${layer}/*`, `@/${layer}`, `**/${layer}/**`, `../**/${layer}/**`],
    message: `Architecture boundary violation: this layer must not import from "${layer}".`,
  }));
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettierConfig,
  {
    files: ['src/app/api/**/*.ts', 'src/app/api/**/*.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: banLayers(['repositories', 'db']) }],
    },
  },
  {
    files: ['src/components/**/*.ts', 'src/components/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: banLayers(['services', 'repositories', 'db', 'agent']) },
      ],
    },
  },
  {
    files: ['src/agent/**/*.ts', 'src/agent/**/*.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: banLayers(['repositories', 'db']) }],
    },
  },
  {
    files: ['src/services/**/*.ts', 'src/services/**/*.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: banLayers(['agent', 'app', 'components']) }],
    },
  },
  {
    files: ['src/repositories/**/*.ts', 'src/repositories/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: banLayers(['services', 'agent', 'app', 'components']) },
      ],
    },
  },
  {
    files: ['src/db/**/*.ts', 'src/db/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: banLayers([
            'services',
            'repositories',
            'agent',
            'app',
            'components',
            'validation',
          ]),
        },
      ],
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'coverage/**', 'next-env.d.ts']),
]);

export default eslintConfig;
