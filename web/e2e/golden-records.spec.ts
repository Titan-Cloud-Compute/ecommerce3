import { test, expect } from '@playwright/test';

interface RecordItem {
  id: string;
  title: string;
  body?: string;
  fileName?: string;
  createdAt: string;
}

/**
 * Hermetic end-to-end golden path:
 *   login → /dashboard → /records CRUD + file upload → /chat reply
 *
 * All API calls are intercepted by page.route — nothing reaches the network.
 * The app uses hash routing (#/route), so navigations use the /#/... form.
 */
test('golden records flow: login → CRUD + upload → chat reply', async ({ page }) => {
  // ── In-memory API store ────────────────────────────────────────────────────
  const store: {
    records: RecordItem[];
    nextId: number;
    user: { id: string; email: string; role: string } | null;
  } = { records: [], nextId: 1, user: null };

  // ── Install API mock ───────────────────────────────────────────────────────
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method().toUpperCase();
    const urlObj = new URL(req.url());

    // Normalise: strip leading /api/ or api/ to get the bare path segment
    const apiPath = urlObj.pathname
      .replace(/^.*\/api\//, '')   // /something/api/foo  →  foo
      .replace(/^api\//, '')        // api/foo             →  foo
      .replace(/^\//, '');          // /foo                →  foo

    /** Respond with a JSON body. */
    const json = async (body: unknown, status = 200): Promise<void> => {
      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    };

    // ── POST api/auth/login ──────────────────────────────────────────────────
    if (method === 'POST' && apiPath === 'auth/login') {
      let email = 'test@example.com';
      try {
        const parsed = JSON.parse(req.postData() || '{}') as { email?: string };
        if (parsed.email) email = parsed.email;
      } catch { /* ignore */ }
      store.user = { id: '1', email, role: 'USER' };
      return json(store.user);
    }

    // ── GET api/users/me ─────────────────────────────────────────────────────
    if (method === 'GET' && apiPath === 'users/me') {
      return json(store.user ?? { id: '1', email: 'test@example.com', role: 'USER' });
    }

    // ── GET api/users/me/* (notification-preferences etc.) ──────────────────
    if (method === 'GET' && apiPath.startsWith('users/me/')) {
      return json({});
    }

    // ── PUT/PATCH api/users/me/* ─────────────────────────────────────────────
    if ((method === 'PUT' || method === 'PATCH') && apiPath.startsWith('users/me')) {
      return json({});
    }

    // ── GET api/records (list) ───────────────────────────────────────────────
    if (method === 'GET' && apiPath === 'records') {
      return json(store.records);
    }

    // ── POST api/records (create) ────────────────────────────────────────────
    if (method === 'POST' && apiPath === 'records') {
      let title = 'Untitled';
      let body: string | undefined;
      try {
        const parsed = JSON.parse(req.postData() || '{}') as { title?: string; body?: string };
        if (parsed.title) title = parsed.title;
        body = parsed.body;
      } catch { /* ignore */ }
      const record: RecordItem = {
        id: String(store.nextId++),
        title,
        body,
        createdAt: new Date().toISOString(),
      };
      store.records.push(record);
      return json(record);
    }

    // ── POST api/records/:id/file (upload) ───────────────────────────────────
    // Must be checked before PATCH/DELETE api/records/:id
    if (method === 'POST' && /^records\/[^/]+\/file$/.test(apiPath)) {
      const id = apiPath.split('/')[1];
      const rec = store.records.find(r => r.id === id);
      if (rec) {
        // Extract filename from multipart Content-Disposition header
        let fileName = 'upload';
        try {
          const raw = req.postData() ?? '';
          const m = raw.match(/filename="([^"]+)"/);
          if (m) fileName = m[1];
        } catch { /* ignore */ }
        rec.fileName = fileName;
        return json(rec);
      }
      return json({}, 404);
    }

    // ── GET api/records/:id/file-url ─────────────────────────────────────────
    if (method === 'GET' && /^records\/[^/]+\/file-url$/.test(apiPath)) {
      return json({ url: 'http://example.com/mock-file' });
    }

    // ── PATCH api/records/:id (update) ───────────────────────────────────────
    if (method === 'PATCH' && /^records\/[^/]+$/.test(apiPath)) {
      const id = apiPath.split('/')[1];
      const rec = store.records.find(r => r.id === id);
      if (rec) {
        try {
          const parsed = JSON.parse(req.postData() || '{}') as { title?: string; body?: string };
          if (parsed.title !== undefined) rec.title = parsed.title;
          if (parsed.body !== undefined) rec.body = parsed.body;
        } catch { /* ignore */ }
        return json(rec);
      }
      return json({}, 404);
    }

    // ── DELETE api/records/:id ───────────────────────────────────────────────
    if (method === 'DELETE' && /^records\/[^/]+$/.test(apiPath)) {
      const id = apiPath.split('/')[1];
      store.records = store.records.filter(r => r.id !== id);
      return json({});
    }

    // ── POST api/chat ────────────────────────────────────────────────────────
    if (method === 'POST' && apiPath === 'chat') {
      return json({ reply: 'mock reply' });
    }

    // ── Any other GET → [] ───────────────────────────────────────────────────
    if (method === 'GET') {
      return json([]);
    }

    // ── Default fallback ─────────────────────────────────────────────────────
    await json({});
  });

  // ── 1. Login ───────────────────────────────────────────────────────────────
  // The app uses hash routing; navigate directly to #/login
  await page.goto('/#/login');
  await page.locator('#email').waitFor({ state: 'visible', timeout: 10_000 });

  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('password1234');
  await page.locator('button[type="submit"]').click();

  // After successful login the app navigates to #/dashboard
  await expect(page).toHaveURL(/dashboard/, { timeout: 10_000 });

  // ── 2. Records: create ────────────────────────────────────────────────────
  // Navigate directly using the hash — avoids a full Angular re-bootstrap
  await page.goto('/#/records');
  await page.waitForSelector('[data-testid="records-page"]', { timeout: 10_000 });

  await page.locator('button', { hasText: 'New Record' }).click();
  await page.locator('[data-testid="record-title"]').fill('Golden Test Record');
  await page.locator('[data-testid="record-save"]').click();

  // Record appears in the list
  await expect(page.locator('[data-testid="record-row"]').first()).toBeVisible({ timeout: 8_000 });

  // ── 3. Records: edit + file upload ────────────────────────────────────────
  await page.locator('[data-testid="record-edit"]').first().click();

  // File input appears (inside *ngIf="editing()")
  await page.locator('[data-testid="record-file"]').setInputFiles({
    name: 'test.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello playwright'),
  });

  // pendingFileName signal updates → file-name span becomes visible
  await expect(page.locator('[data-testid="record-file-name"]')).toBeVisible({ timeout: 5_000 });

  // Save the edit (triggers PATCH + POST file + GET records)
  await page.locator('[data-testid="record-save"]').click();

  // Form closes; record row is back in the list
  await expect(page.locator('[data-testid="record-row"]').first()).toBeVisible({ timeout: 8_000 });

  // ── 4. Records: delete ────────────────────────────────────────────────────
  await page.locator('[data-testid="record-delete"]').first().click();

  // After delete + reload, no rows remain
  await expect(page.locator('[data-testid="record-row"]')).toHaveCount(0, { timeout: 8_000 });

  // ── 5. Chat: send a message and receive a mock reply ─────────────────────
  await page.goto('/#/chat');
  await page.waitForSelector('[data-testid="chat-page"]', { timeout: 10_000 });

  await page.locator('[data-testid="chat-input"]').fill('Hello from Playwright');
  await page.locator('[data-testid="chat-send"]').click();

  // Assistant message contains the mocked reply
  await expect(
    page.locator('[data-testid="chat-message-assistant"]').first(),
  ).toContainText('mock reply', { timeout: 8_000 });
});
