import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CURRICULUM } from '@/data/curriculum';
import { seedOnboarded } from '@/test/fixtures';
import { renderApp } from '@/test/renderApp';

beforeEach(async () => {
  await seedOnboarded(CURRICULUM);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('ana navigasyonu gösterir', async () => {
  renderApp('/');
  expect(await screen.findByText('Ana Sayfa')).toBeInTheDocument();
  expect(screen.getAllByText('TYT').length).toBeGreaterThan(0);
  expect(screen.getAllByText('AYT').length).toBeGreaterThan(0);
});

test('menüden TYT sayfasına gider', async () => {
  renderApp('/');
  await userEvent.click(await screen.findByRole('link', { name: 'TYT' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'TYT Dersleri' })).toBeInTheDocument();
});

test('menüden Ders Çalışma Çizelgesi sayfasına gider', async () => {
  renderApp('/');
  const nav = await screen.findByRole('navigation', { name: 'Ana menü' });
  await userEvent.click(
    within(nav).getByRole('link', { name: 'Ders Çalışma Çizelgesi' }),
  );
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: 'Ders Çalışma Çizelgesi',
    }),
  ).toBeInTheDocument();
});

test('ayarlar rotasını açar', async () => {
  renderApp('/ayarlar');
  expect(await screen.findByRole('heading', { level: 1, name: 'Ayarlar' })).toBeInTheDocument();
});

test('henüz yazılmamış rotalar için yer tutucu gösterir', async () => {
  renderApp('/yanlislar');
  expect(await screen.findByRole('heading', { level: 1, name: 'Yanlışlar' })).toBeInTheDocument();
});

test('mobilde alt navigasyonu gösterir', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  renderApp('/');
  expect(await screen.findByRole('navigation', { name: 'Alt menü' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Denemeler' })).toBeInTheDocument();
  expect(
    within(screen.getByRole('banner')).getByRole('link', {
      name: 'Ders Çalışma Çizelgesi',
    }),
  ).toBeInTheDocument();
});

test('bilinmeyen rota için bulunamadı sayfası gösterir', async () => {
  renderApp('/bilinmeyen');
  expect(await screen.findByRole('heading', { level: 1, name: 'Sayfa bulunamadı' })).toBeInTheDocument();
});

test('giriş alanında kronometre düğmesini gösterir', async () => {
  renderApp('/');
  expect(
    await screen.findByRole('button', { name: /Kronometreyi aç/ }),
  ).toBeInTheDocument();
});

// Son test: beforeinstallprompt modül durumu sonraki testlere sızar.
test('kurulum istemi kronometre düğmesinin üstünde boyanır', async () => {
  renderApp('/');
  const pill = await screen.findByRole('button', { name: /Kronometreyi aç/ });

  act(() => {
    window.dispatchEvent(new Event('beforeinstallprompt'));
  });

  const close = await screen.findByRole('button', {
    name: 'Kurulum istemini kapat',
  });
  // Aynı z katmanında DOM'da sonra gelen üstte boyanır: istem, pill'i izlemeli.
  expect(
    pill.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
