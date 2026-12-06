'use client';

import { GoogleLogin, type CredentialResponse } from '@react-oauth/google';
import useMeasure from 'react-use-measure';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

interface GoogleSignInButtonProps {
  onSuccess: (idToken: string) => void;
  onError: (message: string) => void;
  disabled?: boolean;
  /** the wording on Google's button: "Sign in with Google" or "Sign up with Google" */
  text?: 'signin_with' | 'signup_with';
}

/** Styled by the auth pages' auth.css (.ra-google): only used on /login and /register. */
export function GoogleSignInButton({ onSuccess, onError, disabled, text = 'signin_with' }: GoogleSignInButtonProps) {
  // Google draws its button at a fixed pixel width (at most 400), so give it the card's width
  const [ref, { width }] = useMeasure();

  if (!GOOGLE_CLIENT_ID) {
    return (
      <button type="button" disabled title="Set NEXT_PUBLIC_GOOGLE_CLIENT_ID to enable Google sign-in" className="ra-google">
        <GoogleIcon />
        Google
      </button>
    );
  }

  return (
    <div ref={ref} className="ra-google-wrap" data-busy={disabled ? '' : undefined}>
      {width > 0 && (
        <GoogleLogin
          theme="outline"
          size="large"
          text={text}
          shape="rectangular"
          width={Math.min(400, Math.floor(width))}
          onSuccess={(response: CredentialResponse) => {
            if (!response.credential) {
              onError('Google sign-in did not return a credential');
              return;
            }
            onSuccess(response.credential);
          }}
          onError={() => onError('Google sign-in was cancelled or failed')}
        />
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          window.location.href = `${API_URL}/api/auth/google`;
        }}
        className="ra-link"
      >
        Or use Google redirect flow
      </button>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}
