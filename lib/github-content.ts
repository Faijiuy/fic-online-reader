const owner = process.env.GITHUB_OWNER || "Faijiuy";
const repo = process.env.GITHUB_REPO || "fic-online-reader";
const branch = process.env.GITHUB_BRANCH || "main";

export async function readGitHubTextFile(filePath: string): Promise<string | null> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GitHub content access is not configured.");
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub content request failed (${response.status}).`);
  const file = await response.json();
  if (typeof file.content !== "string" || file.encoding !== "base64") {
    throw new Error("GitHub returned an unsupported file format.");
  }
  return Buffer.from(file.content.replace(/\n/g, ""), "base64").toString("utf8");
}
