import overlayCss from './overlay.css?inline';
import {
  CAPTURE_FRAME_DELAY_MS,
  FULLPAGE_OVERLAP,
  LAZY_LOAD_SETTLE_MS,
  LAZY_LOAD_STEP_MS,
  MAX_FULLPAGE_FRAMES,
  MIN_SELECTION_SIZE,
  SCROLL_SETTLE_MS,
} from '@/shared/constants';
import type { ExtMessage } from '@/shared/messages';
import type { Point, Rect, SelectionPayload } from '@/shared/types';
import { clamp, polygonBounds, rectFromPoints, sleep } from '@/shared/utils';
import { isPolygonUsable, normalizePolygon } from './freehand';
import { planNextScroll } from './full-page';
import { validateRectangleSelection } from './rectangle';

declare global {
  interface Window {
    __scopeContentLoaded?: boolean;
  }
}

const LOGO_SVG = `<svg viewBox="0 0 128 128" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"><path d="M38 52V46a8 8 0 0 1 8-8h6"/><path d="M76 38h6a8 8 0 0 1 8 8v6"/><path d="M90 76v6a8 8 0 0 1-8 8h-6"/><path d="M52 90h-6a8 8 0 0 1-8-8v-6"/></g><circle cx="64" cy="64" r="7" fill="currentColor"/></svg>`;

const ALERT_SVG = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.5" r=".6" fill="currentColor" stroke="none"/></svg>`;

function sendToBackground<T>(message: ExtMessage): Promise<T | undefined> {
  return chrome.runtime.sendMessage(message) as Promise<T | undefined>;
}

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function viewportMetrics() {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  };
}

function measurePageHeight(): number {
  const doc = document.documentElement;
  const body = document.body;
  return Math.max(
    doc?.scrollHeight ?? 0,
    doc?.offsetHeight ?? 0,
    body?.scrollHeight ?? 0,
    body?.offsetHeight ?? 0,
  );
}

async function scrollToY(y: number): Promise<number> {
  window.scrollTo(0, Math.max(0, y));
  await waitFrames(2);
  await sleep(SCROLL_SETTLE_MS);
  return window.scrollY;
}

function createHost(): { host: HTMLDivElement; shadow: ShadowRoot } {
  const host = document.createElement('div');
  host.setAttribute('data-scope-ui', 'true');
  host.style.cssText =
    'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;';
  const shadow = host.attachShadow({ mode: 'open' });
  // Constructed stylesheets are not subject to the page's style-src CSP.
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(overlayCss);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = overlayCss;
    shadow.append(style);
  }
  (document.documentElement ?? document.body).append(host);
  return { host, shadow };
}

class Toast {
  private host: HTMLDivElement;

  constructor(message: string) {
    const { host, shadow } = createHost();
    this.host = host;
    const toast = document.createElement('div');
    toast.className = 'scope-toast';
    toast.style.pointerEvents = 'auto';
    toast.innerHTML = `${ALERT_SVG}<div>${escapeHtml(message)}</div><button class="close" aria-label="Schließen">×</button>`;
    toast.querySelector('.close')?.addEventListener('click', () => this.dismiss());
    shadow.append(toast);
    setTimeout(() => this.dismiss(), 7000);
  }

  dismiss() {
    this.host.remove();
  }
}

function escapeHtml(value: string): string {
  const el = document.createElement('span');
  el.textContent = value;
  return el.innerHTML;
}

function showToast(message: string) {
  new Toast(message);
}

class SelectionOverlay {
  private mode: 'rectangle' | 'freehand';
  private pendingId: string;
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private overlayEl!: HTMLElement;
  private surface!: HTMLElement;
  private selectionEl!: HTMLElement;
  private sizeEl!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null = null;
  private hintEl!: HTMLElement;
  private rect: Rect | null = null;
  private points: Point[] = [];
  private start: Point | null = null;
  private drawing = false;
  private busy = false;
  private keyHandler: (event: KeyboardEvent) => void;

