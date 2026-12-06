import type { HandoffProvider, HandoffResult } from "./types";
import { validateHandoffRequest } from "./validation.ts";
import { generateHandoffCode } from "./generators.ts";
import { validateReactOutput } from "./react-generator.ts";

export class EditorHandoffProvider implements HandoffProvider {
  readonly id = "editor-handoff";

  async generateHandoff(request: unknown): Promise<HandoffResult> {
    const validation = validateHandoffRequest(request);
    if (!validation.ok) {
      return { status: "invalid_request", reason: validation.reason };
    }

    const { projectId, designInputId, target, document } = validation.request;

    const generated = generateHandoffCode(target, document);
    if (target === "react") {
      const outputValidation = validateReactOutput(generated.code);
      if (!outputValidation.ok) {
        return {
          status: "provider_error",
          projectId,
          designInputId,
          target,
          reason: outputValidation.reason,
        };
      }
    }

    return {
      status: "generated",
      projectId,
      designInputId,
      target,
      ...generated,
    };
  }
}
