// tests/proxy-no-resend.test.mjs — the lanes never send the same prompt to the
// AI proxy again once it has answered. The proxy falls back across models itself
// and refuses a prompt it saw 3 times in 10 minutes (loop brake), so only a
// transport failure (no response at all) may be retried.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { claudeProvider, isTransportFailure } from '../scripts/lib/provider.mjs';
import { codexProvider } from '../scripts/tui/lib.mjs';

describe('no identical resend after the AI proxy answered', () => {
  it('turns off claude and codex built-in retries on the proxy', () => {
    assert.equal(claudeProvider({ PROXYAI_API_KEY: 'pk-x' }).env.CLAUDE_CODE_MAX_RETRIES, '0');
    const { config } = codexProvider({ PROXYAI_API_KEY: 'pk-x' });
    const table = config.slice(config.indexOf('[model_providers.proxyai]'));
    assert.match(table, /^request_max_retries = 0$/m);
    assert.match(table, /^stream_max_retries = 0$/m);
  });

  it('does not resend once the proxy answered, whatever the status or body', () => {
    for (const out of [
      'API Error: 500 {"type":"error","error":{"type":"api_error","message":"all models failed"}}',
      'API Error: 429 {"error":{"message":"rate limited"}}',
      'API Error: 400 invalid request',
      '', // a 200 with an empty body: claude exits with nothing on stdout
    ]) {
      assert.equal(isTransportFailure(out), false, JSON.stringify(out));
    }
  });

  it('retries a transport failure where no response arrived', () => {
    for (const out of [
      'API Error: Connection error.',
      'Error: read ECONNRESET',
      'connect ECONNREFUSED 1.2.3.4:443',
      'TypeError: fetch failed',
      'socket hang up',
    ]) {
      assert.equal(isTransportFailure(out), true, out);
    }
  });

  it('never retries when the proxy says it refused the prompt', () => {
    assert.equal(isTransportFailure('x-orf-fallback: refused; reason=loop_brake\nsocket hang up'), false);
    assert.equal(isTransportFailure('API Error: 429 loop_brake: same prompt 3x in 10 min (ECONNRESET earlier)'), false);
  });
});
