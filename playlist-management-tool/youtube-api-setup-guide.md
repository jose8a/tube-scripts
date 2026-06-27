# Setting Up Google Cloud, YouTube Data API v3, and OAuth 2.0

A complete walkthrough for getting the YouTube Playlist Toolkit running — from zero to a working OAuth 2.0 Client ID.

---

## Part 1: Create a Google Cloud Account (Using an Existing Email)

You do not need a Gmail address. Any email works.

1. Go to **[https://console.cloud.google.com](https://console.cloud.google.com)**

2. Click **Get started for free** (or **Sign in** if you already have a Google account tied to your email).

3. If you do NOT already have a Google account for your email:
   - Click **Create account → For my personal use**
   - Choose **Use my existing email address instead** (this is the key step — it lets you use a non-Gmail address)
   - Enter your email, follow the verification flow (Google sends a code to your email), set a password, and complete the profile

4. Once signed in, Google Cloud will ask you to **agree to the Terms of Service** and select your country. Do that.

5. You may be prompted to start a free trial with billing. You can either:
   - **Add billing** (you won't be charged — the YouTube Data API free tier of 10,000 quota units/day is more than enough for personal use)
   - **Skip for now** — you can still create projects and enable APIs without billing, though some advanced features may be locked

You're now in the Google Cloud Console.

---

## Part 2: Create a Google Cloud Project

Every API key and OAuth credential lives inside a "project." You need one.

1. In the Cloud Console, look at the **top-left** of the page, next to the Google Cloud logo. You'll see a project selector (it might say "Select a project" or show a default project name).

2. Click that **project selector dropdown**.

3. In the dialog that appears, click **New Project** (top-right of the dialog).

4. Fill in:
   - **Project name**: Something descriptive, like `YT Playlist Toolkit`
   - **Organization**: Leave as "No organization" (this is fine for personal projects)
   - **Location**: Leave as default

5. Click **Create**.

6. Wait a few seconds. A notification will appear saying your project was created. Click **Select Project** in that notification, or use the project selector dropdown again and pick your new project.

**Confirm you're in the right project** — the project name should appear in the top bar for all subsequent steps.

---

## Part 3: Enable the YouTube Data API v3

1. In the left sidebar, click **APIs & Services** (you may need to click the hamburger menu ☰ first to see it).

2. Click **Library** in the sub-menu.

   Direct URL: [https://console.cloud.google.com/apis/library](https://console.cloud.google.com/apis/library)

3. In the search bar, type **YouTube Data API v3**.

4. Click the result titled **YouTube Data API v3** (make sure it's the v3 one, not the older Analytics or Reporting APIs).

5. Click the blue **Enable** button.

6. Wait for it to activate. You'll be redirected to the API's overview/dashboard page.

The API is now enabled for your project.

---

## Part 4: Configure the OAuth Consent Screen

Before you can create an OAuth Client ID, Google requires you to configure a "consent screen" — this is the popup users see when your app asks for permission to access their YouTube data. Even if you're the only user, you must set this up.

1. In the left sidebar, go to **APIs & Services → OAuth consent screen**.

   Direct URL: [https://console.cloud.google.com/apis/credentials/consent](https://console.cloud.google.com/apis/credentials/consent)

   Note: Google has been migrating this to a newer "Google Auth Platform" interface. If you see a page that says **"Google Auth platform not configured yet"**, click **Get Started** and follow the flow below. If you see the older layout with "Internal / External" radio buttons, the steps are equivalent.

2. **User type**: Select **External** and click **Create**.
   - "Internal" is only available to Google Workspace (paid) organizations.
   - "External" works for any Google account. Your app will start in "Testing" mode, which is perfectly fine — it means only test users you explicitly add can use it.

3. **App information**:
   - **App name**: `YT Playlist Toolkit` (or anything you like)
   - **User support email**: Select your email from the dropdown
   - **App logo**: Optional — skip it

4. **App domain**: All optional for a personal/testing app. You can leave the homepage, privacy policy, and terms of service fields blank.

5. **Developer contact information**: Enter your email address.

6. Click **Save and Continue**.

### Add Scopes

7. On the **Scopes** page, click **Add or Remove Scopes**.

8. In the search/filter box, type `youtube` to find YouTube-related scopes.

9. Select these two scopes:

   | Scope | What it does |
   |-------|--------------|
   | `https://www.googleapis.com/auth/youtube.readonly` | Read access to playlists, channels, videos (Modules 1-3) |
   | `https://www.googleapis.com/auth/youtube` | Full read/write access including playlist editing (Module 4) |

   Both will be listed as **Sensitive** scopes — that's expected.

10. Click **Update** to save your scope selections.

11. Click **Save and Continue**.

### Add Test Users

12. On the **Test users** page, click **Add Users**.

13. Enter the **email address** of the Google account you'll use to test (this should be the account whose YouTube playlists you want to access). You can add up to 100 test users.

14. Click **Add**, then **Save and Continue**.

15. Review the summary and click **Back to Dashboard**.

**Important notes about Testing mode:**
- Only the email addresses you added as test users can authorize the app
- Authorizations expire after 7 days, so you'll need to re-authorize periodically
- You'll see a "This app isn't verified" warning screen when authorizing — this is normal; click **Continue** to proceed
- You do NOT need to "publish" the app or go through Google's verification process for personal use

---

## Part 5: Create an OAuth 2.0 Client ID

This is the credential your JavaScript code uses to trigger the Google sign-in popup and get an access token.

1. In the left sidebar, go to **APIs & Services → Credentials**.

   Direct URL: [https://console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials)

2. Click **+ Create Credentials** at the top of the page.

3. Select **OAuth client ID** from the dropdown.

4. **Application type**: Select **Web application**.

5. **Name**: Something like `YT Toolkit Web Client` (this is just for your reference in the console).

6. **Authorized JavaScript origins**: This is where you tell Google which domains are allowed to use this Client ID.

   Click **+ Add URI** and add the origins where you'll run the toolkit. For local development, add:

   ```
   http://localhost
   http://localhost:8000
   http://localhost:3000
   http://localhost:5500
   ```

   Add whichever port(s) you use. If you use VS Code's Live Server extension, it typically runs on port 5500. Python's `http.server` defaults to 8000.

   If you later deploy to a real domain, add that too (e.g., `https://yourdomain.com`).

   **Rules for origins:**
   - Must include the scheme (`http://` or `https://`)
   - No path, no trailing slash — just scheme + host + port
   - `localhost` can use `http://`; all other domains must use `https://`

7. **Authorized redirect URIs**: For the Google Identity Services token flow (which our toolkit uses), you can leave this **blank**. The GIS library handles the token response via a JavaScript callback, not a redirect.

8. Click **Create**.

9. A dialog appears showing your **Client ID** and **Client Secret**. 

   **Copy the Client ID** — it looks like this:
   ```
   123456789012-abcdefghijklmnop.apps.googleusercontent.com
   ```

   You do NOT need the Client Secret for a browser-based JavaScript app (client-side apps are "public clients" and only use the Client ID).

10. Click **OK** to close the dialog.

You can always find your Client ID again by going to **APIs & Services → Credentials** and clicking on the OAuth client you created.

---

## Part 6: Plug the Client ID into the Toolkit

1. Open `config.js` from the toolkit files.

2. Replace the placeholder:

   ```javascript
   export const CLIENT_ID = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';
   ```

   Paste your actual Client ID from the previous step.

3. Save the file.

---

## Part 7: Run the Toolkit Locally

You need a local web server because the Google Identity Services library won't work from a `file://` URL. Here are three easy options:

### Option A: Python (simplest, no install needed)

Open a terminal in the toolkit folder and run:

```bash
python3 -m http.server 8000
```

Then open **http://localhost:8000** in your browser.

### Option B: Node.js

```bash
npx http-server -p 8000
```

Then open **http://localhost:8000**.

### Option C: VS Code Live Server

If you use VS Code, install the **Live Server** extension, right-click `index.html`, and select **Open with Live Server**. It will typically open on port 5500.

**Make sure the port you use matches one of the Authorized JavaScript Origins you configured in Part 5.**

---

## Part 8: First Authorization Flow

1. Open the toolkit in your browser (e.g., `http://localhost:8000`).

2. Click **Sign In (read-only)** to test modules 1-3, or **Sign In (read + write)** to also test module 4.

3. A Google sign-in popup will appear. Sign in with an account you added as a **test user**.

4. You will see a warning screen: **"Google hasn't verified this app"**. This is expected for apps in Testing mode.
   - Click **Continue** (you may need to click **Advanced** first, then **Go to YT Playlist Toolkit (unsafe)**)

5. Review the permissions being requested and click **Allow**.

6. The popup closes and the toolkit shows your access token. You're authenticated.

7. Try clicking **Fetch All Channels** or **Fetch All Playlists** to confirm everything is working.

---

## Troubleshooting

### "origin_mismatch" error
The URL in your browser doesn't match any Authorized JavaScript Origin. Go back to the Credentials page in Cloud Console and add the exact origin (scheme + host + port, no path).

### "access_denied" error
The Google account you signed in with isn't listed as a test user. Go to OAuth consent screen → Test users and add the email.

### "This app is blocked" error
Your consent screen may have an issue. Go back to the OAuth consent screen configuration page and make sure all required fields are filled in.

### 403 errors on API calls
The YouTube Data API v3 might not be enabled, or you've hit the daily quota (10,000 units). Check your quota at: [https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas](https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas)

### Token expires quickly
Access tokens from the GIS token flow last about 1 hour. The toolkit will need re-authentication after that. Click the sign-in button again.

### "This app isn't verified" warning keeps appearing
This is normal in Testing mode. You'd need to go through Google's full OAuth verification process (including a privacy policy, terms of service, and possibly a security assessment) to remove it — that's only necessary if you plan to make this a public app used by others.

---

## Summary of Key URLs

| Resource | URL |
|----------|-----|
| Google Cloud Console | [https://console.cloud.google.com](https://console.cloud.google.com) |
| API Library | [https://console.cloud.google.com/apis/library](https://console.cloud.google.com/apis/library) |
| YouTube Data API v3 page | [https://console.cloud.google.com/apis/library/youtube.googleapis.com](https://console.cloud.google.com/apis/library/youtube.googleapis.com) |
| OAuth Consent Screen | [https://console.cloud.google.com/apis/credentials/consent](https://console.cloud.google.com/apis/credentials/consent) |
| Credentials (Client IDs) | [https://console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials) |
| Quota Dashboard | [https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas](https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas) |
| Google Identity Services docs | [https://developers.google.com/identity/gsi/web](https://developers.google.com/identity/gsi/web) |
| YouTube Data API v3 docs | [https://developers.google.com/youtube/v3](https://developers.google.com/youtube/v3) |
| YouTube API JavaScript quickstart | [https://developers.google.com/youtube/v3/quickstart/js](https://developers.google.com/youtube/v3/quickstart/js) |
