import { vi, type Mock } from 'vitest';

/**
 * Browser-push test double for Notification API and service-worker tests.
 *
 * jsdom implements neither `Notification`, `PushManager` nor
 * `navigator.serviceWorker`. The helper installs the smallest usable stand-ins
 * and records the calls the client helpers make. `restore()` undoes every stub,
 * including a deleted original, so each test starts clean. It is deliberately
 * not tied to a test runner hook; call it from `afterEach`.
 */

export interface PushMockOptions {
  /** Value of `Notification.permission`; default `'default'`. */
  permission?: NotificationPermission;
  /** Whether `getSubscription()` finds an existing subscription; default true. */
  existing?: boolean;
  /** Whether `matchMedia('(display-mode: standalone)')` matches. */
  standalone?: boolean;
  /** Use an iPhone user agent, so `isIos()` is true. */
  ios?: boolean;
  /** Leave `window.Notification` undefined (unsupported browser). */
  missingNotification?: boolean;
  /** Leave `window.PushManager` undefined (unsupported browser). */
  missingPushManager?: boolean;
  /** Leave `navigator.serviceWorker` undefined. */
  missingServiceWorker?: boolean;
}

export interface PushMockSubscription {
  endpoint: string;
  unsubscribe: Mock<() => Promise<boolean>>;
  toJSON: () => Record<string, unknown>;
}

export interface PushMock {
  registration: ServiceWorkerRegistration;
  subscription: PushMockSubscription;
  /** The service worker `subscribe()` call, with its options. */
  subscribe: Mock<(options?: PushSubscriptionOptionsInit) => Promise<PushSubscription>>;
  getSubscription: Mock<() => Promise<PushSubscription | null>>;
  showNotification: Mock<(title: string, options?: NotificationOptions) => Promise<void>>;
  requestPermission: Mock<() => Promise<NotificationPermission>>;
  /** Reverts every global and navigator property this helper changed. */
  restore(): void;
}

interface SavedProperty {
  target: object;
  key: string;
  descriptor: PropertyDescriptor | undefined;
}

const IPHONE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function isStandaloneQuery(query: string): boolean {
  return /display-mode:\s*standalone/.test(query);
}

export function installPushMock(options: PushMockOptions = {}): PushMock {
  const permission = options.permission ?? 'default';
  const saved: SavedProperty[] = [];

  function save(target: object, key: string): void {
    saved.push({
      target,
      key,
      descriptor: Object.getOwnPropertyDescriptor(target, key),
    });
  }

  function define(target: object, key: string, value: unknown): void {
    save(target, key);
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value,
    });
  }

  function remove(target: object, key: string): void {
    save(target, key);
    delete (target as Record<string, unknown>)[key];
  }

  const endpoint = 'https://push.example.test/subscription-1';
  let current: PushMockSubscription | null = null;

  const subscription: PushMockSubscription = {
    endpoint,
    unsubscribe: vi.fn(async () => {
      current = null;
      return true;
    }),
    toJSON: () => ({ endpoint }),
  };

  current = options.existing === false ? null : subscription;

  const getSubscription = vi.fn(async () => current as unknown as PushSubscription | null);
  const subscribe = vi.fn(async () => {
    current = subscription;
    return subscription as unknown as PushSubscription;
  });
  const showNotification = vi.fn(
    async (_title: string, _options?: NotificationOptions): Promise<void> => undefined,
  );

  const registration = {
    scope: '/',
    pushManager: { subscribe, getSubscription },
    showNotification,
  } as unknown as ServiceWorkerRegistration;

  const requestPermission = vi.fn(async () => permission);

  class NotificationStub {
    static permission: NotificationPermission = permission;
    static requestPermission = requestPermission;

    title: string;
    options?: NotificationOptions;

    constructor(title: string, notificationOptions?: NotificationOptions) {
      this.title = title;
      this.options = notificationOptions;
    }
  }

  if (options.missingNotification) {
    remove(window, 'Notification');
  } else {
    define(window, 'Notification', NotificationStub);
  }

  if (options.missingPushManager) {
    remove(window, 'PushManager');
  } else {
    define(window, 'PushManager', class PushManagerStub {});
  }

  define(window, 'matchMedia', (query: string) => ({
    matches: isStandaloneQuery(query) ? options.standalone === true : false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));

  if (options.ios) {
    define(navigator, 'userAgent', IPHONE_USER_AGENT);
  }

  if (options.missingServiceWorker) {
    remove(navigator, 'serviceWorker');
  } else {
    define(navigator, 'serviceWorker', {
      ready: Promise.resolve(registration),
      controller: null,
      register: vi.fn(async () => registration),
      getRegistration: vi.fn(async () => registration),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  }

  return {
    registration,
    subscription,
    subscribe,
    getSubscription,
    showNotification,
    requestPermission,
    restore(): void {
      while (saved.length > 0) {
        const entry = saved.pop();
        if (!entry) {
          break;
        }
        if (entry.descriptor) {
          Object.defineProperty(entry.target, entry.key, entry.descriptor);
        } else {
          delete (entry.target as Record<string, unknown>)[entry.key];
        }
      }
    },
  };
}
