import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export type AccessUser = { email: string };

export type AccessConfig = {
  teamDomain: string;
  audience: string;
};

const jwksCache = new Map<string, JWTVerifyGetKey>();

function normalizeTeamDomain(domain: string): string {
  const trimmed = domain.trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function getKeySet(teamDomain: string): JWTVerifyGetKey {
  const base = normalizeTeamDomain(teamDomain);
  let keySet = jwksCache.get(base);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(`${base}/cdn-cgi/access/certs`));
    jwksCache.set(base, keySet);
  }
  return keySet;
}

/**
 * Verifies a Cloudflare Access JWT (Cf-Access-Jwt-Assertion header or
 * CF_Authorization cookie) against the team's JWKS and audience.
 * Returns null on any failure (fail closed).
 */
export async function verifyAccessJwt(
  token: string | null | undefined,
  config: AccessConfig,
  keySet?: JWTVerifyGetKey,
): Promise<AccessUser | null> {
  if (!token || !config.teamDomain || !config.audience) return null;
  try {
    const { payload } = await jwtVerify(token, keySet ?? getKeySet(config.teamDomain), {
      issuer: normalizeTeamDomain(config.teamDomain),
      audience: config.audience,
      algorithms: ["RS256"],
    });
    if (typeof payload.email !== "string" || payload.email.length === 0) return null;
    return { email: payload.email };
  } catch {
    return null;
  }
}
