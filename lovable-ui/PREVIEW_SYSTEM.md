# Expo Preview System

This system allows users to preview generated React Native apps instantly on their phones via Expo Go.

## Architecture

1. **Backend** creates temporary Daytona containers
2. **Expo tunnel** generates `exp://` URLs accessible from anywhere
3. **Frontend** displays QR codes for users to scan
4. **Auto-cleanup** destroys containers after 15 minutes

## API Endpoints

### POST `/api/preview/start`

Start a new preview session.

**Request:**
```json
{
  "projectFiles": {
    "package.json": "{ \"name\": \"my-app\", ... }",
    "App.tsx": "import React from 'react'; ...",
    "app.json": "{ \"expo\": { ... } }"
  }
}
```

**Response:**
```json
{
  "sessionId": "abc-123",
  "sandboxId": "daytona-sandbox-id",
  "tunnelUrl": "exp://u.expo.dev/abc123",
  "qrCodeUrl": "https://api.qrserver.com/v1/create-qr-code/?...",
  "logsStreamUrl": "/api/preview/logs?sessionId=abc-123"
}
```

### POST `/api/preview/stop`

Stop a preview session and cleanup resources.

**Request:**
```json
{
  "sessionId": "abc-123"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Preview stopped and resources cleaned up"
}
```

### GET `/api/preview/logs?sessionId=abc-123`

Stream live logs from the Metro bundler (Server-Sent Events).

**Response:**
```
data: {"logs":"Metro bundler ready..."}

data: {"logs":"Waiting on exp://..."}
```

## Example Usage

### Frontend Integration

```typescript
// Start preview
const startPreview = async (projectFiles) => {
  const response = await fetch('/api/preview/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectFiles })
  });

  const data = await response.json();

  // Display QR code
  setQrCodeUrl(data.qrCodeUrl);
  setTunnelUrl(data.tunnelUrl);
  setSessionId(data.sessionId);

  // Start streaming logs
  const eventSource = new EventSource(data.logsStreamUrl);
  eventSource.onmessage = (event) => {
    const { logs } = JSON.parse(event.data);
    appendLogs(logs);
  };
};

// Stop preview
const stopPreview = async (sessionId) => {
  await fetch('/api/preview/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId })
  });
};
```

### Project Files Format

Your `projectFiles` object should include at minimum:

**package.json:**
```json
{
  "name": "my-expo-app",
  "version": "1.0.0",
  "main": "node_modules/expo/AppEntry.js",
  "scripts": {
    "start": "expo start"
  },
  "dependencies": {
    "expo": "~51.0.0",
    "react": "18.2.0",
    "react-native": "0.74.0"
  }
}
```

**app.json:**
```json
{
  "expo": {
    "name": "MyApp",
    "slug": "my-app",
    "version": "1.0.0",
    "platforms": ["ios", "android", "web"]
  }
}
```

**App.tsx:**
```typescript
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function App() {
  return (
    <View style={styles.container}>
      <Text>Hello World!</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
```

## How It Works

1. **User clicks "Preview"** → Frontend sends project files to `/api/preview/start`
2. **Backend creates Daytona container** → Installs dependencies
3. **Runs `npx expo start --tunnel`** → Expo creates tunnel URL
4. **Parses `exp://` URL from logs** → Returns to frontend
5. **Frontend shows QR code** → User scans with Expo Go
6. **App loads on phone** → Via Expo's tunnel servers
7. **After 15 minutes** → Auto-cleanup destroys container

## Security & Performance

- ✅ Each preview runs in isolated container
- ✅ Auto-cleanup prevents resource leaks
- ✅ Tunnel URLs expire when container stops
- ✅ Logs streamed in real-time
- ⚠️ Production: Use Redis for session storage (not in-memory Map)
- ⚠️ Production: Add rate limiting per user
- ⚠️ Production: Monitor container costs

## Testing Locally

```bash
# Start Next.js dev server
cd lovable-ui
npm run dev

# In another terminal, test the preview system
curl -X POST http://localhost:3000/api/preview/start \
  -H "Content-Type: application/json" \
  -d @example-project.json
```

Where `example-project.json` contains your project files.
