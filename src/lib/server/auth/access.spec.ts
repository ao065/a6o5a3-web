import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { verifyAccessJwt, type AccessConfig } from "./access";

const config: AccessConfig = {
  teamDomain: "https://myteam.cloudflareaccess.com",
  audience: "aud-123",
};

let keySet: ReturnType<typeof createLocalJWKSet>;
let privateKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey as CryptoKey;
  const jwk = await exportJWK(pair.publicKey);
  keySet = createLocalJWKSet({ keys: [{ ...jwk, kid: "test-key", alg: "RS256", use: "sig" }] });
});

async function sign(
  claims: Record<string, unknown> = { email: "me@example.com" },
  options: { issuer?: string; audience?: string; expiresIn?: number | string } = {},
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(options.issuer ?? "https://myteam.cloudflareaccess.com")
    .setAudience(options.audience ?? "aud-123")
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? "5m")
    .sign(privateKey);
}

describe("verifyAccessJwt", () => {
  it("accepts a valid token and returns the email", async () => {
    expect(await verifyAccessJwt(await sign(), config, keySet)).toEqual({
      email: "me@example.com",
    });
  });

  it("rejects a wrong audience", async () => {
    expect(await verifyAccessJwt(await sign({}, { audience: "other" }), config, keySet)).toBeNull();
  });

  it("rejects a wrong issuer", async () => {
    expect(
      await verifyAccessJwt(await sign({}, { issuer: "https://evil.example.com" }), config, keySet),
    ).toBeNull();
  });

  it("rejects an expired token", async () => {
    expect(await verifyAccessJwt(await sign({}, { expiresIn: -60 }), config, keySet)).toBeNull();
  });

  it("rejects a token without an email claim", async () => {
    expect(await verifyAccessJwt(await sign({}), config, keySet)).toBeNull();
  });

  it("rejects missing tokens and missing config", async () => {
    const token = await sign();
    expect(await verifyAccessJwt(null, config, keySet)).toBeNull();
    expect(await verifyAccessJwt("", config, keySet)).toBeNull();
    expect(await verifyAccessJwt("not-a-jwt", config, keySet)).toBeNull();
    expect(
      await verifyAccessJwt(token, { teamDomain: "", audience: "aud-123" }, keySet),
    ).toBeNull();
    expect(
      await verifyAccessJwt(
        token,
        { teamDomain: "https://myteam.cloudflareaccess.com", audience: "" },
        keySet,
      ),
    ).toBeNull();
  });

  it("accepts a bare team domain and normalizes it", async () => {
    const token = await sign();
    expect(
      await verifyAccessJwt(
        token,
        { teamDomain: "myteam.cloudflareaccess.com", audience: "aud-123" },
        keySet,
      ),
    ).toEqual({ email: "me@example.com" });
  });
});
