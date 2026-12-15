import MarketingLandingContent from '@/components/MarketingLandingContent'
import { getUser } from '@/lib/auth'

export default async function LandingPage(props: { searchParams?: Promise<{ ref?: string }> }) {
  const searchParams = await props.searchParams;
  const user = await getUser()

  return <MarketingLandingContent referralCode={searchParams?.ref} isAuthenticated={Boolean(user)} />
}
