# PRP-11: Authentication (WebAuthn/Passkeys)

## Feature Overview

Passwordless authentication system using WebAuthn/Passkeys with biometric verification. Users register and login using fingerprint, Face ID, Windows Hello, or security keys instead of traditional passwords. Session management via HTTP-only JWT cookies with 7-day expiry. Route protection via Next.js middleware.

**Dependencies**: None (foundation feature)  
**Depends on it**: ALL features (authentication required for all operations)

## User Stories

### As a user, I want to:
1. Register an account using my fingerprint/Face ID (no password)
2. Login with biometric authentication
3. Stay logged in for 7 days without re-authenticating
4. Use multiple devices/authenticators (laptop fingerprint + phone Face ID)
5. See list of my registered authenticators
6. Remove old/lost devices from my account
7. Receive clear error messages if biometric fails
8. Understand what WebAuthn/Passkeys are (educational banner)
9. Be automatically redirected after successful login
10. Logout from any page
11. Have my session protected from theft (HTTP-only cookies)

### User Personas
- **Privacy-Conscious User**: Prefers biometrics over remembered passwords
- **Multi-Device User**: Registers laptop, phone, tablet each with different biometric
- **Security-First User**: Appreciates FIDO2-compliant authentication
- **First-Time User**: Needs guidance on what passkeys are and how they work

## User Flow

### Registration (First Time User)
1. User visits app, sees login page
2. Clicks "Register New Account"
3. Registration form appears:
   - Email/username input (identifier only, not used for auth)
4. Enters: "john@example.com"
5. Clicks "Register with Passkey"
6. Browser prompts: "Create a passkey for this site"
7. System prompt: "Use Touch ID to continue"
8. User scans fingerprint
9. Success! Authenticator created, session established
10. Redirected to `/` (main todo page)
11. Welcome banner: "Passkey registered successfully!"

### Login (Returning User)
1. User visits app, sees login page
2. Enters email: "john@example.com"
3. Clicks "Login with Passkey"
4. Browser prompts: "Sign in with passkey"
5. System prompt: "Use Touch ID to continue"
6. User scans fingerprint
7. Success! Session created
8. Redirected to `/` (or original destination if deep-linked)

### Multi-Device Setup
1. User logged in on laptop
2. Goes to Settings → Authenticators
3. Sees: "Laptop (Touch ID) - Registered Jan 20, 2025"
4. Clicks "Register Another Device"
5. On phone, opens app, enters email
6. Clicks "Login with Passkey"
7. Phone Face ID prompt appears
8. User scans face
9. New authenticator added to account
10. Settings now shows:
    - "Laptop (Touch ID) - Jan 20, 2025"
    - "iPhone (Face ID) - Jan 22, 2025"

### Session Expiry
1. User logged in 8 days ago
2. Returns to app today
3. Session expired (7-day limit)
4. Middleware redirects to `/login`
5. Message: "Session expired. Please login again."
6. User logs in with passkey
7. New 7-day session created

### Authenticator Removal
1. User lost their phone
2. Logs in with laptop (still has access)
3. Goes to Settings → Authenticators
4. Sees: "iPhone (Face ID) - Last used Jan 22"
5. Clicks "Remove"
6. Confirmation: "Remove this authenticator?"
7. Confirms deletion
8. iPhone passkey deactivated (can no longer login from that device)

## Technical Requirements

### Database Schema

```sql
-- Already exists in lib/db.ts

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  created_at TEXT DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE authenticators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  credential_id TEXT UNIQUE NOT NULL, -- Base64URL encoded
  public_key TEXT NOT NULL, -- Base64URL encoded
  counter INTEGER NOT NULL DEFAULT 0, -- Signature counter for replay protection
  transports TEXT, -- JSON array: ["internal", "usb", "nfc", "ble"]
  created_at TEXT DEFAULT (datetime('now', 'localtime')),
  last_used_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

### TypeScript Interfaces

```typescript
// lib/types.ts
import type { AuthenticatorTransportFuture } from '@simplewebauthn/types';

