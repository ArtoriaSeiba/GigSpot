# GigSpot — Full-Stack Gig Management & WebAR Rehearsal

A role-based band operations workspace combining gig scheduling, repertoire, gear & task tracking, finances, a live **Stage View**, and browser-based **WebAR guitar rehearsal** (ArUco fretboard calibration + MediaPipe hand tracking).

<p>
  <a href="https://mygigspot.vercel.app/dashboard">
    <img src="https://img.shields.io/badge/Live_Dashboard-mygigspot.vercel.app-166D45?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Dashboard" />
  </a>
  <img src="https://img.shields.io/badge/Next.js-TypeScript-182C25?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js & TypeScript" />
  <img src="https://img.shields.io/badge/Prisma-MySQL-0A66C2?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma & MySQL" />
  <img src="https://img.shields.io/badge/WebAR-MediaPipe_+_ArUco-F2B705?style=for-the-badge" alt="WebAR MediaPipe and ArUco" />
</p>

## Key Features

- **Band Workspace & RBAC** — Shared workspaces for gigs, setlists, rehearsals, tasks, gear checklists, and band finances.
- **WebAR Rehearsal Studio** — Real-time browser guitar fretboard calibration using ArUco markers and MediaPipe hand tracking.
- **Live Stage View** — Clean performance screen with chord charts, tempo autoscroll (20–400 BPM), and quick setlist drawer.
- **Normalized Database** — Relational MySQL schema managed via Prisma migrations with connection pooling and production security practices.

## Screenshots (Internal App Views)

| Band Dashboard | WebAR Rehearsal Studio | Stage View |
| :---: | :---: | :---: |
| ![GigSpot Band Dashboard](docs/screenshots/dashboard.jpg) | ![GigSpot WebAR Rehearsal](docs/screenshots/webar.jpg) | ![GigSpot Stage View](docs/screenshots/stage-view.jpg) |

---
## Local development

Use Node.js 22.14 or later and MySQL 8. Copy [.env.example](.env.example) to `.env`, create an empty database, and set these values.

```dotenv
DATABASE_URL="mysql://gigspot:YOUR_PASSWORD@127.0.0.1:3306/gigspot?connection_limit=4&pool_timeout=10"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="YOUR_RANDOM_SECRET"
```

```sh
npm ci
npx prisma migrate deploy
npm run dev
```

Open `http://localhost:3000`. Generate a session secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. For an empty demo database, `npx prisma db seed` can load the synthetic fixtures.

## Migrations and connection pooling

Run `npx prisma migrate deploy` as part of each release. The migration history includes the baseline, the `Song.practiceTiming` JSON field, the band and setlist indexes, the unique gig payment reference, and password-reset state.

If a database was created with `prisma db push` or the SQL in `prisma/sql/`, back it up and test the upgrade on a restored copy. Compare its schema with the SQL in `prisma/migrations/`. Once the baseline schema is present, record it with `npx prisma migrate resolve --applied 20261202000100_baseline`. If `Song.practiceTiming` was added manually and matches its migration, also record `20261202000200_song_practice_timing` using the same command. Apply the remaining migrations with `npx prisma migrate deploy`. Reconcile any partially applied migration before marking it applied.

