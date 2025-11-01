import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../../.env") });

async function testExpoPreview() {
  console.log("Testing Expo Preview URL functionality...\n");

  if (!process.env.DAYTONA_API_KEY) {
    console.error("ERROR: DAYTONA_API_KEY is not set");
    process.exit(1);
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  try {
    console.log("1. Creating sandbox...");
    const sandbox = await daytona.create({
      public: true, // Make it publicly accessible
    });
    console.log(`✓ Sandbox created: ${sandbox.id}`);

    console.log("\n2. Setting up Expo app...");

    // Install Node.js and npm
    await sandbox.process.executeCommand("curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -");
    await sandbox.process.executeCommand("sudo apt-get install -y nodejs");

    // Install Expo CLI globally
    await sandbox.process.executeCommand("npm install -g @expo/cli");
    console.log("✓ Expo CLI installed");

    console.log("\n3. Creating Expo app...");
    await sandbox.process.executeCommand(
      "npx create-expo-app@latest ExpoPreviewTest --template blank-typescript --no-install"
    );
    console.log("✓ Expo app created");

    console.log("\n4. Installing dependencies...");
    await sandbox.process.executeCommand("cd ExpoPreviewTest && npm install");
    console.log("✓ Dependencies installed");

    console.log("\n5. Creating custom App.tsx...");
    const customApp = `import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>🎉 Expo Preview Works!</Text>
      <Text style={styles.subtitle}>This app is served from Daytona sandbox</Text>
      <View style={styles.infoBox}>
        <Text style={styles.infoLabel}>Sandbox ID:</Text>
        <Text style={styles.sandboxId}>${sandbox.id}</Text>
      </View>
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a0033',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 10,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 18,
    color: '#ccc',
    marginBottom: 30,
    textAlign: 'center',
  },
  infoBox: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 16,
    color: '#ccc',
    marginBottom: 5,
  },
  sandboxId: {
    fontSize: 12,
    color: '#4ade80',
    fontFamily: 'monospace',
  },
});`;

    await sandbox.process.executeCommand(`
      cd ExpoPreviewTest &&
      echo '${customApp.replace(/'/g, "'\"'\"'")}' > App.tsx
    `);
    console.log("✓ Custom App.tsx created");

    console.log("\n6. Starting Expo dev server...");
    // Start Expo server in web mode on port 8081
    await sandbox.process.executeCommand(
      "cd ExpoPreviewTest && nohup npx expo start --web --port 8081 > /tmp/expo.log 2>&1 &"
    );

    // Give server time to start
    console.log("⏳ Waiting for Expo server to start...");
    await new Promise(resolve => setTimeout(resolve, 15000));

    // Check if server is running
    const checkServer = await sandbox.process.executeCommand("curl -s -o /dev/null -w '%{http_code}' http://localhost:8081");
    console.log(`✓ Expo server status: ${checkServer.result}`);

    console.log("\n7. Getting preview URL using getPreviewLink()...");

    // Using getPreviewLink() for Expo (port 8081)
    const previewInfo = await sandbox.getPreviewLink(8081);

    console.log("\n🎯 EXPO PREVIEW INFORMATION:");
    console.log("============================");
    console.log(`Preview URL: ${previewInfo.url}`);
    console.log(`Access Token: ${previewInfo.token || 'No token (public sandbox)'}`);

    if (previewInfo.token) {
      console.log("\n🔐 For programmatic access with curl:");
      console.log(`curl -H "x-daytona-preview-token: ${previewInfo.token}" ${previewInfo.url}`);
    }

    console.log("\n✅ SUCCESS! The Expo preview URL should now work.");
    console.log(`\nSandbox ID: ${sandbox.id}`);
    console.log("This sandbox will stay alive for testing.");
    console.log(`\nTo remove it later, run:`);
    console.log(`npx tsx scripts/remove-sandbox.ts ${sandbox.id}`);

    // Monitor server status
    console.log("\n📊 Monitoring Expo server (press Ctrl+C to exit)...");
    setInterval(async () => {
      try {
        const status = await sandbox.process.executeCommand("ps aux | grep 'expo start' | grep -v grep | wc -l");
        const timestamp = new Date().toLocaleTimeString();
        process.stdout.write(`\r[${timestamp}] Expo processes: ${status.result?.trim()}`);
      } catch (e) {
        // Ignore errors
      }
    }, 5000);

  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);
    console.error("Full error:", error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\n👋 Exiting... The sandbox will continue running.');
  process.exit(0);
});

testExpoPreview().catch(console.error);