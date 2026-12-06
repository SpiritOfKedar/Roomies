'use client';

import { useState } from 'react';
import AuthShell from '@/components/auth/AuthShell';
import { Field, SubmitButton, TextInput } from '@/components/auth/fields';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { recoveryApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import type { RecoveryMethod, RecoveryOptions } from '@/types';

type Step = 'email' | 'method' | 'questions' | 'email-sent';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [options, setOptions] = useState<RecoveryOptions | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { data } = await recoveryApi.options(email);
      const opts = data.data;
      setOptions(opts);

      if (opts.methods.length === 0) {
        setError(
          'No recovery options are available for this email. If you use Google sign-in only, try that instead.',
        );
        return;
      }

      if (opts.methods.length === 1) {
        const only = opts.methods[0];
        if (only === 'email') {
          await recoveryApi.sendEmail(email);
          setStep('email-sent');
        } else {
          setStep('questions');
        }
        return;
      }

      setStep('method');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleMethodSelect = async (method: RecoveryMethod) => {
    setLoading(true);
    setError(null);
    try {
      if (method === 'email') {
        await recoveryApi.sendEmail(email);
        setStep('email-sent');
      } else {
        setStep('questions');
      }
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleQuestionsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!options?.questions.length) return;

    setLoading(true);
    setError(null);
    try {
      const payload = options.questions.map((q) => ({
        questionId: q.questionId,
        answer: answers[q.questionId] ?? '',
      }));
      const { data } = await recoveryApi.verifyQuestions(email, payload);
      const token = data.data.recoveryToken;
      router.push(`/reset-password?token=${encodeURIComponent(token)}&type=recovery`);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Incorrect answers. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell id="forgot" tape="Forgot password?">
      <div className="ra-card__head">
        <p className="ra-card__sub">
          {step === 'email' && 'Enter your email to see your recovery options.'}
          {step === 'method' && 'Choose how you would like to get back in.'}
          {step === 'questions' && 'Answer your security questions to continue.'}
          {step === 'email-sent' && 'Check your inbox for a reset link.'}
        </p>
      </div>

      {error && <p role="alert" className="ra-alert">{error}</p>}

      {step === 'email' && (
        <form onSubmit={handleEmailSubmit} className="ra-form">
          <div className="ra-row">
            <Field id="ra-email" label="Email">
              <TextInput
                id="ra-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                icon="mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@domain.com"
                required
              />
            </Field>
          </div>
          <SubmitButton loading={loading} busy="Checking…">Continue</SubmitButton>
        </form>
      )}

      {step === 'method' && options && (
        <div className="ra-stack">
          {options.methods.includes('email') && (
            <button type="button" onClick={() => handleMethodSelect('email')} disabled={loading} className="ra-choice">
              <b>Email me a reset link</b>
              <span>We will send a link to {email}</span>
            </button>
          )}
          {options.methods.includes('security_questions') && (
            <button type="button" onClick={() => handleMethodSelect('security_questions')} disabled={loading} className="ra-choice">
              <b>Answer security questions</b>
              <span>Use the questions you set up in your profile</span>
            </button>
          )}
        </div>
      )}

      {step === 'questions' && options && (
        <form onSubmit={handleQuestionsSubmit} className="ra-form">
          {options.questions.map((q) => (
            <div className="ra-row" key={q.questionId}>
              <Field id={`ra-q-${q.questionId}`} label={q.text}>
                <TextInput
                  id={`ra-q-${q.questionId}`}
                  type="text"
                  value={answers[q.questionId] ?? ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.questionId]: e.target.value }))}
                  required
                  minLength={3}
                />
              </Field>
            </div>
          ))}
          <SubmitButton loading={loading} busy="Verifying…">Verify answers</SubmitButton>
        </form>
      )}

      {step === 'email-sent' && (
        <div className="ra-stack">
          <p className="ra-alert ra-alert--note" style={{ margin: 0 }}>
            If an account exists for <strong>{email}</strong>, we sent a password reset link. The link expires in 1 hour.
          </p>
          <p className="ra-card__sub" style={{ margin: 0 }}>
            Did not receive it? Check spam, or try security questions if you set them up.
          </p>
        </div>
      )}

      <p className="ra-foot">
        <Link href="/login" className="ra-link">Back to sign in</Link>
      </p>
    </AuthShell>
  );
}
