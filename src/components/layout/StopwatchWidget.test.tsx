import { act, fireEvent, render, screen } from '@testing-library/react';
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

test('açılışta başlamaz: düğme 00:00:00 gösterir ve süre ilerlemez', async () => {
  render(<StopwatchWidget />);

  const toggle = screen.getByRole('button', { name: /Kronometreyi aç/ });
  expect(toggle).toHaveTextContent('00:00:00');
  expect(screen.queryByRole('button', { name: 'Başlat' })).not.toBeInTheDocument();

  advance(10_000);
  expect(screen.getByText('00:00:00')).toBeInTheDocument();
});

test('başlatır, duraklatır, devam ettirir ve sıfırlar', () => {
  render(<StopwatchWidget />);

  fireEvent.click(screen.getByRole('button', { name: /Kronometreyi aç/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));

  advance(65_000);
  expect(screen.getByText('00:01:05')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Kronometreyi/ })).toHaveTextContent(
    '00:01:05',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Duraklat' }));
  advance(30_000);
  expect(screen.getByText('00:01:05')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
  advance(55_000);
  expect(screen.getByText('00:02:00')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Sıfırla' }));
  expect(screen.getByText('00:00:00')).toBeInTheDocument();

  advance(10_000);
  expect(screen.getByText('00:00:00')).toBeInTheDocument();
});

test('kayıtlı çalışan durum açılışta kaldığı yerden gösterir', async () => {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      accumulatedMs: 30_000,
      startedAtMs: Date.now() - 90_000,
    }),
  );

  render(<StopwatchWidget />);
  expect(screen.getByText('00:02:00')).toBeInTheDocument();

  advance(5_000);
  expect(screen.getByText('00:02:05')).toBeInTheDocument();
});

test('bozuk kayıt 00:00:00 durmuş hâlde açılır', async () => {
  window.localStorage.setItem(STORAGE_KEY, 'bozuk');

  render(<StopwatchWidget />);
  expect(screen.getByText('00:00:00')).toBeInTheDocument();

  advance(5_000);
  expect(screen.getByText('00:00:00')).toBeInTheDocument();
});

describe('formatStopwatch', () => {
  test('HH:MM:SS biçimine çevirir, negatifi sıfırlar', () => {
    expect(formatStopwatch(0)).toBe('00:00:00');
    expect(formatStopwatch(65_000)).toBe('00:01:05');
    expect(formatStopwatch(3_661_000)).toBe('01:01:01');
    expect(formatStopwatch(-5)).toBe('00:00:00');
  });
});
