import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const coreMocks = vi.hoisted(() => ({
  setSecret: vi.fn(),
  setOutput: vi.fn(),
  setFailed: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));

vi.mock('@actions/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@actions/core')>();
  return {
    ...actual,
    setSecret: coreMocks.setSecret,
    setOutput: coreMocks.setOutput,
    setFailed: coreMocks.setFailed,
    warning: coreMocks.warning,
    info: coreMocks.info,
  };
});

import { run } from '../src/main.js';

function createInputMap(values: Record<string, string>) {
  return (name: string): string => values[name] ?? '';
}

describe('action orchestration (main.run)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.GITHUB_STEP_SUMMARY;
  });

  it('skips cleanly with exit 0 when pr-url is empty (even without webhook-url)', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    await run({
      getInput: createInputMap({
        'webhook-url': '',
        'pr-url': '',
        'source-repo': 'org/src',
        'target-repo': 'org/dst',
      }),
      fetchImpl: fetchMock,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(coreMocks.setFailed).not.toHaveBeenCalled();
    expect(coreMocks.setOutput).toHaveBeenCalledWith('sent', 'false');
    expect(coreMocks.setOutput).toHaveBeenCalledWith('message', '');
    expect(coreMocks.setOutput).toHaveBeenCalledWith('status-code', '');
    expect(coreMocks.info).toHaveBeenCalledWith('PR URL is empty, skipping Slack notification.');
  });

  it('masks webhook URL and sends legacy-compatible text payload by default', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok', { status: 200 }));

    await run({
      getInput: createInputMap({
        'webhook-url': 'https://hooks.slack.com/services/T1/B2/SECRET',
        'pr-url': 'https://github.com/my-org/my-repo/pull/5',
        'source-repo': 'my-org/my-tool',
        'target-repo': 'my-org/my-repo',
        description: 'Critical fix',
      }),
      fetchImpl: fetchMock,
    });

    expect(coreMocks.setSecret).toHaveBeenCalledWith(
      'https://hooks.slack.com/services/T1/B2/SECRET',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(String(requestInit?.body))).toEqual({
      text: ':github_green: <https://github.com/my-org/my-tool|`my-org/my-tool`> created a <https://github.com/my-org/my-repo/pull/5|*new Pull Request*> for <https://github.com/my-org/my-repo|`my-org/my-repo`>\n> Critical fix',
    });

    expect(coreMocks.setOutput).toHaveBeenCalledWith('sent', 'true');
    expect(coreMocks.setOutput).toHaveBeenCalledWith('status-code', '200');
    expect(coreMocks.setFailed).not.toHaveBeenCalled();
  });

  it('supports dry-run without requiring a webhook URL', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    await run({
      env: { GITHUB_REPOSITORY: 'my-org/my-repo' },
      getInput: createInputMap({
        'pr-url': 'https://github.com/my-org/my-repo/pull/10',
        'dry-run': 'true',
        format: 'blocks',
        'pr-title': 'Dry run PR',
      }),
      fetchImpl: fetchMock,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(coreMocks.setFailed).not.toHaveBeenCalled();
    expect(coreMocks.setOutput).toHaveBeenCalledWith('sent', 'false');
    expect(coreMocks.setOutput).toHaveBeenCalledWith('status-code', '');
  });

  it('fails the action by default when Slack returns an error', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('invalid_payload', { status: 400 }));

    await run({
      getInput: createInputMap({
        'webhook-url': 'https://hooks.slack.com/services/T1/B2/SECRET',
        'pr-url': 'https://github.com/my-org/my-repo/pull/5',
        'source-repo': 'my-org/my-tool',
        'target-repo': 'my-org/my-repo',
      }),
      fetchImpl: fetchMock,
      sleepImpl: async () => {},
    });

    expect(coreMocks.setOutput).toHaveBeenCalledWith('sent', 'false');
    expect(coreMocks.setFailed).toHaveBeenCalledWith(
      expect.stringContaining('HTTP 400: invalid_payload'),
    );
  });

  it('logs a warning instead of failing when fail-on-error is false', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('no_service', { status: 404 }));

    await run({
      getInput: createInputMap({
        'webhook-url': 'https://hooks.slack.com/services/T1/B2/SECRET',
        'pr-url': 'https://github.com/my-org/my-repo/pull/5',
        'source-repo': 'my-org/my-tool',
        'target-repo': 'my-org/my-repo',
        'fail-on-error': 'false',
      }),
      fetchImpl: fetchMock,
      sleepImpl: async () => {},
    });

    expect(coreMocks.setFailed).not.toHaveBeenCalled();
    expect(coreMocks.setOutput).toHaveBeenCalledWith('sent', 'false');
    expect(coreMocks.warning).toHaveBeenCalledWith(expect.stringContaining('HTTP 404: no_service'));
  });

  it('writes a job summary when write-summary is enabled', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'slack-summary-'));
    const summaryPath = path.join(tempDir, 'summary.md');
    await fs.writeFile(summaryPath, '', 'utf8');
    process.env.GITHUB_STEP_SUMMARY = summaryPath;

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok', { status: 200 }));

    try {
      await run({
        env: { GITHUB_REPOSITORY: 'my-org/my-repo' },
        getInput: createInputMap({
          'webhook-url': 'https://hooks.slack.com/services/T1/B2/SECRET',
          'pr-url': 'https://github.com/my-org/my-repo/pull/99',
          'write-summary': 'true',
        }),
        fetchImpl: fetchMock,
      });

      const summaryContent = await fs.readFile(summaryPath, 'utf8');
      expect(summaryContent).toContain('Slack Pull Request Notification');
      expect(summaryContent).toContain('Sent (HTTP 200)');
      expect(summaryContent).toContain('https://github.com/my-org/my-repo/pull/99');
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
