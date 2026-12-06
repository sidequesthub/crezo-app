// Revokes a user's Sign in with Apple grant, called just before account
// deletion (App Store guideline 5.1.1(v) and Apple's token revocation rule).
//
// The app gets a fresh authorization code from the Apple sheet and posts it
// here. We swap the code for a refresh token and revoke that, which removes
// Crezo from the user's "Apps using Apple ID" list. No Apple token is stored.
//
// Secrets (supabase secrets set ...): APPLE_TEAM_ID, APPLE_CLIENT_ID (the
// bundle id), APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 contents).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { SignJWT, importPKCS8 } from 'npm:jose@5.9.6';

const APPLE = 'https://appleid.apple.com';

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function clientSecret(): Promise<string> {
  const teamId = Deno.env.get('APPLE_TEAM_ID')!;
  const clientId = Deno.env.get('APPLE_CLIENT_ID')!;
  const keyId = Deno.env.get('APPLE_KEY_ID')!;
  const pem = Deno.env.get('APPLE_PRIVATE_KEY')!.replace(/\\n/g, '\n');
  const key = await importPKCS8(pem, 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience(APPLE)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

async function applePost(path: string, form: Record<string, string>) {
  const res = await fetch(`${APPLE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, body: text ? JSON.parse(text) : {} };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  // Only a signed-in user can revoke, and only for their own session.
  const auth = req.headers.get('Authorization') ?? '';
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json(401, { error: 'Not signed in' });

  const { authorizationCode } = await req.json().catch(() => ({}));
  if (typeof authorizationCode !== 'string' || !authorizationCode) {
    return json(400, { error: 'authorizationCode required' });
  }

  for (const name of ['APPLE_TEAM_ID', 'APPLE_CLIENT_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY']) {
    if (!Deno.env.get(name)) return json(503, { error: `Server not configured (${name})` });
  }

  const clientId = Deno.env.get('APPLE_CLIENT_ID')!;
  const secret = await clientSecret();

  const token = await applePost('/auth/token', {
    client_id: clientId,
    client_secret: secret,
    code: authorizationCode,
    grant_type: 'authorization_code',
  });
  if (!token.ok || !token.body.refresh_token) {
    console.error('apple token exchange failed', token.status, token.body?.error);
    return json(502, { error: 'Apple token exchange failed' });
  }

  const revoke = await applePost('/auth/revoke', {
    client_id: clientId,
    client_secret: secret,
    token: token.body.refresh_token,
    token_type_hint: 'refresh_token',
  });
  if (!revoke.ok) {
    console.error('apple revoke failed', revoke.status, revoke.body?.error);
    return json(502, { error: 'Apple revoke failed' });
  }

  return json(200, { revoked: true });
});
