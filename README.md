# Fiction Library

A Next.js-based fiction archive and web reader.

## Features

- Responsive project library and chapter reader
- Kanit interface typography
- Adjustable chapter font size, remembered on the same browser
- Markdown chapter reader with GitHub-Flavored Markdown
- Basic project search
- Content metadata validation and GitHub Actions build checks

## Local development

Requirements: Node.js 20+ and Yarn 1.22.22.

```bash
yarn install
yarn dev
```

Open http://localhost:3000.

## Add an approved project

1. Create `content/projects/<project-slug>/project.json`.
2. Add the project to `content/projects.json`.
3. Store each approved chapter as Markdown at `volumes/<volume-slug>/chapters/<chapter-slug>.md`.
4. Mark only approved chapters as `published: true`.
5. Run `yarn validate` and `yarn build`.

See [content/README.md](content/README.md) for the metadata structure.

## Privacy status

Vercel Authentication is enabled with the All Deployments scope, according to the repository owner's confirmation. The production URL was tested in an Incognito window and required sign-in. A private GitHub repository does not make the deployed website private. Keep Vercel Authentication enabled for all deployments, avoid shareable-link and protection-bypass exceptions, and retest access after changing deployment settings. Google sign-in restricted to one authorized Google account remains a planned future feature.

## Publishing workflow

The intended editorial flow is: draft three chapters → continuity and word-count QA → user approval → create the formatted DOCX batch and Markdown reading files → commit the approved batch. Do not publish drafts or unapproved chapters.
