import { describe, expect, it } from 'vitest';
import { buildSlackPayload, MAX_SECTION_TEXT_LENGTH, truncateSlackText } from '../src/blocks.js';
import { type ActionInputs, DEFAULT_MESSAGE_TEMPLATE } from '../src/inputs.js';
import { renderMessage } from '../src/template.js';

function makeInputs(overrides: Partial<ActionInputs> = {}): ActionInputs {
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
    format: 'blocks',
    maxRetries: 3,
    timeoutSeconds: 10,
    failOnError: true,
    dryRun: false,
    writeSummary: false,
    ...overrides,
  };
}

describe('Slack Block Kit payload builder', () => {
  it('returns plain { text } payload when format is text', () => {
    const inputs = makeInputs({ format: 'text' });
    const rendered = renderMessage(inputs);
    const payload = buildSlackPayload(inputs, rendered);

    expect(payload).toEqual({ text: rendered.text });
    expect(payload.blocks).toBeUndefined();
  });

  it('builds Block Kit payload with button accessory, metadata, description, and labels', () => {
    const inputs = makeInputs({
      prTitle: 'Upgrade dependencies',
      author: 'JohnnyTheTank',
      sourceBranch: 'feat/upgrade',
      targetBranch: 'main',
      description: 'Updates Node runtime to 24.\nAdds automated tests.',
      labels: ['enhancement', 'ci'],
    });
    const rendered = renderMessage(inputs);
    const payload = buildSlackPayload(inputs, rendered);

    expect(payload.text).toBe(rendered.text);
    expect(payload.blocks).toHaveLength(5);

    const headline = payload.blocks?.[0];
    expect(headline?.type).toBe('section');
    if (headline?.type === 'section') {
      expect(headline.accessory?.url).toBe('https://github.com/my-org/my-repo/pull/42');
      expect(headline.accessory?.text.text).toBe('Open Pull Request');
    }

    const title = payload.blocks?.[1];
    expect(title?.type).toBe('section');
    if (title?.type === 'section') {
      expect(title.text?.text).toBe('*#42 Upgrade dependencies*');
    }

    const metadata = payload.blocks?.[2];
    expect(metadata?.type).toBe('section');
    if (metadata?.type === 'section') {
      expect(metadata.fields?.map((f) => f.text)).toEqual([
        '*Author*\n`JohnnyTheTank`',
        '*Branches*\n`feat/upgrade` → `main`',
      ]);
    }

    const desc = payload.blocks?.[3];
    expect(desc?.type).toBe('section');
    if (desc?.type === 'section') {
      expect(desc.text?.text).toBe('> Updates Node runtime to 24.\n> Adds automated tests.');
    }

    const labels = payload.blocks?.[4];
    expect(labels?.type).toBe('context');
    if (labels?.type === 'context') {
      expect(labels.elements[0]?.text).toBe('*Labels:* `enhancement` `ci`');
    }
  });

  it('omits button accessory when pr-url is not a valid HTTP(S) URL', () => {
    const inputs = makeInputs({ prUrl: 'not-a-valid-url', prNumber: '' });
    const rendered = renderMessage(inputs);
    const payload = buildSlackPayload(inputs, rendered);

    const headline = payload.blocks?.[0];
    expect(headline?.type).toBe('section');
    if (headline?.type === 'section') {
      expect(headline.accessory).toBeUndefined();
    }
  });

  it('truncates excessively long descriptions safely within Slack block limits', () => {
    const longDescription = 'a'.repeat(4000);
    const inputs = makeInputs({ description: longDescription });
    const rendered = renderMessage(inputs);
    const payload = buildSlackPayload(inputs, rendered);

    const descBlock = payload.blocks?.find(
      (block) => block.type === 'section' && block.text?.text.startsWith('> '),
    );
    expect(descBlock?.type).toBe('section');
    if (descBlock?.type === 'section') {
      expect(descBlock.text?.text.length).toBe(MAX_SECTION_TEXT_LENGTH);
      expect(descBlock.text?.text.endsWith('…')).toBe(true);
    }

    expect(truncateSlackText('short', 10)).toBe('short');
    expect(truncateSlackText('12345678901', 10)).toBe('123456789…');
  });
});
