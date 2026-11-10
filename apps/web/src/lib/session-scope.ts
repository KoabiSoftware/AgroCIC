/** A capability for one signed-in identity. Token refresh keeps it; account changes revoke it. */
export interface SessionScope {
  readonly userId: string | null;
  readonly epoch: number;
  readonly signal: AbortSignal;
  isCurrent(): boolean;
}

export class SessionBoundary {
  private controller = new AbortController();
  private epoch = 0;
  private scope: SessionScope;

  constructor() {
    this.scope = this.createScope(null);
  }

  private createScope(userId: string | null): SessionScope {
    const epoch = this.epoch;
    return Object.freeze({
      userId,
      epoch,
      signal: this.controller.signal,
      isCurrent: () => this.epoch === epoch && !this.controller.signal.aborted,
    });
  }

  current() {
    return this.scope;
  }

  transition(userId: string | null) {
    if (this.scope.userId === userId) return this.scope;
    this.controller.abort();
    this.controller = new AbortController();
    this.epoch += 1;
    this.scope = this.createScope(userId);
    return this.scope;
  }
}

export const sessionBoundary = new SessionBoundary();
