// lib/webauthn.ts - WebAuthn configuration
import type { AuthenticatorTransportFuture } from '@simplewebauthn/types';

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
