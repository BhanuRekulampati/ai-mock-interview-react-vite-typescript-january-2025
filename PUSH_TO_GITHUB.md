# Push Code to GitHub - Step by Step

## The Issue
Git is trying to use credentials for a different account. You need to authenticate with your GitHub account (`BhanuRekulampati`).

## Solution: Use Personal Access Token

### Step 1: Create a Personal Access Token

1. Go to: https://github.com/settings/tokens
2. Click **"Generate new token"** → **"Generate new token (classic)"**
3. Give it a name: `AI Mock Interview Push`
4. Select expiration: Choose your preference (90 days, 1 year, or no expiration)
5. Select scopes: Check **`repo`** (this gives full control of private repositories)
6. Click **"Generate token"** at the bottom
7. **IMPORTANT:** Copy the token immediately (it starts with `ghp_...`) - you won't see it again!

### Step 2: Push Using the Token

Run this command:
```bash
git push -u origin main
```

When prompted:
- **Username:** `BhanuRekulampati`
- **Password:** Paste your Personal Access Token (the `ghp_...` token, NOT your GitHub password)

### Alternative: Update Remote URL with Token

You can also push directly with the token in the URL (one-time):
```bash
git push https://ghp_YOUR_TOKEN@github.com/BhanuRekulampati/ai-mock-interview-react-vite-typescript-january-2025.git main
```

Replace `YOUR_TOKEN` with your actual token.

## Current Status

✅ Repository exists: https://github.com/BhanuRekulampati/ai-mock-interview-react-vite-typescript-january-2025
✅ Code is committed and ready
✅ Remote is configured correctly
⏳ Waiting for authentication to push

## After Successful Push

Your code will be available at:
https://github.com/BhanuRekulampati/ai-mock-interview-react-vite-typescript-january-2025
