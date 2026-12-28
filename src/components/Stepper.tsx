import { Check, X } from "lucide-react";

import { cx } from "../lib/cx";

export type StepState = "pending" | "active" | "done" | "error";

export interface Step {
  title: string;
  description?: string;
  state: StepState;
}

interface StepperProps {
  steps: Step[];
}

export function Stepper({ steps }: StepperProps) {
  return (
    <div className="ui-stepper">
      {steps.map((step, index) => (
        <div
          key={step.title}
          className={cx("ui-step", `is-${step.state}`)}
          aria-current={step.state === "active" ? "step" : undefined}
        >
          <div className="ui-step__marker">
            {step.state === "done" ? (
              <Check size={12} />
            ) : step.state === "error" ? (
              <X size={12} />
            ) : (
              index + 1
            )}
          </div>
          <div>
            <div className="ui-step__title">{step.title}</div>
            {step.description && (
              <div className="ui-step__description">{step.description}</div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
