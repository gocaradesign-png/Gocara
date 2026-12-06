export function auditErrorMessage(status: number): string {
  if (status === 400) return "The audit request was incomplete or invalid. Check the screenshot and try again.";
  if (status === 413) return "This screenshot is too large to audit. Choose an image smaller than 8 MB.";
  if (status === 415) return "This image format is not supported. Choose a JPG, PNG, or WEBP screenshot.";
  if (status === 429) return "The audit usage limit has been reached. Try again later.";
  if (status === 502) return "The audit provider returned an invalid result. Try again or select Development Mock mode.";
  if (status === 503 || status === 504) return "The selected audit provider is unavailable or timed out. Try again or select Development Mock mode.";
  return "The audit could not be completed. Your previous audit is still safe; try again.";
}

export function redesignErrorMessage(status: number): string {
  if (status === 400) return "The redesign request could not be validated. Refresh the audit issue and try again.";
  if (status === 413) return "The redesign request is too large. Try again with a smaller screenshot or editor document.";
  if (status === 415) return "This image format is not supported. Choose a JPG, PNG, or WEBP screenshot.";
  if (status === 429) return "The redesign usage limit has been reached. Try again later.";
  if (status === 502) return "The redesign provider could not return a valid proposal. Try again.";
  if (status === 503 || status === 504) return "The redesign provider is unavailable or timed out. Try again or select Development Mock mode.";
  return "The redesign proposal could not be created. Your current design remains unchanged; try again.";
}

export function websiteCaptureErrorMessage(status: number): string {
  if (status === 400) return "Enter a valid website URL beginning with http:// or https://.";
  if (status === 403) return "Only public HTTP or HTTPS websites can be captured.";
  if (status === 413) return "The captured image is too large for the audit pipeline.";
  if (status === 415) return "The capture provider returned an unsupported image format.";
  if (status === 502) return "Website screenshot capture failed or returned an invalid image.";
  if (status === 503) return "Website screenshot capture is unavailable because no capture engine is configured.";
  if (status === 504) return "Website screenshot capture timed out. Try again later.";
  return "Website screenshot capture failed. Try again later.";
}

export function websiteDiscoveryErrorMessage(status: number): string {
  if (status === 400) return "The saved website URL could not be validated. Save a valid HTTP or HTTPS URL and try again.";
  if (status === 403) return "Page discovery is limited to public pages on the saved website origin.";
  if (status === 413) return "The website discovery request is too large. Try again.";
  if (status === 502) return "Website page discovery failed. Try again later.";
  if (status === 503) return "Website page discovery is unavailable right now.";
  if (status === 504) return "Website page discovery timed out. Try again later.";
  return "Website page discovery failed. Try again later.";
}

export function websiteBatchCaptureErrorMessage(status: number): string {
  if (status === 400) return "The selected pages or capture viewport could not be validated. Review your selection and try again.";
  if (status === 403) return "Only currently discovered public pages on the saved website origin can be captured. Discover pages again.";
  if (status === 413) return "The batch capture request is too large. Select fewer pages and try again.";
  if (status === 502) return "The selected pages could not be safely validated or discovered. Try again later.";
  if (status === 503) return "Website page discovery or screenshot capture is unavailable right now.";
  if (status === 504) return "Website page discovery timed out. Try again later.";
  return "The batch capture could not be completed. Your previous audit is still safe; try again.";
}

export function figmaErrorMessage(status: number): string {
  if (status === 400) return "The Figma link could not be validated. Check the link and try again.";
  if (status === 404) return "That Figma file or node could not be found, or Figma could not render it.";
  if (status === 429) return "The Figma API rate limit has been reached. Try again later.";
  if (status === 501) return "This Figma operation is not available yet.";
  if (status === 502) return "The Figma API could not complete the request. Try again later.";
  if (status === 503) return "Figma is not configured on this server. Ask an administrator to add a Figma access token.";
  if (status === 504) return "The Figma API request timed out. Try again later.";
  return "The Figma request could not be completed. Try again.";
}
