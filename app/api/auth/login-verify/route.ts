// app/api/auth/login-verify/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import type { AuthenticationResponseJSON } from '@simplewebauthn/types';
import { rpID, origin } from '@/lib/webauthn';
import { userDB, authenticatorDB } from '@/lib/db';
import { createSession } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, response, challenge } = body as {
      email: string;
      response: AuthenticationResponseJSON;
      challenge: string;
    };

    // Find user
    const user = userDB.findByEmail(email);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Find authenticator by credential ID
    const credentialID = response.id;
    const authenticator = authenticatorDB.findByCredentialId(credentialID);

    if (!authenticator || authenticator.user_id !== user.id) {
      return NextResponse.json({ error: 'Invalid authenticator' }, { status: 400 });
    }

    // Verify authentication response
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      authenticator: {
        credentialID: isoBase64URL.toBuffer(authenticator.credential_id),
        credentialPublicKey: isoBase64URL.toBuffer(authenticator.public_key),
        counter: authenticator.counter ?? 0,
        transports: authenticator.transports ? JSON.parse(authenticator.transports) : undefined,
      },
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: 'Authentication verification failed' },
        { status: 400 }
      );
    }

    // Update authenticator counter and last used timestamp
    authenticatorDB.update(authenticator.id, {
      counter: verification.authenticationInfo.newCounter ?? 0,
      last_used_at: new Date().toISOString(),
    });

    // Create session
    await createSession(user.id, user.email);

    return NextResponse.json({
      success: true,
      user: { id: user.id, email: user.email },
    });
  } catch (error) {
    console.error('Login verification error:', error);
    return NextResponse.json({ error: 'Login failed' }, { status: 500 });
  }
}