export interface User {
  id: number;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface Authenticator {
  id: number;
  user_id: number;
  credential_id: string; // Base64URL
  public_key: string; // Base64URL
  counter: number;
  transports: AuthenticatorTransportFuture[] | null;
  created_at: string;
  last_used_at: string | null;
}

export interface SessionData {
  userId: number;
  email: string;
}
```

### Environment Variables

```bash
# .env.local
JWT_SECRET=your-secret-key-min-32-chars-for-hs256
RP_NAME=Todo App
RP_ID=localhost # or your domain
ORIGIN=http://localhost:3000 # or https://yourdomain.com
```

### WebAuthn Configuration

```typescript
// lib/webauthn.ts
export const rpName = process.env.RP_NAME || 'Todo App';
export const rpID = process.env.RP_ID || 'localhost';
export const origin = process.env.ORIGIN || 'http://localhost:3000';

// Timeout for WebAuthn operations (60 seconds)
export const timeout = 60000;

// Supported authenticator transports
export const supportedTransports: AuthenticatorTransportFuture[] = [
  'usb',
  'nfc',
  'ble',
  'internal', // Touch ID, Face ID, Windows Hello
];
```

### Session Management (JWT)

```typescript
// lib/auth.ts
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import type { SessionData } from './types';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET);
const SESSION_COOKIE_NAME = 'session';
const SESSION_DURATION = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

export async function createSession(userId: number, email: string): Promise<string> {
  const sessionData: SessionData = { userId, email };
  
  const token = await new SignJWT(sessionData)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(JWT_SECRET);

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_DURATION / 1000, // Convert to seconds
    path: '/',
  });

  return token;
}

export async function getSession(): Promise<SessionData | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as SessionData;
  } catch (error) {
    console.error('Invalid session token:', error);
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}
```

### Middleware (Route Protection)

```typescript
// middleware.ts
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';

const publicRoutes = ['/login', '/register'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow public routes
  if (publicRoutes.includes(pathname)) {
    return NextResponse.next();
  }

  // Check session
  const session = await getSession();

  if (!session) {
    // Redirect to login with return URL
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('returnUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/calendar', '/settings'],
};
```

### API Routes

#### Registration Options

```typescript
// app/api/auth/register-options/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { rpName, rpID, timeout, supportedTransports } from '@/lib/webauthn';
import { userDB } from '@/lib/db';

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (!email || typeof email !== 'string') {
      return NextResponse.json(
        { error: 'Email is required' },
        { status: 400 }
      );
    }

    // Check if user already exists
    const existingUser = userDB.findByEmail(email);
    if (existingUser) {
      return NextResponse.json(
        { error: 'User already exists. Please login.' },
        { status: 400 }
      );
    }

    // Generate registration options
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: email,
      userDisplayName: email,
      timeout,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
        authenticatorAttachment: 'platform', // Prefer platform authenticators (Touch ID, Face ID)
      },
      supportedAlgorithmIDs: [-7, -257], // ES256, RS256
    });

    // Store challenge in session/temp storage (for verification later)
    // In production, use Redis or database session storage
    // For simplicity, we'll include it in the response and expect it back
    
    return NextResponse.json(options);
  } catch (error) {
    console.error('Registration options error:', error);
    return NextResponse.json(
      { error: 'Failed to generate registration options' },
      { status: 500 }
    );
  }
}
```

#### Registration Verification

```typescript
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
      transports: response.response.transports || null,
    });

    // Create session
    await createSession(user.id, user.email);

    return NextResponse.json({
      success: true,
      user: { id: user.id, email: user.email },
    });
  } catch (error) {
    console.error('Registration verification error:', error);
    return NextResponse.json(
      { error: 'Registration failed' },
      { status: 500 }
    );
  }
}
```

#### Login Options

```typescript
// app/api/auth/login-options/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { rpID, timeout } from '@/lib/webauthn';
import { userDB, authenticatorDB } from '@/lib/db';

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (!email || typeof email !== 'string') {
      return NextResponse.json(
        { error: 'Email is required' },
        { status: 400 }
      );
    }

    // Find user
    const user = userDB.findByEmail(email);
    if (!user) {
      return NextResponse.json(
        { error: 'User not found. Please register first.' },
        { status: 404 }
      );
    }

    // Get user's authenticators
    const authenticators = authenticatorDB.findByUserId(user.id);
    if (authenticators.length === 0) {
      return NextResponse.json(
        { error: 'No authenticators registered for this user' },
        { status: 400 }
      );
    }

    // Generate authentication options
    const options = await generateAuthenticationOptions({
      rpID,
      timeout,
      userVerification: 'preferred',
      allowCredentials: authenticators.map(auth => ({
        id: isoBase64URL.toBuffer(auth.credential_id),
        type: 'public-key',
        transports: auth.transports || undefined,
      })),
    });

    return NextResponse.json(options);
  } catch (error) {
    console.error('Login options error:', error);
    return NextResponse.json(
      { error: 'Failed to generate login options' },
      { status: 500 }
    );
  }
}
```

#### Login Verification

```typescript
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
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Find authenticator by credential ID
    const credentialID = response.id;
    const authenticator = authenticatorDB.findByCredentialId(credentialID);
    
    if (!authenticator || authenticator.user_id !== user.id) {
      return NextResponse.json(
        { error: 'Invalid authenticator' },
        { status: 400 }
      );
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
        transports: authenticator.transports || undefined,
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
    return NextResponse.json(
      { error: 'Login failed' },
      { status: 500 }
    );
  }
}
```

#### Logout

```typescript
// app/api/auth/logout/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { destroySession } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    await destroySession();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json(
      { error: 'Failed to logout' },
      { status: 500 }
    );
  }
}
```

### Database Operations for Auth

```typescript
// lib/db.ts (add to existing exports)

