import OnboardAssessment from "@/components/OnboardAssessment";

export default async function OnboardAssessmentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OnboardAssessment token={token} />;
}
