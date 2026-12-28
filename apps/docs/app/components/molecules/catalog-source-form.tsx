import { Predicate } from "effect";
import { type FormEvent, useId, useState } from "react";
import { Button } from "~/components/atoms/button";
import { FieldError } from "~/components/atoms/field";
import { cn } from "~/lib/utils";
import { TextField } from "./text-field";

type CatalogSourceFormProps = {
  readonly onAdd: (source: { name: string; url: string }) => string | undefined;
  readonly layout?: "responsive" | "stacked";
  readonly noValidate?: boolean;
  readonly urlLabel?: string;
};

/** Submit a catalog source. Return an error message to keep the entered values. */
export const CatalogSourceForm = ({
  onAdd,
  layout = "responsive",
  noValidate = false,
  urlLabel = "Catalog URL",
}: CatalogSourceFormProps) => {
  const id = useId();
  const [error, setError] = useState<string>();
  const stacked = layout === "stacked";
  const fieldDensity = stacked ? "default" : "compact";

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = data.get("name");
    const url = data.get("url");

    const issue = onAdd({
      name: Predicate.isString(name) ? name.trim() : "",
      url: Predicate.isString(url) ? url.trim() : "",
    });

    setError(issue);

    if (!issue) form.reset();
  };

  return (
    <div className="@container/catalog-form">
      <form
        aria-label="Add a catalog"
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          "grid grid-cols-1",
          stacked
            ? "gap-3"
            : "gap-2 @min-[26rem]/catalog-form:grid-cols-[7rem_minmax(0,1fr)_auto]",
        )}
        noValidate={noValidate}
        onSubmit={submit}
      >
        <TextField
          className="min-w-0"
          density={fieldDensity}
          id={`${id}-name`}
          label="Catalog name"
          name="name"
          placeholder="my-catalog"
          required={!noValidate}
        />
        <TextField
          className="min-w-0"
          density={fieldDensity}
          id={`${id}-url`}
          label={urlLabel}
          name="url"
          type={noValidate ? "text" : "url"}
          inputMode="url"
          placeholder="https://example.dev/catalog.json"
          required={!noValidate}
        />
        <Button
          className={stacked ? undefined : "self-end justify-self-end"}
          variant="outline"
          type="submit"
        >
          Add catalog
        </Button>
        {error && (
          <FieldError className="col-span-full" id={`${id}-error`}>
            {error}
          </FieldError>
        )}
      </form>
    </div>
  );
};
