# Fiction Library

A private Next.js-based fiction archive and web reader.

## Current features

- Project library and project landing pages
- Volume and chapter navigation
- Markdown chapter reader with GitHub-Flavored Markdown
- Basic project search
- Content metadata validation
- GitHub Actions validation/build workflow

## Local development

Requirements: Node.js 20+.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Add an approved project

1. Create `content/projects/<project-slug>/project.json`.
2. Add the project to `content/projects.json`.
3. Store each approved chapter as Markdown at `volumes/<volume-slug>/chapters/<chapter-slug>.md`.
4. Mark only approved chapters as `published: true`.
5. Run `npm run validate` and `npm run build`.

See [content/README.md](content/README.md) for the metadata structure.

## Publishing workflow

The intended editorial flow is: draft three chapters → continuity and word-count QA → user approval → create the formatted DOCX batch and Markdown reading files → commit the approved batch. Do not publish drafts or unapproved chapters.

DOCX originals will be preserved alongside web-readable Markdown once binary upload is wired into the publishing workflow.

## Privacy and deployment

This GitHub repository is private. **A private repository does not make a deployed website private.** Before deploying any story content, configure Vercel Deployment Protection or implement and test reader authentication. Do not deploy manuscripts to a publicly accessible URL.

## Roadmap

- Protected web deployment and sign-in
- Reader bookmarks and reading progress
- Reading preferences (font size, theme)
- Previous/next chapter navigation
- DOCX download links
- Automated approved-batch publishing and binary DOCX storage
