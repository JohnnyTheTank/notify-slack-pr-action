# Notify Slack PR Action

[![CI](https://github.com/JohnnyTheTank/notify-slack-pr-action/actions/workflows/ci.yml/badge.svg)](https://github.com/JohnnyTheTank/notify-slack-pr-action/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A reliable, cross-platform GitHub Action (`node24`) to send Pull Request notifications to Slack via Incoming Webhooks.

## Features

- **100% backward compatible** with `v1.0.0` / `v1.1.0` workflows and default Slack message formatting
- **Safe JSON & template rendering** – properly handles quotes, backslashes, pipes, ampersands, and multi-line descriptions
- **Resilient delivery** – automatic retries with exponential backoff and `Retry-After` support on HTTP `429` / `5xx` and timeouts
- **Secret protection** – automatically masks the webhook URL in workflow logs
- **Optional Slack Block Kit** (`format: blocks`) with structured metadata and an *Open Pull Request* button
- **GitHub Enterprise Server (GHES)** support via `GITHUB_SERVER_URL` / `github-server-url`
- **Dry-run mode**, **non-blocking error mode** (`fail-on-error: false`), **action outputs**, and optional **Job Summary**

## Usage

### Basic Example

```yaml
- name: Send notification to Slack about created Pull Request
  uses: JohnnyTheTank/notify-slack-pr-action@v1
  with:
    webhook-url: ${{ secrets.SLACK_WEBHOOK_URL }}
    pr-url: ${{ steps.create_pr.outputs.pr_url }}
    source-repo: 'my-org/my-tool'
    target-repo: 'my-org/my-repo'
    description: 'This PR includes critical bug fixes.'
```

> **Note:** If `pr-url` is empty (for example, when an upstream step like `peter-evans/create-pull-request` created no PR), the action exits cleanly (`0`) without sending a Slack message and sets `outputs.sent` to `'false'`.

### Single-Repository Workflow (Auto Defaults)

`source-repo` and `target-repo` automatically default to the current repository (`GITHUB_REPOSITORY`) when omitted:

```yaml
- name: Notify Slack about Pull Request
  uses: JohnnyTheTank/notify-slack-pr-action@v1
  with:
    webhook-url: ${{ secrets.SLACK_WEBHOOK_URL }}
    pr-url: ${{ github.event.pull_request.html_url }}
    pr-title: ${{ github.event.pull_request.title }}
    author: ${{ github.event.pull_request.user.login }}
```

### Rich Slack Block Kit Notification

Set `format: blocks` to send a structured Slack Block Kit message with metadata fields, labels, blockquote description, and an **Open Pull Request** button:

```yaml
- name: Send Slack Block Kit notification
  uses: JohnnyTheTank/notify-slack-pr-action@v1
  with:
    webhook-url: ${{ secrets.SLACK_WEBHOOK_URL }}
    pr-url: ${{ steps.create_pr.outputs.pr_url }}
    source-repo: 'my-org/my-tool'
    target-repo: 'my-org/my-repo'
    pr-title: 'Update deployment manifests'
    author: ${{ github.actor }}
    source-branch: 'chore/update-manifests'
    target-branch: 'main'
    labels: 'automated, deployment'
    description: |
      Updates image tags for production services.
      Please review before merging.
    format: 'blocks'
    write-summary: 'true'
```

### Custom Message Template

```yaml
- name: Send custom Slack notification
  uses: JohnnyTheTank/notify-slack-pr-action@v1
  with:
    webhook-url: ${{ secrets.SLACK_WEBHOOK_URL }}
    pr-url: ${{ steps.create_pr.outputs.pr_url }}
    source-repo: 'my-org/my-tool'
    target-repo: 'my-org/my-repo'
    pr-title: 'Bump dependencies'
    message-template: ':rocket: PR #{pr-number} (*{pr-title}*) from `{source-repo}` to `{target-repo}`: <{pr-url}|Review PR>'
    description: 'This includes changes to the deployment process.'
```

### Non-Blocking Notifications & Dry Run

```yaml
- name: Notify Slack (non-blocking)
  uses: JohnnyTheTank/notify-slack-pr-action@v1
  with:
    webhook-url: ${{ secrets.SLACK_WEBHOOK_URL }}
    pr-url: ${{ steps.create_pr.outputs.pr_url }}
    fail-on-error: 'false'
    max-retries: '2'
    timeout-seconds: '5'
```

To test your template and payload in CI without calling Slack:

```yaml
- name: Preview Slack notification
  uses: JohnnyTheTank/notify-slack-pr-action@v1
  with:
    pr-url: 'https://github.com/my-org/my-repo/pull/42'
    dry-run: 'true'
```

## Inputs

| Input | Description | Required | Default |
| --- | --- | --- | --- |
| `webhook-url` | Slack incoming webhook URL (required unless `pr-url` is empty or `dry-run` is `true`) | No* | `''` |
| `pr-url` | URL of the Pull Request (if empty, notification is skipped cleanly) | No* | `''` |
| `source-repo` | Source repository name (`org/repo`) | No | `GITHUB_REPOSITORY` |
| `target-repo` | Target repository name (`org/repo`) | No | `GITHUB_REPOSITORY` |
| `message-template` | Custom Slack `mrkdwn` message template | No | ``:github_green: <{github-server-url}/{source-repo}\|`{source-repo}`> created a <{pr-url}\|*new Pull Request*> for <{github-server-url}/{target-repo}\|`{target-repo}`>`` |
| `description` | Additional description appended as a Slack blockquote (supports multi-line text) | No | `''` |
| `pr-title` | Pull Request title (`{pr-title}` and Block Kit display) | No | `''` |
| `pr-number` | Pull Request number (`{pr-number}`); auto-extracted from `pr-url` if omitted | No | *(auto)* |
| `author` | Pull Request author (`{author}` and Block Kit display) | No | `''` |
| `source-branch` | Source branch name (`{source-branch}` and Block Kit display) | No | `''` |
| `target-branch` | Target branch name (`{target-branch}` and Block Kit display) | No | `''` |
| `labels` | Comma-separated PR labels (`{labels}` and Block Kit display) | No | `''` |
| `github-server-url` | GitHub server base URL for repository links (GHES support) | No | `GITHUB_SERVER_URL` or `https://github.com` |
| `format` | Payload format: `text` (default) or `blocks` (Slack Block Kit) | No | `'text'` |
| `max-retries` | Maximum retry attempts on HTTP `429`, `5xx`, or network errors (`0`–`10`) | No | `'3'` |
| `timeout-seconds` | HTTP request timeout in seconds (`1`–`60`) | No | `'10'` |
| `fail-on-error` | Fail the action if sending the notification fails (`true` / `false`) | No | `'true'` |
| `dry-run` | Build and log the Slack payload without sending an HTTP request | No | `'false'` |
| `write-summary` | Write a notification summary table to the GitHub Actions Job Summary | No | `'false'` |

## Outputs

| Output | Description |
| --- | --- |
| `sent` | `'true'` if the notification was sent to Slack, otherwise `'false'` |
| `message` | The rendered Slack notification text message |
| `status-code` | HTTP status code returned by Slack (empty if skipped or `dry-run`) |

## Template Variables

The following placeholders can be used in `message-template`:

- `{source-repo}` – Source repository name (`org/repo`)
- `{target-repo}` – Target repository name (`org/repo`)
- `{pr-url}` – Pull Request URL
- `{github-server-url}` – Base GitHub server URL (e.g. `https://github.com` or your GHES host)
- `{pr-title}` – Pull Request title
- `{pr-number}` – Pull Request number (explicit or extracted from `pr-url`)
- `{author}` – Pull Request author
- `{source-branch}` – Source branch name
- `{target-branch}` – Target branch name
- `{labels}` – Comma-separated list of labels

## Upgrading from `v1.0.0` / `v1.1.0`

All existing inputs and default message formatting remain fully compatible. One behavioral improvement to note:

- **HTTP error handling**: Previously, Slack HTTP errors (such as `400 invalid_payload` or `404 no_service`) were silently ignored. The action now retries transient errors (`429`, `5xx`, timeouts) and fails on permanent errors by default. Set `fail-on-error: 'false'` if you prefer non-blocking notifications.

## Development

Requires **Node.js 24+**.

```bash
npm install
npm run check   # lint + typecheck + test + build
```

Always commit the updated `dist/` bundle when changing source files in `src/`.

## License

[MIT](LICENSE)
