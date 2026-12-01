import { createFileRoute, redirect } from "@tanstack/react-router";
import { OnboardingWizard, isStepKey } from "@/components/onboarding-wizard";

export const Route = createFileRoute("/onboarding/$step")({
  // Unknown step keys fall back to the start of the wizard rather than 404ing.
  beforeLoad: ({ params }) => {
    if (!isStepKey(params.step)) throw redirect({ to: "/onboarding" });
  },
  component: StepScreen,
});

function StepScreen() {
  const { step } = Route.useParams();
  return <OnboardingWizard initialStepKey={isStepKey(step) ? step : undefined} />;
}
