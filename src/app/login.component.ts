import { Component, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { environment } from '../environments/environment';
import { AuthService } from './auth.service';
import { saveReturnUrl } from './return-url';

@Component({
  selector: 'app-login',
  imports: [RouterLink],
  template: `
    <main class="gate">
      <div class="gate-card">
        <h1>{{ appName }}</h1>
        <p class="muted">Sign in to see and edit the family tree.</p>
        <button type="button" class="btn primary wide" (click)="google()" [disabled]="busy()">Continue with Google</button>
        @if (error()) { <p class="gate-error" role="alert">{{ error() }}</p> }
        <p class="muted small"><a routerLink="/help">Help</a> · <a routerLink="/privacy">Privacy: what is stored and who can see it</a></p>
      </div>
    </main>
  `,
})
export class LoginComponent {
  readonly auth = inject(AuthService);
  readonly appName = environment.appName;
  readonly busy = signal(false);
  /** Set when Google sent the person back without signing them in (the API adds ?signin=failed or cancelled). */
  readonly error = signal(signInProblem());

  constructor() {
    inject(Title).setTitle(environment.appName);
    // Come back to this page (e.g. a shared tree link) after signing in. Not the front page Google returns to.
    if (!new URLSearchParams(location.search).has('signin')) saveReturnUrl();
  }

  google() {
    this.busy.set(true);
    this.auth.signInWithGoogle();
  }
}

function signInProblem(): string {
  const problem = new URLSearchParams(location.search).get('signin');
  if (problem) history.replaceState(history.state, '', location.pathname);
  return problem === 'cancelled' ? 'Sign-in was cancelled. Choose “Continue with Google” to try again.'
    : problem === 'failed' ? 'Google sign-in did not work. Please try again; if it keeps failing, tell the person who runs this site.'
    : '';
}
