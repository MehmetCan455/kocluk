import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CURRICULUM } from '@/data/curriculum';
import { seedOnboarded } from '@/test/fixtures';
import { renderApp } from '@/test/renderApp';
import { openSettingsTab } from '@/test/settingsTab';

beforeEach(async () => {
  await seedOnboarded(CURRICULUM);
});

test('altı sekme vardır ve varsayılan Hesap açıktır', async () => {
  renderApp('/ayarlar');

  for (const label of ['Hesap', 'Güvenlik', 'Sınav', 'Bildirimler', 'Veriler', 'Uygulama']) {
    expect(await screen.findByRole('tab', { name: label })).toBeInTheDocument();
  }

  expect(screen.getByRole('tab', { name: 'Hesap' })).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByLabelText('Ad soyad')).toBeInTheDocument();
  expect(screen.queryByLabelText('Sınav tarihi')).not.toBeInTheDocument();
});

test('sekmeye tıklayınca yalnızca ilgili panel görünür', async () => {
  renderApp('/ayarlar');
  await openSettingsTab('Sınav');

  expect(await screen.findByLabelText('Sınav tarihi')).toBeInTheDocument();
  expect(screen.queryByLabelText('Ad soyad')).not.toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Sınav' })).toHaveAttribute('aria-selected', 'true');
});

test('klavye oku sekmeyi değiştirir', async () => {
  renderApp('/ayarlar');
  const hesap = await screen.findByRole('tab', { name: 'Hesap' });
  hesap.focus();
  await userEvent.keyboard('{ArrowRight}');

  expect(screen.getByRole('tab', { name: 'Güvenlik' })).toHaveAttribute('aria-selected', 'true');
});
