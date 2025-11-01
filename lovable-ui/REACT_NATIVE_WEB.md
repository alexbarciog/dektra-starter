# React Native Web in Your Platform

## 🌐 How It Works

Your platform now uses **React Native Web** to show mobile apps in the browser!

### What is React Native Web?

React Native Web is a library that makes React Native components work in browsers. It translates:

```
React Native Components  →  React Native Web  →  HTML/CSS
     (Your code)              (Automatic)         (Browser)
```

### Example

**Your generated code:**
```tsx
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

**What React Native Web does automatically:**
```html
<!-- Converts to this in the browser -->
<div style="display: flex; justify-content: center; align-items: center; height: 100vh;">
  <span>Hello World!</span>
</div>
```

## 🎯 What You Get

### 1. One Codebase, Three Platforms
```
           Your React Native App
                    ↓
    ┌───────────────┼───────────────┐
    ↓               ↓               ↓
  iOS            Android          Web
(Expo Go)      (Expo Go)    (Browser/iframe)
```

### 2. Preview Options

**Mobile Preview:**
- Scan QR code with Expo Go
- See real native mobile experience
- URL: `exp://u.expo.dev/...`

**Web Preview:**
- View in browser (iPhone frame)
- Uses React Native Web automatically
- URL: `https://19006-{sandbox}.proxy.daytona.works`

## 🚀 How Your System Uses It

### When Generation Happens:

1. **Claude Code generates React Native app**
   ```typescript
   // Uses React Native components only
   import { View, Text, TouchableOpacity } from 'react-native';
   ```

2. **Script installs React Native Web**
   ```bash
   npx expo install react-dom react-native-web
   ```

3. **Expo starts with web support**
   ```bash
   npx expo start --tunnel --web
   ```

4. **Two servers start:**
   - Port 8081: Metro bundler (for mobile)
   - Port 19006: Expo web server (for browser)

5. **Frontend shows both:**
   - QR code → Expo Go (native mobile)
   - iPhone frame → React Native Web (browser)

## 📱 Components That Work

All standard React Native components work in the browser:

✅ **Layout:** `View`, `ScrollView`, `SafeAreaView`
✅ **Text:** `Text`, `TextInput`
✅ **Interaction:** `TouchableOpacity`, `Pressable`, `Button`
✅ **Lists:** `FlatList`, `SectionList`
✅ **Images:** `Image`, `ImageBackground`
✅ **Forms:** `TextInput`, `Switch`, `Slider`

## ⚠️ Components That Don't Work on Web

Some platform-specific APIs won't work in browser:

❌ `CameraView` (use web alternatives)
❌ `Accelerometer` (web has limited support)
❌ Native modules without web support

**Solution:** Use Expo's web-compatible alternatives or detect platform:
```tsx
import { Platform } from 'react-native';

if (Platform.OS === 'web') {
  // Use web alternative
} else {
  // Use native feature
}
```

## 🎨 Styling

React Native's `StyleSheet.create()` works perfectly:

```tsx
const styles = StyleSheet.create({
  container: {
    flex: 1,              // Works on web!
    backgroundColor: '#fff',
    padding: 20,
  },
  text: {
    fontSize: 16,         // Converts to 16px
    fontWeight: 'bold',   // Converts to font-weight: bold
  }
});
```

## 🔧 Your Implementation

### Backend (`generate-in-daytona.ts`)
```typescript
// Installs React Native Web
await sandbox.process.executeCommand(
  "npx expo install react-dom react-native-web",
  projectDir
);

// Starts with web support
const expoStartCommand = `npx expo start --tunnel --web`;
```

### API Route (`app/api/generate-daytona/route.ts`)
```typescript
// Returns two URLs
{
  expoTunnelUrl: "exp://...",      // For mobile
  previewUrl: "https://19006-..."  // For web (React Native Web)
}
```

### Frontend (`components/IPhoneFrame.tsx`)
```tsx
// Shows React Native Web in iframe
<iframe
  src={previewUrl}  // Port 19006 = Expo web server
  title="Expo Web Preview"
/>
```

## 📊 Port Reference

| Port  | Purpose                    | Access Via          |
|-------|----------------------------|---------------------|
| 8081  | Metro bundler              | Daytona preview URL |
| 19000 | Expo dev server (optional) | Daytona preview URL |
| 19006 | Expo web (React Native Web)| Daytona preview URL |

## ✅ Testing

To verify React Native Web is working:

1. Generate an app through your frontend
2. Check the iPhone frame shows the app
3. Open browser dev tools → should see React rendered
4. Verify no errors about missing web dependencies

## 🐛 Troubleshooting

**Problem:** "Install react-dom react-native-web"
**Solution:** Already fixed - script auto-installs these

**Problem:** Web preview shows blank screen
**Solution:** Check logs for errors, verify port 19006 is accessible

**Problem:** App works on mobile but not web
**Solution:** Some component may not support web - check console

## 📚 Learn More

- [React Native Web Docs](https://necolas.github.io/react-native-web/)
- [Expo Web Docs](https://docs.expo.dev/workflow/web/)
- [Platform-specific Code](https://reactnative.dev/docs/platform-specific-code)
