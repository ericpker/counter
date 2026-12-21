// Shared JavaScript rules. Declare additional script globals at their point of use.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['**/.venv/**', '**/coverage/**', '**/dist/**'] },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'array-callback-return': 'error',
      'no-promise-executor-return': 'error',
      'no-self-compare': 'error',
      'no-template-curly-in-string': 'error',
      'no-unused-vars': ['error', { caughtErrors: 'none' }],
    },
  },
  { files: ['**/*.js'], ignores: ['**/sw.js', '**/build.js', '**/*.test.js'],
    languageOptions: { globals: globals.browser } },
  { files: ['**/sw.js'], languageOptions: { globals: globals.serviceworker } },
  {
    files: ['**/*.cjs', '**/build.js', '**/*.test.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  { files: ['**/*.mjs'], languageOptions: { globals: globals.nodeBuiltin } },
  // Browser tests also execute callbacks in the page.
  { files: ['**/test/browser.mjs'], languageOptions: { globals: globals.browser } },
];
