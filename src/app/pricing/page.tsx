import MarketingLandingContent from '@/components/MarketingLandingContent'

export default async function PricingPage(props: { searchParams?: Promise<{ ref?: string }> }) {
  const searchParams = await props.searchParams;
  return <MarketingLandingContent referralCode={searchParams?.ref} initialSectionId="pricing" />
}
