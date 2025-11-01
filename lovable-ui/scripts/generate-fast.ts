import { Daytona } from "@daytonaio/sdk";
import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

dotenv.config({ path: path.join(__dirname, "../../.env") });

// Fast template-based generation without Claude Code
async function generateFast(prompt: string) {
  console.log("⚡ Fast generation starting...\n");

  if (!process.env.DAYTONA_API_KEY) {
    throw new Error("DAYTONA_API_KEY must be set");
  }

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
  });

  let sandbox: any;
  let sandboxId: string;

  try {
    // Create sandbox
    console.log("1. Creating sandbox...");
    sandbox = await daytona.create({
      public: true,
      image: "node:20",
    });
    sandboxId = sandbox.id;
    console.log(`✓ Created: ${sandboxId}`);

    const rootDir = await sandbox.getUserRootDir();
    const projectDir = `/tmp/expo-app`;

    // Setup directory
    console.log("\n2. Setting up project...");
    await sandbox.process.executeCommand(`mkdir -p ${projectDir}`, rootDir);

    // Initialize Expo project
    console.log("\n3. Initializing Expo (this takes ~30 seconds)...");
    const initResult = await sandbox.process.executeCommand(
      "npx create-expo-app@latest . --template blank-typescript --no-install",
      projectDir,
      {},
      120000
    );

    if (initResult.exitCode !== 0) {
      throw new Error("Failed to init Expo: " + initResult.result);
    }
    console.log("✓ Expo initialized");

    // Create App.tsx based on prompt
    console.log("\n4. Generating app code...");
    const appCode = generateAppCode(prompt);

    await sandbox.process.executeCommand(
      `cat > ${projectDir}/App.tsx << 'EOFMARKER'
${appCode}
EOFMARKER`,
      rootDir
    );
    console.log("✓ App code created");

    // Install dependencies
    console.log("\n5. Installing dependencies...");
    const npmInstall = await sandbox.process.executeCommand(
      "npm install",
      projectDir,
      {},
      300000
    );

    if (npmInstall.exitCode !== 0) {
      console.log("Warning:", npmInstall.result);
    } else {
      console.log("✓ Dependencies installed");
    }

    // Install web dependencies
    console.log("\n6. Installing web support...");
    await sandbox.process.executeCommand(
      "npx expo install react-dom react-native-web",
      projectDir,
      {},
      180000
    );
    console.log("✓ Web support added");

    // Install ngrok
    console.log("\n7. Installing tunnel support...");
    await sandbox.process.executeCommand(
      "npm install -g @expo/ngrok@latest",
      rootDir,
      {},
      180000
    );
    console.log("✓ Tunnel ready");

    // Start Expo
    console.log("\n8. Starting Expo...");
    await sandbox.process.executeCommand(
      "nohup npx expo start --tunnel --web > expo-server.log 2>&1 &",
      projectDir,
      { CI: "1", EXPO_NO_TELEMETRY: "1" }
    );
    console.log("✓ Expo starting...");

    // Wait for URLs using port checks
    console.log("\n9. Waiting for URLs (up to 3 minutes)...");
    let tunnelUrl = "";
    let attempts = 0;

    while (!tunnelUrl && attempts < 60) {
      attempts++;
      await new Promise(resolve => setTimeout(resolve, 3000));

      if (attempts % 4 === 0) {
        console.log(`  Still waiting... (${attempts * 3}s elapsed)`);
      }

      // Try to get Metro bundler URL (port 8081) - this is most reliable
      try {
        const metroPreview = await sandbox.getPreviewLink(8081);
        
        if (metroPreview.url) {
          // Metro is ready! Now read logs ONCE to get the exp:// tunnel URL
          const logs = await sandbox.process.executeCommand(
            "cat expo-server.log",
            projectDir
          );

          const expMatch = logs.result?.match(/exp:\/\/[^\s\n\)]+/);
          if (expMatch) {
            tunnelUrl = expMatch[0];
            console.log(`✓ Found tunnel: ${tunnelUrl}`);
            break;
          }
        }
      } catch (e) {
        // Metro not ready yet, continue waiting
      }
    }

    // Get web preview
    let webUrl = "";
    try {
      const webPreview = await sandbox.getPreviewLink(19006);
      webUrl = webPreview.url;
      console.log(`✓ Web preview: ${webUrl}`);
    } catch (e) {
      console.log("⚠️  Web preview not ready yet");
    }

    // Save locally
    console.log("\n10. Saving to local project...");
    const localDir = path.join(__dirname, "../generated-apps", sandboxId);
    fs.mkdirSync(localDir, { recursive: true });

    fs.writeFileSync(path.join(localDir, "App.tsx"), appCode);
    fs.writeFileSync(
      path.join(localDir, "package.json"),
      JSON.stringify({
        name: "expo-app",
        version: "1.0.0",
        main: "node_modules/expo/AppEntry.js",
        scripts: { start: "expo start" },
      }, null, 2)
    );

    console.log(`✓ Saved to: ${localDir}`);

    console.log("\n✨ DONE!");
    console.log(`Sandbox: ${sandboxId}`);
    if (tunnelUrl) console.log(`__EXPO_URL__ ${tunnelUrl}`);
    if (webUrl) console.log(`__WEB_PREVIEW_URL__ ${webUrl}`);

    return { sandboxId, tunnelUrl, webUrl, localDir };

  } catch (error: any) {
    console.error("\n❌ ERROR:", error.message);
    throw error;
  }
}

