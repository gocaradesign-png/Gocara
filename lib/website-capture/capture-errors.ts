export function sanitizeDiagnosticText(value: string): string {
  return value
    .replace(/\r?\n[\s\S]*/g, "")
    .replace(/(?:\/[^\s:)]+|[A-Za-z]:\\[^\s:)]+)/g, "[path]")
    .replace(/figd_[A-Za-z0-9_-]+|Bearer\s+[A-Za-z0-9._-]+|token=[A-Za-z0-9._-]+/gi, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

export function sanitizeCaptureFailureDetail(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const lower = raw.toLowerCase();

  if (lower.includes("err_name_not_resolved") || lower.includes("enotfound")) {
    return "The website domain could not be resolved from the server.";
  }
  if (lower.includes("err_connection_refused") || lower.includes("econnrefused")) {
    return "The target website refused the connection.";
  }
  if (lower.includes("err_connection_reset") || lower.includes("econnreset")) {
    return "The connection to the target website was reset.";
  }
  if (lower.includes("err_cert_") || lower.includes("ssl") || lower.includes("tls")) {
    return "The target website's HTTPS/TLS certificate could not be verified.";
  }
  if (lower.includes("err_http2_protocol_error")) {
    return "The target website rejected the HTTP/2 request.";
  }
  if (lower.includes("err_too_many_redirects")) {
    return "The target website triggered too many redirects.";
  }
  if (lower.includes("error while loading shared libraries") || lower.includes("failed to launch")) {
    return "Serverless Chromium failed to launch in this environment.";
  }
  if (lower.includes("input directory") && lower.includes("does not exist")) {
    return "Serverless Chromium binary assets were not found in the deployment bundle.";
  }

  const cleaned = sanitizeDiagnosticText(raw.replace(/^Error:\s*/i, ""));
  return cleaned || "Unexpected error while loading or rendering the website.";
}
