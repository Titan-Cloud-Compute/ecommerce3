import { Injectable, inject } from '@angular/core';
import { ApiClient } from '../shared/api/api-client.service';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private api = inject(ApiClient);

  send(messages: ChatMessage[]): Promise<{ reply: string }> {
    return this.api.post<{ reply: string }>('chat', { messages });
  }
}