  constructor(mode: 'rectangle' | 'freehand', pendingId: string) {
    this.mode = mode;
    this.pendingId = pendingId;
    const { host, shadow } = createHost();
    this.host = host;
    this.shadow = shadow;
    this.keyHandler = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.cancel();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        void this.confirm();
      }
    };
    this.mount();
  }

  private mount() {
    const label = this.mode === 'rectangle' ? 'Rechteck-Auswahl' : 'Freihand-Auswahl';
    const hint =
      this.mode === 'rectangle'
        ? 'Ziehen, um einen Bereich auszuwählen'
        : 'Mit gedrückter Maustaste eine Form zeichnen';
    const wrapper = document.createElement('div');
    wrapper.className = `scope-overlay${this.mode === 'freehand' ? ' freehand-canvas' : ''}`;
    wrapper.style.pointerEvents = 'auto';
    this.overlayEl = wrapper;
    wrapper.innerHTML = `
      <div class="scope-surface">
        <div class="scope-dim"></div>
        <div class="scope-selection hidden"><div class="scope-size">0 × 0</div></div>
        <canvas class="scope-canvas ${this.mode === 'rectangle' ? 'hidden' : ''}"></canvas>
      </div>
      <div class="scope-toolbar">
        <div class="scope-brand">${LOGO_SVG}<span>${label}</span></div>
        <div class="scope-actions">
          <button type="button" class="scope-btn" data-action="cancel">Abbrechen <kbd>Esc</kbd></button>
          <button type="button" class="scope-btn primary" data-action="confirm">Aufnehmen <kbd>Enter</kbd></button>
        </div>
      </div>
      <div class="scope-hint"><strong>${hint}</strong><span class="dot">·</span>Enter bestätigen<span class="dot">·</span>Esc abbrechen</div>
    `;
    this.shadow.append(wrapper);
    this.surface = wrapper.querySelector('.scope-surface') as HTMLElement;
    this.selectionEl = wrapper.querySelector('.scope-selection') as HTMLElement;
    this.sizeEl = wrapper.querySelector('.scope-size') as HTMLElement;
    this.canvas = wrapper.querySelector('.scope-canvas') as HTMLCanvasElement;
    this.hintEl = wrapper.querySelector('.scope-hint') as HTMLElement;
    this.ctx = this.canvas.getContext('2d');
    this.resizeCanvas();
    wrapper.querySelector('[data-action="cancel"]')?.addEventListener('click', () => this.cancel());
    wrapper.querySelector('[data-action="confirm"]')?.addEventListener('click', () => void this.confirm());
    this.surface.addEventListener('pointerdown', this.onPointerDown);
    this.surface.addEventListener('pointermove', this.onPointerMove);
    this.surface.addEventListener('pointerup', this.onPointerUp);
    this.surface.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.keyHandler, true);
    window.addEventListener('resize', this.resizeCanvas);
  }

  private resizeCanvas = () => {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawFreehand();
    }
  };

  private localPoint(event: PointerEvent): Point {
    return {
      x: clamp(event.clientX, 0, window.innerWidth),
      y: clamp(event.clientY, 0, window.innerHeight),
    };
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || this.busy) return;
    const point = this.localPoint(event);
    this.drawing = true;
    this.surface.setPointerCapture(event.pointerId);
    if (this.mode === 'rectangle') {
      this.start = point;
      this.rect = { x: point.x, y: point.y, width: 0, height: 0 };
      this.overlayEl.classList.add('selecting');
      this.selectionEl.classList.remove('hidden');
      this.updateRectUi();
    } else {
      this.points = [point];
      this.drawFreehand();
    }
  };

  private onPointerMove = (event: PointerEvent) => {
    if (!this.drawing) return;
    const point = this.localPoint(event);
    if (this.mode === 'rectangle' && this.start) {
      this.rect = rectFromPoints(this.start, point);
      this.updateRectUi();
    } else {
      const last = this.points[this.points.length - 1];
      if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 1.5) {
        this.points.push(point);
        this.drawFreehand();
      }
    }
  };

  private onPointerUp = () => {
    if (!this.drawing) return;
    this.drawing = false;
    if (this.mode === 'freehand') {
      this.points = normalizePolygon(this.points);
      this.drawFreehand();
      this.updateFreehandSize();
    }
  };

  private updateRectUi() {
    if (!this.rect) return;
    this.selectionEl.style.left = `${this.rect.x}px`;
    this.selectionEl.style.top = `${this.rect.y}px`;
    this.selectionEl.style.width = `${this.rect.width}px`;
    this.selectionEl.style.height = `${this.rect.height}px`;
    this.selectionEl.dataset.flipY =
      this.rect.y + this.rect.height + 44 > window.innerHeight ? 'true' : 'false';
    this.sizeEl.textContent = `${Math.round(this.rect.width)} × ${Math.round(this.rect.height)} px`;
  }

  private updateFreehandSize() {
    if (this.points.length < 3) return;
    const bounds = polygonBounds(this.points);
    this.selectionEl.classList.remove('hidden');
    this.selectionEl.style.left = `${bounds.x}px`;
    this.selectionEl.style.top = `${bounds.y}px`;
    this.selectionEl.style.width = `${bounds.width}px`;
    this.selectionEl.style.height = `${bounds.height}px`;
    this.selectionEl.style.border = 'none';
    this.selectionEl.style.boxShadow = 'none';
    this.selectionEl.dataset.flipY =
      bounds.y + bounds.height + 44 > window.innerHeight ? 'true' : 'false';
    this.sizeEl.textContent = `${Math.round(bounds.width)} × ${Math.round(bounds.height)} px`;
  }

  private drawFreehand() {
    if (!this.ctx) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.ctx.clearRect(0, 0, width, height);
    this.ctx.fillStyle = 'rgba(10,14,13,0.55)';
    this.ctx.fillRect(0, 0, width, height);
    if (this.points.length < 2) return;
    this.ctx.beginPath();
    this.points.forEach((point, index) => {
      if (index === 0) this.ctx?.moveTo(point.x, point.y);
      else this.ctx?.lineTo(point.x, point.y);
    });
    if (!this.drawing && this.points.length >= 3) {
      this.ctx.closePath();
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.fill();
      this.ctx.restore();
    }
    this.ctx.beginPath();
    this.points.forEach((point, index) => {
      if (index === 0) this.ctx?.moveTo(point.x, point.y);
      else this.ctx?.lineTo(point.x, point.y);
    });
    if (!this.drawing) this.ctx.closePath();
    this.ctx.fillStyle = 'rgba(66,184,137,0.12)';
    this.ctx.fill();
    this.ctx.strokeStyle = '#42b889';
    this.ctx.lineWidth = 1.75;
    this.ctx.lineJoin = 'round';
    this.ctx.lineCap = 'round';
    this.ctx.stroke();
  }

  private showError(message: string) {
    this.hintEl.innerHTML = `<span style="color:#e5686b;font-weight:600">${escapeHtml(message)}</span>`;
  }

  private async confirm() {
    if (this.busy) return;
    const metrics = viewportMetrics();
    let selection: SelectionPayload;
    if (this.mode === 'rectangle') {
      if (!this.rect || this.rect.width < MIN_SELECTION_SIZE || this.rect.height < MIN_SELECTION_SIZE) {
        this.showError('Die Auswahl ist zu klein. Bitte einen größeren Bereich wählen.');
        return;
      }
      const error = validateRectangleSelection(this.rect, metrics);
      if (error) {
        this.showError(error);
        return;
      }
      selection = { mode: 'rectangle', rect: this.rect, viewport: metrics };
    } else {
      const points = normalizePolygon(this.points);
      if (!isPolygonUsable(points)) {
        this.showError('Die Freihand-Auswahl ist zu klein oder ungültig.');
        return;
      }
      selection = { mode: 'freehand', points, viewport: metrics };
    }
    this.busy = true;
    this.unmount();
    await waitFrames(2);
    await sleep(60);
    void sendToBackground({ type: 'scope:selection-complete', pendingId: this.pendingId, selection });
  }

  private cancel() {
    if (this.busy) return;
    this.busy = true;
    this.unmount();
    void sendToBackground({
      type: 'scope:selection-cancelled',
      pendingId: this.pendingId,
      reason: 'escape',
    });
  }

  unmount() {
    window.removeEventListener('keydown', this.keyHandler, true);
    window.removeEventListener('resize', this.resizeCanvas);
    this.host.remove();
  }
}

