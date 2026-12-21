import type { ActionInputs } from './inputs.js';
import type { RenderedMessage } from './template.js';
import { formatDescriptionBlockquote } from './template.js';

export const MAX_SECTION_TEXT_LENGTH = 3000;

export interface SlackMrkdwnText {
  type: 'mrkdwn';
  text: string;
}

export interface SlackPlainText {
  type: 'plain_text';
  text: string;
  emoji?: boolean;
}

export interface SlackButtonAccessory {
  type: 'button';
  text: SlackPlainText;
  url: string;
  action_id: string;
}

export interface SlackSectionBlock {
  type: 'section';
  text?: SlackMrkdwnText;
  fields?: SlackMrkdwnText[];
  accessory?: SlackButtonAccessory;
}

export interface SlackContextBlock {
  type: 'context';
  elements: SlackMrkdwnText[];
}

export type SlackBlock = SlackSectionBlock | SlackContextBlock;

export interface SlackPayload {
  text: string;
  blocks?: SlackBlock[];
}

export function truncateSlackText(text: string, maxLength = MAX_SECTION_TEXT_LENGTH): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxLength - 1))}…`;
}

export function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildSlackPayload(inputs: ActionInputs, rendered: RenderedMessage): SlackPayload {
  if (inputs.format === 'text') {
    return { text: rendered.text };
  }

  const blocks: SlackBlock[] = [];

  const headlineBlock: SlackSectionBlock = {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: truncateSlackText(rendered.headline),
    },
  };

  if (isHttpUrl(inputs.prUrl)) {
    headlineBlock.accessory = {
      type: 'button',
      text: {
        type: 'plain_text',
        text: 'Open Pull Request',
        emoji: true,
      },
      url: inputs.prUrl,
      action_id: 'open_pull_request',
    };
  }

  blocks.push(headlineBlock);

  if (inputs.prTitle.length > 0) {
    const titlePrefix = inputs.prNumber.length > 0 ? `#${inputs.prNumber} ` : '';
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: truncateSlackText(`*${titlePrefix}${inputs.prTitle}*`),
      },
    });
  }

  const fields: SlackMrkdwnText[] = [];

  if (inputs.author.length > 0) {
    fields.push({
      type: 'mrkdwn',
      text: `*Author*\n\`${inputs.author}\``,
    });
  }

  if (inputs.sourceBranch.length > 0 && inputs.targetBranch.length > 0) {
    fields.push({
      type: 'mrkdwn',
      text: `*Branches*\n\`${inputs.sourceBranch}\` → \`${inputs.targetBranch}\``,
    });
  } else if (inputs.sourceBranch.length > 0) {
    fields.push({
      type: 'mrkdwn',
      text: `*Source Branch*\n\`${inputs.sourceBranch}\``,
    });
  } else if (inputs.targetBranch.length > 0) {
    fields.push({
      type: 'mrkdwn',
      text: `*Target Branch*\n\`${inputs.targetBranch}\``,
    });
  }

  if (inputs.prNumber.length > 0 && inputs.prTitle.length === 0) {
    fields.push({
      type: 'mrkdwn',
      text: `*Pull Request*\n#${inputs.prNumber}`,
    });
  }

  if (fields.length > 0) {
    blocks.push({
      type: 'section',
      fields,
    });
  }

  if (inputs.description.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: truncateSlackText(formatDescriptionBlockquote(inputs.description)),
      },
    });
  }

  if (inputs.labels.length > 0) {
    const formattedLabels = inputs.labels.map((label) => `\`${label}\``).join(' ');
    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: truncateSlackText(`*Labels:* ${formattedLabels}`),
        },
      ],
    });
  }

  return {
    text: rendered.text,
    blocks,
  };
}
