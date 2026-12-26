import { LanguageProvider } from '@/context/LanguageContext'
import { NotificationFeatureProvider } from '@/context/NotificationFeatureContext'

import { DemoNavigation } from '@/context/DemoNavigation'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'

// Only a navigation hint crosses the client boundary, never the session.
export default function AuthenticatedUIProvider({ children, session }: { children: React.ReactNode; session?: Record<string, unknown> }) {
  const demo = !isConferenceDemoSession(session) ? null : session?.sharedDemo === true ? 'password' : 'public'
  return <NotificationFeatureProvider enabled={process.env.NOTIFICATIONS_ENABLED === 'true'}>
    <DemoNavigation value={demo}><LanguageProvider>{children}</LanguageProvider></DemoNavigation>
  </NotificationFeatureProvider>
}
