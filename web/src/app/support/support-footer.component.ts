import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';
import { AuthService } from '../shared/auth.service';
import { SUPPORT_CONTACTS, SUPPORT_CONTACT_NAME } from './support-contacts';

/**
 * Where this instance of the footer is mounted. Only the 'shell' mount is used
 * now: signed-in (layout) routes show no footer strip at all — their support
 * contacts live behind the "Need Help?" sidebar tab (/support) — so the shell
 * copy stands down on every layout route.
 */
export type SupportFooterContext = 'shell' | 'layout';

/** Route `data` key: `true` hides always; a string[] hides when :step matches. */
const HIDE_FLAG_KEY = 'hideSupportFooter';

/**
 * Route `data` key set on the layout parent route; silences the shell copy for
 * every signed-in route, where the "Need Help?" sidebar tab replaced the strip.
 */
const LAYOUT_RENDERS_FOOTER_KEY = 'rendersSupportFooterInLayout';

/** Route param consulted when the hide flag is a list of step values. */
const STEP_PARAM_KEY = 'step';

/** localStorage key holding the user's minimize preference for the footer. */
const COLLAPSED_STORAGE_KEY = 'supportFooterCollapsed';

/**
 * Pre-login "need technical help?" footer.
 *
 * Mounted once, in `AppComponent`, covering login-adjacent and intake routes
 * that render straight into the root outlet. The authenticated app no longer
 * renders it: the same contacts are reachable from the "Need Help?" sidebar tab
 * (`/support`), which keeps the bottom of every signed-in page free.
 *
 * Visibility is driven by route `data`, not by matching URL strings, so a route
 * rename cannot silently re-expose the footer on a screen meant to hide it.
 */
