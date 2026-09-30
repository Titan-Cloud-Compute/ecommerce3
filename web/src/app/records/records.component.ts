import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RecordsService, RecordItem } from './records.service';

@Component({
  selector: 'app-records',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="records-page" data-testid="records-page" data-placeholder>
      <header class="page-header">
        <div>
          <h1>Records</h1>
          <p class="subtitle">Manage your records and attached files.</p>
        </div>
        <button class="btn-primary" (click)="startCreate()">New Record</button>
      </header>

      <div class="form-card" *ngIf="showForm()">
        <h2 class="form-title">{{ editing() ? 'Edit Record' : 'New Record' }}</h2>
        <label class="field-label">Title</label>
        <input
          class="field-input"
          data-testid="record-title"
          type="text"
          placeholder="Title"
          [(ngModel)]="formTitle"
        />
        <label class="field-label">Body</label>
        <textarea
          class="field-textarea"
          data-testid="record-body"
          placeholder="Body (optional)"
          rows="4"
          [(ngModel)]="formBody"
        ></textarea>

        <div class="file-row" *ngIf="editing()">
          <label class="field-label">Attach File</label>
          <input
            class="field-input"
            data-testid="record-file"
            type="file"
            (change)="onFileChange($event)"
          />
          <span class="file-name" data-testid="record-file-name" *ngIf="pendingFileName()">{{ pendingFileName() }}</span>
        </div>

        <div class="form-actions">
          <button class="btn-primary" data-testid="record-save" (click)="save()" [disabled]="saving()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
          <button class="btn-secondary" (click)="cancelForm()">Cancel</button>
        </div>
        <p class="error-msg" *ngIf="errorMsg()">{{ errorMsg() }}</p>
      </div>

      <div class="records-list" *ngIf="records().length > 0; else emptyState">
        <div
          class="record-row"
          data-testid="record-row"
          *ngFor="let rec of records()"
        >
          <div class="record-info">
            <span class="record-title-text">{{ rec.title }}</span>
            <span class="record-body-text" *ngIf="rec.body">{{ rec.body }}</span>
            <span class="record-file-badge" *ngIf="rec.fileName">📎 {{ rec.fileName }}</span>
          </div>
          <div class="record-actions">
            <button class="btn-icon" data-testid="record-edit" (click)="startEdit(rec)" title="Edit">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn-icon btn-danger" data-testid="record-delete" (click)="deleteRecord(rec.id)" title="Delete">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
            </button>
          </div>
        </div>
      </div>

      <ng-template #emptyState>
        <p class="muted" *ngIf="!showForm()">No records yet. Create one above.</p>
      </ng-template>
    </div>
  `,
  styles: [`
    .records-page { padding: 1.5rem 2rem; max-width: 880px; }

    .page-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: 1.5rem;
    }
    .page-header h1 { margin: 0 0 0.25rem; color: var(--color-text-primary); }
    .subtitle { margin: 0; color: var(--color-text-secondary); }

    .form-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-sm);
      padding: 1.25rem 1.5rem;
      margin-bottom: 1.5rem;
    }
    .form-title { margin: 0 0 1rem; color: var(--color-text-primary); }

    .field-label {
      display: block;
      color: var(--color-text-secondary);
      margin-bottom: 0.25rem;
    }
    .field-input, .field-textarea {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      padding: 0.5rem 0.75rem;
      color: var(--color-text-primary);
      background: var(--color-bg-primary);
      margin-bottom: 0.75rem;
    }
    .field-textarea { resize: vertical; }

    .file-row { margin-bottom: 0.75rem; }
    .file-name {
      display: inline-block;
      margin-top: 0.25rem;
      color: var(--color-text-secondary);
    }

    .form-actions { display: flex; gap: 0.75rem; margin-top: 0.5rem; }

    .btn-primary {
      padding: 0.5rem 1.25rem;
      background: var(--color-primary);
      color: var(--color-on-primary);
      border: none;
      border-radius: var(--radius-sm);
      cursor: pointer;
      min-height: 44px;
    }
    .btn-primary:hover { background: var(--color-primary-hover); }
    .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }

    .btn-secondary {
      padding: 0.5rem 1.25rem;
      background: var(--color-bg-secondary);
      color: var(--color-text-primary);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      cursor: pointer;
      min-height: 44px;
    }
    .btn-secondary:hover { background: var(--color-bg-tertiary); }

    .error-msg { color: var(--color-error); margin-top: 0.5rem; }

    .records-list { display: flex; flex-direction: column; gap: 0.5rem; }

    .record-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-sm);
      padding: 0.75rem 1rem;
    }

    .record-info { display: flex; flex-direction: column; gap: 0.2rem; flex: 1; overflow: hidden; }
    .record-title-text { font-weight: 600; color: var(--color-text-primary); }
    .record-body-text { color: var(--color-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .record-file-badge { color: var(--color-text-tertiary); }

    .record-actions { display: flex; gap: 0.5rem; flex-shrink: 0; }

    .btn-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 44px;
      min-height: 44px;
      padding: 0.25rem;
      background: transparent;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      color: var(--color-text-secondary);
      cursor: pointer;
    }
    .btn-icon:hover { background: var(--color-bg-secondary); }
    .btn-danger:hover { color: var(--color-error); border-color: var(--color-error); }

    .muted { color: var(--color-text-secondary); }
  `]
})
export class RecordsComponent implements OnInit {
  private svc = inject(RecordsService);

  records = signal<RecordItem[]>([]);
  editing = signal<RecordItem | null>(null);
  showForm = signal(false);
  saving = signal(false);
  errorMsg = signal('');
  pendingFileName = signal('');
  pendingFile = signal<File | null>(null);

  formTitle = '';
  formBody = '';

  async ngOnInit() {
    await this.load();
  }

  async load() {
    try {
      this.records.set(await this.svc.list());
    } catch {
      // Ignore load errors (e.g. backend not connected in template preview)
    }
  }

  startCreate() {
    this.editing.set(null);
    this.formTitle = '';
    this.formBody = '';
    this.pendingFileName.set('');
    this.pendingFile.set(null);
    this.errorMsg.set('');
    this.showForm.set(true);
  }

  startEdit(rec: RecordItem) {
    this.editing.set(rec);
    this.formTitle = rec.title;
    this.formBody = rec.body ?? '';
    this.pendingFileName.set(rec.fileName ?? '');
    this.pendingFile.set(null);
    this.errorMsg.set('');
    this.showForm.set(true);
  }

  cancelForm() {
    this.showForm.set(false);
    this.editing.set(null);
    this.errorMsg.set('');
  }

  onFileChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.pendingFile.set(file);
    this.pendingFileName.set(file?.name ?? '');
  }

  async save() {
    if (!this.formTitle.trim()) {
      this.errorMsg.set('Title is required.');
      return;
    }
    this.saving.set(true);
    this.errorMsg.set('');
    try {
      const current = this.editing();
      let saved: RecordItem;
      if (current) {
        saved = await this.svc.update(current.id, this.formTitle, this.formBody);
        const file = this.pendingFile();
        if (file) {
          saved = await this.svc.upload(current.id, file);
        }
      } else {
        saved = await this.svc.create(this.formTitle, this.formBody);
      }
      this.showForm.set(false);
      this.editing.set(null);
      await this.load();
    } catch (e: any) {
      this.errorMsg.set(e?.message ?? 'Failed to save record.');
    } finally {
      this.saving.set(false);
    }
  }

  async deleteRecord(id: string) {
    try {
      await this.svc.delete(id);
      await this.load();
    } catch (e: any) {
      // Surface error in a non-blocking way
    }
  }
}