// Simple template generator
function generateAppCode(prompt: string): string {
  const lowerPrompt = prompt.toLowerCase();

  // Detect what kind of app
  if (lowerPrompt.includes("todo") || lowerPrompt.includes("task")) {
    return generateTodoApp();
  } else if (lowerPrompt.includes("counter")) {
    return generateCounterApp();
  } else if (lowerPrompt.includes("hello") || lowerPrompt.includes("world")) {
    return generateHelloWorldApp();
  } else {
    return generateBasicApp(prompt);
  }
}

function generateHelloWorldApp(): string {
  return `import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Hello World! 👋</Text>
      <Text style={styles.subtitle}>Welcome to your Expo app</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 18,
    color: '#666',
  },
});`;
}

function generateCounterApp(): string {
  return `import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Counter App</Text>
      <Text style={styles.count}>{count}</Text>
      <View style={styles.buttonContainer}>
        <TouchableOpacity style={styles.button} onPress={() => setCount(count - 1)}>
          <Text style={styles.buttonText}>-</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, styles.resetButton]} onPress={() => setCount(0)}>
          <Text style={styles.buttonText}>Reset</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => setCount(count + 1)}>
          <Text style={styles.buttonText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  count: {
    fontSize: 72,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 40,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 15,
  },
  button: {
    backgroundColor: '#007AFF',
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetButton: {
    width: 80,
    backgroundColor: '#FF3B30',
  },
  buttonText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
});`;
}

function generateTodoApp(): string {
  return `import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet } from 'react-native';

export default function App() {
  const [task, setTask] = useState('');
  const [tasks, setTasks] = useState<Array<{id: string, text: string, done: boolean}>>([]);

  const addTask = () => {
    if (task.trim()) {
      setTasks([...tasks, { id: Date.now().toString(), text: task, done: false }]);
      setTask('');
    }
  };

  const toggleTask = (id: string) => {
    setTasks(tasks.map(t => t.id === id ? {...t, done: !t.done} : t));
  };

  const deleteTask = (id: string) => {
    setTasks(tasks.filter(t => t.id !== id));
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Todo List</Text>
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          placeholder="Add a task..."
          value={task}
          onChangeText={setTask}
          onSubmitEditing={addTask}
        />
        <TouchableOpacity style={styles.addButton} onPress={addTask}>
          <Text style={styles.addButtonText}>+</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={tasks}
        keyExtractor={item => item.id}
        renderItem={({item}) => (
          <View style={styles.taskItem}>
            <TouchableOpacity onPress={() => toggleTask(item.id)} style={styles.taskText}>
              <Text style={[styles.taskText, item.done && styles.taskDone]}>
                {item.text}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => deleteTask(item.id)}>
              <Text style={styles.deleteButton}>✕</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 20, paddingTop: 60 },
  title: { fontSize: 32, fontWeight: 'bold', marginBottom: 20 },
  inputContainer: { flexDirection: 'row', marginBottom: 20 },
  input: { flex: 1, borderWidth: 1, borderColor: '#ddd', padding: 10, borderRadius: 8, fontSize: 16 },
  addButton: { backgroundColor: '#007AFF', width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  addButtonText: { color: '#fff', fontSize: 32, fontWeight: 'bold' },
  taskItem: { flexDirection: 'row', alignItems: 'center', padding: 15, borderBottomWidth: 1, borderBottomColor: '#eee' },
  taskText: { flex: 1, fontSize: 16 },
  taskDone: { textDecorationLine: 'line-through', color: '#999' },
  deleteButton: { color: '#FF3B30', fontSize: 24 },
});`;
}

function generateBasicApp(prompt: string): string {
  return `import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';

export default function App() {
  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Your App</Text>
        <Text style={styles.description}>
          {${JSON.stringify(prompt)}}
        </Text>
        <Text style={styles.info}>
          This is a basic template. Customize it to build your app!
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    padding: 20,
    paddingTop: 60,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  description: {
    fontSize: 18,
    color: '#666',
    marginBottom: 20,
  },
  info: {
    fontSize: 14,
    color: '#999',
    fontStyle: 'italic',
  },
});`;
}

// CLI
async function main() {
  const prompt = process.argv.slice(2).join(" ") || "Create a hello world app";
  console.log(`Prompt: "${prompt}"\n`);

  try {
    await generateFast(prompt);
  } catch (error) {
    console.error("Failed:", error);
    process.exit(1);
  }
}

main();
