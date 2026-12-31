"use client";

import { Suspense, use } from "react";
import { browser } from "react-dom";

/** The month in letters: 05/01 is January to some visitors and May to others. */
const FORMAT = { dateStyle: "medium", timeStyle: "medium" } satisfies Intl.DateTimeFormatOptions;

interface Props {
  /** ISO 8601, as the services return it. */
  value: string;
}

/**
 * A moment on the visitor's own clock. Only the browser knows their time zone:
 * the server sends the time in UTC and says so, and the browser replaces it.
 */
export function LocalTime({ value }: Props) {
  return (
    <time dateTime={value}>
      <Suspense fallback={`${formatTime(value, "UTC")} UTC`}>
        <BrowserTime value={value} />
      </Suspense>
    </time>
  );
}

function BrowserTime({ value }: Props) {
  use(browser("Only the browser knows the visitor's time zone."));
  return formatTime(value);
}

/** Without a time zone: in the one this code runs in. */
function formatTime(value: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { ...FORMAT, timeZone }).format(new Date(value));
}