GigSpot shares one Prisma client per Node process. Start with `connection_limit=4&pool_timeout=10` in the MySQL URL and budget about four connections per app replica, plus migration and administrative connections. Percent-encode special characters in the user and password. For managed MySQL, use the provider CA certificate and append `&sslcert=/absolute/path/to/ca.pem&sslaccept=strict`. Use the private endpoint when your app can reach it. [Prisma connection pool](https://docs.prisma.io/docs/orm/prisma-client/setup-and-configuration/databases-connections/connection-pool) [Prisma MySQL TLS configuration](https://www.prisma.io/docs/v6/orm/prisma-schema/overview/data-sources)

## Environment variables

| Variables | Purpose |
| --- | --- |
| `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | MySQL connection, public app origin and session secret. Use an HTTPS origin in production. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Google sign-in and Calendar access. Enable the Calendar API. Add `/api/auth/callback/google` and `/api/calendar/connect/callback` as authorized redirect URIs under `NEXTAUTH_URL`. Add demo accounts as test users if the OAuth app is in Testing. |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Recommended password-reset transport for the free stack. Uses HTTPS. The sender is a verified plain email address. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Password resets over HTTPS with a verified Resend sender. Gmail SMTP is also supported with `EMAIL_USER` and `EMAIL_PASS` on hosts that allow outbound SMTP. |
| `ENABLE_BROWSER_ONNX` | Set to `true` to enable local ONNX chord detection in production. Select the model file and audio in the browser. Restart the app after changing the setting. |
| `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Private image bucket and server-side credentials. Limit access to this bucket. |
| `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE` | For R2, use `https://ACCOUNT_ID.r2.cloudflarestorage.com`, region `auto` and path style `true`. For AWS S3, set the AWS region and leave these two variables unset. For MinIO, set its S3 API URL and path style `true`. |

Profile and band forms resize images before upload. The server accepts JPEG, PNG or WebP up to 2 MiB per image and stores WebP objects in the private bucket. The two-image form fits within Vercel's 4.5 MB function request limit. Existing profile data URLs remain readable. Re-upload legacy band images from the previous host to move them into the new bucket.

Load-in times use `Asia/Kuala_Lumpur`. Calendar exports use a four-hour event from load-in, or an all-day event when load-in is blank. Check older load-in records if they were originally entered on a server with a different time zone.

## Deploy on Vercel Hobby ($0)

Use a personal, noncommercial **Vercel Hobby** project with **TiDB Cloud Starter (MySQL-compatible)**, a **private Backblaze B2 bucket**, and **Brevo Free** over HTTPS. Stay within the free quotas. Vercel accounts require an eligible account holder age 16 or older. [Vercel terms](https://vercel.com/legal/terms) [Hobby limits](https://vercel.com/docs/plans/hobby) [TiDB Starter limits](https://docs.pingcap.com/tidbcloud/serverless-limitations/) [Backblaze signup](https://www.backblaze.com/sign-up/s3) [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)

### 1. Create the database and apply migrations

1. In TiDB Cloud, create a free **MySQL-compatible Starter** instance. Choose Singapore if offered. In its SQL console, create an empty database with `CREATE DATABASE gigspot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`.
2. Open **Connect → Public → Prisma**. Copy the provider username, host and port and generate a password. Percent-encode special characters in the username and password. Use the exact provider host for TLS and keep the pool small because each running Vercel instance has its own pool. [TiDB and Prisma on Vercel](https://docs.pingcap.com/tidbcloud/integrate-tidbcloud-with-vercel/) [TiDB TLS](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/)
3. From your local checkout, run the following in a temporary PowerShell 7 session. Paste the **cloud** connection URL at the prompt. Prisma prioritizes this process variable over the local `.env`.

```text
mysql://USER:URL_ENCODED_PASSWORD@HOST:4000/gigspot?sslaccept=strict&connection_limit=2&pool_timeout=15
```

```powershell
npm ci
$env:DATABASE_URL = Read-Host -MaskInput "TiDB Cloud DATABASE_URL"
try {
    npx prisma migrate deploy
    if ($LASTEXITCODE -ne 0) { throw "Prisma migration failed" }
    npx prisma migrate status
} finally {
    Remove-Item Env:DATABASE_URL
}
```

Use the Prisma connection instructions for your OS if TiDB requires a CA file, adding `&sslcert=/absolute/path/to/ca.pem` for that machine. For the Vercel Linux runtime, use the public connection URL with strict validation and the system trust store. Apply migrations again before deploying future schema changes. For an existing database, use the baselining steps above on a restored copy first.

### 2. Create the bucket and reset-email sender

1. Create a **private** B2 bucket. Generate a **Read and Write** Application Key restricted to the bucket. Copy the exact S3 endpoint and region from B2. The key ID is the access key and the application key is the secret. For a small demo bucket, use lifecycle rules to expire old object versions. [B2 S3 setup](https://www.backblaze.com/docs/en/cloud-storage-get-started-with-a-backblaze-integration)
2. On Brevo Free, activate transactional sending, verify the sender email address, and create an API key. Use the plain verified address in `BREVO_SENDER_EMAIL`. Test delivery before the demo, particularly if Brevo substitutes its sender domain for a personal mailbox. [Brevo sender setup](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email)

### 3. Import the GitHub repository into Vercel

1. In your Hobby account, choose **Add New → Project**, import the GitHub repo, and select the **Next.js** preset with the repository root. Choose the Git deployment branch and use the stable production domain under **Domains**. For Git deployments of a private repo on Hobby, use the project owner's linked GitHub identity as the commit author. [Vercel Git deployment](https://vercel.com/docs/git)
2. Set **Install Command** to `npm ci --include=dev` and **Build Command** to `npm run build`. Use **Node.js 22.x** and leave **Output Directory** at the Next.js default. The install generates Prisma Client, and the build copies the pinned ONNX runtime files into `public/onnx/`. MediaPipe assets are shipped from `public/vision/`. Choose the function region nearest to the TiDB instance, such as Singapore (`sin1`) for a Singapore database. [Function regions](https://vercel.com/docs/functions/configuring-functions/region)
3. Under **Settings → Environment Variables**, add the following to **Production**. Use the values from the provider consoles and the exact HTTPS project domain. Generate the session secret with the local development command above. Set Preview variables separately if you configure a separate stable callback host. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)

   | Variable | Production value |
   | --- | --- |
   | `DATABASE_URL` | TiDB URL from step 1 with `sslaccept=strict&connection_limit=2&pool_timeout=15` |
   | `NEXTAUTH_URL` | `https://YOUR_PROJECT.vercel.app` |
   | `NEXTAUTH_SECRET` | Fresh random session secret |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth Web client credentials |
   | `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Brevo API key and verified sender |
   | `S3_ENDPOINT`, `S3_REGION` | B2 endpoint, such as `https://s3.us-west-004.backblazeb2.com`, and its exact region |
   | `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Private bucket name, B2 key ID, and B2 application key |
   | `S3_FORCE_PATH_STYLE` | `true` |
   | `ENABLE_BROWSER_ONNX` | `true` to enable the optional browser chord importer |

Leave the optional usage-billed Music AI variables blank for this stack. Its audio-upload path is designed for hosts with larger request limits. Vercel Functions have a 4.5 MB payload limit. GigSpot resizes profile and band images before upload, and the ONNX runtime is served as static files. [Vercel function payload limits](https://vercel.com/docs/functions/limitations)

### 4. Configure OAuth and verify the deployment

1. In Google Cloud, enable **Google Calendar API**. Under **Google Auth Platform → Data Access**, add `https://www.googleapis.com/auth/calendar.events`. On the Web OAuth client, add the two exact redirect URIs below. Keep the localhost entries for development. Add the demo Google accounts as test users if the consent screen is in **Testing**. Calendar refresh tokens for external test users expire after seven days. [Google redirect URI rules](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation) [Token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

```text
https://YOUR_PROJECT.vercel.app/api/auth/callback/google
https://YOUR_PROJECT.vercel.app/api/calendar/connect/callback
```

2. Deploy or redeploy after adding the variables. Open `https://YOUR_PROJECT.vercel.app/api/health`, then test Google sign-in, Calendar sync, reset email, private image uploads and the camera and tuner on the demo device. Test a setlist reorder and gig payment against the TiDB instance before using it live. For ONNX, follow the model instructions below. Open the rehearsal once on the presentation network to verify the WebAR assets load.


## Repertoire and rehearsal

In **Repertoire → Add Song**, type a title and choose a recording from the iTunes catalog to fill the title, artist, album, year, and duration when available. The catalog uses Malaysia by default. Set `SONG_CATALOG_COUNTRY` to a two-letter country code to use another storefront. Use **Add Manually** for songs outside the catalog.

Open **Arrangement, Chart & Notes** to paste a chart, import from a link, or change the band key and tempo. Enter the key of the written chord shapes and the chart's capo fret together. For example, C shapes with capo 5 sound in F. The band preview uses concert pitch, while rehearsal details can show the original guitar shapes with their capo. Band members can read the chart and notes in Repertoire, from the gig setlist, or in Rehearsal.

- For automatic key and BPM, add a server-side `FREQBLOG_API_KEY` or `GETSONGBPM_API_KEY` and restart the app. FreqBlog has a free non-commercial tier and can match an iTunes recording by ID, or by title, artist, album and duration. If analysis is still running, the editor lets you check again or save with the details blank. [FreqBlog API](https://freqblog.com/) [GetSongBPM API](https://getsongbpm.com/api)
- In **Chord Chart**, open **Import Chords From a Link** and paste an HTTPS Ultimate Guitar or Malaykord chart link or paste chart text directly in the editor. Review the chart and capo before saving. The selected recording's original key and tempo stay separate from the chart.
- Audio-file chord detection is not shown in the song editor. Use a supported chart link or paste the chart text.
- To enable optional, usage-billed audio analysis, set `MUSIC_AI_API_KEY` and `MUSIC_AI_WORKFLOW` to the secret and the slug of a published workflow using the Chords and Beats modules. Name its input `inputFileUrl`, or set `MUSIC_AI_INPUT_NAME` to the workflow’s input name. Expose outputs named `key`, `bpm`, and `chordMap`. Use Music AI’s managed storage for the signed upload and chord map. The app takes a recording up to 20 MB, subject to your host’s own request limit. Results land in an editable draft for the admin to review and save. [Music AI Workflow](https://music.ai/workflows/transcription-and-alignment/chords-and-beat-mapping/) [Pricing](https://music.ai/pricing/)

Repertoire and the AR metronome use a shared tempo range of 20–400 BPM.

## Release checks

```sh
npm audit --omit=dev
npm run lint
npx tsc --noEmit --incremental false
npm run build
```
