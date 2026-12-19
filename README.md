# Fiction Library

A private Next.js fiction archive and web reader. The application is hosted on Vercel; story metadata and chapter text are stored in MongoDB Atlas.

MongoDB is the source of truth for projects, volumes, and chapters. Volumes reference projects by `projectId` (`ObjectId`), and chapters reference volumes by `volumeId`.

## Features

- Responsive project library and chapter reader
- Kanit interface typography
- Adjustable chapter font size, remembered on the same browser
- Markdown chapter reader with GitHub-Flavored Markdown
- Project search and reading progress
- Admin upload and collection management
- DOCX chapter import, project/volume editing, and publishing
- MongoDB-backed publishing and library browsing

## Local development

Requirements: Node.js 20+ and Yarn 1.22.22.

Set the following server-side environment variables in `.env.local`:

- `MONGODB_URI`: MongoDB Atlas connection string
- `UPLOAD_SECRET`: secret used by the admin upload interface
- `INTERNAL_API_TOKEN` (optional): enables the internal DOCX upload API below

Then run:

```bash
yarn install
yarn dev
```

Open http://localhost:3000.

## Ongoing publishing

Use `/upload` to create projects, add volumes, and upload Markdown or DOCX chapters. Use `/manage` to edit project, volume, and chapter titles, reorder chapters, or delete content. The API validates the existing `UPLOAD_SECRET` on write operations. Changes are saved to MongoDB and appear in the library immediately.

## Internal DOCX upload API

`POST /api/internal/upload-docx` imports a DOCX sent by a script or an AI assistant. It uses the same import code as `/upload` (`lib/docx-import.ts`), so chapters are split and saved to MongoDB exactly as they are from the upload page.

- Set `INTERNAL_API_TOKEN` (a long random string) in the server environment. While it is unset the endpoint answers 503.
- Send it as `Authorization: Bearer <INTERNAL_API_TOKEN>`.
- Fields: `projectSlug` (required), `volumeSlug`, `mode` (`smart`, the default, or `batch`), `createMissingVolumes`, `replaceExisting`. Same 2 MB limit as the upload page.

```bash
curl -X POST "https://<your-site>/api/internal/upload-docx" \
  -H "Authorization: Bearer $INTERNAL_API_TOKEN" \
  -F "file=@chapter-12.docx" \
  -F "projectSlug=my-story" \
  -F "volumeSlug=volume-1"
```

JSON works too: `{ "projectSlug": "...", "docxBase64": "...", "docxFileName": "chapter-12.docx" }`. With Vercel Authentication on, also send the deployment's protection-bypass header (`x-vercel-protection-bypass`).

## Privacy

Keep Vercel Authentication enabled for all deployments. Never expose `MONGODB_URI`, `UPLOAD_SECRET` or `INTERNAL_API_TOKEN` in client-side code or with a `NEXT_PUBLIC_` prefix.
