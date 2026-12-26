import { escape, welcomePage } from './account-welcome.mjs';
import { siteBaseCss, siteNavHtml } from './site-chrome.mjs';
export { escape } from './account-welcome.mjs';
export function accountPage({
  user,
  tokens = [],
  message = '',
  recoveryCode = '',
  token = '',
  mode = 'login',
  returnTo = '/workspace/',
  socialProviders = [],
  hasPassword = true,
  socialContent,
  providerPreview = false,
  // Design and Manage Pro (billing.mjs), or null when billing is off.
  pro = null,
  // Shown in the phone app's sign-in sheet: no menu to wander off into.
  inApp = false,
}) {
  const input = (name, label, type = 'text', extra = '', hint = '') =>
    `<div><label>${label}<input name="${name}" type="${type}" required ${extra}${hint ? ` aria-describedby="${name}-hint"` : ''}></label>${hint ? `<small id="${name}-hint" class="field-hint">${hint}</small>` : ''}</div>`;
  const pass = (
    name = 'password',
    label = 'Password',
    auto = 'current-password',
  ) =>
    input(
      name,
      label,
      'password',
      `minlength="12" maxlength="128" autocomplete="${auto}"`,
      auto === 'new-password'
        ? 'Use 12–128 characters. A few memorable words work well.'
        : '',
    );
  // After joining or recovering there is one thing to do: keep the code. The account settings,
  // deletion included, stay on the account page and are not shown here.
  const codePage = !!(user && recoveryCode && socialContent === undefined);
  const returnField = `<input type="hidden" name="returnTo" value="${escape(returnTo)}">`;
  const form = (action, fields, button) =>
    `<form method="post" action="/auth/${action}">${fields}${returnField}<button>${button}</button></form>`;
  if (!user && socialContent === undefined)
    return welcomePage({
      mode,
      returnTo,
      message,
      socialProviders,
      providerPreview,
    });
  let body;
  if (socialContent !== undefined) body = socialContent;
  else if (codePage) {
    const next =
      returnTo === '/workspace/'
        ? { button: 'Continue to my land', words: 'Next, you add your land. If you kept a sketch, it is waiting there in this tab.' }
        : { button: 'Continue to the co-op', words: 'Next, you go back to where you were.' };
    body = `<h1>Welcome, ${escape(user.displayName)}</h1><p>You are signed in as <strong>${escape(user.username)}</strong>. One thing before you go on.</p><section><h2>Save your recovery code now</h2><p>This is shown once. Copy it, write it down or keep it in your password manager. It is the only way back in if you forget your password. Anyone with it can reset your account.</p><code>${escape(recoveryCode)}</code></section><p class="account-actions"><a class="button" href="${escape(returnTo)}">I saved it. ${next.button}</a></p><p>${next.words}</p>`;
  } else {
    body = `<h1>Your account</h1><p>Signed in as <strong>${escape(user.displayName)}</strong> (${escape(user.username)}).</p>`;
    body += `<p class="account-actions"><a class="button" href="${escape(returnTo)}">${returnTo === '/workspace/' ? 'Open your co-ops' : 'Continue to your co-op'}</a><a href="/network/">Explore projects</a></p>`;
    if (pro)
      body += `<section class="account-pro"><h2>Design and Manage Pro</h2>${
        pro.pro
          ? `<p>You are a Pro member. ${Number(pro.layoutsThisMonth)} of ${Number(pro.layoutsPerMonth)} scored layouts used this month. Each plan you keep opens as a document to print${pro.guide ? ', and you can ask the AI guide about it' : ''}, under Plan my land.</p>`
          : `<p>Your first scored plan is free. Pro adds up to ${Number(pro.layoutsPerMonth)} scored layouts a month, a document to print for each plan you keep${pro.guide ? ', and an AI guide to ask about your plans' : ''}. Sketches are always free.</p><form method="post" action="/billing/checkout"><button class="button" type="submit">See Design and Manage Pro</button></form>`
      }${pro.hasCustomer ? '<form method="post" action="/billing/portal"><button type="submit">Manage subscription</button></form>' : ''}<p class="small">Payment is taken by Stripe on Stripe’s own pages. VergeCommon never sees your card.</p></section>`;
    if (token)
      body += `<section><h2>Copy your device or agent token</h2><p>Shown once. Store it securely; paste it only into your trusted VergeCommon client.</p><code>${escape(token)}</code></section>`;
    body += `<details class="account-devices"${token ? ' open' : ''}><summary>Devices and agents${tokens.length ? ` · ${tokens.length} connected` : ''}</summary><p>You can use VergeCommon in this browser without setting anything up here. Open this section to connect a separate app or an AI agent.</p><p>A token is an access key. Create a separate one per device or agent and choose what it can do. Tokens expire after 90 days. Revoke lost devices here; access ends on their next request.</p>${form('token', input('label', 'Device or agent name', 'text', 'maxlength="80"') + '<label>Permissions<select name="scope"><option value="app:read">App: read my co-ops</option><option value="app:write">App: read and participate</option><option value="mcp:read">Agent: read my co-ops</option><option value="mcp:write">Agent: read and limited participation</option></select></label>', 'Create token')}<ul>${tokens.map((t) => `<li>${escape(t.label)} — ${escape(JSON.parse(t.scopes).join(', '))} — expires ${new Date(t.expires_at).toISOString().slice(0, 10)}${form('revoke', `<input type="hidden" name="id" value="${escape(t.id)}">`, 'Revoke')}</li>`).join('')}</ul><p>Agent endpoint: <code>https://vergecommon.com/mcp</code>. Send your token as a Bearer Authorization header. Agents cannot approve finance, legal agreements or membership privileges.</p></details>`;
    const passwordControls = hasPassword
      ? `<h2>Change password</h2><p>Changing your password signs out other sessions and revokes all device tokens.</p>${form('password', pass('currentPassword', 'Current password') + pass('newPassword', 'New password', 'new-password'), 'Change password')}`
      : `<h2>Set a backup password</h2><p>You signed in with a verified sign-in method. Your VergeCommon username is <strong>${escape(user.username)}</strong>. Use your saved recovery code to set a password for fallback access, native-app password login, or linking another provider.</p>${form('recover', `<input type="hidden" name="username" value="${escape(user.username)}">` + input('recoveryCode', 'Saved recovery code', 'text', 'autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"') + pass('password', 'New password', 'new-password'), 'Set backup password')}`;
    body += `${passwordControls}<h2>Your records</h2><p><a href="/account/export">Download account and co-op records available to you</a></p><section id="close-account" class="account-closure"><h2>Permanently delete your account</h2><p>This revokes all access and removes your authored personal content, land records and uploaded evidence. Shared governance and numeric records may remain with identity fields removed; other members’ own content is separate. Transfer founder responsibility to another active steward from Members if your co-op has other active members. You cannot undo deletion. <a href="/privacy/#your-choices">Read about deletion and retained records</a>.</p>${hasPassword ? form('close', pass() + input('confirmation', 'Type DELETE to confirm'), 'Permanently delete account') : '<p>Verify with a linked provider below to delete this account, or set a backup password using your recovery code first.</p>'}</section>${form('logout', '', 'Sign out')}`;
  }
  if (socialContent === undefined && !codePage && socialProviders.length) {
    const socialForm = (provider, action, text, extra = '') =>
      `<form method="post" action="/auth/social/start"><input type="hidden" name="provider" value="${escape(provider.id)}"><input type="hidden" name="action" value="${action}">${returnField}${provider.id === 'email' && action !== 'unlink' ? input('email', 'Email address', 'email', 'autocomplete="email" maxlength="254"') : ''}${extra}<button>${text}</button></form>`;
    if (user)
      body += `<h2>Connected sign-in methods</h2><p>Provider accounts are linked only with your consent, never by matching email addresses.</p>${socialProviders.map((p) => (p.linked ? `<p>${escape(p.name)} is linked.</p>${hasPassword ? socialForm(p, 'unlink', `Remove ${escape(p.name)} sign-in`, pass()) : ''}${socialForm(p, 'delete', `Verify with ${escape(p.name)} to delete my VergeCommon account`)}` : hasPassword ? socialForm(p, 'link', `Link ${escape(p.name)}`, pass()) : '')).join('')}`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Account · VergeCommon</title><link rel="icon" type="image/png" href="/icons/favicon-32.png?v=shared-canopy-1"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png?v=shared-canopy-1"><style>body{font-size:17px;line-height:1.6;margin:0}${siteBaseCss()}main{max-width:620px;padding:30px 22px;margin:auto}h1{font-size:2.6rem}h2{margin-top:2rem}form{display:grid;gap:14px;margin:16px 0}label{display:grid;gap:6px}input,select,button{font:inherit;padding:11px;border:1px solid #8b9e90;border-radius:7px}button,.button{background:#17513b;color:white;cursor:pointer}section{border:2px solid #17513b;padding:18px;background:#e6f1df}code{overflow-wrap:anywhere;user-select:all}li{border-bottom:1px solid #b3c3b4;padding:8px}nav{display:flex;gap:20px;align-items:center;flex-wrap:wrap}.brand{display:block;position:relative;width:216px;height:52px;overflow:hidden}.brand img{position:absolute;top:50%;width:100%;height:auto;transform:translateY(-50%)}.notice{padding:15px;background:#faefcc}details{margin:20px 0}summary{cursor:pointer;font-weight:650;padding:12px 0;min-height:44px}.field-hint{font-size:14px;color:#4a6354;font-weight:400}.account-actions{display:flex;align-items:center;flex-wrap:wrap;gap:16px;margin:24px 0}.button{display:inline-flex;align-items:center;padding:12px 18px;border-radius:7px;text-decoration:none;min-height:44px}.account-devices{border-top:1px solid #b3c3b4;border-bottom:1px solid #b3c3b4;padding:6px 0}input,select{min-width:0;width:100%;box-sizing:border-box}input[type=checkbox]{width:auto;justify-self:start}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #ad6810;outline-offset:3px}section h2{margin-top:0}.account-closure{margin:28px 0;border-color:#b3c3b4;background:transparent;scroll-margin-top:24px}.terms-consent{display:flex;gap:10px;align-items:flex-start}.terms-consent input{width:auto}</style></head><body><main><nav><a href="/" class="brand"><img src="/brand/shared-canopy-logo-v1.png" width="1983" height="793" alt="VergeCommon home"></a>${inApp ? '' : `${siteNavHtml()}`}</nav>${message ? `<p role="status" class="notice">${escape(message)}</p>` : ''}${body}<footer><p><a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a> · <a href="/support/">Get help</a> · <a href="https://github.com/jdhart81/verge-common">Source</a></p></footer></main></body></html>`;
}