@Component({
  selector: 'app-support-footer',
  imports: [],
  template: `
    @if (visible()) {
      <footer class="support-footer" role="contentinfo" [class.collapsed]="collapsed()">
        @if (!collapsed()) {
          <span class="support-label">
            {{ 'Need technical help? Contact ' + contactName + ':' }}
          </span>
          <span class="support-links">
            @for (channel of contacts; track channel.id) {
              <a
                class="support-link"
                [href]="channel.href"
                [attr.target]="isWebLink(channel.href) ? '_blank' : null"
                [attr.rel]="isWebLink(channel.href) ? 'noopener noreferrer' : null"
              >
                <span class="support-channel">{{ channel.label }}</span>
                <span class="support-value">{{ channel.display }}</span>
              </a>
            }
          </span>
        } @else {
          <span class="support-collapsed-label">{{ 'Need help?' }}</span>
        }
        <button
          type="button"
          class="support-toggle"
          data-testid="support-footer-toggle"
          [attr.aria-expanded]="!collapsed()"
          [attr.aria-label]="toggleLabel()"
          [attr.title]="toggleLabel()"
          (click)="toggleCollapsed()"
        >{{ collapsed() ? '▲' : '✕' }}</button>
      </footer>
    }
  `,
  styles: [`
    .support-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 0.5rem 1.25rem;
      padding: 0.875rem 1rem;
      padding-bottom: max(0.875rem, env(safe-area-inset-bottom));
      border-top: 1px solid var(--color-border-light);
      background: var(--color-neutral-50);
      font-size: var(--font-size-sm);
      color: var(--color-text-secondary);
      box-sizing: border-box;
      position: relative;
    }
    .support-footer.collapsed {
      justify-content: flex-end;
      gap: 0.5rem;
      padding: 0.125rem 0.75rem;
      padding-bottom: max(0.125rem, env(safe-area-inset-bottom));
      font-size: var(--font-size-xs);
    }
    .support-collapsed-label { font-weight: 500; color: var(--color-text-secondary); }
    .support-toggle {
      margin-left: auto;
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-secondary);
      font-size: var(--font-size-xs);
      line-height: 1;
      cursor: pointer;
    }
    .support-footer.collapsed .support-toggle { margin-left: 0; }
    .support-toggle:hover { background: var(--color-bg-tertiary); color: var(--color-primary); }
    .support-toggle:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .support-label { font-weight: 500; }
    .support-links { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; justify-content: center; }
    .support-link {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      color: var(--color-primary);
      text-decoration: none;
      padding: 0.25rem 0.5rem;
      border-radius: var(--radius-sm);
      min-height: 32px;
    }
    .support-link:hover { background: var(--color-bg-tertiary); text-decoration: underline; }
    .support-channel { font-weight: 600; }
    .support-value { color: var(--color-text-secondary); }
    @media (max-width: 768px) {
      .support-footer { flex-direction: column; gap: 0.5rem; text-align: center; }
      .support-footer.collapsed { flex-direction: row; justify-content: flex-end; gap: 0.5rem; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportFooterComponent {
  auth = inject(AuthService);
  private router = inject(Router);

  readonly contacts = SUPPORT_CONTACTS;
  readonly contactName = SUPPORT_CONTACT_NAME;

  private readonly context = signal<SupportFooterContext>('shell');
  private readonly visibleSignal = signal<boolean>(false);

  /** Whether this instance should render for the currently active route. */
  readonly visible = this.visibleSignal.asReadonly();

  /** User-controlled minimize state, persisted across navigation and reloads. */
  readonly collapsed = signal<boolean>(false);

  /** Declare where this instance is mounted ('shell' by default). */
  @Input()
  set mountedIn(value: SupportFooterContext) {
    this.context.set(value);
    this.refreshVisibility();
  }

  constructor() {
    this.collapsed.set(this.readCollapsedPreference());
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.refreshVisibility());
    this.refreshVisibility();
  }

  /** Accessible label for the minimize/expand control, localised. */
  toggleLabel(): string {
    return this.collapsed() ? 'Expand support bar' : 'Minimize support bar';
  }

  /** Flip the minimize state and remember the choice. */
  toggleCollapsed(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    this.writeCollapsedPreference(next);
  }

  /** Read the stored minimize preference; defaults to expanded. */
  private readCollapsedPreference(): boolean {
    try {
      return localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  /** Persist the minimize preference; storage failures are non-fatal. */
  private writeCollapsedPreference(collapsed: boolean): void {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      /* private mode / disabled storage — keep the in-memory state only */
    }
  }

  /** True for http(s) links, which should open in a new tab. */
  isWebLink(href: string): boolean {
    return href.startsWith('http');
  }

  /** Recompute visibility from the currently active route tree. */
  private refreshVisibility(): void {
    const { data, params } = this.collectActiveRouteState();
    this.visibleSignal.set(!this.isHidden(data, params));
  }

  /**
   * Merge `data` and `params` from the root route down to the deepest active
   * child, so a flag on a parent route applies to all of its children.
   *
   * Walks the router's SNAPSHOT tree, never live ActivatedRoute objects: this
   * component is constructed DURING route activation, when a child
   * ActivatedRoute exists but its `snapshot` is not yet assigned — reading
   * `route.snapshot.data` there threw and blanked the whole app.
   */
  private collectActiveRouteState(): {
    data: Record<string, unknown>;
    params: Record<string, string>;
  } {
    let snapshot: ActivatedRouteSnapshot | null = this.router.routerState?.snapshot?.root ?? null;
    let data: Record<string, unknown> = {};
    let params: Record<string, string> = {};
    while (snapshot) {
      data = { ...data, ...snapshot.data };
      params = { ...params, ...snapshot.params };
      snapshot = snapshot.firstChild;
    }
    return { data, params };
  }

  /** Return true when the footer must not render for this route/instance. */
  private isHidden(data: Record<string, unknown>, params: Record<string, string>): boolean {
    // The layout renders its own copy; the shell copy stands down there.
    if (this.context() === 'shell' && data[LAYOUT_RENDERS_FOOTER_KEY] === true) {
      return true;
    }
    const hideFlag = data[HIDE_FLAG_KEY];
    if (hideFlag === true) {
      return true;
    }
    if (Array.isArray(hideFlag)) {
      return hideFlag.includes(params[STEP_PARAM_KEY]);
    }
    return false;
  }
}
