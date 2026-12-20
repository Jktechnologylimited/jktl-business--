/** Notify the dashboard after a live website publication has succeeded. */
export const WEBSITE_PUBLISHED_FOR_FEEDBACK = "jktl:website-published-for-feedback";
export function notifyWebsitePublishedForFeedback() {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(WEBSITE_PUBLISHED_FOR_FEEDBACK));
}
