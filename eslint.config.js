// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const eslintConfigPrettier = require('eslint-config-prettier');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');

const noPixiBarrel = {
  name: 'pixi.js',
  message:
    "Import from '@render/pixi' instead — pixi's barrel re-exports every renderer backend, which forces all of them into the initial bundle.",
};

const noPixiInternals = {
  group: ['@pixi-lib/*'],
  message:
    "Only src/render/pixi.ts reaches into pixi's internals — add the export you need there and import it from '@render/pixi'.",
};

module.exports = defineConfig([
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
      eslintPluginPrettierRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      'no-restricted-imports': ['error', { paths: [noPixiBarrel], patterns: [noPixiInternals] }],
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'rxjs',
              importNames: ['interval', 'timer', 'animationFrames'],
              message:
                'sim/ must stay deterministic and framework-agnostic: no live timers inside the simulation core. Real time enters once, at the app/ boundary.',
            },
            { name: 'pixi.js', message: 'sim/ must not depend on the rendering layer.' },
          ],
          patterns: [
            { group: ['**/render/*'], message: 'sim/ must not depend on the rendering layer.' },
            { group: ['**/app/*'], message: 'sim/ must not depend on the Angular app layer.' },
            { group: ['@pixi-lib/*'], message: 'sim/ must not depend on the rendering layer.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noPixiBarrel],
          patterns: [
            { group: ['@angular/*'], message: 'render/ must not depend on Angular.' },
            { group: ['**/app/*'], message: 'render/ must not depend on the Angular app layer.' },
            noPixiInternals,
          ],
        },
      ],
    },
  },
  {
    files: ['src/render/pixi.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/app/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@render/pixi-app',
              allowTypeImports: true,
              message:
                'Reach the render layer through PixiAppFactory, which imports it dynamically — a static import drags pixi back into the initial chunk. Type-only imports are fine.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
      eslintConfigPrettier,
    ],
    rules: {},
  },
]);
