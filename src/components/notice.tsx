import Link from "next/link";

interface Props {
  children: React.ReactNode;
  href: string;
  linkLabel: string;
}

/** What a page says when it has nothing to list, and where to go instead. */
export function Notice({ children, href, linkLabel }: Props) {
  return (
    <div className="mt-8 rounded-xl border border-border bg-surface p-8 text-center">
      <p className="text-sm text-muted">{children}</p>
      <Link href={href} className="mt-4 inline-block text-sm font-medium text-accent">
        {linkLabel} →
      </Link>
    </div>
  );
}
