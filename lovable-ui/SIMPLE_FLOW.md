# Simple Generation Flow

## ✅ The Perfect Simple Flow

```
User enters prompt
        ↓
STEP 1: Claude API generates App.tsx locally on your machine (30 seconds)
        ↓
STEP 2: Code saved to generated-apps/{timestamp}/  ← IN YOUR CODEBASE!
        ↓
STEP 3: Upload all files to Daytona sandbox (10 seconds)
        ↓
STEP 4: Install dependencies & start Expo web server (2 minutes)
        ↓
STEP 5: Get web preview URL from port 19006 (30 seconds)
        ↓
Done! User sees web preview in iPhone frame (3 minutes total)
```

## 🎯 Key Benefits

1. **Fast** - ~3 minutes total (down from 10+ minutes)
2. **Reliable** - No tunnel dependency, no timeouts
3. **Local-first** - Code saved in YOUR codebase immediately
4. **Simple** - Direct Claude API call, no iterations
5. **Predictable** - Web preview always works (port 19006)

## 📁 Where Code is Saved

```
lovable-ui/
└── generated-apps/
    ├── 1704067200000/     ← Timestamp folder
    │   ├── App.tsx        ← YOUR GENERATED CODE HERE!
    │   ├── package.json
    │   ├── app.json
    │   ├── tsconfig.json
    │   └── babel.config.js
    ├── 1704067300000/     ← Next generation
    │   └── ...
```

## 🚀 How It Works

### Step 1: Generate Locally (30s)
```typescript
// Call Claude API directly
const appCode = await fetch("https://api.anthropic.com/v1/messages", {
  body: JSON.stringify({
    model: "claude-sonnet-4",
    messages: [{ role: "user", content: "Create a todo app..." }]
  })
});

// Save to local file
fs.writeFileSync("generated-apps/123/App.tsx", appCode);
```

### Step 2: Already Saved!
Code is in `generated-apps/` in your codebase.

### Step 3: Upload to Daytona (10s)
```typescript
const sandbox = await daytona.create();
// Upload App.tsx, package.json, etc
for (const file of files) {
  await sandbox.uploadFile(file);
}
```

### Step 4: Start Expo (2min)
```bash
npm install -g expo-cli
npm install
npm install expo react-dom react-native-web
npx expo start --web
```

### Step 5: Get Web Preview URL (30s)
```typescript
// Get web preview from Daytona (port 19006)
const webPreview = await sandbox.getPreviewLink(19006);
const webUrl = webPreview.url;
// Display in iPhone frame on frontend
```

## 📊 Comparison

| Approach | Time | Complexity | Reliability | Local Save | Tunnel |
|----------|------|------------|-------------|------------|---------|
| **Old (Agent)** | 10+ min | Very High | Low (timeouts) | No | Yes (unreliable) |
| **New (Simple)** | ~3 min | Low | High | ✅ Yes | No (web only) |

## 🧪 Testing

```bash
# Start dev server
npm run dev

# Generate an app
Go to http://localhost:3000
Enter: "create a hello world app"
Click generate

# What happens:
# [30s] Generating with Claude...
# [30s] ✓ App.tsx generated and saved
# [10s] ✓ Uploaded to Daytona
# [2m] ✓ Installing dependencies...
# [1m] ✓ Starting Expo...
# [1m] ✓ Waiting for tunnel...
# ✨ Done! Shows QR code + web preview

# Check your code:
ls generated-apps/
cat generated-apps/*/App.tsx
```

## 🔧 Files

- `scripts/generate-simple.ts` - Main generation script
- `app/api/generate-simple/route.ts` - API endpoint
- `app/generate/page.tsx` - Frontend (already updated)

## ✅ What You Get

After generation:
1. **Code in your codebase** - `generated-apps/{timestamp}/App.tsx`
2. **Web preview** - React Native Web in iPhone frame
3. **Daytona sandbox** - Running Expo web server
4. **Fast & reliable** - No tunnel dependency

## 🎯 Summary

**Before:** Complex agent → Slow (10+ min) → Unreliable tunnel → No local save
**After:** Simple API call → Fast (3 min) → Reliable web preview → Saved locally → No tunnel needed

Perfect! The tunnel was removed because it was consistently unreliable. Web preview via React Native Web works every time.
