import { type FormEvent, useId, useState } from "react";
import { Button } from "~/components/atoms/button";
import { Field, FieldError, FieldLabel } from "~/components/atoms/field";
import { Input } from "~/components/atoms/input";
import { cn } from "~/lib/utils";

type CatalogSourceFormProps = {
  readonly onAdd: (source: { name: string; url: string }) => string | undefined;
  readonly density?: "default" | "compact";
  readonly noValidate?: boolean;
  readonly urlLabel?: string;
};

/** Submit a catalog source. Return an error message to keep the entered values. */
export const CatalogSourceForm = ({
  onAdd,
  density = "default",
  noValidate = false,
  urlLabel = "Catalog URL",
}: CatalogSourceFormProps) => {
  const id = useId();
  const [error, setError] = useState<string>();
  const compact = density === "compact";
  const fieldClassName = compact ? "gap-1 sm:gap-2" : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = data.get("name");
    const url = data.get("url");

    const issue = onAdd({
      name: typeof name === "string" ? name.trim() : "",
      url: typeof url === "string" ? url.trim() : "",
    });

    setError(issue);

    if (!issue) form.reset();
  };

  return (
    <form
      aria-label="Add a catalog"
      aria-describedby={error ? `${id}-error` : undefined}
      className={cn("grid", compact ? "gap-1 sm:gap-2" : "gap-3")}
      noValidate={noValidate}
      onSubmit={submit}
    >
      <Field className={fieldClassName}>
        <FieldLabel htmlFor={`${id}-name`}>Catalog name</FieldLabel>
        <Input
          id={`${id}-name`}
          name="name"
          placeholder="my-catalog"
          required={!noValidate}
        />
      </Field>
      <Field className={fieldClassName}>
        <FieldLabel htmlFor={`${id}-url`}>{urlLabel}</FieldLabel>
        <Input
          id={`${id}-url`}
          name="url"
          type={noValidate ? "text" : "url"}
          placeholder="https://catalog.example.dev/registry/v1/catalog.json"
          required={!noValidate}
        />
      </Field>
      <Button variant="outline" size={compact ? "sm" : "default"} type="submit">
        Add catalog
      </Button>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </form>
  );
};
