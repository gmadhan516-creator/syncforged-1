const STORAGE_KEY = 'syncforge:username';

function defaultGuestName(): string {
  return `Editor-${Math.floor(100 + Math.random() * 900)}`;
}

export interface UserNameController {
  getName(): string;
  setName(name: string): void;
  prompt(force?: boolean): void;
  onChange(listener: (name: string) => void): () => void;
  destroy(): void;
}

export function createUserNameController(host: HTMLElement): UserNameController {
  const stored = localStorage.getItem(STORAGE_KEY)?.trim() ?? '';
  let currentName = stored || defaultGuestName();
  const listeners = new Set<(name: string) => void>();

  const backdrop = document.createElement('div');
  backdrop.className = 'sf-modal-backdrop';
  backdrop.style.display = 'none';

  const card = document.createElement('form');
  card.className = 'sf-modal-card';
  card.innerHTML = `
    <h2 class="sf-modal-title">Display name</h2>
    <p class="sf-modal-desc">Shown on your notes and live cursor</p>
    <input class="sf-modal-input" type="text" maxlength="24" placeholder="Your name" required />
    <div class="sf-modal-actions">
      <button type="button" class="sf-btn sf-btn-ghost" data-action="skip">Continue as guest</button>
      <button type="submit" class="sf-btn sf-btn-primary">Save</button>
    </div>
  `;
  backdrop.appendChild(card);
  host.appendChild(backdrop);

  const input = card.querySelector<HTMLInputElement>('.sf-modal-input')!;
  const skipBtn = card.querySelector<HTMLButtonElement>('[data-action="skip"]')!;

  function setName(next: string): void {
    const cleaned = next.trim().slice(0, 24) || defaultGuestName();
    currentName = cleaned;
    localStorage.setItem(STORAGE_KEY, cleaned);
    for (const listener of listeners) {
      listener(cleaned);
    }
  }

  function close(): void {
    backdrop.style.display = 'none';
  }

  function prompt(force = false): void {
    if (!force && stored.length > 0) return;
    input.value = stored || '';
    backdrop.style.display = 'flex';
    requestAnimationFrame(() => input.focus());
  }

  card.addEventListener('submit', (e) => {
    e.preventDefault();
    setName(input.value);
    close();
  });

  skipBtn.addEventListener('click', () => {
    if (!localStorage.getItem(STORAGE_KEY)) {
      setName(currentName);
    }
    close();
  });

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      close();
    }
  });

  // Show prompt on first visit when no name is saved yet
  if (!stored) {
    prompt(true);
  }

  return {
    getName: () => currentName,
    setName,
    prompt,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    destroy() {
      backdrop.remove();
    },
  };
}
