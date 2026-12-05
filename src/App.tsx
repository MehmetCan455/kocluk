import { HashRouter } from 'react-router-dom';
import { AuthProvider } from './app/AuthProvider';
import { AuthGate } from './features/auth/AuthGate';
import { NotificationSession } from './features/notifications/NotificationSession';

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <NotificationSession />
        <AuthGate />
      </AuthProvider>
    </HashRouter>
  );
}
