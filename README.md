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

Then run:

```bash
yarn install
yarn dev
```

Open http://localhost:3000.

## Ongoing publishing

Use `/upload` to create projects, add volumes, and upload Markdown or DOCX chapters. Use `/manage` to edit project, volume, and chapter titles, reorder chapters, or delete content. The API validates the existing `UPLOAD_SECRET` on write operations. Changes are saved to MongoDB and appear in the library immediately.

## Privacy

Keep Vercel Authentication enabled for all deployments. Never expose `MONGODB_URI` or `UPLOAD_SECRET` in client-side code or with a `NEXT_PUBLIC_` prefix.
