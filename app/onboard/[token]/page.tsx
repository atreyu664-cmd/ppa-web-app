import OnboardApp from "@/components/OnboardApp";

export default async function OnboardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OnboardApp token={token} />;
}
