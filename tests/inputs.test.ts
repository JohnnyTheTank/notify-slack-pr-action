import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GITHUB_SERVER_URL,
  DEFAULT_MESSAGE_TEMPLATE,
  extractPrNumber,
  normalizeServerUrl,
  parseBooleanInput,
  parseFormatInput,
  parseIntegerInput,
  parseLabels,
  readInputs,
  validateWebhookUrl,
} from '../src/inputs.js';

function makeGetInput(values: Record<string, string>) {
  return (name: string): string => values[name] ?? '';
}

describe('inputs parsing and validation', () => {
  it('extracts PR number from GitHub and GHES pull request URLs', () => {
    expect(extractPrNumber('https://github.com/org/repo/pull/42')).toBe('42');
    expect(extractPrNumber('https://github.com/org/repo/pull/123/files')).toBe('123');
    expect(extractPrNumber('https://github.example.com/org/repo/pull/99?w=1#diff')).toBe('99');
    expect(extractPrNumber('https://github.com/org/repo/issues/12')).toBe('');
  });

  it('parses booleans with defaults and rejects invalid values', () => {
    expect(parseBooleanInput('dry-run', '', false)).toBe(false);
    expect(parseBooleanInput('dry-run', 'TRUE', false)).toBe(true);
    expect(parseBooleanInput('fail-on-error', ' false ', true)).toBe(false);
    expect(() => parseBooleanInput('dry-run', 'yes', false)).toThrow(/expected "true" or "false"/);
  });

  it('parses integers strictly within bounds', () => {
    expect(parseIntegerInput('max-retries', '', 3, 0, 10)).toBe(3);
    expect(parseIntegerInput('max-retries', '0', 3, 0, 10)).toBe(0);
    expect(parseIntegerInput('timeout-seconds', '30', 10, 1, 60)).toBe(30);
    expect(() => parseIntegerInput('max-retries', '3abc', 3, 0, 10)).toThrow(/expected an integer/);
    expect(() => parseIntegerInput('max-retries', '11', 3, 0, 10)).toThrow(/out of range/);
    expect(() => parseIntegerInput('timeout-seconds', '0', 10, 1, 60)).toThrow(/out of range/);
  });

  it('parses format input and rejects unknown formats', () => {
    expect(parseFormatInput('')).toBe('text');
    expect(parseFormatInput('TEXT')).toBe('text');
    expect(parseFormatInput('blocks')).toBe('blocks');
    expect(() => parseFormatInput('markdown')).toThrow(/expected "text" or "blocks"/);
  });

  it('parses comma-separated labels cleanly', () => {
    expect(parseLabels('')).toEqual([]);
    expect(parseLabels(' bug , enhancement, , urgent ')).toEqual(['bug', 'enhancement', 'urgent']);
  });

  it('normalizes github server URLs and trims trailing slashes', () => {
    expect(normalizeServerUrl('')).toBe(DEFAULT_GITHUB_SERVER_URL);
    expect(normalizeServerUrl('https://github.example.com///')).toBe('https://github.example.com');
    expect(() => normalizeServerUrl('ftp://github.com')).toThrow(
      /protocol must be http: or https:/,
    );
    expect(() => normalizeServerUrl('not-a-url')).toThrow(/not a valid HTTP\(S\) URL/);
  });

  it('validates webhook URLs without leaking them in errors', () => {
    expect(validateWebhookUrl('https://hooks.slack.com/services/T000/B000/SECRET')).toBe(
      'https://hooks.slack.com/services/T000/B000/SECRET',
    );
    expect(validateWebhookUrl('http://127.0.0.1:8080/hook')).toBe('http://127.0.0.1:8080/hook');
    expect(validateWebhookUrl('http://localhost:3000/hook')).toBe('http://localhost:3000/hook');

    expect(() => validateWebhookUrl('')).toThrow(/required/);
    expect(() => validateWebhookUrl('http://hooks.slack.com/services/SECRET_TOKEN')).toThrow(
      /must use the https:\/\/ protocol/,
    );
    try {
      validateWebhookUrl('http://hooks.slack.com/services/SECRET_TOKEN');
    } catch (error) {
      expect(String(error)).not.toContain('SECRET_TOKEN');
    }
  });

  it('applies environment fallbacks for repos, server URL, and PR number', () => {
    const inputs = readInputs(
      {
        GITHUB_REPOSITORY: 'my-org/my-repo',
        GITHUB_SERVER_URL: 'https://ghes.internal/',
      },
      makeGetInput({
        'webhook-url': 'https://hooks.slack.com/services/T/B/X',
        'pr-url': 'https://ghes.internal/my-org/my-repo/pull/77',
      }),
    );

    expect(inputs.sourceRepo).toBe('my-org/my-repo');
    expect(inputs.targetRepo).toBe('my-org/my-repo');
    expect(inputs.githubServerUrl).toBe('https://ghes.internal');
    expect(inputs.prNumber).toBe('77');
    expect(inputs.messageTemplate).toBe(DEFAULT_MESSAGE_TEMPLATE);
    expect(inputs.format).toBe('text');
    expect(inputs.maxRetries).toBe(3);
    expect(inputs.timeoutSeconds).toBe(10);
    expect(inputs.failOnError).toBe(true);
    expect(inputs.dryRun).toBe(false);
    expect(inputs.writeSummary).toBe(false);
  });
});
