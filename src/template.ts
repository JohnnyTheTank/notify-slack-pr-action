import type { ActionInputs } from './inputs.js';

export interface TemplateVariables {
  'source-repo': string;
  'target-repo': string;
  'pr-url': string;
  'github-server-url': string;
  'pr-title': string;
  'pr-number': string;
  author: string;
  'source-branch': string;
  'target-branch': string;
  labels: string;
}

export interface RenderedMessage {
  headline: string;
  text: string;
}

export function buildTemplateVariables(inputs: ActionInputs): TemplateVariables {
  return {
    'source-repo': inputs.sourceRepo,
    'target-repo': inputs.targetRepo,
    'pr-url': inputs.prUrl,
    'github-server-url': inputs.githubServerUrl,
    'pr-title': inputs.prTitle,
    'pr-number': inputs.prNumber,
    author: inputs.author,
    'source-branch': inputs.sourceBranch,
    'target-branch': inputs.targetBranch,
    labels: inputs.labels.join(', '),
  };
}

export function renderTemplate(template: string, variables: TemplateVariables): string {
  return template.replace(/\{([a-z-]+)\}/g, (match, key: string) => {
    if (Object.hasOwn(variables, key)) {
      return variables[key as keyof TemplateVariables];
    }
    return match;
  });
}

export function formatDescriptionBlockquote(description: string): string {
  const normalized = description.replace(/\r\n?/g, '\n');
  return normalized
    .split('\n')
    .map((line) => (line.length > 0 ? `> ${line}` : '>'))
    .join('\n');
}

export function renderMessage(inputs: ActionInputs): RenderedMessage {
  const variables = buildTemplateVariables(inputs);
  const headline = renderTemplate(inputs.messageTemplate, variables);
  const text =
    inputs.description.length > 0
      ? `${headline}\n${formatDescriptionBlockquote(inputs.description)}`
      : headline;

  return { headline, text };
}
