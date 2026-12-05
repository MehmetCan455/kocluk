import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Opens one of the Ayarlar tabs. Tests that touch a tab-scoped control call
 * this right after `renderApp('/ayarlar')`; the default tab is Hesap.
 */
export async function openSettingsTab(label: string): Promise<void> {
  await userEvent.click(await screen.findByRole('tab', { name: label }));
}
