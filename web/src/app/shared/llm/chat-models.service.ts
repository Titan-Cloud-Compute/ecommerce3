import { Injectable, signal, Signal } from '@angular/core';
import { ChatModelId } from './llm-provider-metadata';

export interface ChatModel {
  id: ChatModelId;
  label: string;
}

@Injectable({ providedIn: 'root' })
export class ChatModelsService {
  private readonly _models = signal<ChatModel[]>([]);
  readonly models: Signal<ChatModel[]> = this._models.asReadonly();

  labelFor(modelId: string): string {
    return this._models().find(m => m.id === modelId)?.label ?? modelId;
  }
}
