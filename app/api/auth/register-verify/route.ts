// app/api/auth/register-verify/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import type { RegistrationResponseJSON } from '@simplewebauthn/types';
import { rpID, origin } from '@/lib/webauthn';
import { userDB, authenticatorDB } from '@/lib/db';
import { createSession } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, response, challenge } = body as {
      email: string;
      response: RegistrationResponseJSON;
      challenge: string;
    };

    // Verify registration response
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: 'Registration verification failed' },
        { status: 400 }
      );
    }

    const { credentialID, credentialPublicKey, counter } = verification.registrationInfo;

    // Create user
    const user = userDB.create({ email });

    // Store authenticator
    authenticatorDB.create({
      user_id: user.id,
      credential_id: isoBase64URL.fromBuffer(credentialID),
      public_key: isoBase64URL.fromBuffer(credentialPublicKey),
      counter: counter ?? 0,
      transports: response.response.transports ? JSON.stringify(response.response.transports) : null,
    });

    // Create session
    await createSession(user.id, user.email);

    return NextResponse.json({
      success: true,
      user: { id: user.id, email: user.email },
    });
  } catch (error) {
    console.error('Registration verification error:', error);
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
}
