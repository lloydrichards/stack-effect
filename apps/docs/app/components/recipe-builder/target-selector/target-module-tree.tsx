import { createContext, useContext, type ReactNode } from "react";
import {
  FieldDescription,
  FieldGroup,
  FieldSet,
} from "~/components/atoms/field";
import { Tree, TreeBranch, TreeGroup, TreeItem } from "~/components/atoms/tree";
import { ModuleLegend, ModuleRow } from "~/components/molecules/module-row";
import { CatalogSourceBadge } from "../catalog-source-badge";
import { ModuleDetails } from "./module-details";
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
  useContext(EmptyTreeContext) ? null : <ModuleLegend />;

export const TargetModuleTreeEmpty = ({ children }: { children: ReactNode }) =>
  useContext(EmptyTreeContext) ? (
    <div className="py-2">
      <FieldDescription size="sm" render={<div />}>
        {children}
      </FieldDescription>
    </div>
  ) : null;

const TargetModuleTreeItem = ({
  node,
  nested = false,
}: {
  node: TargetModuleNode;
  nested?: boolean;
}) => (
  <TreeItem>
    {nested && <TreeBranch />}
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
    {node.children.length > 0 && (
      <TreeGroup aria-label={`Dependencies of ${node.title}`}>
        {node.children.map((child) => (
          <TargetModuleTreeItem key={child.key} node={child} nested />
        ))}
      </TreeGroup>
    )}
  </TreeItem>
);

export const TargetModuleTreeItems = ({
  nodes,
}: {
  nodes: ReadonlyArray<TargetModuleNode>;
}) =>
  useContext(EmptyTreeContext) ? null : (
    <FieldGroup
      variant="divided"
      render={
        <Tree
          mode="list"
          indentation={24}
          className="[--tree-root-padding:0px] [--tree-guide-inset:0px] [--tree-elbow-gap:--spacing(0.8)] [--tree-stem-content:none]"
          data-slot="checkbox-group"
        />
      }
    >
      {nodes.map((node) => (
        <TargetModuleTreeItem key={node.key} node={node} />
      ))}
    </FieldGroup>
  );
