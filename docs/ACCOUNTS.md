# Turning on accounts and cloud backup

Pace uses [Supabase](https://supabase.com) (free tier) for sign-in and backups. Until the two values in step 6 are
added to GitHub, every account feature stays hidden and the app works exactly as before.

Screen and menu names below may differ slightly in Supabase's and Google's current dashboards.

## 1. Create the project
1. Sign up at supabase.com and create a **New project** (name it `pace`, pick a US region, save the database password somewhere safe).

## 2. Create the backup table
1. Open **SQL Editor → New query**, paste everything in [`supabase.sql`](supabase.sql), and **Run**.
   It creates one row per person, and the database rules (row-level security) let each person read and write only their own row.

## 3. Email codes
1. **Authentication → Providers → Email**: make sure it's enabled.
2. **Authentication → Email templates → Magic link**: make the email show the 6-digit code, for example
   subject `Your Pace sign-in code`, body `Your code is {{ .Token }}`.
   (The app asks for the code instead of using the link, because links open in Safari, not the Home Screen app.)
3. Supabase's built-in email sender only allows a few emails an hour. That's fine for you; before offering Pace to
   others, add your own email sender under **Project settings → Authentication → SMTP** (e.g. Resend, Postmark).

## 4. Where sign-in returns to
1. **Authentication → URL configuration**: set **Site URL** to `https://grantpetersonkc-ui.github.io/pace-app/`
   and add the same address under **Redirect URLs**.

## 5. Google sign-in (optional, can be done later)
1. In Google Cloud Console, create a project, set up the **OAuth consent screen** (app name Pace, your support email),
   then **Credentials → Create credentials → OAuth client ID → Web application**.
2. Under **Authorized redirect URIs** add `https://<your-project-ref>.supabase.co/auth/v1/callback`
   (Supabase shows the exact address on its Google provider page).
3. Copy the client ID and secret into Supabase **Authentication → Providers → Google** and enable it.

Note: on iPhone, Google sign-in from the Home Screen app may finish in Safari instead of the app on some iOS
versions. The email code always works inside the app.

## 6. Connect the app
1. In Supabase **Project settings → API**, copy the **Project URL** and the **anon / publishable key**.
   Both are designed to be public; the database rules from step 2 are what protect the data.
2. In GitHub: **pace-app → Settings → Secrets and variables → Actions → Variables → New repository variable**:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_ANON_KEY` = the anon / publishable key
3. Redeploy: **Actions → Deploy to GitHub Pages → Run workflow** (or merge any change).

After it deploys, **Settings → Back up & sync** appears in the app.

## How sync behaves
- The phone keeps working offline; with an account, every change is backed up about 1.5 seconds later.
- Signing in on a phone with no plan (new phone, reinstall) loads the plan from your account.
- Reopening the app picks up changes made on another device.
- If both changed separately, the app asks which copy to keep. It never overwrites silently.
- Signing out keeps everything on the phone. "Delete my backup from the cloud" removes the account copy only.