interface HiddenElement {
  element: HTMLElement;
  visibility: string;
}

class FullPageHud {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private progressEl!: HTMLElement;
  private titleEl!: HTMLElement;
  private metaEl!: HTMLElement;
  private cancelButton!: HTMLButtonElement;
  onCancel: () => void = () => {};

  constructor() {
    const { host, shadow } = createHost();
    this.host = host;
    this.shadow = shadow;
    const hud = document.createElement('div');
    hud.className = 'scope-hud';
    hud.style.pointerEvents = 'auto';
    hud.innerHTML = `
      <div class="scope-hud-top">
        <div class="scope-hud-title">${LOGO_SVG}<span class="title">Ganze Seite wird erfasst</span></div>
        <button type="button" class="scope-btn" data-action="cancel">Abbrechen</button>
      </div>
      <div class="scope-progress"><span></span></div>
      <div class="scope-hud-meta"><span class="meta">Vorbereitung …</span><span class="percent">0 %</span></div>
    `;
    shadow.append(hud);
    this.progressEl = hud.querySelector('.scope-progress > span') as HTMLElement;
    this.titleEl = hud.querySelector('.title') as HTMLElement;
    this.metaEl = hud.querySelector('.meta') as HTMLElement;
    this.cancelButton = hud.querySelector('[data-action="cancel"]') as HTMLButtonElement;
    this.cancelButton.addEventListener('click', () => {
      this.cancelButton.disabled = true;
      this.cancelButton.textContent = 'Wird abgebrochen …';
      this.onCancel();
    });
  }

