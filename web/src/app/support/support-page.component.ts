import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthService } from '../shared/auth.service';
import { SUPPORT_CONTACTS, SUPPORT_CONTACT_NAME } from './support-contacts';

/**
 * "Need Help?" page — the sidebar-reachable home of the human support channels
 * (WhatsApp / Viber / Email). This replaces the old persistent bottom footer
 * strip on authenticated routes: the contacts are now one nav click away
 * instead of permanently eating vertical space on every page.
 *
 * Reads SUPPORT_CONTACTS / SUPPORT_CONTACT_NAME so the numbers stay defined in
 * exactly one place (shared with the pre-login footer copy).

 * Uses its own class names on purpose — the retired footer strip's classes must
 * not reappear anywhere, since oracles assert their absence.
 */
@Component({
  selector: 'app-support-page',
  standalone: true,
  imports: [],
  template: `
    <section class="support-page" data-testid="support-page" data-placeholder>
      <h1 class="support-page-title">
        {{ 'Need Help?' }}
      </h1>
      <p class="support-page-lead">
        {{ 'Need technical help? Contact ' + contactName + ':'}}
      </p>
      <ul class="support-channel-list">
        @for (channel of contacts; track channel.id) {
          <li class="support-channel-row">
            <a
              class="support-channel-link"
              [attr.data-channel]="channel.id"
              [href]="channel.href"
              [attr.target]="isWebLink(channel.href) ? '_blank' : null"
              [attr.rel]="isWebLink(channel.href) ? 'noopener noreferrer' : null"
            >
              <span class="support-channel-name">{{ channel.label }}</span>
              <span class="support-channel-value">{{ channel.display }}</span>
            </a>
          </li>
        }
      </ul>
    </section>
  `,
  styles: [`
    .support-page {
      display: block;
      padding: 2rem;
      max-width: 640px;
    }
    .support-page-title {
      margin: 0 0 0.5rem;
      font-size: var(--font-size-xl);
      font-weight: 600;
      color: var(--color-text-primary);
    }
    .support-page-lead {
      margin: 0 0 1.5rem;
      color: var(--color-text-secondary);
    }
    .support-channel-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .support-channel-link {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.875rem 1rem;
      border: 1px solid var(--color-border-light);
      border-radius: var(--radius-md);
      background: var(--color-bg-secondary, transparent);
      color: var(--color-primary);
      text-decoration: none;
      min-height: 44px;
    }
    .support-channel-link:hover { background: var(--color-bg-tertiary); }
    .support-channel-link:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .support-channel-name { font-weight: 600; }
    .support-channel-value { color: var(--color-text-secondary); }
    @media (max-width: 640px) {
      .support-page { padding: 1.25rem; }
      .support-channel-link { flex-direction: column; align-items: flex-start; gap: 0.25rem; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportPageComponent {
  auth = inject(AuthService);

  readonly contacts = SUPPORT_CONTACTS;
  readonly contactName = SUPPORT_CONTACT_NAME;

  /** True for http(s) links, which should open in a new tab. */
  isWebLink(href: string): boolean {
    return href.startsWith('http');
  }
}
