"use client";

import { Suspense, use } from "react";
import { browser } from "react-dom";

const FORMATS = {
  dateTime: { dateStyle: "short", timeStyle: "medium" },
  time: { timeStyle: "medium" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

interface Props {
  /** ISO 8601, as the services return it. */
  value: string;
  format: keyof typeof FORMATS;
}

/**
 * A moment on the visitor's own clock. Only the browser knows their time zone:
 * the server sends the time in UTC and says so, and the browser replaces it.
 */
export function LocalTime({ value, format }: Props) {
  return (
    <time dateTime={value}>
      <Suspense fallback={`${formatTime(value, format, "UTC")} UTC`}>
        <BrowserTime value={value} format={format} />
      </Suspense>
    </time>
  );
}

function BrowserTime({ value, format }: Props) {
  use(browser("Only the browser knows the visitor's time zone."));
  return formatTime(value, format);
}

/** Without a time zone: in the one this code runs in. */
function formatTime(value: string, format: Props["format"], timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { ...FORMATS[format], timeZone }).format(new Date(value));
}
