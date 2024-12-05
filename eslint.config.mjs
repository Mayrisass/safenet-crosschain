import globals from 'globals'
import tseslint from 'typescript-eslint'
import prettier from 'eslint-plugin-prettier/recommended'
import eslint from '@eslint/js'
import noOnlyTests from 'eslint-plugin-no-only-tests'

export default [
  {
    ignores: ['**/dist']
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-console': 'error',
      '@typescript-eslint/interface-name-prefix': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ],
      'noOnlyTests/no-only-tests': 'error'
    },
    plugins: {
      noOnlyTests
    }
  },
  {
    files: ['processor-service/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest
      }
    }
  },
  {
    files: ['contracts/script/**/*.ts'],
    rules: {
      // Allow `console.log` in Hardhat scripts
      'no-console': 'off'
    }
  },
  prettier
]
