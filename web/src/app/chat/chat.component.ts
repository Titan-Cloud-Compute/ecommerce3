import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatService, ChatMessage } from './chat.service';
import { ServiceUnavailableError } from '../shared/api/api-errors';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="chat-page" data-testid="chat-page" data-placeholder>
      <header class="page-header">
        <h1>Chat</h1>
        <p class="subtitle">Ask questions and get AI-powered answers.</p>
      </header>

      <div class="service-notice" *ngIf="notConfigured()">
        Chat is not configured
      </div>

      <div class="messages-container" *ngIf="messages().length > 0">
        <div
          *ngFor="let msg of messages()"
          [class]="'message-bubble ' + (msg.role === 'user' ? 'message-user' : 'message-assistant')"
          [attr.data-testid]="msg.role === 'user' ? 'chat-message-user' : 'chat-message-assistant'"
        >
          <span class="message-role">{{ msg.role === 'user' ? 'You' : 'Assistant' }}</span>
          <p class="message-content">{{ msg.content }}</p>
        </div>
      </div>

      <div class="input-area">
        <textarea
          class="chat-input"
          data-testid="chat-input"
          placeholder="Type a message…"
          rows="3"
          [(ngModel)]="inputText"
          (keydown.enter)="onEnter($event)"
          [disabled]="sending()"
        ></textarea>
        <button
          class="btn-primary"
          data-testid="chat-send"
          (click)="sendMessage()"
          [disabled]="sending() || !inputText.trim()"
        >
          {{ sending() ? 'Sending…' : 'Send' }}
        </button>
      </div>

      <p class="error-msg" *ngIf="errorMsg() && !notConfigured()">{{ errorMsg() }}</p>
    </div>
  `,
  styles: [`
    .chat-page { padding: 1.5rem 2rem; max-width: 800px; display: flex; flex-direction: column; gap: 1rem; }

    .page-header h1 { margin: 0 0 0.25rem; color: var(--color-text-primary); }
    .subtitle { margin: 0; color: var(--color-text-secondary); }

    .service-notice {
      background: var(--color-bg-secondary);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      padding: 1rem 1.25rem;
      color: var(--color-text-secondary);
      text-align: center;
    }

    .messages-container {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      max-height: 60vh;
      overflow-y: auto;
      padding: 0.5rem 0;
    }

    .message-bubble {
      padding: 0.75rem 1rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--color-border);
      max-width: 80%;
    }

    .message-user {
      align-self: flex-end;
      background: var(--color-primary);
      color: var(--color-on-primary);
      border-color: var(--color-primary);
    }

    .message-assistant {
      align-self: flex-start;
      background: var(--color-surface);
      color: var(--color-text-primary);
    }

    .message-role {
      display: block;
      font-weight: 600;
      margin-bottom: 0.25rem;
      opacity: 0.8;
    }

    .message-content { margin: 0; white-space: pre-wrap; word-break: break-word; }

    .input-area {
      display: flex;
      gap: 0.75rem;
      align-items: flex-end;
    }

    .chat-input {
      flex: 1;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      padding: 0.5rem 0.75rem;
      color: var(--color-text-primary);
      background: var(--color-bg-primary);
      resize: vertical;
      font-family: inherit;
    }

    .btn-primary {
      padding: 0.5rem 1.25rem;
      background: var(--color-primary);
      color: var(--color-on-primary);
      border: none;
      border-radius: var(--radius-sm);
      cursor: pointer;
      min-height: 44px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .btn-primary:hover { background: var(--color-primary-hover); }
    .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }

    .error-msg { color: var(--color-error); margin: 0; }
  `]
})
export class ChatComponent {
  private svc = inject(ChatService);

  messages = signal<ChatMessage[]>([]);
  sending = signal(false);
  errorMsg = signal('');
  notConfigured = signal(false);

  inputText = '';

  onEnter(event: Event) {
    const ke = event as KeyboardEvent;
    if (!ke.shiftKey) {
      ke.preventDefault();
      this.sendMessage();
    }
  }

  async sendMessage() {
    const text = this.inputText.trim();
    if (!text || this.sending()) return;

    this.inputText = '';
    this.errorMsg.set('');
    this.notConfigured.set(false);

    const userMsg: ChatMessage = { role: 'user', content: text };
    this.messages.update(prev => [...prev, userMsg]);
    this.sending.set(true);

    try {
      const { reply } = await this.svc.send(this.messages());
      this.messages.update(prev => [...prev, { role: 'assistant', content: reply }]);
    } catch (e: unknown) {
      if (e instanceof ServiceUnavailableError) {
        const body = (e as ServiceUnavailableError).body as Record<string, unknown> | undefined;
        if (body && body['service'] === 'litellm') {
          this.notConfigured.set(true);
          return;
        }
      }
      this.errorMsg.set((e as Error)?.message ?? 'Failed to send message.');
    } finally {
      this.sending.set(false);
    }
  }
}
