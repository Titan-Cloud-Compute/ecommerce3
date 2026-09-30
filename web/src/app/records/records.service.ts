import { Injectable, inject } from '@angular/core';
import { ApiClient } from '../shared/api/api-client.service';

export interface RecordItem {
  id: string;
  title: string;
  body?: string;
  fileName?: string;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class RecordsService {
  private api = inject(ApiClient);

  list(): Promise<RecordItem[]> {
    return this.api.get<RecordItem[]>('records');
  }

  create(title: string, body?: string): Promise<RecordItem> {
    return this.api.post<RecordItem>('records', { title, body });
  }

  update(id: string, title: string, body?: string): Promise<RecordItem> {
    return this.api.patch<RecordItem>(`records/${id}`, { title, body });
  }

  delete(id: string): Promise<void> {
    return this.api.delete<void>(`records/${id}`);
  }

  upload(id: string, file: File): Promise<RecordItem> {
    return this.api.upload<RecordItem>(`records/${id}/file`, file);
  }

  getFileUrl(id: string): Promise<{ url: string }> {
    return this.api.get<{ url: string }>(`records/${id}/file-url`);
  }
}
