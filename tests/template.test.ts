import { describe, expect, it } from 'vitest';
import { type ActionInputs, DEFAULT_MESSAGE_TEMPLATE } from '../src/inputs.js';
import { formatDescriptionBlockquote, renderMessage } from '../src/template.js';

function baseInputs(overrides: Partial<ActionInputs> = {}): ActionInputs {
  return {
    webhookUrl: 'https://hooks.slack.com/services/T000/B000/XXX',
    prUrl: 'https://github.com/my-org/my-repo/pull/42',
    sourceRepo: 'my-org/my-tool',
    targetRepo: 'my-org/my-repo',
    messageTemplate: DEFAULT_MESSAGE_TEMPLATE,
    description: '',
    prTitle: '',
    prNumber: '42',
    author: '',
    sourceBranch: '',
    targetBranch: '',
    labels: [],
    githubServerUrl: 'https://github.com',
    format: 'text',
    maxRetries: 3,
    timeoutSeconds: 10,
    failOnError: true,
    dryRun: false,
    writeSummary: false,
    ...overrides,
  };
}

describe('template rendering and backward compatibility', () => {
  it('produces byte-identical default output to v1.1.0 on github.com', () => {
    const rendered = renderMessage(baseInputs());
    expect(rendered.text).toBe(
      ':github_green: <https://github.com/my-org/my-tool|`my-org/my-tool`> created a <https://github.com/my-org/my-repo/pull/42|*new Pull Request*> for <https://github.com/my-org/my-repo|`my-org/my-repo`>',
    );
  });

  it('produces byte-identical single-line description output to v1.1.0', () => {
    const rendered = renderMessage(
      baseInputs({ description: 'This PR includes critical bug fixes.' }),
    );
    expect(rendered.text).toBe(
      ':github_green: <https://github.com/my-org/my-tool|`my-org/my-tool`> created a <https://github.com/my-org/my-repo/pull/42|*new Pull Request*> for <https://github.com/my-org/my-repo|`my-org/my-repo`>\n> This PR includes critical bug fixes.',
    );
  });

  it('formats multi-line descriptions cleanly as Slack blockquotes and produces valid JSON', () => {
    const description =
      'Line 1 with "quotes" and \\backslash\\\r\n\r\nLine 3 with | pipe & ampersand';
    expect(formatDescriptionBlockquote(description)).toBe(
      '> Line 1 with "quotes" and \\backslash\\\n>\n> Line 3 with | pipe & ampersand',
    );

    const rendered = renderMessage(baseInputs({ description }));
    const serialized = JSON.stringify({ text: rendered.text });
    expect(() => JSON.parse(serialized)).not.toThrow();
    expect(JSON.parse(serialized).text).toBe(rendered.text);
  });

  it('safely handles characters that previously broke sed (|, &, \\, $&)', () => {
    const rendered = renderMessage(
      baseInputs({
        prUrl: 'https://github.com/my-org/my-repo/pull/42?a=1&b=2',
        prTitle: 'Fix | pipe & $1 \\ escape',
        messageTemplate: 'PR #{pr-number}: {pr-title} -> {pr-url}',
      }),
    );

    expect(rendered.text).toBe(
      'PR #42: Fix | pipe & $1 \\ escape -> https://github.com/my-org/my-repo/pull/42?a=1&b=2',
    );
  });

  it('does not recursively replace placeholders inside substituted values', () => {
    const rendered = renderMessage(
      baseInputs({
        prTitle: 'Mentions {source-repo} literally',
        messageTemplate: '{pr-title} ({source-repo})',
      }),
    );

    expect(rendered.text).toBe('Mentions {source-repo} literally (my-org/my-tool)');
  });

  it('supports all new template variables and preserves unknown placeholders', () => {
    const rendered = renderMessage(
      baseInputs({
        githubServerUrl: 'https://ghes.example.com',
        prTitle: 'Bump deps',
        prNumber: '108',
        author: 'octocat',
        sourceBranch: 'chore/deps',
        targetBranch: 'main',
        labels: ['dependencies', 'automated'],
        messageTemplate:
          '[{pr-number}] {pr-title} by {author} ({source-branch}->{target-branch}) [{labels}] {github-server-url} {unknown}',
      }),
    );

    expect(rendered.text).toBe(
      '[108] Bump deps by octocat (chore/deps->main) [dependencies, automated] https://ghes.example.com {unknown}',
    );
  });
});
