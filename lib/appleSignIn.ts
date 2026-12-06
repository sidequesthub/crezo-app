import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { supabase } from '@/lib/supabase';

/**
 * Sign in with Apple, required by App Store guideline 4.8 alongside Google.
 * Native sheet → identity token → Supabase `signInWithIdToken`. The nonce is
 * sent hashed to Apple and raw to Supabase, which re-hashes it to check the
 * token was minted for this request.
 */
type AppleAuth = typeof import('expo-apple-authentication');

/**
 * Loaded lazily: builds before 19 lack the native module, and an OTA update
 * reaching one of them must hide the button rather than crash on import.
 */
function appleAuth(): AppleAuth | null {
  try {
    return require('expo-apple-authentication') as AppleAuth;
  } catch {
    return null;
  }
}

export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return (await appleAuth()?.isAvailableAsync()) ?? false;
  } catch {
    return false;
  }
}

/** True when the signed-in Supabase user has an Apple identity. */
export async function isAppleUser(): Promise<boolean> {
  const { data } = await supabase.auth.getUser();
  const providers = (data.user?.app_metadata?.providers as string[] | undefined) ?? [];
  return providers.includes('apple') || data.user?.app_metadata?.provider === 'apple';
}

/**
 * Revokes Crezo's Sign in with Apple grant before account deletion. Apple
 * needs a fresh authorization code, so this shows the Apple sheet once more;
 * the apple-revoke Edge Function swaps the code for a token and revokes it.
 *
 * Resolves 'cancelled' if the user closed the sheet, 'revoked' on success and
 * 'failed' if the server could not revoke. Deletion should go ahead on
 * 'failed': the account must still be deletable when Apple is unreachable.
 */
export async function revokeAppleAccess(): Promise<'revoked' | 'cancelled' | 'failed'> {
  const AppleAuthentication = appleAuth();
  if (!AppleAuthentication) return 'failed';

  let code: string | null = null;
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    code = credential.authorizationCode;
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return 'cancelled';
    return 'failed';
  }
  if (!code) return 'failed';

  const { error } = await supabase.functions.invoke('apple-revoke', {
    body: { authorizationCode: code },
  });
  return error ? 'failed' : 'revoked';
}

/** Resolves false if the user cancelled; throws on any other failure. */
export async function signInWithApple(): Promise<boolean> {
  const AppleAuthentication = appleAuth();
  if (!AppleAuthentication) throw new Error('Sign in with Apple needs the latest app version.');
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  let credential: import('expo-apple-authentication').AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple returned no identity token');

  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) throw error;

  // Apple sends the name only on the very first sign-in, and never inside the
  // token — save it now or the account is nameless for good.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName]
    .filter(Boolean)
    .join(' ');
  if (name) {
    const { data } = await supabase.auth.updateUser({ data: { full_name: name } });
    // The creators row was created from the token before the name arrived.
    if (data.user) await supabase.from('creators').update({ name }).eq('user_id', data.user.id);
  }
  return true;
}
