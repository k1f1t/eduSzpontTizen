export type NavDirection = 'up' | 'down' | 'left' | 'right';

export interface TvKeyCallbacks {
  onBack: () => void;
  onRedKey?: () => void;
  onGreenKey?: () => void;
  onYellowKey?: () => void;
  onBlueKey?: () => void;
  onChannelUp?: () => void;
  onChannelDown?: () => void;
}

const lastZoneFocusId = new Map<string, string>();

declare global {
  interface Window {
    __eduSzpontTvCleanup?: () => void;
  }
}

export function registerTizenTvKeys(): void {
  try {
    const dev = window.tizen?.tvinputdevice;
    if (!dev) return;
    const keys = [
      'ColorF0Red',
      'ColorF1Green',
      'ColorF2Yellow',
      'ColorF3Blue',
      'ChannelUp',
      'ChannelDown',
      'MediaPlayPause',
    ];
    if (typeof dev.registerKeyBatch === 'function') {
      dev.registerKeyBatch(keys);
    } else {
      for (const k of keys) dev.registerKey(k);
    }
  } catch {
    // Ignorujemy poza środowiskiem Tizen TV
  }
}

function isTextEditable(
  el: Element | null,
): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea') return true;
  if (tag === 'input') {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return type !== 'button' && type !== 'submit' && type !== 'checkbox' && type !== 'radio';
  }
  return false;
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getZoneItems(zone: HTMLElement): HTMLElement[] {
  const candidates = Array.from(zone.querySelectorAll<HTMLElement>('[data-focusable="true"]'));
  return candidates.filter((el) => el.closest('[data-nav-zone]') === zone && isElementVisible(el));
}

function getActiveScope(): HTMLElement {
  const openModal = document.querySelector<HTMLElement>('.modal-overlay.open .modal-dialog');
  return openModal || document.body;
}

function findZoneByName(name: string, scope: HTMLElement): HTMLElement | null {
  return scope.querySelector<HTMLElement>(`[data-nav-zone="${CSS.escape(name)}"]`);
}

