import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { formatStopwatch, StopwatchWidget } from './StopwatchWidget';

const STORAGE_KEY = 'zirve-standalone-stopwatch-v1';

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

/** Toplu ilerlet: aralıktaki her tikte ayrı render yapılmadan tek flush. */
function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function renderWidget(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StopwatchWidget />
    </MemoryRouter>,
  );
}

function widgetRootClass(): string {
  const pill = screen.getByRole('button', { name: /Kronometreyi aç/ });
  return pill.parentElement?.className ?? '';
}

test('açılışta başlamaz: düğme 00:00:00 gösterir ve süre ilerlemez', async () => {
  renderWidget();

  const toggle = screen.getByRole('button', { name: /Kronometreyi aç/ });
  expect(toggle).toHaveTextContent('00:00:00');
  expect(screen.queryByRole('button', { name: 'Başlat' })).not.toBeInTheDocument();

  advance(10_000);
  expect(screen.getByText('00:00:00')).toBeInTheDocument();
});

test('başlatır, duraklatır, devam ettirir ve sıfırlar', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));

  advance(65_000);
  expect(screen.getByText('00:01:05,00')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Duraklat' }));
  advance(30_000);
  expect(screen.getByText('00:01:05,00')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
  advance(55_000);
  expect(screen.getByText('00:02:00,00')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Sıfırla' }));
  expect(screen.getByText('00:00:00,00')).toBeInTheDocument();

  advance(10_000);
  expect(screen.getByText('00:00:00,00')).toBeInTheDocument();
});

test('kayıtlı çalışan durum açılışta kaldığı yerden gösterir', async () => {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      accumulatedMs: 30_000,
      startedAtMs: Date.now() - 90_000,
    }),
  );

  renderWidget();
  expect(screen.getByText('00:02:00')).toBeInTheDocument();

  advance(5_000);
  expect(screen.getByText('00:02:05')).toBeInTheDocument();
});

test('bozuk kayıt 00:00:00 durmuş hâlde açılır', async () => {
  window.localStorage.setItem(STORAGE_KEY, 'bozuk');

  renderWidget();
  expect(screen.getByText('00:00:00')).toBeInTheDocument();

  advance(5_000);
  expect(screen.getByText('00:00:00')).toBeInTheDocument();
});

test('sağ üstte, mobil üst çubuğun altında durur', () => {
  renderWidget('/yanlislar');

  const rootClass = widgetRootClass();
  expect(rootClass).toContain('top-[calc(4.5rem+env(safe-area-inset-top))]');
  expect(rootClass).toContain('lg:top-4');
  expect(rootClass).not.toContain('bottom-');
});

test('büyük panelde saliseyi ve sa/dk/sn etiketlerini gösterir', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
  advance(5_500);

  expect(screen.getByText('00:00:05,50')).toBeInTheDocument();
  expect(screen.getByText('sa')).toBeInTheDocument();
  expect(screen.getByText('dk')).toBeInTheDocument();
  expect(screen.getByText('sn')).toBeInTheDocument();
});

test('tam ekran açılır, süre orada akar ve çıkınca karta dönülür', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Tam ekran aç' }));
  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
  advance(5_500);

  expect(screen.getByText('00:00:05,50')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Tam ekrandan çık' }));
  expect(screen.getByRole('button', { name: 'Duraklat' })).toBeInTheDocument();
  expect(screen.getByText('00:00:05,50')).toBeInTheDocument();
});

test('tam ekrandan Escape ile çıkılır', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Tam ekran aç' }));
  expect(screen.getByRole('button', { name: 'Tam ekrandan çık' })).toBeInTheDocument();

  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Tam ekrandan çık' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Başlat' })).toBeInTheDocument();
});

test('tam ekranda salise ana sayılarla aynı boyutta ve sabit genişliktedir', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Tam ekran aç' }));
  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
  advance(5_500);

  // Virgül kendi sabit genişlikli kutusunda: rakamlar değişse de kaymaz.
  const comma = screen.getByText(',');
  expect(comma.className).toContain('w-[1ch]');
  expect(comma.parentElement?.className).toContain('text-[clamp(2.75rem,12vw,8.5rem)]');
  expect(comma.parentElement?.className).not.toContain('font-mono');

  const secondDigits = screen.getAllByText('0');
  expect(secondDigits.length).toBeGreaterThan(0);
  expect(secondDigits[0]?.className).toContain('w-[1ch]');
});

test('küçük kartta salise ana sayılarla aynı boyuttadır', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));

  const commaRow = screen.getByText(',').parentElement;
  expect(commaRow?.className).toContain('text-[2rem]');
});

test('paneli kapatmak sayacı durdurmaz', () => {
  renderWidget();

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
  advance(5_000);

  fireEvent.click(screen.getByRole('button', { name: 'Kronometreyi kapat' }));
  expect(screen.getByText('00:00:05')).toBeInTheDocument();

  advance(5_000);
  expect(screen.getByText('00:00:10')).toBeInTheDocument();
});

describe('formatStopwatch', () => {
  test('HH:MM:SS biçimine çevirir, negatifi sıfırlar', () => {
    expect(formatStopwatch(0)).toBe('00:00:00');
    expect(formatStopwatch(65_000)).toBe('00:01:05');
    expect(formatStopwatch(3_661_000)).toBe('01:01:01');
    expect(formatStopwatch(-5)).toBe('00:00:00');
    expect(formatStopwatch(65_430, true)).toBe('00:01:05,43');
    expect(formatStopwatch(65_430)).toBe('00:01:05');
  });
});
