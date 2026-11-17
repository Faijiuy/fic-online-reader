# Fiction Library

A private Next.js fiction archive and web reader. The application is hosted on Vercel; story metadata and chapter text are stored in MongoDB Atlas.

MongoDB stores projects, volumes, and chapters in separate collections. Volumes reference projects by `projectId` (`ObjectId`), and chapters reference volumes by `volumeId`. The migration keeps existing project and chapter `_id` values, creates volume records, moves chapter order into chapter records, and removes the embedded chapter summaries from project documents. Existing MongoDB-only chapters are preserved.

## Features

- Responsive project library and chapter reader
- Kanit interface typography
- Adjustable chapter font size, remembered on the same browser
- Markdown chapter reader with GitHub-Flavored Markdown
- Project search and reading progress
- Admin upload and collection management
- DOCX chapter import, project/volume editing, and publishing
- MongoDB-backed publishing: chapter uploads do not create GitHub commits or trigger Vercel deployments

## Local development

Requirements: Node.js 20+ and Yarn 1.22.22.

Set the following server-side environment variables in `.env.local`:

- `MONGODB_URI`: MongoDB Atlas connection string
- `UPLOAD_SECRET`: secret used by the admin upload interface
- `GITHUB_TOKEN`: temporary migration access to the private repository (needed for the initial import)
- `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`: optional migration source overrides

Then run:

```bash
yarn install
yarn dev
```

Open http://localhost:3000.

## Initial content migration

1. Configure `MONGODB_URI`, `UPLOAD_SECRET`, and `GITHUB_TOKEN` in Vercel Environment Variables.
2. Deploy this version of the application once.
3. Open the protected `/upload` page and enter the existing upload key.
4. Choose **Migrate GitHub content**. The migration converts existing MongoDB records to the normalized collections, then imports project metadata and Markdown chapters from GitHub. It is safe to rerun; matching records are upserted and MongoDB-only chapters are preserved.
5. Confirm the projects and chapters appear in the library before removing any old GitHub-content environment variables.

The migration reads the configured source branch and does not write to GitHub. Keep the existing GitHub content in the repository as a backup until the MongoDB migration has been verified.

## Ongoing publishing

Use `/upload` to create projects, add volumes, and upload Markdown or DOCX chapters. Use `/manage` to edit project/volume settings or delete content. The API validates the existing `UPLOAD_SECRET` on write operations. Published content is written to MongoDB and becomes available through the reader without a GitHub commit or Vercel redeployment.

## Privacy

Keep Vercel Authentication enabled for all deployments. A private GitHub repository does not by itself make a deployed website private. Never expose `MONGODB_URI`, `UPLOAD_SECRET`, or `GITHUB_TOKEN` in client-side code or with a `NEXT_PUBLIC_` prefix.