  update(
    title: string,
    percent: number,
    meta: string,
  ) {
    this.titleEl.textContent = title;
    this.progressEl.style.width = `${clamp(percent, 0, 100).toFixed(1)}%`;
    this.metaEl.textContent = meta;
    this.shadow.querySelector('.percent')!.textContent = `${Math.round(clamp(percent, 0, 100))} %`;
  }

  destroy() {
    this.host.remove();
  }
}

class FullPageSession {
  private pendingId: string;
  private cancelled = false;
  private hud: FullPageHud;
  private hidden = new Map<HTMLElement, HiddenElement>();
  private stickyCandidates: HTMLElement[] = [];
  private scrollbarStyle: HTMLStyleElement | null = null;
  private originalScrollY = 0;
  private originalScrollX = 0;

  constructor(pendingId: string) {
    this.pendingId = pendingId;
    this.hud = new FullPageHud();
    this.hud.onCancel = () => {
      this.cancelled = true;
    };
  }

  cancel() {
    this.cancelled = true;
  }

  async run() {
    this.originalScrollY = window.scrollY;
    this.originalScrollX = window.scrollX;
    const warnings: string[] = [];
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancelled = true;
      }
    };
    window.addEventListener('keydown', keyHandler, true);
    try {
      const initialHeight = measurePageHeight();
      this.hud.update('Seite wird vorbereitet', 1, `${Math.round(initialHeight)} px Höhe`);
      await this.lazyLoadPass(initialHeight);
      if (this.cancelled) throw new CancelledError();

      this.hideScrollbars();
      this.collectStickyCandidates();
      const viewportHeight = window.innerHeight;
      const dpr = window.devicePixelRatio || 1;
      let pageHeight = measurePageHeight();
      let y = await scrollToY(0);
      let coveredUntil = 0;
      let index = 0;

      await this.captureFrame(index, y, viewportHeight, dpr);
      index += 1;
      coveredUntil = y + viewportHeight;
      this.hideFixedElements();
      this.hideStuckSticky();
      this.updateHud(coveredUntil, pageHeight, index);

      while (!this.cancelled) {
        pageHeight = Math.max(pageHeight, measurePageHeight());
        const target = planNextScroll(
          coveredUntil,
          viewportHeight,
          FULLPAGE_OVERLAP,
          pageHeight,
          y,
        );
        if (target === null) break;
        y = await scrollToY(target);
        this.hideStuckSticky();
        await this.waitForVisibleImages();
        if (this.cancelled) break;
        await this.captureFrame(index, y, viewportHeight, dpr);
        index += 1;
        coveredUntil = Math.max(coveredUntil, y + viewportHeight);
        pageHeight = Math.max(pageHeight, measurePageHeight());
        this.updateHud(coveredUntil, pageHeight, index);
        if (index >= MAX_FULLPAGE_FRAMES) {
          warnings.push(
            `Maximale Frame-Anzahl (${MAX_FULLPAGE_FRAMES}) erreicht – die Seite ist sehr lang.`,
          );
          break;
        }
      }

      if (this.cancelled) throw new CancelledError();
      pageHeight = Math.max(pageHeight, measurePageHeight());
      if (coveredUntil < pageHeight - 2) {
        warnings.push(
          `Nicht der gesamte Seiteninhalt konnte erfasst werden (${Math.round(coveredUntil)} von ${Math.round(pageHeight)} px).`,
        );
      }

      this.hud.update('Aufnahme wird abgeschlossen', 100, `${index} Frames erfasst`);
      await this.restore();
      await sendToBackground({
        type: 'scope:fullpage-complete',
        pendingId: this.pendingId,
        pageWidth: window.innerWidth,
        pageHeight,
        viewportWidth: window.innerWidth,
        viewportHeight,
        dpr,
        scrollX: this.originalScrollX,
        scrollY: this.originalScrollY,
        warnings,
      });
      this.hud.destroy();
    } catch (error) {
      await this.restore();
      this.hud.destroy();
      if (error instanceof CancelledError) {
        void sendToBackground({
          type: 'scope:fullpage-cancel',
          pendingId: this.pendingId,
          reason: 'Vom Benutzer abgebrochen',
        });
      } else {
        showToast(error instanceof Error ? error.message : 'Die Aufnahme ist fehlgeschlagen.');
        void sendToBackground({
          type: 'scope:fullpage-cancel',
          pendingId: this.pendingId,
          reason: error instanceof Error ? error.message : 'Unbekannter Fehler',
        });
      }
    } finally {
      window.removeEventListener('keydown', keyHandler, true);
    }
  }

  private updateHud(coveredUntil: number, pageHeight: number, frames: number) {
    const percent = pageHeight > 0 ? (coveredUntil / pageHeight) * 100 : 0;
    this.hud.update(
      'Ganze Seite wird erfasst',
      percent,
      `${frames} Frames · ${Math.round(Math.min(coveredUntil, pageHeight))} / ${Math.round(pageHeight)} px`,
    );
  }

  private async captureFrame(
    index: number,
    scrollY: number,
    viewportHeight: number,
    dpr: number,
  ) {
    const response = await sendToBackground<{ ok: boolean; error?: string }>({
      type: 'scope:capture-frame',
      pendingId: this.pendingId,
      index,
      scrollY,
      viewportHeight,
      dpr,
    });
    if (!response?.ok) {
      throw new Error(response?.error ?? 'Der Screenshot konnte nicht erfasst werden.');
    }
    await sleep(CAPTURE_FRAME_DELAY_MS);
  }

  private async lazyLoadPass(initialHeight: number) {
    const step = Math.max(240, window.innerHeight * 0.85);
    let y = 0;
    while (y < initialHeight && !this.cancelled) {
      window.scrollTo(0, y);
      await sleep(LAZY_LOAD_STEP_MS);
      y += step;
      this.hud.update(
        'Inhalte werden geladen',
        Math.min(60, (y / Math.max(1, initialHeight)) * 60),
        'Lazy Loading wird ausgelöst …',
      );
    }
    window.scrollTo(0, initialHeight);
    await sleep(LAZY_LOAD_SETTLE_MS);
    await Promise.race([this.waitForAllImages(), sleep(2500)]);
    if (document.fonts?.ready) {
      await Promise.race([document.fonts.ready, sleep(1200)]);
    }
    window.scrollTo(0, this.originalScrollY);
    await sleep(120);
  }

  private waitForAllImages(): Promise<void> {
    const pending = [...document.images].filter((img) => !img.complete);
    if (pending.length === 0) return Promise.resolve();
    return Promise.all(
      pending.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          }),
      ),
    ).then(() => undefined);
  }

  private async waitForVisibleImages(timeout = 700): Promise<void> {
    const pending = [...document.images].filter((img) => {
      if (img.complete) return false;
      const rect = img.getBoundingClientRect();
      return rect.bottom > -200 && rect.top < window.innerHeight + 200;
    });
    if (pending.length === 0) return;
    await Promise.race([
      Promise.all(
        pending.map(
          (img) =>
            new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            }),
        ),
      ),
      sleep(timeout),
    ]);
  }

  private hideScrollbars() {
    const style = document.createElement('style');
    style.textContent =
      'html::-webkit-scrollbar{width:0!important;height:0!important;display:none!important}html{scrollbar-width:none!important}';
    (document.head ?? document.documentElement).append(style);
    this.scrollbarStyle = style;
  }

  private collectStickyCandidates() {
    const candidates: HTMLElement[] = [];
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element.closest('[data-scope-ui]')) continue;
      const position = getComputedStyle(element).position;
      if (position === 'sticky') candidates.push(element);
      if (candidates.length >= 400) break;
    }
    this.stickyCandidates = candidates;
  }

  private hideElement(element: HTMLElement) {
    if (this.hidden.has(element)) return;
    this.hidden.set(element, { element, visibility: element.style.visibility });
    element.style.setProperty('visibility', 'hidden', 'important');
  }

  private hideFixedElements() {
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element.closest('[data-scope-ui]')) continue;
      if (getComputedStyle(element).position === 'fixed') this.hideElement(element);
    }
  }

  private hideStuckSticky() {
    for (const element of this.stickyCandidates) {
      if (!element.isConnected) continue;
      const rect = element.getBoundingClientRect();
      const topStuck = rect.top <= 1 && rect.bottom > 0;
      const bottomStuck = rect.bottom >= window.innerHeight - 1 && rect.top < window.innerHeight;
      if (topStuck || bottomStuck) this.hideElement(element);
    }
  }

  private async restore() {
    for (const { element, visibility } of this.hidden.values()) {
      element.style.visibility = visibility;
    }
    this.hidden.clear();
    this.scrollbarStyle?.remove();
    this.scrollbarStyle = null;
    await scrollToY(this.originalScrollY);
    window.scrollTo(this.originalScrollX, this.originalScrollY);
  }
}

