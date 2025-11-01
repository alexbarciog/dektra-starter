# Expo Web Preview Guide

## Overview

This platform builds **mobile apps only** using React Native + Expo for iOS and Android. However, all generated apps can be **previewed in the browser** using Expo's web preview feature (React Native for Web).

## Key Principles

### ✅ Mobile-First Development
- **All apps are mobile apps** built with React Native + Expo
- Apps run natively on iOS and Android
- No separate web code or browser-specific APIs
- Same codebase for all platforms

### ✅ Web Preview Support
- Apps automatically work on web via **React Native for Web**
- Just run `expo start --web` to preview in browser
- Uses the same React Native components
- No additional code needed

### ❌ What NOT to Build
- **NO standalone websites** - Only mobile apps
- **NO browser-specific code** - Use React Native components only
- **NO separate web versions** - One codebase for all platforms

## Implementation

### System Prompt (`agent/prompts/claude-autonomous-builder.txt`)

The system prompt now includes:
- Clear instruction that Claude builds **mobile apps only**
- Clarification that apps can be **previewed on web** using Expo web preview
- Explicit prohibition against building websites or using browser APIs

### Project Templates

All project templates include:
- `react-native-web` in dependencies
- `react-dom` in dependencies
- `app.json` with web configuration:
  ```json
  {
    "expo": {
      "web": {
        "bundler": "metro",
        "output": "static"
      },
      "platforms": ["ios", "android", "web"]
    }
  }
  ```
- `package.json` scripts:
  ```json
  {
    "scripts": {
      "start": "expo start",
      "web": "expo start --web"
    }
  }
  ```

### Daytona Integration

New function added to `agent/services/daytona.ts`:

```typescript
export async function daytonaPreviewWeb(workspaceId: string): Promise<{ url?: string; port?: number; output?: string }>
```

This function:
- Runs `expo start --web` in the Daytona workspace
- Parses output to extract web preview URL
- Returns URL and port for browser access

### Agent Tool

The agent now has access to `daytona_preview_web` tool:
- Tool name: `daytona_preview_web`
- Description: "Start Expo web preview (React Native for Web) - launches app in browser for preview"
- Input: `{ workspaceId: string }`
- Output: `{ url?: string, port?: number, output?: string }`

## Usage

### For Users

When users ask to "preview on web" or "run in browser":
1. Agent calls `daytona_preview_web(workspaceId)`
2. Expo starts web preview server
3. URL is returned for browser access
4. App renders in browser using React Native for Web

### For Claude Agent

Claude is instructed to:
- Build mobile apps with React Native + Expo
- Use `daytona_preview_web` when users want web preview
- NOT create separate web versions
- NOT use browser-specific APIs

## Technical Details

### How Web Preview Works

1. **Same Codebase**: React Native code runs on web via React Native for Web
2. **Component Mapping**: React Native components are mapped to web equivalents:
   - `View` → `<div>`
   - `Text` → `<span>` or `<p>`
   - `TouchableOpacity` → `<button>` with styling
   - etc.

3. **Expo Metro Bundler**: Metro bundler handles the conversion automatically
4. **No Changes Needed**: Mobile code works on web without modifications

### Dependencies

Required packages for web preview:
- `react-native-web`: Maps React Native components to web
- `react-dom`: React DOM renderer for web
- `expo`: Expo SDK (includes web support)

These are automatically included in all project templates.

## Examples

### Example 1: User Requests Web Preview

**User**: "Can I preview this app in my browser?"

**Agent Response**:
```
PLAN:
The user wants to preview the mobile app in a browser. I'll use Expo's web preview feature, which renders the React Native app via React Native for Web.

ACTION:
- daytona_preview_web(workspaceId: "ws-123")

RESULT:
✓ Started Expo web preview
Web preview available at: http://localhost:19006
```

### Example 2: User Asks to "Make it Work on Web"

**User**: "Make this work on web"

**Agent Response**:
```
PLAN:
The user wants web support, but this is already a React Native app that works on web via Expo web preview. I'll start the web preview so they can see it in the browser.

ACTION:
- daytona_preview_web(workspaceId: "ws-123")

RESULT:
✓ The app already works on web via Expo web preview!
Started web preview at: http://localhost:19006
The app uses React Native for Web - no code changes needed.
```

### Example 3: User Tries to Build a Website

**User**: "Create a website for my app"

**Agent Response**:
```
PLAN:
The user wants a website, but I build mobile apps only. However, the mobile app can be previewed on web using Expo web preview. I'll clarify this and start the web preview.

ACTION:
- Explain that I build mobile apps that can be previewed on web
- daytona_preview_web(workspaceId: "ws-123")

RESULT:
✓ Clarified: I build mobile apps (iOS/Android) that can be previewed on web
✓ Started web preview so you can see the app in your browser
The app is already web-compatible via React Native for Web!
```

## Configuration Files

### app.json Template

```json
{
  "expo": {
    "name": "Generated App",
    "slug": "generated-app",
    "version": "1.0.0",
    "sdkVersion": "54.0.0",
    "platforms": ["ios", "android", "web"],
    "web": {
      "bundler": "metro",
      "output": "static"
    }
  }
}
```

### package.json Template

```json
{
  "name": "expo-app",
  "version": "1.0.0",
  "main": "node_modules/expo/AppEntry.js",
  "scripts": {
    "start": "expo start",
    "android": "expo start --android",
    "ios": "expo start --ios",
    "web": "expo start --web"
  },
  "dependencies": {
    "expo": "~54.0.0",
    "react": "18.3.1",
    "react-native": "0.78.7",
    "react-dom": "18.3.1",
    "react-native-web": "~0.19.13",
    "expo-status-bar": "~2.1.0"
  }
}
```

## Benefits

1. **One Codebase**: Same code for iOS, Android, and web preview
2. **No Duplication**: Don't need separate web versions
3. **Easy Testing**: Preview in browser before deploying to mobile
4. **Consistent**: Same behavior across all platforms
5. **Fast Development**: See changes instantly in browser

## Future Enhancements

- Automatic web preview URL detection and display
- Web preview in UI alongside mobile preview
- Better error handling for web preview edge cases
- Support for custom web configurations if needed

