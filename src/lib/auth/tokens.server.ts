/**
 * Access tokens issued by Operon (server-only).
 *
 * Short-lived RS256 JWTs. The private key (AUTH_JWT_PRIVATE_KEY) stays in this process; PostgREST
 * verifies with the public half in PGRST_JWT_SECRET. `sub` and `role` are what RLS relies on.
 */
import { createHash, createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";
import { jwtVerify, SignJWT, type JWTPayload } from "jose";

export const TOKEN_ISSUER = "operon";
export const ACCESS_TOKEN_SECONDS = 15 * 60;

type Keys = { source: string; privateKey: KeyObject; publicKey: KeyObject; kid: string };
let cached: Keys | undefined;

function keys(): Keys {
  const source = process.env.AUTH_JWT_PRIVATE_KEY;
  if (!source)
    throw new Error("AUTH_JWT_PRIVATE_KEY is not set (run scripts/auth/generate-keys.mjs)");
  if (cached?.source !== source) {
    const privateKey = createPrivateKey(Buffer.from(source, "base64").toString("utf8"));
    const publicKey = createPublicKey(privateKey);
    const { e, kty, n } = publicKey.export({ format: "jwk" });
    const kid = createHash("sha256").update(JSON.stringify({ e, kty, n })).digest("base64url");
    cached = { source, privateKey, publicKey, kid };
  }
  return cached;
}

export interface TokenUser {
  id: string;
  email: string;
  name: string;
}

export async function signAccessToken(
  user: TokenUser,
  sessionId: string,
): Promise<{ token: string; expiresIn: number }> {
  const { privateKey, kid } = keys();
  const token = await new SignJWT({
    email: user.email,
    name: user.name,
    role: "authenticated",
    sid: sessionId,
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT", kid })
    .setIssuer(TOKEN_ISSUER)
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
    .sign(privateKey);
  return { token, expiresIn: ACCESS_TOKEN_SECONDS };
}

export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, keys().publicKey, {
    issuer: TOKEN_ISSUER,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "exp"],
  });
  return payload;
}
