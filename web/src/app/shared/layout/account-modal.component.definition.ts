import { Component, computed, inject, output, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../auth.service';
import { ApiClient } from '../api/api-client.service';
import {
  AttachedModel,
  UserPreferencesApi,
} from '../api/user-preferences-api.service';
import {
  ChatModelId,
  LlmProvider,
  PROVIDER_TERMS,
  providerForModelId,
} from '../../chat/llm-provider-metadata';
import { ChatModelsService } from '../../chat/chat-models.service';
import { accountModalStyles } from './account-modal.component.styles';

@Component({
  selector: 'app-account-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="modal-overlay" (click)="closed.emit()">
      <div class="account-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
        <div class="modal-header">
          <h2>{{ 'Account Settings' }}</h2>
          <button class="close-btn" (click)="closed.emit()">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div class="modal-body">
          <nav class="settings-nav">
            @if (usageLoaded()) {
              <button
                type="button"
                class="settings-nav-item"
                [class.active]="activeTab() === 'usage'"
                (click)="activeTab.set('usage')"
              >{{ 'User Seats' }}</button>
            }
            <button
              type="button"
              class="settings-nav-item"
              [class.active]="activeTab() === 'profile'"
              (click)="activeTab.set('profile')"
            >{{ 'Profile Information' }}</button>
            <button
              type="button"
              id="settings-tab-models"
              class="settings-nav-item"
              [class.active]="activeTab() === 'models'"
              (click)="activeTab.set('models')"
            >{{ 'AI model used' }}</button>
            <button
              type="button"
              class="settings-nav-item"
              [class.active]="activeTab() === 'password'"
              (click)="activeTab.set('password')"
            >{{ 'Change Password' }}</button>
          </nav>
          <div class="settings-content">
          @if (usageLoaded() && activeTab() === 'usage') {
            <section class="account-section usage-section">
              <h3>{{ 'User Seats' }}</h3>
              <div class="usage-row">
                <div class="usage-stat">
                  <span class="usage-value" data-test="concurrent-users">{{ concurrentUsers() }}</span>
                  <span class="usage-label">{{ 'Concurrent users' }}</span>
                </div>
                <div class="usage-stat">
                  <span class="usage-value" data-test="available-seats">{{ availableSeats() }}</span>
                  <span class="usage-label">{{ 'Spots available' }}</span>
                </div>
              </div>
              <small class="field-note">{{ concurrentUsers() }} / {{ seatLimit() }} {{ 'seats used' }}</small>
              @if (auth.hasAdminRole()) {
                <div class="form-group seat-limit-editor">
                  <label>{{ 'Seat limit' }}</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    [(ngModel)]="seatLimitInput"
                    class="form-input"
                    data-test="seat-limit-input"
                  />
                  <small class="field-note">{{ 'Number of potential organization users (RCT site admins only).' }}</small>
                  @if (seatLimitMsg()) {
                    <small class="status-msg" [class.error]="seatLimitError()">{{ seatLimitMsg() }}</small>
                  }
                  <button class="btn-primary" (click)="saveSeatLimit()" [disabled]="savingSeatLimit()" data-test="save-seat-limit">
                    {{ savingSeatLimit() ? ('Saving…') : ('Save Limit') }}
                  </button>
                </div>
              }
            </section>
          }
          @if (activeTab() === 'profile') {
          <section class="account-section">
            <h3>{{ 'Profile Information' }}</h3>
            <div class="form-group">
              <label>{{ 'Email' }}</label>
              <input type="email" [value]="accountForm.email" class="form-input" readonly disabled />
              <small class="field-note">{{ 'Your email is your login and cannot be changed here.' }}</small>
            </div>
            <div class="form-group">
              <label>{{ 'Display Name' }}</label>
              <input type="text" [(ngModel)]="accountForm.displayName" class="form-input" />
            </div>
            @if (profileMsg()) {
              <small class="status-msg" [class.error]="profileError()">{{ profileMsg() }}</small>
            }
            <button class="btn-primary" (click)="saveProfile()" [disabled]="savingProfile()">
              {{ savingProfile() ? ('Saving…') : ('Save Profile') }}
            </button>
          </section>
          }
          @if (activeTab() === 'models') {
          <section class="account-section" id="settings-panel-models">
            <h3>{{ 'AI model used' }}</h3>
            <p class="field-note" style="margin: -0.5rem 0 1rem;">
              {{ 'Choose which AI model your chats use. Switching to a model from a different provider requires you to agree to the terms of use of that provider.' }}
            </p>
            @if (currentDefaultModelId(); as cur) {
              <p class="field-note" data-test="current-ai-model" style="margin: -0.5rem 0 1rem;">
                {{ 'Current model:' }}
                <strong>{{ labelFor(cur) }}</strong>
              </p>
            }
            @if (loadingModels()) {
              <p class="field-note">{{ 'Loading…' }}</p>
            } @else {
              @if (attachedModels().length === 0) {
                <p class="field-note">{{ 'No models selected yet. Add at least one below.' }}</p>
              } @else {
                <ul class="model-list">
                  @for (m of attachedModels(); track m.modelId) {
                    <li class="model-item">
                      <span class="model-name">
                        {{ labelFor(m.modelId) }}
                        @if (m.isPrimary) {
                          <span class="model-badge badge ok">{{ 'Default' }}</span>
                        }
                      </span>
                      <span class="model-actions">
                        @if (!m.isPrimary) {
                          <button class="btn-test" (click)="setDefaultModel(m.modelId)" [disabled]="busyModels()">
                            {{ 'Make primary' }}
                          </button>
                        }
                        <button class="btn-test" (click)="removeModel(m.modelId)" [disabled]="busyModels()">
                          {{ 'Remove' }}
                        </button>
                      </span>
                    </li>
                  }
                </ul>
              }
              @if (availableModels().length > 0) {
                <div class="form-group">
                  <label for="add-model">{{ 'Available Models' }}</label>
                  <div class="add-model-controls">
                    <select
                      id="add-model"
                      class="form-input"
                      [ngModel]="modelToAdd()"
                      (ngModelChange)="modelToAdd.set($event)"
                      [disabled]="busyModels()"
                    >
                      <option value="">{{ 'Choose…' }}</option>
                      @for (m of availableModels(); track m.id) {
                        <option [value]="m.id">{{ m.label }}</option>
                      }
                    </select>
                    <button class="btn-primary" (click)="addModel()" [disabled]="!modelToAdd() || busyModels()">
                      {{ 'Add' }}
                    </button>
                  </div>
                </div>
              }
              @if (pendingProviderTerms(); as terms) {
                <div class="terms-gate" data-test="provider-terms-gate">
                  <h4>{{ 'Terms of use' }}</h4>
                  <p class="field-note">
                    {{ 'The selected model is provided by ' + terms.name + '. To use it you must agree to the terms of use of ' + terms.name + '.'}}
                  </p>
                  <p class="field-note">
                    <a [href]="terms.termsUrl" target="_blank" rel="noopener noreferrer">
                      {{ 'Read ' + terms.name + ' terms of use' }}
                    </a>
                  </p>
                  <label class="terms-agree">
                    <input
                      type="checkbox"
                      [ngModel]="termsAgreed()"
                      (ngModelChange)="termsAgreed.set($event)"
                      data-test="agree-terms"
                    />
                    {{ 'I have read and agree to the terms of use of ' + terms.name + '.'}}
                  </label>
                  <div class="add-model-controls">
                    <button
                      class="btn-primary"
                      (click)="confirmProviderTerms()"
                      [disabled]="!termsAgreed() || busyModels()"
                      data-test="confirm-terms"
                    >
                      {{ 'Agree & continue' }}
                    </button>
                    <button class="btn-test" (click)="cancelProviderTerms()" [disabled]="busyModels()">
                      {{ 'Cancel' }}
                    </button>
                  </div>
                </div>
              }
              @if (busyModels()) {
                <p class="field-note">{{ 'Saving…' }}</p>
              }
            }
          </section>
          }
          @if (activeTab() === 'password') {
          <section class="account-section">
            <h3>{{ 'Change Password' }}</h3>
            <div class="form-group">
              <label>{{ 'Current Password' }}</label>
              <input type="password" [(ngModel)]="accountForm.currentPassword" class="form-input" />
            </div>
            <div class="form-group">
              <label>{{ 'New Password' }}</label>
              <input type="password" [(ngModel)]="accountForm.newPassword" class="form-input" />
              <small class="field-note">{{ 'At least 8 characters.' }}</small>
            </div>
            <div class="form-group">
              <label>{{ 'Confirm New Password' }}</label>
              <input type="password" [(ngModel)]="accountForm.confirmPassword" class="form-input" />
            </div>
            @if (passwordMsg()) {
              <small class="status-msg" [class.error]="passwordError()">{{ passwordMsg() }}</small>
            }
            <button class="btn-primary" (click)="changePassword()" [disabled]="changingPassword()">
              {{ changingPassword() ? ('Changing…') : ('Change Password') }}
            </button>
          </section>
          }
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [accountModalStyles]
})
export class AccountModalComponent implements OnInit {
  closed = output<void>();

  // Active left-hand section. Defaults to the profile (account) section, which
  // always renders. 'usage' is only reachable when usageLoaded() is true.
  activeTab = signal<'usage' | 'profile' | 'models' | 'password'>('profile');

  auth = inject(AuthService);
  private api = inject(ApiClient);
  private prefsApi = inject(UserPreferencesApi);
  /** Server-discovered selectable models (admin-enabled ∩ proxy-served). */
  private catalog = inject(ChatModelsService);

  // Phase 1: seeded from the real signed-in user in ngOnInit (no hardcoding).
  accountForm = {
    email: '',
    displayName: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  };

  savingProfile = signal(false);
  profileMsg = signal('');
  profileError = signal(false);
  changingPassword = signal(false);
  passwordMsg = signal('');
  passwordError = signal(false);

  // Concurrent-user usage for the firm. usageLoaded gates the whole section so
  // it stays hidden for users without a firm (e.g. WB admins) where the
  // endpoint 404s.
  usageLoaded = signal(false);
  concurrentUsers = signal(0);
  seatLimit = signal(0);
  availableSeats = computed(() => Math.max(0, this.seatLimit() - this.concurrentUsers()));

  // Admin-only editable seat limit (number of potential organization users).
  seatLimitInput = 0;
  savingSeatLimit = signal(false);
  seatLimitMsg = signal('');
  seatLimitError = signal(false);

  // Per-user model preferences: the user picks which of the admin-configured
  // (allow-listed) models are available for their profile and which is default.
  attachedModels = signal<AttachedModel[]>([]);
  modelToAdd = signal<ChatModelId | ''>('');
  loadingModels = signal(false);
  busyModels = signal(false);

  // Provider-change consent gate: when the user picks a model whose provider
  // differs from their current default's provider, we hold the change in
  // `pendingModel` and require `termsAgreed` before applying it.
  pendingModel = signal<ChatModelId | null>(null);
  termsAgreed = signal(false);

  /** localStorage key for providers whose terms the user has already accepted. */
  private static readonly AGREED_PROVIDERS_KEY = 'bai.provider-terms-agreed';

  /** Allow-listed models not yet attached — the choices in the "add" picker. */
  availableModels = computed(() => {
    const attached = new Set(this.attachedModels().map((m) => m.modelId));
    return this.catalog.models().filter((m) => !attached.has(m.id));
  });

  /** The model id currently used by chats (the primary attachment), if any. */
  currentDefaultModelId = computed<ChatModelId | null>(
    () => this.attachedModels().find((m) => m.isPrimary)?.modelId ?? null,
  );

  /** Terms-of-use metadata for the provider of the pending model, if gated. */
  pendingProviderTerms = computed(() => {
    const id = this.pendingModel();
    const provider = id ? providerForModelId(id) : null;
    return provider ? PROVIDER_TERMS[provider] : null;
  });

  ngOnInit() {
    const u = this.auth.user();
    this.accountForm.email = u?.email ?? '';
    this.accountForm.displayName = u?.name ?? '';
    this.loadUsage();
    void this.loadModels();
  }

  /** Human-friendly label for an allow-listed model id (falls back to the id). */
  labelFor(modelId: string): string {
    return this.catalog.labelFor(modelId);
  }

  private async loadModels() {
    this.loadingModels.set(true);
    try {
      this.attachedModels.set(await this.prefsApi.listModels());
    } catch {
      // Non-fatal: leave the list empty if the models can't load.
    } finally {
      this.loadingModels.set(false);
    }
  }

  async addModel() {
    const modelId = this.modelToAdd();
    if (!modelId || this.busyModels()) return;
    // Switching to a different-provider model requires explicit consent to that
    // provider's terms of use before it becomes the model chats use.
    if (this.requiresProviderConsent(modelId)) {
      this.pendingModel.set(modelId);
      this.termsAgreed.set(false);
      return;
    }
    await this.applyModelSelection(modelId);
  }

  /**
   * Whether selecting `modelId` crosses into a new LLM provider the user has
   * not yet agreed to. Same provider (or no current default) needs no consent.
   */
  private requiresProviderConsent(modelId: ChatModelId): boolean {
    const newProvider = providerForModelId(modelId);
    if (!newProvider) return false;
    const currentId = this.currentDefaultModelId();
    const currentProvider = currentId ? providerForModelId(currentId) : null;
    if (!currentProvider || currentProvider === newProvider) return false;
    return !this.hasAgreedToProvider(newProvider);
  }

  /**
   * Attach (if needed) and promote `modelId` to be the model chats use. Shared
   * by the add picker, the "make default" action, and the consent confirmation.
   */
  private async applyModelSelection(modelId: ChatModelId) {
    if (this.busyModels()) return;
    this.busyModels.set(true);
    try {
      const alreadyAttached = this.attachedModels().some(
        (m) => m.modelId === modelId,
      );
      if (!alreadyAttached) {
        await this.prefsApi.addModel(modelId);
      }
      // One-step "select & use": the chosen model is promoted to the default so
      // it is immediately the one used for the profile.
      this.attachedModels.set(await this.prefsApi.setPrimaryModel(modelId));
      this.modelToAdd.set('');
      this.pendingModel.set(null);
      this.termsAgreed.set(false);
    } catch (e: any) {
      alert(e?.message ?? 'Failed to update model');
    } finally {
      this.busyModels.set(false);
    }
  }

  /** Apply the pending different-provider model once its terms are accepted. */
  async confirmProviderTerms() {
    const modelId = this.pendingModel();
    if (!modelId || !this.termsAgreed() || this.busyModels()) return;
    const provider = providerForModelId(modelId);
    if (provider) this.rememberProviderAgreement(provider);
    await this.applyModelSelection(modelId);
  }

  /** Dismiss the consent gate without changing the model. */
  cancelProviderTerms() {
    this.pendingModel.set(null);
    this.termsAgreed.set(false);
  }

  private hasAgreedToProvider(provider: LlmProvider): boolean {
    try {
      const raw = localStorage.getItem(
        AccountModalComponent.AGREED_PROVIDERS_KEY,
      );
      if (!raw) return false;
      return (JSON.parse(raw) as string[]).includes(provider);
    } catch {
      return false;
    }
  }

  private rememberProviderAgreement(provider: LlmProvider) {
    try {
      const raw = localStorage.getItem(
        AccountModalComponent.AGREED_PROVIDERS_KEY,
      );
      const agreed: string[] = raw ? JSON.parse(raw) : [];
      if (!agreed.includes(provider)) {
        agreed.push(provider);
        localStorage.setItem(
          AccountModalComponent.AGREED_PROVIDERS_KEY,
          JSON.stringify(agreed),
        );
      }
    } catch {
      // Persistence is best-effort; failing to store consent just re-prompts.
    }
  }

  async removeModel(modelId: ChatModelId) {
    if (this.busyModels()) return;
    this.busyModels.set(true);
    try {
      this.attachedModels.set(await this.prefsApi.removeModel(modelId));
    } catch (e: any) {
      alert(e?.message ?? 'Failed to remove model');
    } finally {
      this.busyModels.set(false);
    }
  }

  /** Promote an attached model to be the user's default (exactly one at a time). */
  async setDefaultModel(modelId: ChatModelId) {
    if (this.busyModels()) return;
    // A different-provider default also requires terms-of-use consent first.
    if (this.requiresProviderConsent(modelId)) {
      this.pendingModel.set(modelId);
      this.termsAgreed.set(false);
      return;
    }
    await this.applyModelSelection(modelId);
  }

  private async loadUsage() {
    try {
      const usage = await this.api.get<{ concurrentUsers: number; seatLimit: number }>(
        'firm/me/usage',
      );
      this.concurrentUsers.set(usage.concurrentUsers ?? 0);
      this.seatLimit.set(usage.seatLimit ?? 0);
      this.seatLimitInput = this.seatLimit();
      this.usageLoaded.set(true);
    } catch {
      // No firm associated (admin users) or transient error — leave the
      // section hidden rather than showing an empty/broken stat.
      this.usageLoaded.set(false);
    }
  }

  /**
   * Persist an admin-configured seat limit (number of potential organization
   * users). Gated in the template on auth.hasAdminRole(); the backend enforces
   * the same RCT-site-admin restriction.
   */
  async saveSeatLimit() {
    const limit = Math.floor(Number(this.seatLimitInput));
    if (!Number.isFinite(limit) || limit < 0) {
      this.seatLimitError.set(true);
      this.seatLimitMsg.set('Enter a valid seat count.');
      return;
    }
    if (limit < this.concurrentUsers()) {
      this.seatLimitError.set(true);
      this.seatLimitMsg.set(
        'Limit cannot be below the current number of users.',
      );
      return;
    }
    this.savingSeatLimit.set(true);
    this.seatLimitMsg.set('');
    try {
      const updated = await this.api.patch<{ seatLimit: number }>('firm/me/seat-limit', {
        seatLimit: limit,
      });
      this.seatLimit.set(updated.seatLimit ?? limit);
      this.seatLimitInput = this.seatLimit();
      this.seatLimitError.set(false);
      this.seatLimitMsg.set('Seat limit saved.');
    } catch {
      this.seatLimitError.set(true);
      this.seatLimitMsg.set('Could not save. Please try again.');
    } finally {
      this.savingSeatLimit.set(false);
    }
  }

  async saveProfile() {
    const name = this.accountForm.displayName.trim();
    if (!name) {
      this.profileError.set(true);
      this.profileMsg.set('Display name is required.');
      return;
    }
    this.savingProfile.set(true);
    this.profileMsg.set('');
    try {
      const updated = await this.api.patch<{ name: string }>('auth/me', { name });
      this.auth.patchUser({ name: updated.name });
      this.profileError.set(false);
      this.profileMsg.set('Profile saved.');
    } catch {
      this.profileError.set(true);
      this.profileMsg.set('Could not save. Please try again.');
    } finally {
      this.savingProfile.set(false);
    }
  }

  async changePassword() {
    this.passwordMsg.set('');
    if (!this.accountForm.currentPassword || !this.accountForm.newPassword) {
      this.passwordError.set(true);
      this.passwordMsg.set('Please fill in all fields.');
      return;
    }
    if (this.accountForm.newPassword.length < 8) {
      this.passwordError.set(true);
      this.passwordMsg.set('New password must be at least 8 characters.');
      return;
    }
    if (this.accountForm.newPassword !== this.accountForm.confirmPassword) {
      this.passwordError.set(true);
      this.passwordMsg.set('Passwords do not match.');
      return;
    }
    this.changingPassword.set(true);
    try {
      await this.api.post('auth/change-password', {
        currentPassword: this.accountForm.currentPassword,
        newPassword: this.accountForm.newPassword,
      });
      this.resetPasswordFields();
      this.passwordError.set(false);
      this.passwordMsg.set('Password changed.');
    } catch (err: unknown) {
      this.passwordError.set(true);
      // 401 from the API = the current password was wrong.
      const status = (err as { status?: number })?.status;
      this.passwordMsg.set(
        status === 401
          ? ('Current password is incorrect.')
          : ('Could not change password. Please try again.'),
      );
    } finally {
      this.changingPassword.set(false);
    }
  }

  resetPasswordFields() {
    this.accountForm.currentPassword = '';
    this.accountForm.newPassword = '';
    this.accountForm.confirmPassword = '';
  }
}
