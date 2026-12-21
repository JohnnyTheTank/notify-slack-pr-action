import * as core from '@actions/core';
import { buildSlackPayload } from './blocks.js';
import { readFailOnError, readInputs, validateWebhookUrl } from './inputs.js';
import { sendSlackNotification } from './slack.js';
import { renderMessage } from './template.js';

export interface RunDependencies {
  env?: NodeJS.ProcessEnv;
  getInput?: typeof core.getInput;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

async function maybeWriteSummary(
  enabled: boolean,
  status: string,
  format: string,
  prUrl: string,
  message: string,
): Promise<void> {
  if (!enabled || !process.env.GITHUB_STEP_SUMMARY) {
    return;
  }

  await core.summary
    .addHeading('Slack Pull Request Notification', 3)
    .addTable([
      [
        { data: 'Field', header: true },
        { data: 'Value', header: true },
      ],
      ['Status', status],
      ['Format', format],
      ['Pull Request', prUrl || '-'],
      ['Message', message || '-'],
    ])
    .write();
}

export async function run(deps: RunDependencies = {}): Promise<void> {
  const env = deps.env ?? process.env;
  const getInput = deps.getInput ?? core.getInput;
  const rawWebhookUrl = getInput('webhook-url').trim();

  if (rawWebhookUrl.length > 0) {
    core.setSecret(rawWebhookUrl);
  }

  let failOnError = true;
  try {
    failOnError = readFailOnError(getInput);
  } catch {
    failOnError = true;
  }

  try {
    const rawPrUrl = getInput('pr-url').trim();
    if (rawPrUrl.length === 0) {
      core.info('PR URL is empty, skipping Slack notification.');
      core.setOutput('sent', 'false');
      core.setOutput('message', '');
      core.setOutput('status-code', '');
      return;
    }

    const inputs = readInputs(env, getInput);
    failOnError = inputs.failOnError;

    const rendered = renderMessage(inputs);
    const payload = buildSlackPayload(inputs, rendered);

    core.setOutput('message', rendered.text);

    if (inputs.dryRun) {
      core.info('Dry run enabled — skipping HTTP request to Slack.');
      core.info(`Payload: ${JSON.stringify(payload, null, 2)}`);
      core.setOutput('sent', 'false');
      core.setOutput('status-code', '');
      await maybeWriteSummary(
        inputs.writeSummary,
        'Dry run (not sent)',
        inputs.format,
        inputs.prUrl,
        rendered.text,
      );
      return;
    }

    const validatedWebhookUrl = validateWebhookUrl(inputs.webhookUrl);

    const result = await sendSlackNotification({
      webhookUrl: validatedWebhookUrl,
      payload,
      maxRetries: inputs.maxRetries,
      timeoutMs: inputs.timeoutSeconds * 1000,
      fetchImpl: deps.fetchImpl,
      sleepImpl: deps.sleepImpl,
      onRetry: (attempt, maxRetries, delayMs, reason) => {
        core.warning(
          `Slack request failed (${reason}). Retrying (${attempt}/${maxRetries}) in ${delayMs}ms...`,
        );
      },
    });

    core.info(
      `Slack notification sent successfully (HTTP ${result.statusCode}, attempts: ${result.attempts}).`,
    );
    core.setOutput('sent', 'true');
    core.setOutput('status-code', String(result.statusCode));

    await maybeWriteSummary(
      inputs.writeSummary,
      `Sent (HTTP ${result.statusCode})`,
      inputs.format,
      inputs.prUrl,
      rendered.text,
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.setOutput('sent', 'false');

    if (failOnError) {
      core.setFailed(errorMessage);
    } else {
      core.warning(
        `Slack notification failed (ignored due to fail-on-error=false): ${errorMessage}`,
      );
    }
  }
}
