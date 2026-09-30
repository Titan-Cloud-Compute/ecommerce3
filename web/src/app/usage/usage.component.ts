import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../shared/auth.service';

/**
 * Usage page (#/usage): placeholder — the token-usage endpoint has been removed
 * from this template. Shows a simple empty-state message.
 */
@Component({
  selector: 'app-usage',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="usage-page" data-testid="usage-page" data-placeholder>
      <header class="page-header">
        <div>
          <h1>{{ 'Usage' }}</h1>
          <p class="subtitle">
            {{ 'Tokens you have used against your limits.' }}
          </p>
        </div>
      </header>
      <p class="muted">No usage yet.</p>
    </div>
  `,
  styles: [`
    .usage-page { padding: 1.5rem 2rem; max-width: 880px; }
    .page-header h1 { margin: 0 0 0.25rem; font-size: var(--font-size-xl); color: var(--color-text-primary); }
    .subtitle { margin: 0 0 1.5rem; color: var(--color-text-secondary); font-size: var(--font-size-sm); }
    .muted { color: var(--color-text-secondary); font-size: var(--font-size-sm); }
  `]
})
export class UsageComponent {
  readonly auth = inject(AuthService);
}
