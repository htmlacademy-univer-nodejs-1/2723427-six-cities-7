import { errors, jwtVerify, SignJWT } from 'jose';

const JWT_ALGORITHM = 'HS256';

export function createAccessToken(userId: string, secret: string): Promise<string> {
  return new SignJWT()
    .setProtectedHeader({ alg: JWT_ALGORITHM, typ: 'JWT' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(Buffer.from(secret));
}

export async function getUserIdFromToken(token: string, secret: string): Promise<string | undefined> {
  try {
    const { payload } = await jwtVerify(token, Buffer.from(secret), {
      algorithms: [JWT_ALGORITHM],
      requiredClaims: ['sub', 'exp'],
    });

    return typeof payload.sub === 'string' && /^[a-f0-9]{24}$/i.test(payload.sub) ? payload.sub : undefined;
  } catch (error) {
    if (!(error instanceof errors.JOSEError)) {
      throw error;
    }

    return undefined;
  }
}
