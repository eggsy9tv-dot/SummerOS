import { createRemoteJWKSet, jwtVerify } from "jose";

const projectId = "summeros";
const keys = createRemoteJWKSet(new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
));

export type FirebaseUser = {
  uid: string;
  email: string;
  name: string;
};

export async function getFirebaseUser(request: Request): Promise<FirebaseUser | null> {
  const match = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") || "");
  if (!match) return null;
  try {
    const { payload } = await jwtVerify(match[1], keys, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    });
    if (!payload.sub || !payload.email || payload.email_verified !== true) return null;
    return {
      uid: payload.sub,
      email: String(payload.email).toLowerCase(),
      name: String(payload.name || payload.email),
    };
  } catch {
    return null;
  }
}
