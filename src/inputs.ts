import * as core from '@actions/core';

export const DEFAULT_GITHUB_SERVER_URL = 'https://github.com';

export const DEFAULT_MESSAGE_TEMPLATE =
  ':github_green: <{github-server-url}/{source-repo}|`{source-repo}`> created a <{pr-url}|*new Pull Request*> for <{github-server-url}/{target-repo}|`{target-repo}`>';

export type MessageFormat = 'text' | 'blocks';

export interface ActionInputs {
  webhookUrl: string;
  prUrl: string;
  sourceRepo: string;
  targetRepo: string;
  messageTemplate: string;
  description: string;
  prTitle: string;
  prNumber: string;
  author: string;
  sourceBranch: string;
  targetBranch: string;
  labels: string[];
  githubServerUrl: string;
  format: MessageFormat;
  maxRetries: number;
  timeoutSeconds: number;
  failOnError: boolean;
  dryRun: boolean;
  writeSummary: boolean;
}

const PR_NUMBER_REGEX = /\/pull\/(\d+)(?:[/?#]|$)/;

export function extractPrNumber(prUrl: string): string {
  const match = PR_NUMBER_REGEX.exec(prUrl);
  return match?.[1] ?? '';
}

export function parseBooleanInput(name: string, raw: string, defaultValue: boolean): boolean {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '') {
    return defaultValue;
  }
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(`Invalid input "${name}": expected "true" or "false", got "${raw}".`);
}

export function parseIntegerInput(
  name: string,
  raw: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  const normalized = raw.trim();
  if (normalized === '') {
    return defaultValue;
  }
  if (!/^\d+$/.test(normalized)) {
    throw new Error(`Invalid input "${name}": expected an integer between ${min} and ${max}.`);
  }
  const parsed = Number.parseInt(normalized, 10);
  if (parsed < min || parsed > max) {
    throw new Error(`Invalid input "${name}": value ${parsed} is out of range (${min}-${max}).`);
  }
  return parsed;
}

export function parseFormatInput(raw: string): MessageFormat {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || normalized === 'text') {
    return 'text';
  }
  if (normalized === 'blocks') {
    return 'blocks';
  }
  throw new Error(`Invalid input "format": expected "text" or "blocks", got "${raw}".`);
}

export function parseLabels(raw: string): string[] {
  return raw
    .split(',')
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim();
  const candidate = trimmed === '' ? DEFAULT_GITHUB_SERVER_URL : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(
      `Invalid input "github-server-url": "${candidate}" is not a valid HTTP(S) URL.`,
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      `Invalid input "github-server-url": protocol must be http: or https:, got "${parsed.protocol}".`,
    );
  }

  return candidate.replace(/\/+$/, '');
}

function isLocalhost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function validateWebhookUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new Error('Input "webhook-url" is required unless "dry-run" is true.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid input "webhook-url": must be a valid https:// URL.');
  }

  if (parsed.protocol === 'https:') {
    return trimmed;
  }

  if (parsed.protocol === 'http:' && isLocalhost(parsed.hostname)) {
    return trimmed;
  }

  throw new Error('Invalid input "webhook-url": must use the https:// protocol.');
}

export function readFailOnError(getInput = core.getInput): boolean {
  const raw = getInput('fail-on-error');
  const normalized = raw.trim().toLowerCase();
  return normalized !== 'false';
}

export function readInputs(
  env: NodeJS.ProcessEnv = process.env,
  getInput = core.getInput,
): ActionInputs {
  const webhookUrl = getInput('webhook-url').trim();
  const prUrl = getInput('pr-url').trim();
  const defaultRepo = (env.GITHUB_REPOSITORY ?? '').trim();
  const sourceRepo = getInput('source-repo').trim() || defaultRepo;
  const targetRepo = getInput('target-repo').trim() || defaultRepo;
  const rawTemplate = getInput('message-template');
  const messageTemplate = rawTemplate === '' ? DEFAULT_MESSAGE_TEMPLATE : rawTemplate;
  const description = getInput('description');
  const prTitle = getInput('pr-title').trim();
  const prNumber = getInput('pr-number').trim() || extractPrNumber(prUrl);
  const author = getInput('author').trim();
  const sourceBranch = getInput('source-branch').trim();
  const targetBranch = getInput('target-branch').trim();
  const labels = parseLabels(getInput('labels'));
  const githubServerUrl = normalizeServerUrl(
    getInput('github-server-url') || env.GITHUB_SERVER_URL || DEFAULT_GITHUB_SERVER_URL,
  );
  const format = parseFormatInput(getInput('format'));
  const maxRetries = parseIntegerInput('max-retries', getInput('max-retries'), 3, 0, 10);
  const timeoutSeconds = parseIntegerInput(
    'timeout-seconds',
    getInput('timeout-seconds'),
    10,
    1,
    60,
  );
  const failOnError = parseBooleanInput('fail-on-error', getInput('fail-on-error'), true);
  const dryRun = parseBooleanInput('dry-run', getInput('dry-run'), false);
  const writeSummary = parseBooleanInput('write-summary', getInput('write-summary'), false);

  return {
    webhookUrl,
    prUrl,
    sourceRepo,
    targetRepo,
    messageTemplate,
    description,
    prTitle,
    prNumber,
    author,
    sourceBranch,
    targetBranch,
    labels,
    githubServerUrl,
    format,
    maxRetries,
    timeoutSeconds,
    failOnError,
    dryRun,
    writeSummary,
  };
}