export const userDB = {
  findAll(): User[] {
    const stmt = db.prepare('SELECT * FROM users');
    return stmt.all() as User[];
  },

  findById(id: number): User | undefined {
    const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
    return stmt.get(id) as User | undefined;
  },

  findByEmail(email: string): User | undefined {
    const stmt = db.prepare('SELECT * FROM users WHERE email = ?');
    return stmt.get(email) as User | undefined;
  },

  create(data: { email: string }): User {
    const stmt = db.prepare(`
      INSERT INTO users (email)
      VALUES (?)
    `);
    const result = stmt.run(data.email);
    return this.findById(result.lastInsertRowid as number)!;
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM users WHERE id = ?');
    stmt.run(id);
  },
};

export const authenticatorDB = {
  findAll(): Authenticator[] {
    const stmt = db.prepare('SELECT * FROM authenticators');
    return stmt.all().map(parseAuthenticator) as Authenticator[];
  },

  findById(id: number): Authenticator | undefined {
    const stmt = db.prepare('SELECT * FROM authenticators WHERE id = ?');
    const row = stmt.get(id);
    return row ? parseAuthenticator(row) : undefined;
  },

  findByUserId(userId: number): Authenticator[] {
    const stmt = db.prepare('SELECT * FROM authenticators WHERE user_id = ?');
    return stmt.all(userId).map(parseAuthenticator) as Authenticator[];
  },

  findByCredentialId(credentialId: string): Authenticator | undefined {
    const stmt = db.prepare('SELECT * FROM authenticators WHERE credential_id = ?');
    const row = stmt.get(credentialId);
    return row ? parseAuthenticator(row) : undefined;
  },

  create(data: {
    user_id: number;
    credential_id: string;
    public_key: string;
    counter: number;
    transports: string[] | null;
  }): Authenticator {
    const stmt = db.prepare(`
      INSERT INTO authenticators (user_id, credential_id, public_key, counter, transports)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      data.user_id,
      data.credential_id,
      data.public_key,
      data.counter,
      data.transports ? JSON.stringify(data.transports) : null
    );
    return this.findById(result.lastInsertRowid as number)!;
  },

  update(id: number, data: { counter?: number; last_used_at?: string }): void {
    const updates: string[] = [];
    const values: any[] = [];

    if (data.counter !== undefined) {
      updates.push('counter = ?');
      values.push(data.counter);
    }
    if (data.last_used_at) {
      updates.push('last_used_at = ?');
      values.push(data.last_used_at);
    }

    if (updates.length === 0) return;

    values.push(id);
    const stmt = db.prepare(`
      UPDATE authenticators
      SET ${updates.join(', ')}
      WHERE id = ?
    `);
    stmt.run(...values);
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM authenticators WHERE id = ?');
    stmt.run(id);
  },
};

// Helper to parse transports JSON
function parseAuthenticator(row: any): Authenticator {
  return {
    ...row,
    transports: row.transports ? JSON.parse(row.transports) : null,
  };
}
```

### UI Components

#### Login Page

```typescript
// app/login/page.tsx
'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { startAuthentication } from '@simplewebauthn/browser';

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('returnUrl') || '/';

  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async () => {
    setError('');
    setIsLoading(true);

    try {
      // Get authentication options
      const optionsRes = await fetch('/api/auth/login-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      if (!optionsRes.ok) {
        const errorData = await optionsRes.json();
        throw new Error(errorData.error || 'Failed to get login options');
      }

      const options = await optionsRes.json();

      // Start WebAuthn authentication
      const response = await startAuthentication(options);

      // Verify authentication
      const verifyRes = await fetch('/api/auth/login-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          response,
          challenge: options.challenge,
        }),
      });

      if (!verifyRes.ok) {
        const errorData = await verifyRes.json();
        throw new Error(errorData.error || 'Login verification failed');
      }

      // Success! Redirect
      router.push(returnUrl);
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h1 className="text-3xl font-bold mb-6 text-center">Login</h1>

        <div className="mb-4">
          <label className="block text-sm font-medium mb-2">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
            {error}
          </div>
        )}

        <button
          onClick={handleLogin}
          disabled={!email || isLoading}
          className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 disabled:bg-gray-400 mb-4"
        >
          {isLoading ? 'Authenticating...' : 'Login with Passkey'}
        </button>

        <div className="text-center text-sm text-gray-600">
          Don't have an account?{' '}
          <a href="/register" className="text-blue-600 hover:underline">
            Register
          </a>
        </div>

        <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded text-sm">
          <strong>What are passkeys?</strong>
          <p className="mt-2 text-gray-700">
            Passkeys use your device's biometric authentication (fingerprint, Face ID) instead of passwords. 
            They're more secure and easier to use.
          </p>
        </div>
      </div>
    </div>
  );
}
```

#### Register Page

```typescript
// app/register/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { startRegistration } from '@simplewebauthn/browser';

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleRegister = async () => {
    setError('');
    setIsLoading(true);

    try {
      // Get registration options
      const optionsRes = await fetch('/api/auth/register-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      if (!optionsRes.ok) {
        const errorData = await optionsRes.json();
        throw new Error(errorData.error || 'Failed to get registration options');
      }

      const options = await optionsRes.json();

      // Start WebAuthn registration
      const response = await startRegistration(options);

      // Verify registration
      const verifyRes = await fetch('/api/auth/register-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          response,
          challenge: options.challenge,
        }),
      });

      if (!verifyRes.ok) {
        const errorData = await verifyRes.json();
        throw new Error(errorData.error || 'Registration verification failed');
      }

      // Success! Redirect
      router.push('/');
    } catch (err: any) {
      console.error('Registration error:', err);
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h1 className="text-3xl font-bold mb-6 text-center">Register</h1>

        <div className="mb-4">
          <label className="block text-sm font-medium mb-2">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
            {error}
          </div>
        )}

        <button
          onClick={handleRegister}
          disabled={!email || isLoading}
          className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 disabled:bg-gray-400 mb-4"
        >
          {isLoading ? 'Registering...' : 'Register with Passkey'}
        </button>

        <div className="text-center text-sm text-gray-600">
          Already have an account?{' '}
          <a href="/login" className="text-blue-600 hover:underline">
            Login
          </a>
        </div>

        <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded text-sm">
          <strong>Passwordless Registration</strong>
          <p className="mt-2 text-gray-700">
            You'll use your device's biometric authentication (fingerprint, Face ID, or Windows Hello) to secure your account.
            No passwords to remember!
          </p>
        </div>
      </div>
    </div>
  );
}
```

## Edge Cases

### 1. User Cancels Biometric Prompt
- **Scenario**: User clicks "Cancel" during Touch ID prompt
- **Handling**: Catch error, show "Authentication cancelled" message
- **Test**: Verify graceful handling of DOMException AbortError

### 2. Biometric Fails Multiple Times
- **Scenario**: User's fingerprint not recognized 3 times
- **Handling**: System typically locks after N attempts (OS-level)
- **Test**: Verify app shows clear error, suggests retry

### 3. Browser Doesn't Support WebAuthn
- **Scenario**: User on old browser (IE11, Safari < 13)
- **Handling**: Detect with `window.PublicKeyCredential`, show upgrade message
- **Test**: Verify feature detection and fallback message

### 4. No Biometric Authenticator Available
- **Scenario**: Desktop without fingerprint reader
- **Handling**: WebAuthn falls back to security key or platform authenticator
- **Test**: Verify error message if no authenticator available

### 5. Counter Mismatch (Replay Attack Detection)
- **Scenario**: Authenticator counter goes backward (cloned credential)
- **Handling**: Verification fails, reject authentication
- **Test**: Verify counter validation in verifyAuthenticationResponse

### 6. Session Expired Mid-Use
- **Scenario**: User active for 7 days, session expires while on page
- **Handling**: API returns 401, frontend redirects to login
- **Test**: Verify middleware redirect works correctly

### 7. Multiple Tabs Same User
- **Scenario**: User logs out in Tab A, Tab B still has stale session
- **Handling**: Tab B's next API call gets 401, triggers re-login
- **Test**: Verify logout invalidates session across tabs

### 8. Lost Device with Registered Authenticator
- **Scenario**: User loses phone, can't login from it anymore
- **Handling**: User logs in from another device, removes lost device's authenticator
- **Test**: Verify authenticator removal works without requiring lost device

### 9. Email Already Registered
- **Scenario**: User tries to register with existing email
- **Handling**: Return 400 with "User already exists. Please login."
- **Test**: Verify duplicate email detection

### 10. Challenge Replay Attack
- **Scenario**: Attacker intercepts challenge, tries to reuse
- **Handling**: Challenge should be single-use (validate once, discard)
- **Test**: Verify challenge validation logic prevents replay

## Acceptance Criteria

### Must Have
- [ ] Register new account with email + passkey
- [ ] Login with email + passkey
- [ ] Session created with 7-day expiry
- [ ] HTTP-only secure cookies for session storage
- [ ] Middleware protects `/` and `/calendar` routes
- [ ] Redirect to login if unauthenticated
- [ ] Redirect to original destination after login (returnUrl)
- [ ] Logout functionality (destroys session)
- [ ] Authentication works on:
  - [ ] macOS (Touch ID)
  - [ ] iOS (Face ID)
  - [ ] Windows (Windows Hello)
  - [ ] Android (Fingerprint)
- [ ] Error handling for cancelled authentication
- [ ] Error handling for failed biometric
- [ ] Clear error messages for all failure modes
- [ ] Educational banner explaining passkeys

### Should Have
- [ ] List registered authenticators in settings
- [ ] Remove authenticator from account
- [ ] Show last used timestamp for each authenticator
- [ ] Support multiple authenticators per user
- [ ] Detect browser compatibility
- [ ] Graceful fallback message for unsupported browsers
- [ ] Session auto-refresh (extend on activity)
- [ ] Remember email across login attempts (localStorage)

### Nice to Have
- [ ] Rename authenticator devices (e.g., "My iPhone")
- [ ] Email verification (send magic link)
- [ ] Account recovery mechanism
- [ ] Admin dashboard to manage users
- [ ] Rate limiting on auth endpoints
- [ ] Audit log of authentication attempts
- [ ] 2FA backup codes (for lost authenticator)
- [ ] Social login (Google, GitHub) with WebAuthn

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/01-authentication.spec.ts`

```typescript
import { test, expect } from '@playwright/test';

test.describe('Authentication', () => {
  test.beforeEach(async ({ page, context }) => {
    // Enable virtual authenticator
    await context.createVirtualAuthenticator({
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    });
  });

  test('should register new user with passkey', async ({ page }) => {
    await page.goto('/register');

    await page.fill('input[type="email"]', 'test@example.com');
    await page.click('button:has-text("Register with Passkey")');

    // Wait for redirect to main page
    await expect(page).toHaveURL('/');
    
    // Verify user is logged in (can see todos page)
    await expect(page.locator('h1:has-text("My Todos")')).toBeVisible();
  });

  test('should login existing user with passkey', async ({ page }) => {
    // First register
    await page.goto('/register');
    await page.fill('input[type="email"]', 'login-test@example.com');
    await page.click('button:has-text("Register with Passkey")');
    await expect(page).toHaveURL('/');

    // Logout
    await page.click('button:has-text("Logout")');
    await expect(page).toHaveURL('/login');

    // Login again
    await page.fill('input[type="email"]', 'login-test@example.com');
    await page.click('button:has-text("Login with Passkey")');

    // Verify logged in
    await expect(page).toHaveURL('/');
  });

  test('should redirect to login when accessing protected route', async ({ page }) => {
    await page.goto('/');

    // Should redirect to login
    await expect(page).toHaveURL(/\/login/);
  });

  test('should redirect to original destination after login', async ({ page }) => {
    // Try to access calendar without auth
    await page.goto('/calendar');

    // Should redirect to login with returnUrl
    await expect(page).toHaveURL(/\/login\?returnUrl=%2Fcalendar/);

    // Register and login
    await page.fill('input[type="email"]', 'redirect-test@example.com');
    await page.click('button:has-text("Login with Passkey")');

    // Should redirect back to calendar
    await expect(page).toHaveURL('/calendar');
  });

  test('should logout and clear session', async ({ page }) => {
    // Register
    await page.goto('/register');
    await page.fill('input[type="email"]', 'logout-test@example.com');
    await page.click('button:has-text("Register with Passkey")');
    await expect(page).toHaveURL('/');

    // Logout
    await page.click('button:has-text("Logout")');

    // Should redirect to login
    await expect(page).toHaveURL('/login');

    // Try to access protected route
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
  });

  test('should show error for non-existent user', async ({ page }) => {
    await page.goto('/login');

    await page.fill('input[type="email"]', 'nonexistent@example.com');
    await page.click('button:has-text("Login with Passkey")');

    // Should show error
    await expect(page.locator('text=/User not found|Please register/i')).toBeVisible();
  });

  test('should show error for duplicate registration', async ({ page }) => {
    // Register first time
    await page.goto('/register');
    await page.fill('input[type="email"]', 'duplicate@example.com');
    await page.click('button:has-text("Register with Passkey")');
    await expect(page).toHaveURL('/');

    // Logout
    await page.click('button:has-text("Logout")');

    // Try to register again with same email
    await page.goto('/register');
    await page.fill('input[type="email"]', 'duplicate@example.com');
    await page.click('button:has-text("Register with Passkey")');

    // Should show error
    await expect(page.locator('text=/already exists|Please login/i')).toBeVisible();
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Traditional password authentication
- Password reset flow
- Email verification
- Social login (Google, GitHub, Apple)
- Multi-factor authentication (TOTP, SMS)
- Account recovery mechanisms
- Admin user management dashboard
- Role-based access control (RBAC)
- OAuth2 provider capabilities

### Deferred to Future Versions
- Session refresh tokens (currently fixed 7-day expiry)
- Device fingerprinting
- Suspicious login detection
- Login notifications (email alerts)

## Success Metrics

### Security
- 0 password-related vulnerabilities (no passwords!)
- 100% of sessions use HTTP-only cookies
- 0 successful attacks from credential replay
- Session hijacking attempts: 0 successes

### Performance
- Registration flow: < 5 seconds
- Login flow: < 3 seconds
- Session validation: < 50ms
- Middleware overhead: < 10ms per request

### User Experience
- Registration success rate: > 95%
- Login success rate: > 98%
- User comprehension of passkeys: > 70% understand concept
- Preference for passkeys over passwords: > 80%

### Adoption
- 100% of new users register with passkeys
- Average authenticators per user: 1.5-2 (multi-device)
- Session abandonment rate: < 5%
- Authentication-related support tickets: < 2% of total
