/** Fingerabdruck, Gesicht oder Gerätesperre über WebAuthn. Ohne Server ist das nur ein Sichtschutz, keine Verschlüsselung. */
const zufall = () => crypto.getRandomValues(new Uint8Array(32));

export async function fingerMoeglich(): Promise<boolean> {
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function richteFingerEin(): Promise<string> {
  const c = (await navigator.credentials.create({
    publicKey: {
      challenge: zufall(),
      rp: { name: 'Mein Tagebuch' },
      user: { id: zufall(), name: 'Tagebuch', displayName: 'Mein Tagebuch' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential;
  return btoa(String.fromCharCode(...new Uint8Array(c.rawId)));
}

export async function pruefeFinger(id: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const c = (await navigator.credentials.get({
      signal,
      publicKey: {
        challenge: zufall(),
        allowCredentials: [{ type: 'public-key', id: Uint8Array.from(atob(id), (z) => z.charCodeAt(0)), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as PublicKeyCredential;
    const daten = new Uint8Array((c.response as AuthenticatorAssertionResponse).authenticatorData);
    return (daten[32] & 0x04) !== 0; // wirklich geprüft, nicht nur berührt
  } catch {
    return false;
  }
}
