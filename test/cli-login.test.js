// Sign-in through Claude Code's / Codex's CLI: the CLI logs in in a throwaway folder, its login goes to omp's store.
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { activate } = require('./helper');

const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
let opened = null, onClose = null;
const { provider, last } = activate({ vs: { window: {
  createTerminal: (o) => (opened = { ...o, show() {} }),
  onDidCloseTerminal: (fn) => { onClose = fn; return { dispose() {} }; },
} } });
const imported = [];
provider.importAuth = async (e) => { imported.push(e); };
provider.restart = async () => {};

(async () => {
  // Codex: identity from the token claims, expiry from `exp`; the throwaway folder is removed afterwards
  await provider.login('codex');
  assert.deepStrictEqual([opened.shellPath, opened.shellArgs], ['codex', ['login']]);
  let dir = opened.env.CODEX_HOME;
  const access = jwt({ exp: 2000000000, 'https://api.openai.com/auth': { chatgpt_account_id: 'acc-1', chatgpt_plan_type: 'pro' }, 'https://api.openai.com/profile': { email: 'Me@X.com' } });
  fs.writeFileSync(path.join(dir, 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: access, refresh_token: 'r1', id_token: jwt({}) } }));
  await onClose(opened);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(imported.pop())), { provider: 'openai-codex', credential: {
    type: 'oauth', access, refresh: 'r1', expires: 2000000000000, accountId: 'acc-1', orgId: 'acc-1', email: 'me@x.com', orgName: 'pro' } });
  assert(!fs.existsSync(dir));
  assert.match(last('notice').text, /^Signed in with Codex/);

  // Claude Code: tokens from .credentials.json, email from .claude.json
  await provider.login('claude');
  assert.deepStrictEqual([opened.shellPath, opened.shellArgs], ['claude', ['auth', 'login']]);
  dir = opened.env.CLAUDE_CONFIG_DIR;
  fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'a2', refreshToken: 'r2', expiresAt: 123, accountUuid: 'u1', organizationUuid: 'o1' } }));
  fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'Me@Y.com', organizationName: 'Max' } }));
  await onClose(opened);
  assert.deepStrictEqual(imported.pop(), { provider: 'anthropic', credential: {
    type: 'oauth', access: 'a2', refresh: 'r2', expires: 123, accountId: 'u1', email: 'me@y.com', orgId: 'o1', orgName: 'Max' } });

  // closed before signing in (or CLI missing): nothing imported, folder still removed
  await provider.login('claude');
  dir = opened.env.CLAUDE_CONFIG_DIR;
  await onClose(opened);
  assert.strictEqual(imported.length, 0);
  assert.match(last('error').text, /Claude Code sign-in did not finish/);
  assert(!fs.existsSync(dir));
})().catch((e) => { console.error(e); process.exitCode = 1; });
