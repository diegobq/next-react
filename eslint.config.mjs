import { FlatCompat } from '@eslint/eslintrc'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'
import prettierPlugin from 'eslint-plugin-prettier'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import unusedImports from 'eslint-plugin-unused-imports'
import { dirname } from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const compat = new FlatCompat({
  baseDirectory: __dirname,
})

// Enforce that any file importing firebase-admin also marks itself server-only,
// so the service account secret can never leak into a client bundle.
const requireServerOnlyRule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require server-only guard when importing firebase-admin.',
    },
    messages: {
      missing:
        "Files importing 'firebase-admin' must also 'import \"server-only\"'.",
    },
    schema: [],
  },
  create(context) {
    let importsFirebaseAdmin = false
    let importsServerOnly = false

    return {
      ImportDeclaration(node) {
        const source = String(node.source.value ?? '')
        if (
          source === 'firebase-admin' ||
          source.startsWith('firebase-admin/')
        ) {
          importsFirebaseAdmin = true
        }
        if (source === 'server-only' && node.specifiers.length === 0) {
          importsServerOnly = true
        }
      },
      'Program:exit'(node) {
        if (importsFirebaseAdmin && !importsServerOnly) {
          context.report({ node, messageId: 'missing' })
        }
      },
    }
  },
}

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  ...compat.extends('prettier'),
  {
    plugins: {
      prettier: prettierPlugin,
    },
    rules: {
      'prettier/prettier': [
        'error',
        {
          semi: false,
          singleQuote: true,
          trailingComma: 'es5',
        },
      ],
    },
  },
  {
    plugins: {
      'simple-import-sort': simpleImportSort,
    },
    rules: {
      'no-console': ['error', { allow: ['error'] }],
      'sort-imports': 'off', // Disable ESLint's built-in rule
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
    },
  },
  {
    plugins: {
      'unused-imports': unusedImports,
    },
    rules: {
      'no-unused-vars': 'off', // Disable base ESLint rule
      '@typescript-eslint/no-unused-vars': 'off', // Disable TS ESLint rule
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'error', // or 'error' if you prefer it to be an error
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    plugins: {
      'server-only-guard': {
        rules: {
          'require-server-only': requireServerOnlyRule,
        },
      },
    },
    rules: {
      'server-only-guard/require-server-only': 'error',
    },
  },
  {
    // Global ignores.
    // node_modules/ and .next/ are typically ignored by default by ESLint v9+
    // and/or eslint-config-next, but we are being explicit here for clarity.
    ignores: [
      'node_modules/',
      '.next/',
      'out/', // For Next.js static export output
      'build/', // For Next.js production build output (if not using 'out')
      'packages/*/dist/', // Built package output (tsup/tsc artifacts)
      // Ignore config files
      'next.config.ts',
    ],
  },
]

export default eslintConfig
