import RegisterClient from './RegisterClient'

export default async function RegisterPage(props: { searchParams?: Promise<{ plan?: string, ref?: string }> }) {
  const searchParams = await props.searchParams;
  return (
    <RegisterClient
      initialPlan={searchParams?.plan || 'free'}
      referralCode={searchParams?.ref}
    />
  )
}
