import { signIn } from './api.js';

const byId = (id) => document.getElementById(id);

export function showLogin() {
  byId('login').hidden = false;
  byId('password').focus();
}

byId('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter ?? event.target.querySelector('button');
  button.disabled = true;
  byId('login-error').hidden = true;
  try {
    await signIn(byId('password').value);
    // A navigation after success is what makes browsers offer to save the password.
    window.location.reload();
  } catch (error) {
    byId('login-error').textContent = error.message;
    byId('login-error').hidden = false;
    button.disabled = false;
    byId('password').select();
  }
});
