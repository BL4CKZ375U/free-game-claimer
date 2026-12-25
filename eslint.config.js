// ESLint (flat config). `npm run lint`.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'node_modules/'] },
  js.configs.recommended,
  {
    // Extension code: background (module), popup (module), shared constants.
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, chrome: 'readonly', browser: 'readonly' },
    },
  },
  {
    // Page scripts: classic scripts injected into store tabs, sharing the FGC helper.
    files: ['src/content/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, chrome: 'readonly', browser: 'readonly', FGC: 'writable' },
    },
  },
  {
    files: ['tools/**/*.mjs', 'eslint.config.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node, ...globals.webextensions } },
  },
  {
    files: ['tests/**/*.cjs', 'tools/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser, chrome: 'readonly' } },
  },
  {
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
      'no-implicit-globals': 'error',
      // Never build HTML from strings in extension code (page data could be in them).
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Build DOM nodes instead (page data must never become HTML).' },
        { property: 'outerHTML', message: 'Build DOM nodes instead.' },
        { property: 'insertAdjacentHTML', message: 'Build DOM nodes instead.' },
      ],
      'no-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    // Test pages are mock HTML written by the tests themselves.
    files: ['tests/**/*.cjs', 'tools/**/*.cjs'],
    rules: { 'no-restricted-properties': 'off' },
  },
];
