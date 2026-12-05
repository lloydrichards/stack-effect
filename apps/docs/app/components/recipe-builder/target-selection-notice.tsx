import { AlertCircle } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "~/components/atoms/alert";
import { Button } from "~/components/atoms/button";

export const TargetSelectionNotice = ({
  message,
  onUndo,
}: {
  readonly message: string;
  readonly onUndo?: (() => void) | undefined;
}) => (
  <Alert role="status">
    <AlertCircle />
    <AlertTitle>Target selection</AlertTitle>
    <AlertDescription>{message}</AlertDescription>
    {onUndo ? (
      <AlertAction className="col-start-2 row-span-1 row-start-3 ms-0 mt-2 justify-self-start">
        <Button type="button" variant="outline" size="sm" onClick={onUndo}>
          Undo removal
        </Button>
      </AlertAction>
    ) : null}
  </Alert>
);
