import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRetryAfterMs, SlackWebhookError, sendSlackNotification } from '../src/slack.js';

interface MockServer {
  url: string;
  close: () => Promise<void>;
}

async function startMockServer(
  handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void,
): Promise<MockServer> {
  const server = http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      handler(req, body, res);
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}/webhook`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

describe('Slack webhook HTTP client', () => {
  const servers: MockServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const server = servers.pop();
      if (server) {
        await server.close();
      }
    }
  });

  it('sends valid JSON payload and returns status code on HTTP 200', async () => {
    let receivedBody = '';
    let receivedContentType = '';

    const server = await startMockServer((req, body, res) => {
      receivedBody = body;
      receivedContentType = req.headers['content-type'] ?? '';
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
    servers.push(server);

    const result = await sendSlackNotification({
      webhookUrl: server.url,
      payload: { text: 'Hello "Slack"\n> Multi-line' },
      maxRetries: 2,
      timeoutMs: 5000,
    });

    expect(result).toEqual({ statusCode: 200, body: 'ok', attempts: 1 });
    expect(receivedContentType).toContain('application/json');
    expect(JSON.parse(receivedBody)).toEqual({ text: 'Hello "Slack"\n> Multi-line' });
  });

  it('fails fast without retrying on HTTP 400 client errors', async () => {
    let calls = 0;
    const server = await startMockServer((_req, _body, res) => {
      calls++;
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('invalid_payload');
    });
    servers.push(server);

    await expect(
      sendSlackNotification({
        webhookUrl: server.url,
        payload: { text: 'test' },
        maxRetries: 3,
        timeoutMs: 5000,
        sleepImpl: async () => {},
      }),
    ).rejects.toThrow(/HTTP 400: invalid_payload/);

    expect(calls).toBe(1);
  });

  it('retries on HTTP 429 respecting Retry-After and on HTTP 503 until success', async () => {
    let calls = 0;
    const retryDelays: number[] = [];

    const server = await startMockServer((_req, _body, res) => {
      calls++;
      if (calls === 1) {
        res.writeHead(429, { 'Retry-After': '2' });
        res.end('rate_limited');
        return;
      }
      if (calls === 2) {
        res.writeHead(503);
        res.end('service_unavailable');
        return;
      }
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(server);

    const result = await sendSlackNotification({
      webhookUrl: server.url,
      payload: { text: 'retry test' },
      maxRetries: 3,
      timeoutMs: 5000,
      sleepImpl: async (ms) => {
        retryDelays.push(ms);
      },
    });

    expect(result).toEqual({ statusCode: 200, body: 'ok', attempts: 3 });
    expect(calls).toBe(3);
    expect(retryDelays).toEqual([2000, 2000]);
  });

  it('fails after exhausting retries on persistent HTTP 500', async () => {
    let calls = 0;
    const server = await startMockServer((_req, _body, res) => {
      calls++;
      res.writeHead(500);
      res.end('internal_error');
    });
    servers.push(server);

    await expect(
      sendSlackNotification({
        webhookUrl: server.url,
        payload: { text: 'fail test' },
        maxRetries: 2,
        timeoutMs: 5000,
        sleepImpl: async () => {},
      }),
    ).rejects.toBeInstanceOf(SlackWebhookError);

    expect(calls).toBe(3);
  });

  it('aborts hanging requests on timeout and retries', async () => {
    let calls = 0;
    const server = await startMockServer((_req, _body, res) => {
      calls++;
      setTimeout(() => {
        res.writeHead(200);
        res.end('too late');
      }, 400);
    });
    servers.push(server);

    await expect(
      sendSlackNotification({
        webhookUrl: server.url,
        payload: { text: 'timeout test' },
        maxRetries: 1,
        timeoutMs: 50,
        sleepImpl: async () => {},
      }),
    ).rejects.toThrow(/failed after 2 attempt/);

    expect(calls).toBe(2);
  });

  it('parses numeric and HTTP-date Retry-After headers safely', () => {
    expect(parseRetryAfterMs(null)).toBeNull();
    expect(parseRetryAfterMs('5')).toBe(5000);
    expect(parseRetryAfterMs('999')).toBe(30_000);
    expect(parseRetryAfterMs('invalid')).toBeNull();

    const futureDate = new Date(Date.now() + 5000).toUTCString();
    const parsed = parseRetryAfterMs(futureDate);
    expect(parsed).not.toBeNull();
    expect(parsed ?? 0).toBeGreaterThanOrEqual(0);
    expect(parsed ?? 0).toBeLessThanOrEqual(30_000);
  });
});
