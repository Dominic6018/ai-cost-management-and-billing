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
        className="input px-3 py-2 aria-[invalid=true]:border-danger-icon"
        {...props}
      />
      <p
        id={`${id}-hint`}
        className={error ? "text-xs text-danger " : "text-xs text-secondary"}
      >
        {error ?? hint}
      </p>
    </div>
  );
}
