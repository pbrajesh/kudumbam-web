import { Injectable, computed, signal } from '@angular/core';
import { environment } from '../environments/environment';

export interface SignedInUser { id: string; email: string }

/**
 * Sign-in is Google, run by our own API (`/api/auth/*`): the browser only follows redirects and then holds an
 * HttpOnly session cookie that scripts cannot read. This service asks the API who is signed in.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly session = signal<SignedInUser | null>(null);
  /** False until the API has said whether someone is signed in. */
  readonly ready = signal(false);
  readonly email = computed(() => this.session()?.email ?? '');
  /** Changes only when a different user signs in. */
  readonly userId = computed(() => this.session()?.id ?? null);

  constructor() {
    void this.refresh().finally(() => this.ready.set(true));
  }

  /** Ask the API who is signed in. A network error leaves the current state as it is. */
  async refresh(): Promise<void> {
    try {
      const res = await fetch(`${environment.apiUrl}/api/auth/session`, { credentials: 'include' });
      if (!res.ok) return;
      const { user } = await res.json() as { user: SignedInUser | null };
      if (user?.id !== this.session()?.id) this.session.set(user ?? null);
    } catch { /* offline: keep what we have */ }
  }

  /** The API answered 401: the session has ended (expired, signed out elsewhere, account deleted). */
  sessionEnded(): void {
    this.session.set(null);
  }

  /** Leaves the page: the API sends the person to Google and back to the front page. */
  signInWithGoogle(): void {
    location.assign(`${environment.apiUrl}/api/auth/google`);
  }

  async signOut(): Promise<void> {
    try {
      await fetch(`${environment.apiUrl}/api/auth/logout`, { method: 'POST', credentials: 'include' });
    } finally {
      this.session.set(null);
    }
  }
}