class CancelledError extends Error {
  constructor() {
    super('Aufnahme abgebrochen');
    this.name = 'CancelledError';
  }
}

let activeSelection: SelectionOverlay | null = null;
let activeFullPage: FullPageSession | null = null;

function startSelection(mode: 'rectangle' | 'freehand', pendingId: string) {
  activeSelection?.unmount();
  activeSelection = new SelectionOverlay(mode, pendingId);
}

function startFullPage(pendingId: string) {
  if (activeFullPage) return;
  activeSelection?.unmount();
  activeSelection = null;
  const session = new FullPageSession(pendingId);
  activeFullPage = session;
  void session.run().finally(() => {
    activeFullPage = null;
  });
}

if (!window.__scopeContentLoaded) {
  window.__scopeContentLoaded = true;
  chrome.runtime.onMessage.addListener((message: ExtMessage, _sender, sendResponse) => {
    switch (message?.type) {
      case 'scope:start-selection':
        startSelection(message.mode, message.pendingId);
        sendResponse({ ok: true });
        break;
      case 'scope:start-fullpage':
        startFullPage(message.pendingId);
        sendResponse({ ok: true });
        break;
      case 'scope:cancel-capture':
        activeSelection?.unmount();
        activeSelection = null;
        activeFullPage?.cancel();
        sendResponse({ ok: true });
        break;
      case 'scope:capture-error':
        showToast(message.message);
        sendResponse({ ok: true });
        break;
      case 'scope:ping':
        sendResponse({ ok: true });
        break;
      default:
        break;
    }
    return false;
  });
}
