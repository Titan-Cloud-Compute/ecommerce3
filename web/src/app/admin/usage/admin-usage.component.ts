import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../shared/auth.service';
import { AdminApi } from '../../shared/api/admin-api.service';

type UsageSort = 'costUsd' | 'tokensUsed' | 'requestCount';

interface UsageRow {
  userId: string;
  userLabel: string;
  tokensUsed: number;
  costUsd: number;
  requestCount: number;
}

/**
 * Admin usage view (#/admin/usage): each user's real LLM token usage together
 * with the estimated monetary cost (USD) those tokens represent, surfaced as a
 * deep-linkable page alongside the registration (invite) tokens. Answers the
 * admin request to gauge usage *intensity in monetary terms*, not just sign-ups.
 * These are LLM tokens/cost — distinct from the single-use registration tokens.
 */
@Component({
  selector: 'app-admin-usage',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="card usage-management-card">
      <div class="card-header">
        <div class="header-title">
          <h2>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
            </svg>
            {{ 'Usage per user' }}
          </h2>
          <p class="last-updated">{{ 'Last updated' }}: {{ formatUpdated(lastUpdated()) }}</p>
        </div>
        <label class="qty-field">
          <span class="qty-label">{{ 'Sort by' }}</span>
          <select class="filter-select" [ngModel]="sort()" (ngModelChange)="changeSort($event)">
            <option value="costUsd">{{ 'By cost' }}</option>
            <option value="tokensUsed">{{ 'By tokens' }}</option>
            <option value="requestCount">{{ 'By requests' }}</option>
          </select>
        </label>
      </div>

      <div class="usage-totals">
        <div class="total-tile">
          <span class="total-label">{{ 'Total cost' }}</span>
          <span class="total-value usage-cost">{{ formatCost(totalCostUsd()) }}</span>
        </div>
        <div class="total-tile">
          <span class="total-label">{{ 'Total tokens' }}</span>
          <span class="total-value">{{ formatNum(totalTokens()) }}</span>
        </div>
        <div class="total-tile">
          <span class="total-label">{{ 'Total requests' }}</span>
          <span class="total-value">{{ formatNum(totalRequests()) }}</span>
        </div>
      </div>

      @if (loadError()) {
        <div class="load-error" role="alert">{{ loadError() }}</div>
      } @else if (sortedUsage().length) {
        <div class="table-container">
          <table class="data-table usage-table">
            <thead>
              <tr>
                <th>{{ 'User' }}</th>
                <th>{{ 'Cost (USD)' }}</th>
                <th>{{ 'Tokens' }}</th>
                <th>{{ 'Requests' }}</th>
              </tr>
            </thead>
            <tbody>
              @for (u of sortedUsage(); track u.userId) {
                <tr class="usage-row" [class.selected]="u.userId === selectedUserId()"
                    (click)="openDetail(u.userId)"
                    title="{{ 'View detail' }}">
                  <td>{{ u.userLabel }}</td>
                  <td class="usage-cost-cell">
                    <span class="usage-cost">{{ formatCost(u.costUsd) }}</span>
                    <span class="usage-bar" [style.width.%]="intensityPct(u.costUsd)"></span>
                  </td>
                  <td>{{ formatNum(u.tokensUsed) }}</td>
                  <td>{{ formatNum(u.requestCount) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="usage-empty">{{ 'No usage recorded yet.' }}</p>
      }

      @if (selectedUser(); as u) {
        <div class="usage-drawer-backdrop" (click)="closeDetail()">
          <aside class="usage-drawer" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
            <div class="drawer-head">
              <h4>{{ u.userLabel }}</h4>
              <button class="drawer-close" (click)="closeDetail()"
                      title="{{ 'Close' }}">×</button>
            </div>
            <dl class="drawer-body">
              <div class="drawer-row">
                <dt>{{ 'Cost' }}</dt>
                <dd class="usage-cost">{{ formatCost(u.costUsd) }}</dd>
              </div>
              <div class="drawer-row">
                <dt>{{ 'Tokens' }}</dt>
                <dd>{{ formatNum(u.tokensUsed) }}</dd>
              </div>
              <div class="drawer-row">
                <dt>{{ 'Requests' }}</dt>
                <dd>{{ formatNum(u.requestCount) }}</dd>
              </div>
              <div class="drawer-row">
                <dt>{{ 'Avg cost / request' }}</dt>
                <dd>{{ formatCost(u.requestCount ? u.costUsd / u.requestCount : 0) }}</dd>
              </div>
            </dl>
          </aside>
        </div>
      }
    </section>
  `,
  styles: [`
    .card { background: white; border-radius: var(--radius-lg); padding: 1.5rem; box-shadow: var(--shadow-card); margin-bottom: 2rem; }
    .card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 1rem; }
    .header-title { display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem; }
    .last-updated { font-size: var(--font-size-xs); color: var(--color-text-secondary); margin: 0; }
    h2 { font-size: var(--font-size-lg); color: var(--color-text-primary); margin: 0; display: flex; align-items: center; gap: 0.5rem; }
    .qty-field { display: inline-flex; align-items: center; gap: 0.5rem; }
    .qty-label { font-size: var(--font-size-sm); font-weight: 600; color: var(--color-text-secondary); }
    .filter-select { padding: 0.5rem 1rem; font-size: var(--font-size-input); border: 1px solid var(--color-gray-300); border-radius: var(--radius-btn); min-height: 44px; background: white; }
    .usage-totals { display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; }
    .total-tile { flex: 1 1 160px; background: var(--color-neutral-50); border: 1px solid var(--color-gray-200); border-radius: var(--radius-card); padding: 0.875rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
    .total-label { font-size: var(--font-size-xs); font-weight: 600; color: var(--color-text-secondary); text-transform: uppercase; letter-spacing: 0.05em; }
    .total-value { font-size: var(--font-size-xl); font-weight: 700; color: var(--color-text-primary); }
    .table-container { overflow-x: auto; }
    .data-table { width: 100%; border-collapse: collapse; }
    .data-table th, .data-table td { padding: 0.875rem 1rem; text-align: left; border-bottom: 1px solid var(--color-border); }
    .data-table th { font-size: var(--font-size-xs); font-weight: 600; color: var(--color-text-secondary); text-transform: uppercase; letter-spacing: 0.05em; background: var(--color-neutral-50); }
    .usage-cost-cell { position: relative; }
    .usage-cost { font-weight: 700; color: var(--color-success); }
    .usage-bar { display: block; height: 4px; margin-top: 0.375rem; border-radius: var(--radius-pill); background: linear-gradient(90deg,var(--color-success),var(--color-success-500)); min-width: 2px; }
    .usage-empty { font-size: var(--font-size-sm); color: var(--color-text-secondary); padding: 0.5rem 0; margin: 0; }
    .load-error { font-size: var(--font-size-sm); color: var(--color-error-600); padding: 0.5rem 0; margin: 0; }
    .usage-row { cursor: pointer; transition: background 0.12s; }
    tr.usage-row:hover { background: var(--color-success-50); }
    tr.usage-row.selected { background: var(--color-success-100); }
    .usage-drawer-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,0.45); display: flex; justify-content: flex-end; z-index: 60; }
    .usage-drawer { width: min(360px, 90vw); height: 100%; background: white; box-shadow: var(--shadow-drawer); padding: 1.5rem; overflow-y: auto; }
    .drawer-head { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; margin-bottom: 1.25rem; }
    .drawer-head h4 { margin: 0; font-size: var(--font-size-lg); color: var(--color-text-primary); word-break: break-word; }
    .drawer-close { width: 32px; height: 32px; flex: 0 0 auto; display: flex; align-items: center; justify-content: center; font-size: var(--font-size-xl); line-height: 1; background: var(--color-neutral-100); border: none; border-radius: var(--radius-btn); cursor: pointer; color: var(--color-text-secondary); }
    .drawer-body { margin: 0; }
    .drawer-row { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; padding: 0.75rem 0; border-bottom: 1px solid var(--color-neutral-100); }
    .drawer-row dt { font-size: var(--font-size-sm); font-weight: 600; color: var(--color-text-secondary); margin: 0; }
    .drawer-row dd { margin: 0; font-size: var(--font-size-md); font-weight: 700; color: var(--color-text-primary); }
  `]
})
export class AdminUsageComponent implements OnInit, OnDestroy {
  auth = inject(AuthService);
  private adminApi = inject(AdminApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  usage = signal<UsageRow[]>([]);
  totalCostUsd = signal<number>(0);
  totalTokens = signal<number>(0);
  totalRequests = signal<number>(0);
  loadError = signal<string | null>(null);
  /** When the figures on this page were last fetched from the API. Seeded at
      construction so the freshness line renders immediately, before (and even
      if) the API round-trip settles. */
  lastUpdated = signal<Date>(new Date());

  /** Active sort key, deep-linked via the `?usage=<sort>` query param. */
  sort = signal<UsageSort>('costUsd');
  /** userId of the open detail drawer, mirrored to `?userUsage=<userId>`. */
  selectedUserId = signal<string | null>(null);

  private readonly SORTS: readonly UsageSort[] = ['costUsd', 'tokensUsed', 'requestCount'];
  private routeSub?: Subscription;

  async ngOnInit() {
    await this.refresh();
    // The sort key (`?usage=`) and the open detail drawer (`?userUsage=`) are
    // reproducible from the URL alone, so a specific usage view is deep-linkable.
    this.routeSub = this.route.queryParamMap.subscribe(params => {
      const rawSort = params.get('usage');
      if (rawSort && (this.SORTS as readonly string[]).includes(rawSort)) {
        this.sort.set(rawSort as UsageSort);
      }
      const userUsage = params.get('userUsage');
      this.selectedUserId.set(userUsage ? userUsage : null);
    });
  }

  ngOnDestroy() {
    this.routeSub?.unsubscribe();
  }

  private async refresh() {
    this.loadError.set(null);
    // Stamp synchronously so the 'Last updated' line always carries a real
    // timestamp, regardless of API latency.
    this.lastUpdated.set(new Date());
    try {
      const [res, users] = await Promise.all([
        this.adminApi.getTokenUsage(),
        this.adminApi.listUsers().catch(() => []),
      ]);
      const labelById = new Map((users ?? []).map(u => [u.id, u.name ?? u.email]));
      this.usage.set((res.perUser ?? []).map(r => ({
        userId: r.userId,
        userLabel: r.userLabel || labelById.get(r.userId) || r.userId,
        tokensUsed: r.tokensUsed,
        costUsd: r.costUsd,
        requestCount: r.requestCount,
      })));
      this.totalCostUsd.set(res.totalCostUsd ?? 0);
      this.totalTokens.set(res.totalTokens ?? 0);
      this.totalRequests.set(res.totalRequests ?? 0);
    } catch (err: any) {
      this.usage.set([]);
      this.loadError.set(err?.message ?? String(err));
    } finally {
      // Stamped on every refresh (success or failure) so the admin can always
      // tell how fresh the figures currently on screen are.
      this.lastUpdated.set(new Date());
    }
  }

  sortedUsage(): UsageRow[] {
    const key = this.sort();
    return [...this.usage()].sort((a, b) => (b[key] || 0) - (a[key] || 0));
  }

  changeSort(sort: UsageSort) {
    this.sort.set(sort);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { usage: sort },
      queryParamsHandling: 'merge',
    });
  }

  selectedUser(): UsageRow | null {
    const id = this.selectedUserId();
    if (!id) return null;
    return this.usage().find(u => u.userId === id) ?? null;
  }

  openDetail(userId: string) {
    this.selectedUserId.set(userId);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { userUsage: userId },
      queryParamsHandling: 'merge',
    });
  }

  closeDetail() {
    this.selectedUserId.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { userUsage: null },
      queryParamsHandling: 'merge',
    });
  }

  formatCost(cost: number): string {
    const v = Number(cost) || 0;
    return '$' + v.toFixed(v > 0 && v < 0.01 ? 4 : 2);
  }

  formatUpdated(t: Date): string {
    return t.toLocaleString('en-GB', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
    });
  }

  formatNum(n: number): string {
    return (Number(n) || 0).toLocaleString();
  }

  intensityPct(cost: number): number {
    const max = this.usage().reduce((m, u) => Math.max(m, Number(u.costUsd) || 0), 0);
    if (max <= 0) return 0;
    return Math.max(2, Math.round(((Number(cost) || 0) / max) * 100));
  }
}
