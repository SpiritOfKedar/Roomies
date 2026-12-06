/* The invite slip in the questions: a visitor types the code a roommate sent them. The code waits in localStorage
   ('roomies:invite') while they sign up or sign in; the dashboard then opens Join a house with it filled in
   (frontend/src/app/(app)/dashboard/page.tsx). Without script the form still goes to /register. */
const form = document.querySelector('[data-invite]');

if (form) {
  const input = form.querySelector('input');
  // the status line stays in the page, empty until there is something to say, so a screen reader hears it fill
  const status = form.querySelector('.rm-slip__err');

  const clearError = () => {
    if (!status.textContent) return;
    status.textContent = '';
    input.removeAttribute('aria-invalid');
  };

  // codes are letters and digits; keep what was typed or pasted to that, in capitals, 8 at most
  input.addEventListener('input', () => {
    const code = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (code !== input.value) input.value = code;
    clearError();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = input.value.trim();
    // the dashboard's own Join a house asks for 4 characters at least
    if (code.length < 4) {
      status.textContent = 'Enter the full code your roommate sent you.';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    let signedIn = false;
    try {
      localStorage.setItem('roomies:invite', code);
      signedIn = Boolean(localStorage.getItem('accessToken'));
    } catch {
      /* storage blocked: they land on the same page and type the code on the dashboard */
    }
    window.location.href = signedIn ? '/dashboard' : '/register';
  });
}
