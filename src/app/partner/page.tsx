import PartnerPortalClient from './PartnerPortalClient'

export default async function PartnerPage(props: { searchParams?: Promise<{ code?: string, token?: string }> }) {
  const searchParams = await props.searchParams;
  return <PartnerPortalClient code={searchParams?.code} token={searchParams?.token} />
}
