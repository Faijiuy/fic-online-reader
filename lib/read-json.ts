// Reads an API response as JSON without throwing. Hosting errors (timeouts, "payload too large", gateway pages)
// come back as HTML, which would otherwise surface as "Unexpected token '<'"; this turns them into a readable error.
export async function readJson(response: Response): Promise<Record<string, any>> {
  try {
    const data = await response.json();
    return data && typeof data === "object" ? data : {};
  } catch {
    if (response.ok) return {};
    const reason = response.status === 413 ? "The file is too large for the server to accept."
      : response.status === 504 || response.status === 408 ? "The server took too long to respond. Try again, or upload fewer or smaller files."
      : response.status === 401 || response.status === 403 ? "The upload key was not accepted."
      : `The server returned an unexpected error (${response.status}). Try again.`;
    return { error: reason };
  }
}
