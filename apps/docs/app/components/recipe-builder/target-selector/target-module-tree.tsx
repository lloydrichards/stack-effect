import { LockKeyhole, Square, SquareX } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { FieldLegend, FieldSet } from "~/components/atoms/field";
import { CatalogSourceBadge } from "../catalog-source-badge";
import { ModuleDetails } from "./module-details";
import { ModuleRow } from "./module-row";
import type { TargetModuleNode } from "./target-module-nodes";

const EmptyTreeContext = createContext(false);

export const TargetModuleTree = ({
  empty,
  disabled,
  children,
}: {
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly children: ReactNode;
}) => (
  <EmptyTreeContext value={empty}>
    {empty ? (
      children
    ) : (
      <FieldSet className="gap-1" disabled={disabled}>
        {children}
      </FieldSet>
    )}
  </EmptyTreeContext>
);

export const TargetModuleTreeLegend = () =>
  useContext(EmptyTreeContext) ? null : (
    <FieldLegend
      variant="label"
      className="flex w-full flex-wrap items-center justify-between gap-2"
    >
      Modules
      <span className="flex items-center gap-3 text-xs font-normal text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <LockKeyhole aria-hidden="true" className="size-3" />
          Included automatically
        </span>
        <span className="inline-flex items-center gap-1">
          <Square aria-hidden="true" className="size-3" />
          Optional
        </span>
        <span className="inline-flex items-center gap-1">
          <SquareX aria-hidden="true" className="size-3" />
          Conflicts
        </span>
      </span>
    </FieldLegend>
  );

export const TargetModuleTreeItems = ({ children }: { children: ReactNode }) =>
  useContext(EmptyTreeContext) ? null : (
    <ul
      role="list"
      data-slot="checkbox-group"
      className="flex w-full flex-col gap-px overflow-hidden rounded-md border bg-border *:bg-background *:px-2"
    >
      {children}
    </ul>
  );

export const TargetModuleTreeChildren = ({
  children,
  "aria-label": label,
}: {
  readonly children: ReactNode;
  readonly "aria-label": string;
}) => (
  <ul aria-label={label} className="module-tree ml-2">
    {children}
  </ul>
);

export const TargetModuleTreeEmpty = ({ children }: { children: ReactNode }) =>
  useContext(EmptyTreeContext) ? (
    <div className="py-2 text-sm text-muted-foreground">{children}</div>
  ) : null;

export const TargetModuleTreeRow = ({ node }: { node: TargetModuleNode }) => (
  <ModuleRow
    required={node.required}
    checked={node.checked}
    disabled={node.disabled}
    onToggle={node.onToggle}
    reason={node.reason}
    conflict={node.conflict}
    details={
      <ModuleDetails
        title={node.title}
        description={node.description}
        {...node.relationship}
      />
    }
  >
    <span>{node.title}</span>
    {node.source !== undefined && (
      <>
        {" "}
        <CatalogSourceBadge source={node.source} />
      </>
    )}
  </ModuleRow>
);
