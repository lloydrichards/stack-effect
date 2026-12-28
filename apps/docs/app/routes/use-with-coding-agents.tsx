import { Check, Copy } from "lucide-react";
import { Button } from "~/components/atoms/button";
import { typefaceHeading1 } from "~/components/tokens/typeface";
import Guide, * as guideModule from "~/content/use-with-coding-agents.mdx";
import { useCopyToClipboard } from "~/hooks/use-copy-to-clipboard";
import { docsOrigin } from "~/lib/docs-manifest";

const agentBootstrapPrompt = `Read ${docsOrigin}/use-with-coding-agents.md before using Stack Effect. Inspect the repository root and stack.effect.json, if present. If I have not supplied a goal, ask what I want to build or change. Otherwise begin read-only discovery and planning for that goal. Pin one CLI version, discover current target and module IDs using the same catalog sources as planning, and construct a Selection from the emitted input schema. Present the proposed paths, conflicts, catalog source digests and freshness, and Finalize commands. Follow the guide for new or existing repositories. Respect authorization I have already given; request approval for actions outside it. Restart discovery and planning if catalog digests differ between Plan formats. Disclose cached sources. Never invent a command to apply Plan JSON or use interactive prompts.`;

const promptFeedback = {
  idle: { label: "Copy agent prompt", message: "" },
  copied: { label: "Copied", message: "Agent prompt copied to the clipboard." },
  error: {
    label: "Try copying again",
    message: "Could not copy the prompt. Select and copy the text above.",
  },
};

const AgentBootstrap = () => {
  const { status, copy } = useCopyToClipboard();

  return (
    <section
      aria-labelledby="agent-bootstrap-heading"
      className="my-8 rounded-md border border-border bg-muted/30 p-4 sm:p-5"
    >
      <h2
        id="agent-bootstrap-heading"
        className="m-0 font-heading text-lg font-semibold"
      >
        Give your coding agent a starting point
      </h2>
      <p className="mt-3 text-sm leading-relaxed">
        Copy this prompt into your agent's chat with a description of what you
        want to build or change. The workflow below supplies the detailed
        commands.
      </p>
      <blockquote className="my-4 text-sm leading-relaxed text-muted-foreground">
        {agentBootstrapPrompt}
      </blockquote>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => void copy(agentBootstrapPrompt).catch(reportError)}
      >
        {status === "copied" ? <Check /> : <Copy />}
        {promptFeedback[status].label}
      </Button>
      <span
        className={
          status === "error" ? "mt-2 block text-xs text-destructive" : "sr-only"
        }
        role="status"
        aria-live="polite"
      >
        {promptFeedback[status].message}
      </span>
    </section>
  );
};

export const handle = "handle" in guideModule ? guideModule.handle : undefined;

export default function UseWithCodingAgentsRoute() {
  return (
    <>
      <h1 className={typefaceHeading1("mt-2 scroll-m-20")}>
        Use Stack Effect with coding agents
      </h1>
      <AgentBootstrap />
      <Guide components={{ h1: () => null }} />
    </>
  );
}
