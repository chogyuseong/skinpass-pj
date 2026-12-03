/**
 * 웹 푸시의 VAPID 서명(RFC 8292). 받는 서비스(FCM, Apple 등)에 이 서버가 보낸 알림임을 증명한다.
 *
 * - 개인키는 wrangler secret(VAPID_PRIVATE_KEY, JWK 문자열)으로만 넣는다. 저장소와 wrangler.toml에 적지 않는다.
 * - 공개키(VAPID_PUBLIC_KEY)는 압축하지 않은 P-256 점을 base64url로 적은 값이며 앱이 구독할 때 쓴다.
 * - 알림에 내용을 싣지 않으므로 메시지 암호화(RFC 8291)는 필요 없다.
 * 확인할 테스트: tests/push.test.ts의 "VAPID 서명"
 */

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

/** 서명의 유효 시간. 표준은 24시간 이하를 요구한다. */
const VALID_SECONDS = 12 * 3600;

export async function vapidAuthorization(endpoint: string, { publicKey, privateKey, subject }: { publicKey: string; privateKey: string; subject: string }, now = new Date()): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(privateKey) as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const unsigned = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1000) + VALID_SECONDS, sub: subject })}`;
  // WebCrypto의 ECDSA 서명은 r||s(64바이트) 형식이라 JWT의 ES256에 그대로 쓴다.
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)));
  return `vapid t=${unsigned}.${b64url(signature)}, k=${publicKey}`;
}
