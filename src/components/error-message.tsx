/** Why the last request failed. `role="alert"` has screen readers read it out as it appears. */
export function ErrorMessage({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
      {message}
    </p>
  );
}