export function focusElement(el: HTMLElement | null | undefined): void {
  if (!el) return;
  // Umożliwia nadanie fokusu również elementom <div> (np. wierszom list i treści wiadomości)
  if (!el.hasAttribute('tabindex') && el.tabIndex < 0) {
    el.setAttribute('tabindex', '-1');
  }
  const zone = el.closest<HTMLElement>('[data-nav-zone]');
  const zoneName = zone?.dataset.navZone;
  const focusId = el.dataset.focusId;
  if (zoneName && focusId) {
    lastZoneFocusId.set(zoneName, focusId);
  }
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function pickTargetInZone(
  targetZone: HTMLElement,
  direction: NavDirection,
  sourceIndex: number,
  sourceAxis: string,
  scope: HTMLElement,
  visited = new Set<string>(),
): HTMLElement | null {
  const zoneName = targetZone.dataset.navZone || '';
  if (visited.has(zoneName)) return null;
  visited.add(zoneName);

  const items = getZoneItems(targetZone);
  if (items.length === 0) {
    // Jeśli strefa jest pusta (np. pusty dzień w planie lub pusta lista), przejdź dalej w tym samym kierunku
    const attrName =
      direction === 'up'
        ? 'zoneUp'
        : direction === 'down'
          ? 'zoneDown'
          : direction === 'left'
            ? 'zoneLeft'
            : 'zoneRight';
    const nextName =
      targetZone.dataset[attrName] ||
      (direction === 'left' || direction === 'right'
        ? targetZone.dataset.zoneDown
        : targetZone.dataset.zoneRight);
    if (!nextName) return null;
    const nextZone = findZoneByName(nextName, scope);
    return nextZone
      ? pickTargetInZone(nextZone, direction, sourceIndex, sourceAxis, scope, visited)
      : null;
  }

  // Jeśli docelowa strefa ma zaznaczony aktywny element (np. sidebar lub lista przedmiotów), wybierz go
  if (targetZone.dataset.navRemember === 'true') {
    const activeEl = items.find(
      (it) => it.classList.contains('active') || it.classList.contains('selected'),
    );
    if (activeEl) return activeEl;
    const savedId = zoneName ? lastZoneFocusId.get(zoneName) : undefined;
    if (savedId) {
      const remembered = items.find((it) => it.dataset.focusId === savedId);
      if (remembered) return remembered;
    }
  }

  const targetAxis = targetZone.dataset.navAxis || 'vertical';

  // Przejście między dwoma sąsiednimi kolumnami pionowymi (np. dni planu lekcji): zachowaj indeks wiersza
  if ((direction === 'left' || direction === 'right') && sourceAxis === 'vertical' && targetAxis === 'vertical') {
    return items[Math.min(sourceIndex, items.length - 1)];
  }

  // Wchodząc od góry lub z lewej bierzemy pierwszy element; wchodząc od dołu lub z prawej — ostatni
  if (direction === 'up' && targetAxis === 'vertical') {
    return items[items.length - 1];
  }
  if (direction === 'left' && targetAxis === 'horizontal') {
    return items[items.length - 1];
  }
  return items[0];
}

function moveInZones(direction: NavDirection): void {
  const scope = getActiveScope();
  const active = document.activeElement as HTMLElement | null;

  if (!active || !scope.contains(active) || active.dataset.focusable !== 'true') {
    const first = Array.from(scope.querySelectorAll<HTMLElement>('[data-focusable="true"]')).find(
      isElementVisible,
    );
    focusElement(first);
    return;
  }

  // Jeśli aktywny element jest przewijalną treścią (np. długa wiadomość), najpierw przewiń ją strzałkami góra/dół
  if (active.dataset.scrollableFocus === 'true' && (direction === 'up' || direction === 'down')) {
    const maxScroll = active.scrollHeight - active.clientHeight;
    if (maxScroll > 4) {
      if (direction === 'down' && active.scrollTop < maxScroll - 2) {
        active.scrollTop = Math.min(maxScroll, active.scrollTop + 140);
        return;
      }
      if (direction === 'up' && active.scrollTop > 2) {
        active.scrollTop = Math.max(0, active.scrollTop - 140);
        return;
      }
    }
  }

  const zone = active.closest<HTMLElement>('[data-nav-zone]');
  if (!zone) return;

  const items = getZoneItems(zone);
  const idx = items.indexOf(active);
  if (idx === -1) return;

  const axis = zone.dataset.navAxis || 'vertical';
  let nextEl: HTMLElement | null = null;
  let exitAttr: 'zoneUp' | 'zoneDown' | 'zoneLeft' | 'zoneRight' | null = null;

  if (axis === 'vertical') {
    if (direction === 'up') {
      if (idx > 0) nextEl = items[idx - 1];
      else exitAttr = 'zoneUp';
    } else if (direction === 'down') {
      if (idx < items.length - 1) nextEl = items[idx + 1];
      else exitAttr = 'zoneDown';
    } else if (direction === 'left') {
      exitAttr = 'zoneLeft';
    } else if (direction === 'right') {
      exitAttr = 'zoneRight';
    }
  } else if (axis === 'horizontal') {
    if (direction === 'left') {
      if (idx > 0) nextEl = items[idx - 1];
      else exitAttr = 'zoneLeft';
    } else if (direction === 'right') {
      if (idx < items.length - 1) nextEl = items[idx + 1];
      else exitAttr = 'zoneRight';
    } else if (direction === 'up') {
      exitAttr = 'zoneUp';
    } else if (direction === 'down') {
      exitAttr = 'zoneDown';
    }
  } else if (axis === 'grid') {
    const cols = Math.max(1, Number(zone.dataset.navCols || '2'));
    const col = idx % cols;
    if (direction === 'left') {
      if (col > 0) nextEl = items[idx - 1];
      else exitAttr = 'zoneLeft';
    } else if (direction === 'right') {
      if (col < cols - 1 && idx + 1 < items.length) nextEl = items[idx + 1];
      else exitAttr = 'zoneRight';
    } else if (direction === 'up') {
      if (idx - cols >= 0) nextEl = items[idx - cols];
      else exitAttr = 'zoneUp';
    } else if (direction === 'down') {
      if (idx + cols < items.length) nextEl = items[idx + cols];
      else exitAttr = 'zoneDown';
    }
  }

  if (nextEl) {
    focusElement(nextEl);
    return;
  }

  if (exitAttr) {
    const targetZoneName = zone.dataset[exitAttr];
    if (targetZoneName) {
      const targetZone = findZoneByName(targetZoneName, scope);
      if (targetZone) {
        const picked = pickTargetInZone(targetZone, direction, idx, axis, scope);
        if (picked) focusElement(picked);
      }
    }
  }
}

export function initTvInputController(callbacks: TvKeyCallbacks): () => void {
  // Usuń poprzedni kontroler, jeśli aplikacja była inicjalizowana ponownie (np. HMR)
  window.__eduSzpontTvCleanup?.();
  registerTizenTvKeys();

  const stopEvent = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };

  const handler = (e: KeyboardEvent) => {
    const key = e.key;
    const code = e.keyCode;
    const active = document.activeElement;
    const editingText = isTextEditable(active);

    // Klawisz Back / Return na pilocie Samsung Tizen TV ma kod 10009
    if (code === 10009 || key === 'XF86Back' || key === 'Escape') {
      stopEvent(e);
      if (editingText && active instanceof HTMLElement) {
        active.blur();
      }
      callbacks.onBack();
      return;
    }

    if (key === 'Backspace' && !editingText) {
      stopEvent(e);
      callbacks.onBack();
      return;
    }

    // Kolorowe klawisze i CH± pilota Samsung TV
    if (code === 403 || key === 'ColorF0Red') {
      stopEvent(e);
      callbacks.onRedKey?.();
      return;
    }
    if (code === 404 || key === 'ColorF1Green') {
      stopEvent(e);
      callbacks.onGreenKey?.();
      return;
    }
    if (code === 405 || key === 'ColorF2Yellow') {
      stopEvent(e);
      callbacks.onYellowKey?.();
      return;
    }
    if (code === 406 || key === 'ColorF3Blue') {
      stopEvent(e);
      callbacks.onBlueKey?.();
      return;
    }
    if (code === 427 || key === 'ChannelUp' || key === 'PageUp') {
      stopEvent(e);
      callbacks.onChannelUp?.();
      return;
    }
    if (code === 428 || key === 'ChannelDown' || key === 'PageDown') {
      stopEvent(e);
      callbacks.onChannelDown?.();
      return;
    }

    // Nawigacja D-pad
    if (key === 'ArrowUp' || code === 38) {
      if (active?.tagName.toLowerCase() === 'textarea') {
        const ta = active as HTMLTextAreaElement;
        if ((ta.selectionStart ?? 0) > 0) return;
      }
      stopEvent(e);
      moveInZones('up');
      return;
    }
    if (key === 'ArrowDown' || code === 40) {
      if (active?.tagName.toLowerCase() === 'textarea') {
        const ta = active as HTMLTextAreaElement;
        if ((ta.selectionEnd ?? 0) < ta.value.length) return;
      }
      stopEvent(e);
      moveInZones('down');
      return;
    }
    if (key === 'ArrowLeft' || code === 37) {
      if (editingText) {
        // Wychodzimy w lewo z pola tekstowego, gdy kursor jest na początku (albo pole jest puste)
        const start = active.selectionStart ?? 0;
        const end = active.selectionEnd ?? 0;
        if (start > 0 || end > 0) return;
      }
      stopEvent(e);
      moveInZones('left');
      return;
    }
    if (key === 'ArrowRight' || code === 39) {
      if (editingText) {
        const len = active.value.length;
        const end = active.selectionEnd ?? 0;
        if (end < len) return;
      }
      stopEvent(e);
      moveInZones('right');
      return;
    }

    if ((key === 'Enter' || code === 13) && active instanceof HTMLElement) {
      if (editingText) return;
      const tag = active.tagName.toLowerCase();
      if ((tag === 'button' || tag === 'a') && e.isTrusted) {
        // Przeglądarka (w tym Tizen Web Engine) sama aktywuje <button>/<a> na zaufany klawisz Enter
        return;
      }
      stopEvent(e);
      active.click();
    }
  };

  window.addEventListener('keydown', handler, { capture: true });
  const cleanup = () => {
    window.removeEventListener('keydown', handler, { capture: true });
    if (window.__eduSzpontTvCleanup === cleanup) {
      delete window.__eduSzpontTvCleanup;
    }
  };
  window.__eduSzpontTvCleanup = cleanup;
  return cleanup;
}
