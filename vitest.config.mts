import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        // Type declarations contain no executable runtime lines.
        'src/**/*.d.ts',
        // Next.js root framework bootstrap/layout entrypoints wired at runtime.
        'src/instrumentation.ts',
        'src/app/layout.tsx',
        'src/app/page.tsx',
        // Drizzle schema definitions and DB pool singleton are structural declarations.
        'src/db/schema.ts',
        'src/db/client.ts',
        // Phase 3+ agent and Phase 4+ chat UI placeholders (.gitkeep only in Phase 1B).
        'src/agent/**',
        'src/components/chat/**',
      ],
      thresholds: {
        lines: 80,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          include: ['tests/ui/**/*.test.{ts,tsx}'],
          setupFiles: ['tests/ui/setup.ts'],
          environment: 'jsdom',
        },
      },
      {
        extends: true,
        test: {
          name: 'agent',
          include: ['tests/agent/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          setupFiles: ['tests/integration/setup.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'live',
          include: ['tests/live/**/*.test.ts'],
          setupFiles: ['tests/integration/setup.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
