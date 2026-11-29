/** A labelled input with a hint below it, replaced by its error if any. */
export function FormField({
  id,
  label,
  hint,
  error,
  ...props
}: {
  id: string;
  label: string;
  hint: string;
  error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex min-w-52 flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
        className="rounded-md border border-foreground/20 bg-background px-3 py-2 aria-[invalid=true]:border-red-600"
        {...props}
      />
      <p
        id={`${id}-hint`}
        className={
          error
            ? "text-xs text-red-700 dark:text-red-400"
            : "text-xs text-foreground/60"
        }
      >
        {error ?? hint}
      </p>
    </div>
  );
}
